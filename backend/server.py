#!/usr/bin/env python3
"""Small same-origin lead collection API. Python 3.10+, standard library only."""
import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SERVICES = (
    "还不确定，帮我看看", "做一个介绍业务的网页", "做预约或报名工具",
    "做一个资料问答助手", "做表格整理或办公工具", "把 PPT 做好看、讲清楚",
    "整理专利技术材料", "上线前帮我检查产品", "请用户试用、听听反馈",
)
BUDGETS = ("先确认范围", "1,000 元以内", "1,000–5,000 元", "5,000–10,000 元", "10,000 元以上")
FIELDS = {"service": 80, "product": 1600, "name": 80, "contact": 160,
          "timeline": 100, "budget": 80, "demo": 500}
REQUIRED = {"service", "product", "name", "contact"}
MAX_BODY = 16 * 1024


@dataclass
class Config:
    db_path: str = "/var/lib/xingzheng-leads/requests.sqlite3"
    bind: str = "127.0.0.1"
    port: int = 8765
    origins: tuple = ("http://60.205.4.136",)
    trusted_proxies: tuple = ("127.0.0.1", "::1")
    rate_window: int = 3600
    ip_limit: int = 5
    global_limit: int = 100
    secret_file: str = ""

    @classmethod
    def from_env(cls):
        def csv(name, default):
            return tuple(x.strip() for x in os.getenv(name, default).split(",") if x.strip())
        def positive(name, default):
            value = int(os.getenv(name, str(default)))
            if value < 1:
                raise ValueError(name + " must be positive")
            return value
        return cls(
            db_path=os.getenv("LEADS_DB_PATH", cls.db_path),
            bind=os.getenv("LEADS_BIND", "127.0.0.1"),
            port=positive("LEADS_PORT", 8765),
            origins=csv("PUBLIC_ORIGINS", "http://60.205.4.136"),
            trusted_proxies=csv("TRUSTED_PROXY_IPS", "127.0.0.1,::1"),
            rate_window=positive("RATE_WINDOW_SECONDS", 3600),
            ip_limit=positive("RATE_IP_LIMIT", 5),
            global_limit=positive("RATE_GLOBAL_LIMIT", 100),
            secret_file=os.getenv("LEADS_RATE_SECRET_FILE", ""),
        )


