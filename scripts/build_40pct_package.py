"""Build a downloadable ZIP of the 40% progress deliverable for the supervisor."""

from __future__ import annotations

import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "docs" / "deliverables"
OUT_DIR.mkdir(parents=True, exist_ok=True)
ZIP_PATH = OUT_DIR / "Smart_River_Eye_40_Percent_Progress_Package.zip"
REPORT = OUT_DIR / "Smart_River_Eye_40_Percent_Progress_Report.md"
HTML = OUT_DIR / "Smart_River_Eye_40_Percent_Progress_Report.html"
PDF = OUT_DIR / "Smart_River_Eye_40_Percent_Progress_Report.pdf"
COVER = OUT_DIR / "README_DOWNLOAD.txt"


def write_html_from_markdown(md_text: str) -> str:
    """Minimal markdown-ish to HTML for the Progress Report (headings, tables, lists)."""
    import html as html_lib
    import re

    lines = md_text.splitlines()
    out: list[str] = [
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'/>",
        "<title>Smart River Eye — 40% Progress Report</title>",
        "<style>",
        "body{font-family:Georgia,'Times New Roman',serif;max-width:820px;margin:40px auto;",
        "padding:0 24px;color:#122;line-height:1.45}",
        "h1,h2,h3{font-family:'Segoe UI',system-ui,sans-serif;color:#0b3d4a}",
        "h1{font-size:1.8rem;border-bottom:2px solid #0b3d4a;padding-bottom:8px}",
        "h2{font-size:1.25rem;margin-top:1.6em}",
        "table{border-collapse:collapse;width:100%;margin:12px 0 20px;font-size:0.95rem}",
        "th,td{border:1px solid #9ab;padding:8px 10px;text-align:left;vertical-align:top}",
        "th{background:#e7f2f5}",
        "code{background:#eef4f6;padding:1px 5px;border-radius:3px}",
        ".meta{color:#456}",
        "@media print{body{margin:16px}}",
        "</style></head><body>",
    ]

    i = 0
    in_ul = in_ol = in_table = False

    def close_lists() -> None:
        nonlocal in_ul, in_ol
        if in_ul:
            out.append("</ul>")
            in_ul = False
        if in_ol:
            out.append("</ol>")
            in_ol = False

    def close_table() -> None:
        nonlocal in_table
        if in_table:
            out.append("</table>")
            in_table = False

    def inline(text: str) -> str:
        text = html_lib.escape(text)
        text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
        text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
        return text

    while i < len(lines):
        line = lines[i]
        if line.strip() == "---":
            close_lists()
            close_table()
            i += 1
            continue
        if line.startswith("# "):
            close_lists()
            close_table()
            out.append(f"<h1>{inline(line[2:].strip())}</h1>")
        elif line.startswith("## "):
            close_lists()
            close_table()
            out.append(f"<h2>{inline(line[3:].strip())}</h2>")
        elif line.startswith("### "):
            close_lists()
            close_table()
            out.append(f"<h3>{inline(line[4:].strip())}</h3>")
        elif line.startswith("|") and "|" in line[1:]:
            close_lists()
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if all(set(c) <= set("-: ") for c in cells):
                i += 1
                continue
            if not in_table:
                out.append("<table>")
                in_table = True
                out.append("<tr>" + "".join(f"<th>{inline(c)}</th>" for c in cells) + "</tr>")
            else:
                out.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in cells) + "</tr>")
        elif line.startswith("- "):
            close_table()
            if in_ol:
                out.append("</ol>")
                in_ol = False
            if not in_ul:
                out.append("<ul>")
                in_ul = True
            out.append(f"<li>{inline(line[2:].strip())}</li>")
        elif re.match(r"^\d+\.\s", line):
            close_table()
            if in_ul:
                out.append("</ul>")
                in_ul = False
            if not in_ol:
                out.append("<ol>")
                in_ol = True
            out.append(f"<li>{inline(re.sub(r'^\\d+\\.\\s', '', line).strip())}</li>")
        elif line.strip() == "":
            close_lists()
            close_table()
        else:
            close_lists()
            close_table()
            cls = " class='meta'" if line.startswith("**Document") or line.startswith("**Project") else ""
            out.append(f"<p{cls}>{inline(line.strip())}</p>")
        i += 1

    close_lists()
    close_table()
    out.append("<p class='meta'>Generated for supervisor submission — open HTML and print to PDF if needed.</p>")
    out.append("</body></html>")
    return "\n".join(out)


