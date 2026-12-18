import concurrent.futures
import csv
import http.client
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest
import uuid

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from server import Config, LeadsServer, MAX_BODY


class APIIntegration(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Path(self.temp.name) / "private" / "requests.sqlite3"
        self.config = Config(db_path=str(self.db), origins=("http://example.test",),
                             ip_limit=5, global_limit=10, trusted_proxies=("127.0.0.1",))
        self.server = LeadsServer(("127.0.0.1", 0), self.config)
        self.thread = threading.Thread(target=self.server.serve_forever,
                                       kwargs={"poll_interval": 0.02}, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()

    def payload(self, **changes):
        data = dict(request_id=str(uuid.uuid4()), service="做预约或报名工具",
                    product="希望客户在手机上预约课程", name="测试客户", contact="test@example.test",
                    timeline="两周后", budget="先确认范围", demo="https://example.test/reference", website="")
        data.update(changes)
        return data

    def request(self, data=None, method="POST", path="/api/requests", headers=None, raw=None):
        body = raw if raw is not None else json.dumps(data, ensure_ascii=False).encode("utf-8") if data is not None else None
        merged = {"Origin": "http://example.test", "Content-Type": "application/json"}
        if headers:
            merged.update(headers)
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=15)
        try:
            conn.request(method, path, body=body, headers=merged)
            response = conn.getresponse()
            content = response.read()
            return response.status, dict(response.getheaders()), json.loads(content)
        finally:
            conn.close()

    def rows(self):
        with sqlite3.connect(self.db) as conn:
            conn.row_factory = sqlite3.Row
            return conn.execute("SELECT * FROM requests").fetchall()

    def admin(self, *args):
        return subprocess.run([sys.executable, str(BACKEND / "admin.py"), "--db", str(self.db), *args],
                              text=True, capture_output=True, check=False)

    def test_real_storage_receipt_and_private_permissions(self):
        payload = self.payload()
        status, headers, result = self.request(payload)
        self.assertEqual(status, 201)
        self.assertEqual(result["request_id"], payload["request_id"])
        self.assertRegex(result["receipt_code"], r"^XZ-[0-9]{8}-[0-9A-F]{12}$")
        self.assertTrue(result["created_at"].endswith("Z"))
        self.assertEqual(headers["Cache-Control"], "no-store")
        row = self.rows()[0]
        self.assertEqual(row["contact"], payload["contact"])
        self.assertEqual(row["product"], payload["product"])
        self.assertEqual(os.stat(self.db).st_mode & 0o777, 0o600)
        self.assertEqual(os.stat(self.db.parent).st_mode & 0o777, 0o700)
        with sqlite3.connect(self.db) as conn:
            buckets = str(conn.execute("SELECT * FROM rate_limits").fetchall())
            self.assertNotIn("127.0.0.1", buckets)

    def test_retry_is_idempotent_and_unchanged_content_required(self):
        payload = self.payload()
        first = self.request(payload)
        second = self.request(payload)
        self.assertEqual((first[0], second[0]), (201, 200))
        self.assertEqual(first[2], second[2])
        self.assertEqual(len(self.rows()), 1)
        payload["product"] = "同一个编号换了需求"
        self.assertEqual(self.request(payload)[0], 409)
        self.assertEqual(self.rows()[0]["product"], "希望客户在手机上预约课程")

    def test_concurrent_duplicate_commits_once(self):
        payload = self.payload()
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: self.request(payload)[0], range(8)))
        self.assertEqual(results.count(201), 1)
        self.assertEqual(results.count(200), 7)
        self.assertEqual(len(self.rows()), 1)

    def test_validation_rejects_bad_fields_and_urls(self):
        variants = [dict(name=""), dict(contact=" "), dict(product="x" * 1601),
                    dict(name="x\nInjected"), dict(service="不存在的服务"), dict(budget="free"),
                    dict(product=123), dict(request_id="not-uuid"), dict(website="spam"),
                    dict(demo="javascript:alert(1)"), dict(demo="https://user:secret@example.test/"),
                    dict(demo="https://example.test:999999/"), dict(demo="http://"),
                    dict(demo="https://example.test/a b"), dict(demo="https://bad..host/"),
                    dict(demo="https://example.test\\bad"), dict(name="bad\ud800"),
                    dict(extra="not accepted")]
        for changes in variants:
            with self.subTest(changes=list(changes)):
                body = json.dumps(self.payload(**changes), ensure_ascii=True).encode()
                self.assertEqual(self.request(raw=body)[0], 400)
        self.assertEqual(self.rows(), [])

    def test_optional_fields_may_be_omitted(self):
        payload = self.payload()
        for key in ("timeline", "demo", "budget", "website"):
            payload.pop(key)
        self.assertEqual(self.request(payload)[0], 201)
        self.assertEqual(self.rows()[0]["budget"], "先确认范围")

    def test_json_only_size_limit_duplicate_keys_and_origins(self):
        self.assertEqual(self.request(self.payload(), headers={"Content-Type": "text/plain"})[0], 415)
        self.assertEqual(self.request(raw=b"{" * (MAX_BODY + 1))[0], 413)
        self.assertEqual(self.request(raw=b"{broken")[0], 400)
        self.assertEqual(self.request(raw=b'{"name":"a","name":"b"}')[0], 400)
        self.assertEqual(self.request(raw=b"[]")[0], 400)
        self.assertEqual(self.request(self.payload(), headers={"Origin": "https://elsewhere.test"})[0], 403)
        self.assertEqual(self.request(self.payload(), headers={"Origin": "null"})[0], 403)
        self.assertEqual(self.rows(), [])

    def test_per_ip_limit_persists_and_retries_still_succeed(self):
        self.config.ip_limit = 1
        payload = self.payload()
        self.assertEqual(self.request(payload)[0], 201)
        limited = self.request(self.payload())
        self.assertEqual(limited[0], 429)
        self.assertGreater(int(limited[1]["Retry-After"]), 0)
        self.assertEqual(self.request(payload)[0], 200)
        with sqlite3.connect(self.db) as conn:
            self.assertEqual(conn.execute("SELECT count FROM rate_limits WHERE bucket_key='global'").fetchone()[0], 1)

    def test_global_limit_and_trusted_proxy(self):
        self.config.global_limit = 1
        self.assertEqual(self.request(self.payload(), headers={"X-Real-IP": "192.0.2.1"})[0], 201)
        self.assertEqual(self.request(self.payload(), headers={"X-Real-IP": "192.0.2.2"})[0], 429)

    def test_untrusted_forwarding_cannot_bypass_ip_limit(self):
        self.config.ip_limit = 1
        self.config.trusted_proxies = ()
        self.assertEqual(self.request(self.payload(), headers={"X-Real-IP": "192.0.2.1"})[0], 201)
        self.assertEqual(self.request(self.payload(), headers={"X-Real-IP": "192.0.2.2", "X-Forwarded-For": "192.0.2.3"})[0], 429)

    def test_public_read_routes_do_not_disclose_records(self):
        payload = self.payload()
        self.assertEqual(self.request(payload)[0], 201)
        health = self.request(method="GET", path="/api/health")
        self.assertEqual(health[0], 200)
        self.assertEqual(health[2], {"ok": True})
        for path in ("/api/requests", "/api/requests/" + payload["request_id"], "/api/requests.sqlite3", "/api/admin"):
            self.assertEqual(self.request(method="GET", path=path)[0], 404)
        self.assertEqual(self.request(method="DELETE")[0], 405)

    def test_admin_lookup_export_backup_and_explicit_test_cleanup(self):
        payload = self.payload(name="=SUM(1,2)", contact="+15555550123", product=" @SUM(1,2)")
        result = self.request(payload)[2]
        for identifier in (payload["request_id"], result["receipt_code"]):
            proc = self.admin("get", identifier)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(json.loads(proc.stdout)["contact"], payload["contact"])
        csv_path = Path(self.temp.name) / "private.csv"
        export = self.admin("export", "--request-id", result["receipt_code"], "--output", str(csv_path))
        self.assertEqual(export.returncode, 0, export.stderr)
        with csv_path.open(encoding="utf-8-sig", newline="") as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["name"], "'=SUM(1,2)")
        self.assertEqual(rows[0]["contact"], "'+15555550123")
        self.assertEqual(rows[0]["product"], "'@SUM(1,2)")
        self.assertEqual(os.stat(csv_path).st_mode & 0o777, 0o600)
        backup_path = Path(self.temp.name) / "backup.sqlite3"
        backup = self.admin("backup", "--output", str(backup_path))
        self.assertEqual(backup.returncode, 0, backup.stderr)
        with sqlite3.connect(backup_path) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM requests").fetchone()[0], 1)
        self.assertEqual(os.stat(backup_path).st_mode & 0o777, 0o600)
        wrong = self.admin("delete", "--request-id", payload["request_id"], "--confirm", "wrong")
        self.assertEqual(wrong.returncode, 1)
        self.assertEqual(len(self.rows()), 1)
        deleted = self.admin("delete", "--request-id", result["receipt_code"], "--confirm", result["receipt_code"])
        self.assertEqual(deleted.returncode, 0, deleted.stderr)
        self.assertEqual(self.rows(), [])


if __name__ == "__main__":
    unittest.main()
