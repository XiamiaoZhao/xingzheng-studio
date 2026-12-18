#!/usr/bin/env python3
"""SSH-only administration. Never expose this script through a public HTTP route."""
import argparse
import csv
import json
import os
import re
import sqlite3
import sys
import uuid
from pathlib import Path
from server import FIELDS, receipt_code

COLUMNS = ("request_id", "receipt_code", "created_at", *FIELDS)


def open_db(path):
    absolute = Path(path).absolute()
    if not absolute.is_file():
        raise ValueError("数据库不存在，请检查 --db 或 LEADS_DB_PATH。")
    conn = sqlite3.connect(absolute.as_uri() + "?mode=ro", uri=True, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


def resolve_row(conn, identifier):
    if re.fullmatch(r"XZ-[0-9]{8}-[0-9A-Fa-f]{12}", identifier):
        _, day, prefix = identifier.split("-")
        date = day[:4] + "-" + day[4:6] + "-" + day[6:]
        rows = conn.execute("""SELECT * FROM requests WHERE substr(created_at, 1, 10) = ?
                   AND substr(replace(request_id, '-', ''), 1, 12) = ?""",
                            (date, prefix.lower())).fetchall()
        if len(rows) > 1:
            raise ValueError("回执号前缀存在重复，请改用完整 request_id。")
        return rows[0] if rows else None
    try:
        identifier = str(uuid.UUID(identifier))
    except ValueError:
        raise ValueError("请提供完整 UUID 或 XZ-日期-编号 格式的回执号。") from None
    return conn.execute("SELECT * FROM requests WHERE request_id = ?", (identifier,)).fetchone()


def public_row(row):
    data = {key: row[key] for key in ("request_id", "created_at", *FIELDS)}
    data["receipt_code"] = receipt_code(data["request_id"], data["created_at"])
    return {key: data[key] for key in COLUMNS}


def csv_safe(value):
    # Neutralize spreadsheet formula execution, even when preceded by spaces or controls.
    if value and (value[0] in "\t\r\n" or value.lstrip().startswith(("=", "+", "-", "@"))):
        return "'" + value
    return value


def private_output(path, binary=False):
    target = Path(path).absolute()
    if target == Path("/var/www") or Path("/var/www") in target.parents:
        raise ValueError("请将客户资料保存在 /var/www 之外，避免公开下载。")
    fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    return os.fdopen(fd, "wb" if binary else "w", **({} if binary else {"encoding": "utf-8-sig", "newline": ""}))


def main(argv=None):
    os.umask(0o077)
    parser = argparse.ArgumentParser(description="需求记录管理（仅 SSH 本地使用）")
    parser.add_argument("--db", default=os.getenv("LEADS_DB_PATH", "/var/lib/xingzheng-leads/requests.sqlite3"))
    commands = parser.add_subparsers(dest="command", required=True)
    listing = commands.add_parser("list", help="最近的需求（默认 20 条）")
    listing.add_argument("--limit", type=int, default=20)
    show = commands.add_parser("show", aliases=["get"], help="按 UUID 或客户回执号读取需求")
    show.add_argument("request_id")
    export = commands.add_parser("export", help="导出 CSV；文件必须为新的私有路径")
    export.add_argument("--output", required=True)
    export.add_argument("--request-id", help="仅导出指定 UUID 或回执号")
    backup = commands.add_parser("backup", help="SQLite 一致性在线备份")
    backup.add_argument("--output", required=True)
    delete = commands.add_parser("delete", help="永久删除明确指定的一条测试记录")
    delete.add_argument("--request-id", required=True)
    delete.add_argument("--confirm", required=True, help="再次填写完全相同的 UUID 或回执号")
    args = parser.parse_args(argv)
    try:
        conn = open_db(args.db)
        try:
            if args.command == "list":
                if not 1 <= args.limit <= 1000:
                    raise ValueError("limit 须在 1 到 1000 之间。")
                rows = conn.execute("SELECT * FROM requests ORDER BY created_at DESC, rowid DESC LIMIT ?",
                                    (args.limit,)).fetchall()
                print(json.dumps([public_row(row) for row in rows], ensure_ascii=False, indent=2))
            elif args.command in ("show", "get"):
                row = resolve_row(conn, args.request_id)
                if not row:
                    raise ValueError("未找到该需求。")
                print(json.dumps(public_row(row), ensure_ascii=False, indent=2))
            elif args.command == "export":
                if args.request_id:
                    row = resolve_row(conn, args.request_id)
                    if not row:
                        raise ValueError("未找到该需求。")
                    rows = [row]
                else:
                    rows = conn.execute("SELECT * FROM requests ORDER BY created_at, rowid")
                with private_output(args.output) as output:
                    writer = csv.DictWriter(output, fieldnames=COLUMNS)
                    writer.writeheader()
                    count = 0
                    for row in rows:
                        writer.writerow({key: csv_safe(value) for key, value in public_row(row).items()})
                        count += 1
                print("已导出 " + str(count) + " 条需求。")
            elif args.command == "backup":
                # Reserve the destination securely, then use SQLite's backup API for WAL consistency.
                with private_output(args.output, binary=True):
                    pass
                destination = sqlite3.connect(args.output)
                try:
                    conn.backup(destination, pages=64, sleep=0.05)
                finally:
                    destination.close()
                print("备份完成。")
            elif args.command == "delete":
                if args.confirm != args.request_id:
                    raise ValueError("两次填写的编号不一致；未删除。")
                row = resolve_row(conn, args.request_id)
                if not row:
                    raise ValueError("未找到该需求。")
                identifier = row["request_id"]
                conn.close()
                conn = sqlite3.connect(args.db, timeout=10)
                # Avoid retaining deleted contact text in reusable SQLite pages.
                conn.execute("PRAGMA secure_delete = ON")
                with conn:
                    conn.execute("DELETE FROM requests WHERE request_id = ?", (identifier,))
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                print("已删除指定记录：" + identifier)
        finally:
            conn.close()
    except (ValueError, OSError, sqlite3.Error) as exc:
        print("操作失败：" + str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
