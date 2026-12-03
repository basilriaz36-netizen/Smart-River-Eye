"""Export a sanitized, read-only snapshot of the backend SQLite databases for the public /system page.

Writes:
  frontend/public/db/sre_snapshot.db          sanitized copy of backend/sre.db
  frontend/public/db/legacy_snapshot.db       sanitized copy of backend/data/smart_river_eye.db
  frontend/public/db/snapshot.json            schema + row counts + first rows of every table

Privacy: subscriber names/phones are masked, CallMeBot keys and push-subscription secrets are removed,
and any phone-like number in any text column is masked (e.g. +92300*****67).
Run:  python backend/scripts/export_db_snapshot.py
"""
import json
import re
import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "db"
DBS = [
    ("sre_snapshot.db", ROOT / "backend" / "sre.db", "Main database (regions, scenes, forecasts, subscribers, alerts)"),
    ("legacy_snapshot.db", ROOT / "backend" / "data" / "smart_river_eye.db", "Early prototype database (readings, forecasts, alerts)"),
]
PHONE = re.compile(r"\+?\d[\d\s-]{8,}\d")
MAX_ROWS = 60


def mask_phone(m: re.Match) -> str:
    d = re.sub(r"\D", "", m.group(0))
    return ("+" if m.group(0).startswith("+") else "") + d[:5] + "*" * max(len(d) - 7, 3) + d[-2:]


def sanitize(con: sqlite3.Connection) -> None:
    tables = [r[0] for r in con.execute("select name from sqlite_master where type='table'")]
    if "subscribers" in tables:
        con.execute("update subscribers set name = 'Subscriber ' || id, callmebot_apikey = null")
    if "users" in tables:
        con.execute("update users set name = 'User ' || id, email = null")
    if "push_subscriptions" in tables:
        con.execute("update push_subscriptions set endpoint = 'redacted', p256dh = 'redacted', auth = 'redacted'")
    for t in tables:
        cols = [(r[1], (r[2] or "").upper()) for r in con.execute(f'pragma table_info("{t}")')]
        text_cols = [c for c, ty in cols if "CHAR" in ty or "TEXT" in ty or ty == ""]
        for c in text_cols:
            rows = con.execute(f'select rowid, "{c}" from "{t}" where "{c}" is not null').fetchall()
            for rid, v in rows:
                if isinstance(v, str) and PHONE.search(v):
                    con.execute(f'update "{t}" set "{c}" = ? where rowid = ?', (PHONE.sub(mask_phone, v), rid))
    con.commit()
    con.execute("vacuum")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    summary = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "databases": []}
    for name, src, desc in DBS:
        if not src.exists():
            continue
        dst = OUT / name
        shutil.copyfile(src, dst)
        con = sqlite3.connect(dst)
        sanitize(con)
        con.row_factory = sqlite3.Row
        tables = []
        for (t,) in con.execute("select name from sqlite_master where type='table' order by name").fetchall():
            cols = [dict(name=r[1], type=r[2] or "", pk=bool(r[5])) for r in con.execute(f'pragma table_info("{t}")')]
            count = con.execute(f'select count(*) from "{t}"').fetchone()[0]
            rows = [dict(r) for r in con.execute(f'select * from "{t}" limit {MAX_ROWS}')]
            for r in rows:
                for k, v in r.items():
                    if isinstance(v, bytes):
                        r[k] = f"<{len(v)} bytes>"
                    elif isinstance(v, str) and len(v) > 160:
                        r[k] = v[:157] + "..."
            tables.append(dict(name=t, columns=cols, count=count, rows=rows))
        con.close()
        summary["databases"].append(dict(file=name, source=str(src.relative_to(ROOT)).replace("\\", "/"), description=desc,
                                         size_kb=round(dst.stat().st_size / 1024, 1), tables=tables))
        print(name, [(t["name"], t["count"]) for t in tables])
    (OUT / "snapshot.json").write_text(json.dumps(summary, indent=1, default=str), encoding="utf8")


if __name__ == "__main__":
    main()
