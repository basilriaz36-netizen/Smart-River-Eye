"""Build downloadable HTML and ZIP review bundle for Claude from the Markdown report.

Outputs in F:\\smartRiverEye\\docs\\deliverables\\:
  - Smart_River_Eye_Progress_Report_For_Claude_Review.md   (primary Markdown report)
  - Smart_River_Eye_Progress_Report_For_Claude_Review.html (standalone styled HTML, print-to-PDF ready)
  - Smart_River_Eye_Claude_Review_Bundle.zip               (report + core contract & source files)
"""

from __future__ import annotations

import html
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DELIV = ROOT / "docs" / "deliverables"
MD_PATH = DELIV / "Smart_River_Eye_Progress_Report_For_Claude_Review.md"
HTML_PATH = DELIV / "Smart_River_Eye_Progress_Report_For_Claude_Review.html"
ZIP_PATH = DELIV / "Smart_River_Eye_Claude_Review_Bundle.zip"

BUNDLE_FILES = [
    "docs/deliverables/Smart_River_Eye_Progress_Report_For_Claude_Review.md",
    "docs/00_Plan_and_Integration_Contract.md",
    "docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md",
    "PROGRESS_SAVE.md",
    "backend/config.py",
    "backend/models/tables.py",
    "backend/services/export_adapter.py",
    "backend/services/risk.py",
    "backend/services/seeding.py",
    "backend/services/alert_dispatch.py",
    "backend/services/evidence.py",
    "backend/routers/api_v1.py",
    "frontend/lib/risk.ts",
    "frontend/lib/phone.ts",
    "frontend/lib/evidence.ts",
    "frontend/lib/sre-api.ts",
    "scripts/make_mock_export.py",
    "scripts/seed_db.py",
    "scripts/verify_integration.py",
    "tests/risk_golden.json",
]


def md_to_html(md_text: str) -> str:
    lines = md_text.splitlines()
    out: list[str] = [
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'/>",
        "<meta name='viewport' content='width=device-width, initial-scale=1'/>",
        "<title>Smart River Eye — Technical Progress Report (For Claude Review)</title>",
        "<style>",
        "body{font-family:Inter,'Segoe UI',system-ui,sans-serif;max-width:960px;margin:36px auto;"
        "padding:0 24px;background:#05080D;color:#E6EDF5;line-height:1.6}",
        "h1,h2,h3{color:#fff;letter-spacing:-0.01em}",
        "h1{font-size:1.85rem;border-bottom:1px solid rgba(34,211,238,0.35);padding-bottom:12px}",
        "h2{font-size:1.3rem;margin-top:2em;color:#22D3EE}",
        "h3{font-size:1.08rem;margin-top:1.4em;color:#E6EDF5}",
        "p,li{color:#CBD5E1;font-size:0.95rem}",
        "strong{color:#F8FAFC}",
        "code{background:#0B121B;border:1px solid rgba(255,255,255,0.1);padding:1px 6px;"
        "border-radius:4px;font-family:Consolas,monospace;font-size:0.88em;color:#22D3EE}",
        "pre{background:#0B121B;border:1px solid rgba(255,255,255,0.1);padding:14px 16px;"
        "border-radius:10px;overflow-x:auto;font-size:0.85rem;line-height:1.45;color:#E6EDF5}",
        "pre code{border:none;padding:0;background:transparent;color:inherit}",
        "table{border-collapse:collapse;width:100%;margin:14px 0 22px;font-size:0.88rem}",
        "th,td{border:1px solid rgba(255,255,255,0.12);padding:9px 11px;text-align:left;vertical-align:top}",
        "th{background:#0B121B;color:#22D3EE;font-weight:600}",
        "tr:nth-child(even) td{background:rgba(11,18,27,0.55)}",
        "hr{border:none;border-top:1px solid rgba(255,255,255,0.1);margin:28px 0}",
        "@media print{body{background:#fff;color:#111;max-width:none;margin:12px}"
        "h1,h2,h3,strong{color:#000}p,li,td{color:#222}"
        "code,pre,th{background:#f3f4f6;color:#111;border-color:#ccc}}",
        "</style></head><body>",
    ]

    in_code = in_ul = in_ol = in_table = False

    def close_blocks() -> None:
        nonlocal in_ul, in_ol, in_table
        if in_ul:
            out.append("</ul>")
            in_ul = False
        if in_ol:
            out.append("</ol>")
            in_ol = False
        if in_table:
            out.append("</tbody></table>")
            in_table = False

    def fmt_inline(s: str) -> str:
        s = html.escape(s)
        s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
        s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
        s = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", s)
        return s

    for raw in lines:
        if raw.strip().startswith("```"):
            close_blocks()
            if not in_code:
                out.append("<pre><code>")
                in_code = True
            else:
                out.append("</code></pre>")
                in_code = False
            continue
        if in_code:
            out.append(html.escape(raw))
            continue

        stripped = raw.strip()
        if not stripped:
            close_blocks()
            continue
        if stripped == "---":
            close_blocks()
            out.append("<hr/>")
            continue
        if raw.startswith("# "):
            close_blocks()
            out.append(f"<h1>{fmt_inline(raw[2:].strip())}</h1>")
        elif raw.startswith("## "):
            close_blocks()
            out.append(f"<h2>{fmt_inline(raw[3:].strip())}</h2>")
        elif raw.startswith("### "):
            close_blocks()
            out.append(f"<h3>{fmt_inline(raw[4:].strip())}</h3>")
        elif stripped.startswith("|") and "|" in stripped[1:]:
            if in_ul or in_ol:
                close_blocks()
            cells = [c.strip() for c in stripped.strip("|").split("|")]
            if all(set(c) <= set("-: ") for c in cells):
                continue
            if not in_table:
                out.append("<table><thead><tr>" + "".join(f"<th>{fmt_inline(c)}</th>" for c in cells) + "</tr></thead><tbody>")
                in_table = True
            else:
                out.append("<tr>" + "".join(f"<td>{fmt_inline(c)}</td>" for c in cells) + "</tr>")
        elif re.match(r"^\d+\.\s+", stripped):
            if in_ul or in_table:
                close_blocks()
            if not in_ol:
                out.append("<ol>")
                in_ol = True
            item = re.sub(r"^\d+\.\s+", "", stripped)
            out.append(f"<li>{fmt_inline(item)}</li>")
        elif stripped.startswith("- "):
            if in_ol or in_table:
                close_blocks()
            if not in_ul:
                out.append("<ul>")
                in_ul = True
            out.append(f"<li>{fmt_inline(stripped[2:].strip())}</li>")
        else:
            close_blocks()
            out.append(f"<p>{fmt_inline(stripped)}</p>")

    close_blocks()
    if in_code:
        out.append("</code></pre>")
    out.append("</body></html>")
    return "\n".join(out)


def main() -> None:
    md_text = MD_PATH.read_text(encoding="utf-8")
    HTML_PATH.write_text(md_to_html(md_text), encoding="utf-8")

    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(HTML_PATH, arcname=HTML_PATH.name)
        for rel in BUNDLE_FILES:
            p = ROOT / rel
            if p.is_file():
                zf.write(p, arcname=rel)

    for p in (MD_PATH, HTML_PATH, ZIP_PATH):
        print(f"{p.name}: {p.stat().st_size:,} bytes -> {p}")


if __name__ == "__main__":
    main()