def write_pdf(md_text: str) -> None:
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    except ImportError:
        print("reportlab missing; skip PDF (HTML still in ZIP)")
        return

    doc = SimpleDocTemplate(
        str(PDF),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="Body", parent=styles["Normal"], fontSize=10, leading=14))
    styles.add(
        ParagraphStyle(
            name="H",
            parent=styles["Heading1"],
            fontSize=16,
            spaceAfter=8,
            textColor=colors.HexColor("#0b3d4a"),
        )
    )
    styles.add(
        ParagraphStyle(
            name="H2",
            parent=styles["Heading2"],
            fontSize=12,
            spaceBefore=10,
            spaceAfter=6,
            textColor=colors.HexColor("#0b3d4a"),
        )
    )
    styles.add(
        ParagraphStyle(
            name="H3",
            parent=styles["Heading3"],
            fontSize=11,
            spaceBefore=8,
            spaceAfter=4,
            textColor=colors.HexColor("#0b3d4a"),
        )
    )

    story = []
    for raw in md_text.splitlines():
        line = raw.rstrip()
        if not line or line.strip() == "---":
            continue
        if line.startswith("# "):
            story.append(Paragraph(line[2:].replace("**", ""), styles["H"]))
        elif line.startswith("## "):
            story.append(Paragraph(line[3:].replace("**", ""), styles["H2"]))
        elif line.startswith("### "):
            story.append(Paragraph(line[4:].replace("**", ""), styles["H3"]))
        elif line.startswith("|"):
            # Collect contiguous table
            rows = []
            # rewind handled by consuming in loop — simpler: skip complex tables as paragraphs
            cells = [c.strip().replace("**", "") for c in line.strip().strip("|").split("|")]
            if all(set(c) <= set("-: ") for c in cells):
                continue
            story.append(Paragraph(" | ".join(cells), styles["Body"]))
        elif line.startswith("- ") or line[:3].rstrip(".").isdigit():
            text = line.lstrip("- ").lstrip("0123456789.").strip()
            story.append(Paragraph(f"• {text.replace('**', '')}", styles["Body"]))
        else:
            story.append(Paragraph(line.replace("**", ""), styles["Body"]))
            story.append(Spacer(1, 4))

    # Cleaner PDF: structured sections instead of line dump
    story = []
    story.append(Paragraph("Smart River Eye — 40% Progress Report", styles["H"]))
    story.append(
        Paragraph(
            "Mid-project progress deliverable (≈40% completion). Flood early warning from satellite radar. "
            "Two-member capstone. Date: 27 September 2026.",
            styles["Body"],
        )
    )
    story.append(Spacer(1, 8))
    story.append(Paragraph("1. Executive summary", styles["H2"]))
    story.append(
        Paragraph(
            "At the 40% milestone the team has locked the problem statement, architecture, data plan, "
            "and division of labor, with a working repository skeleton and the dataset-audit research gate defined. "
            "End-to-end polish, competitive training scores, and cloud deploy remain for later work. "
            "This package does not claim a finished production system.",
            styles["Body"],
        )
    )
    story.append(Paragraph("2. Objectives (from proposal)", styles["H2"]))
    data = [
        ["Objective", "40% status"],
        ["Segment flood from Sentinel-1 VV/VH", "Architecture + data contract; training scaffold"],
        ["Forecast extent % with confidence", "LSTM design; branch gated on temporal audit"],
        ["Source-agnostic ingestion", "API contract POST /ingest/scene"],
        ["Dashboard, alerts, bilingual chat", "Routes planned; continue in later sprint"],
        ["Complement FFC/FFD/NDMA", "Stated in scope"],
    ]
    table = Table(data, colWidths=[75 * mm, 95 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e7f2f5")),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#6a8a94")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(table)
    story.append(Paragraph("3. Work completed (≈40%)", styles["H2"]))
    story.append(
        Paragraph(
            "<b>Docs:</b> scope/division of labor, architecture, API naming (flood_extent_percentage), "
            "simulation strategy, data-contract process.",
            styles["Body"],
        )
    )
    story.append(
        Paragraph(
            "<b>Scaffold:</b> ml/, backend/, frontend/, simulator/, docs/, supabase/; CI stub; FastAPI + Next.js shells.",
            styles["Body"],
        )
    )
    story.append(
        Paragraph(
            "<b>Research gate:</b> ETCI tiles of DOI 10.34911/rdnt.ebk43x; event-level split rule; "
            "DEMO_HOLDOUT sealed for panel replay.",
            styles["Body"],
        )
    )
    story.append(Paragraph("4. X-factor (novelty at 40%)", styles["H2"]))
    story.append(
        Paragraph(
            "1) SAR-first sensing (works in cloud/dark). 2) Source-agnostic backend (replay/upload/future camera). "
            "3) Extent %, not stage meters. 4) Probabilistic alerts using forecast upper bound. "
            "5) Hardware-free supervisor demo path.",
            styles["Body"],
        )
    )
    story.append(Paragraph("5. System optimization plan (remaining)", styles["H2"]))
    story.append(
        Paragraph(
            "ONNX loaded once at startup; Open-Meteo short TTL cache; imbalance-aware Dice/BCE; "
            "offline buffer + scenario injector; GET /health for monitors.",
            styles["Body"],
        )
    )
    story.append(Paragraph("6. Remaining work", styles["H2"]))
    story.append(
        Paragraph(
            "Prefer clean full-dataset extract; longer/GPU train for competitive IoU; cloud accounts "
            "(Supabase, Render/Railway, Vercel, local Pakistani SMS gateway); supervisor walkthrough.",
            styles["Body"],
        )
    )
    story.append(Paragraph("7. Supervisor checkpoint ask", styles["H2"]))
    story.append(
        Paragraph(
            "Confirm: (1) SAR + extent-% framing, (2) hardware-free simulation strategy, "
            "(3) local demo sufficient for next review.",
            styles["Body"],
        )
    )
    doc.build(story)
    print(f"PDF {PDF} {PDF.stat().st_size}")


def main() -> None:
    md_text = REPORT.read_text(encoding="utf-8")
    HTML.write_text(write_html_from_markdown(md_text), encoding="utf-8")
    write_pdf(md_text)

    COVER.write_text(
        f"""Smart River Eye — 40% Progress Package
Generated: {date.today().isoformat()}

Contents
--------
1. Smart_River_Eye_40_Percent_Progress_Report.md   — canonical markdown report
2. Smart_River_Eye_40_Percent_Progress_Report.html — open in browser; File → Print → Save as PDF
3. Smart_River_Eye_40_Percent_Progress_Report.pdf  — print-ready PDF
4. supporting/ — scope, architecture, simulation strategy, x-factor, live PROGRESS checkpoint

How to submit
-------------
- Email or LMS: attach this ZIP, or attach the PDF alone.
- Print: open the PDF, or open the HTML and print (Ctrl+P).

This package freezes the *40% milestone narrative* for academic progress review.
The live repository may already be further along toward the supervisor demo.
See supporting/PROGRESS.md for the current engineering checkpoint.
""",
        encoding="utf-8",
    )

    extras = [
        ROOT / "docs" / "scope-and-division-of-labor.md",
        ROOT / "docs" / "simulation-strategy.md",
        ROOT / "docs" / "architecture.md",
        ROOT / "docs" / "gap-and-xfactor.md",
        ROOT / "docs" / "PROGRESS.md",
    ]

    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.write(COVER, arcname="README_DOWNLOAD.txt")
        archive.write(REPORT, arcname=REPORT.name)
        archive.write(HTML, arcname=HTML.name)
        if PDF.exists():
            archive.write(PDF, arcname=PDF.name)
        for path in extras:
            if path.exists():
                archive.write(path, arcname=f"supporting/{path.name}")

    print(f"DOWNLOADABLE: {ZIP_PATH}")
    print(f"size_bytes={ZIP_PATH.stat().st_size}")


if __name__ == "__main__":
    main()