def connect(db_path):
    conn = sqlite3.connect(db_path, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 10000")
    conn.execute("PRAGMA synchronous = FULL")
    return conn


def initialize(config):
    """Run once at startup, before worker threads can accept requests."""
    path = Path(config.db_path).absolute()
    path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    if path.is_symlink():
        raise ValueError("Database path must not be a symlink")
    fd = os.open(path, os.O_CREAT | os.O_RDWR, 0o600)
    os.close(fd)
    os.chmod(path, 0o600)
    conn = connect(path)
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript("""
          CREATE TABLE IF NOT EXISTS requests (
            request_id TEXT PRIMARY KEY, created_at TEXT NOT NULL,
            service TEXT NOT NULL, product TEXT NOT NULL, name TEXT NOT NULL,
            contact TEXT NOT NULL, timeline TEXT NOT NULL,
            budget TEXT NOT NULL, demo TEXT NOT NULL,
            payload_sha256 TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS requests_created ON requests(created_at);
          CREATE TABLE IF NOT EXISTS rate_limits (
            bucket_key TEXT PRIMARY KEY, window_start INTEGER NOT NULL,
            count INTEGER NOT NULL
          );
        """)
    finally:
        conn.close()
    secret_path = Path(config.secret_file) if config.secret_file else path.parent / "rate-secret"
    if secret_path.is_symlink():
        raise ValueError("Secret path must not be a symlink")
    try:
        fd = os.open(secret_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        pass
    else:
        with os.fdopen(fd, "wb") as stream:
            stream.write(secrets.token_bytes(32))
    os.chmod(secret_path, 0o600)
    secret = secret_path.read_bytes()
    if len(secret) < 32:
        raise ValueError("Rate secret must contain at least 32 bytes")
    return secret


def validate(data):
    if not isinstance(data, dict):
        raise ValueError("请提交有效的需求表单。")
    if set(data) - set(FIELDS) - {"request_id", "website"}:
        raise ValueError("表单包含无法识别的字段，请刷新后重试。")
    if not isinstance(data.get("website", ""), str) or data.get("website", "").strip():
        raise ValueError("无法提交该表单。")
    request_id = data.get("request_id")
    try:
        if not isinstance(request_id, str) or str(uuid.UUID(request_id)) != request_id.lower():
            raise ValueError()
    except (ValueError, AttributeError):
        raise ValueError("需求编号无效，请刷新后重试。") from None
    fields = {}
    for field, limit in FIELDS.items():
        value = data.get(field, "先确认范围" if field == "budget" else "")
        if not isinstance(value, str):
            raise ValueError("请按表单要求填写文字。")
        value = value.strip()
        if len(value) > limit or any((ord(c) < 32 and not (field == "product" and c in "\n\t\r"))
                                     or ord(c) == 127 or 0xD800 <= ord(c) <= 0xDFFF for c in value):
            raise ValueError("填写内容过长或含有无效字符，请检查后重试。")
        if field in REQUIRED and not value:
            raise ValueError("请填写需求、称呼和联系方式，并选择服务。")
        fields[field] = value
    if fields["service"] not in SERVICES or fields["budget"] not in BUDGETS:
        raise ValueError("请选择表单中提供的服务和预算选项。")
    if fields["demo"]:
        try:
            url = urlsplit(fields["demo"])
            valid = (url.scheme in ("http", "https") and url.hostname and not url.username
                     and not url.password and not any(c.isspace() for c in fields["demo"])
                     and "\\" not in fields["demo"])
            port = url.port
            if port is not None and not 1 <= port <= 65535:
                valid = False
            if not valid:
                raise ValueError()
            try:
                ipaddress.ip_address(url.hostname)
            except ValueError:
                hostname = url.hostname.rstrip(".").encode("idna").decode("ascii")
                labels = hostname.split(".")
                if len(hostname) > 253 or not all(re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", label)
                                                for label in labels):
                    raise ValueError()
        except (ValueError, UnicodeError):
            raise ValueError("参考链接请填写完整的 http:// 或 https:// 地址。") from None
    return request_id.lower(), fields


def receipt_code(request_id, created_at):
    return "XZ-" + created_at[:10].replace("-", "") + "-" + request_id.replace("-", "")[:12].upper()


def success_body(request_id, created_at):
    return {"ok": True, "request_id": request_id, "created_at": created_at,
            "receipt_code": receipt_code(request_id, created_at)}


class LeadsServer(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 32

    def __init__(self, address, config):
        self.config = config
        self.rate_secret = initialize(config)
        # Bound concurrent workers, including slow body uploads, without logging visitor details.
        self.worker_slots = threading.BoundedSemaphore(24)
        super().__init__(address, Handler)

    def process_request(self, request, client_address):
        if not self.worker_slots.acquire(blocking=False):
            request.close()
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.worker_slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.worker_slots.release()

    def handle_error(self, request, client_address):
        # Default tracebacks can include arbitrary exception data. No customer content in logs.
        print("lead_api worker_error", flush=True)


class Handler(BaseHTTPRequestHandler):
    server_version = "LeadAPI"
    sys_version = ""

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def log_message(self, format, *args):
        pass

    def reply(self, status, body, retry_after=None):
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Connection", "close")
        if retry_after is not None:
            self.send_header("Retry-After", str(retry_after))
        self.end_headers()
        self.wfile.write(raw)
        self.close_connection = True

    def error(self, status, code, message, retry_after=None):
        self.reply(status, {"ok": False, "error": code, "message": message}, retry_after)

    def do_GET(self):
        if self.path == "/api/health":
            try:
                conn = connect(self.server.config.db_path)
                try:
                    conn.execute("SELECT 1 FROM requests LIMIT 1").fetchone()
                finally:
                    conn.close()
                self.reply(200, {"ok": True})
            except sqlite3.Error:
                self.error(503, "unavailable", "服务暂时不可用，请稍后再试。")
        else:
            self.error(404, "not_found", "未找到此页面。")

    def do_POST(self):
        if self.path != "/api/requests":
            return self.error(404, "not_found", "未找到此页面。")
        origins = self.headers.get_all("Origin", [])
        if len(origins) != 1 or origins[0] not in self.server.config.origins:
            return self.error(403, "origin_forbidden", "请从官网页面提交需求。")
        if self.headers.get("Transfer-Encoding"):
            return self.error(400, "invalid_length", "无法读取表单，请刷新后重试。")
        if self.headers.get_content_type() != "application/json":
            return self.error(415, "json_required", "请从官网表单提交需求。")
        lengths = self.headers.get_all("Content-Length", [])
        try:
            if len(lengths) != 1:
                raise ValueError()
            length = int(lengths[0])
            if length < 1:
                raise ValueError()
        except ValueError:
            return self.error(400, "invalid_length", "无法读取表单，请刷新后重试。")
        if length > MAX_BODY:
            return self.error(413, "too_large", "填写内容过长，请缩短后提交。")
        try:
            raw = self.rfile.read(length)
            if len(raw) != length:
                raise ValueError()
            # Reject duplicate JSON keys instead of silently accepting a second value.
            def no_duplicates(pairs):
                result = {}
                for key, value in pairs:
                    if key in result:
                        raise ValueError("表单字段重复，请刷新后重试。")
                    result[key] = value
                return result
            data = json.loads(raw.decode("utf-8"), object_pairs_hook=no_duplicates)
            request_id, fields = validate(data)
        except (UnicodeDecodeError, json.JSONDecodeError, RecursionError):
            return self.error(400, "invalid_json", "无法读取表单，请刷新后重试。")
        except (TimeoutError, OSError):
            return self.error(408, "timeout", "上传超时，请检查网络后重试。")
        except ValueError as exc:
            return self.error(400, "validation_error", str(exc) or "表单内容无效。")
        fingerprint = hashlib.sha256(json.dumps(fields, sort_keys=True, ensure_ascii=False,
                                               separators=(",", ":")).encode()).hexdigest()
        client_ip = self.client_address[0]
        if client_ip in self.server.config.trusted_proxies:
            forwarded = self.headers.get_all("X-Real-IP", [])
            if len(forwarded) == 1:
                try:
                    client_ip = str(ipaddress.ip_address(forwarded[0].strip()))
                except ValueError:
                    pass
        rate_key = hmac.new(self.server.rate_secret, client_ip.encode(), hashlib.sha256).hexdigest()
        conn = None
        try:
            conn = connect(self.server.config.db_path)
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute("SELECT payload_sha256, created_at FROM requests WHERE request_id = ?",
                                    (request_id,)).fetchone()
            if existing:
                conn.rollback()
                if hmac.compare_digest(existing["payload_sha256"], fingerprint):
                    return self.reply(200, success_body(request_id, existing["created_at"]))
                return self.error(409, "id_conflict", "需求已提交过。修改后请重新发送一条需求。")
            config = self.server.config
            now = int(time.time())
            window_start = now - now % config.rate_window
            retry_after = config.rate_window - now % config.rate_window
            # Expiring keys keep the persisted limiter bounded by accepted submissions per window.
            conn.execute("DELETE FROM rate_limits WHERE window_start < ?", (window_start,))
            buckets = (("ip:" + rate_key, config.ip_limit), ("global", config.global_limit))
            for key, maximum in buckets:
                row = conn.execute("SELECT count FROM rate_limits WHERE bucket_key = ? AND window_start = ?",
                                   (key, window_start)).fetchone()
                if row and row["count"] >= maximum:
                    conn.rollback()
                    return self.error(429, "rate_limited", "提交较频繁，请稍后再试。", retry_after)
            created_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
            conn.execute("""INSERT INTO requests
              (request_id, created_at, service, product, name, contact, timeline, budget, demo, payload_sha256)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                         (request_id, created_at, *(fields[k] for k in FIELDS), fingerprint))
            for key, _ in buckets:
                conn.execute("""INSERT INTO rate_limits(bucket_key, window_start, count) VALUES (?, ?, 1)
                   ON CONFLICT(bucket_key) DO UPDATE SET window_start=excluded.window_start,
                   count=CASE WHEN rate_limits.window_start=excluded.window_start THEN rate_limits.count+1 ELSE 1 END""",
                             (key, window_start))
            conn.commit()
            self.reply(201, success_body(request_id, created_at))
        except sqlite3.Error:
            if conn:
                conn.rollback()
            self.error(503, "unavailable", "暂时无法保存，请保留内容后稍后重试。")
        finally:
            if conn:
                conn.close()

    def do_OPTIONS(self):
        self.error(405, "method_not_allowed", "请从官网页面提交需求。")

    do_PUT = do_OPTIONS
    do_DELETE = do_OPTIONS
    do_PATCH = do_OPTIONS
    do_HEAD = do_OPTIONS


def main():
    os.umask(0o077)
    config = Config.from_env()
    if not config.origins:
        raise ValueError("PUBLIC_ORIGINS must not be empty")
    server = LeadsServer((config.bind, config.port), config)
    print("lead_api ready", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
