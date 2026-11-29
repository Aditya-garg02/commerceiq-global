"""Render the same scoped report as PDF, Excel, CSV, or a chart image."""

import csv
import re
from datetime import date
from decimal import Decimal
from html import escape
from io import BytesIO, StringIO
from pathlib import Path

from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from PIL import Image as PillowImage
from PIL import ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (
    Image,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

MIME = {
    "pdf": "application/pdf",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv; charset=utf-8",
    "png": "image/png",
}
INK = "#211A30"
MUTED = "#5F586E"
VIOLET = "#6A39C8"
LINE = "#E5E0EE"
PAPER = "#FFFFFF"
ESTIMATE = "#147B80"


def provenance(scope):
    return {
        "synthetic": "SYNTHETIC DATA",
        "real": "REAL DATA",
        "unverified": "UNVERIFIED DATA",
        "official": "OFFICIAL STATISTICS",
    }[scope["provenance"]]


def date_range(scope):
    period = scope["period"]
    return f"{period['start']} to {period['end']}"


def source_context(report):
    scope = report.scope
    tags = ", ".join(f"{name}: {value}" for name, value in scope["filters"].items()) or "All values"
    return [
        ("Dataset", scope["name"]),
        ("Source", scope["source"]),
        ("Provenance", provenance(scope)),
        ("Currency", scope["currency"]),
        ("Date range", date_range(scope)),
        ("Filters", tags),
    ]


def filename(report, extension):
    slug = re.sub(r"[^a-z0-9]+", "-", report.title.lower()).strip("-")[:55] or "report"
    return f"commerceiq-{report.scope['provenance']}-{slug}.{extension}"


def spreadsheet_cell(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + value
    return value


def csv_report(report):
    stream = StringIO(newline="")
    writer = csv.writer(stream)
    keys = ["Dataset", "Provenance", "Currency", "Date start", "Date end"]
    period = report.scope["period"]
    meta = [
        report.scope["name"],
        provenance(report.scope),
        report.scope["currency"],
        period["start"],
        period["end"],
    ]
    writer.writerow(keys + report.headings)
    if report.rows:
        for row in report.rows:
            writer.writerow([spreadsheet_cell(cell) for cell in meta + row])
    else:
        writer.writerow([spreadsheet_cell(cell) for cell in meta])
    return stream.getvalue().encode("utf-8-sig")


def xlsx_report(report):
    workbook = Workbook()
    cover = workbook.active
    cover.title = "Overview"
    cover.sheet_view.showGridLines = False
    cover.append([spreadsheet_cell(report.title)])
    cover.merge_cells("A1:D1")
    cover["A1"].font = Font(name="Calibri", color="FFFFFF", bold=True, size=18)
    cover["A1"].fill = PatternFill("solid", fgColor=VIOLET[1:])
    cover.row_dimensions[1].height = 36
    for key, value in source_context(report):
        cover.append([key, spreadsheet_cell(value)])
    for label, items in (
        ("Findings", report.findings),
        ("Recommended actions", report.actions),
        ("Limitations", report.limitations),
    ):
        if items:
            cover.append([])
            cover.append([label])
            cover.cell(cover.max_row, 1).font = Font(bold=True, color=VIOLET[1:])
            for item in items:
                cover.append(["", spreadsheet_cell(item)])
                cover.cell(cover.max_row, 2).alignment = Alignment(
                    wrap_text=True, vertical="center"
                )
                cover.row_dimensions[cover.max_row].height = 31
    cover.column_dimensions["A"].width = 24
    cover.column_dimensions["B"].width = 88
    for row in range(2, 8):
        cover.cell(row, 1).font = Font(bold=True, color=MUTED[1:])
    details = workbook.create_sheet("Detail")
    details.sheet_view.showGridLines = False
    details.append(report.headings)
    for row in report.rows:
        details.append([spreadsheet_cell(value) for value in row])
    for cell in details[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=INK[1:])
        cell.alignment = Alignment(wrap_text=True, vertical="center")
    details.row_dimensions[1].height = 30
    details.freeze_panes = "A2"
    details.auto_filter.ref = details.dimensions
    for index, heading in enumerate(report.headings, 1):
        values = [len(str(row[index - 1] or "")) for row in report.rows[:100]]
        details.column_dimensions[get_column_letter(index)].width = min(
            58, max(15, len(heading) + 3, *values)
        )
    for row in details.iter_rows(min_row=2):
        for cell in row:
            if cell.row % 2 == 0:
                cell.fill = PatternFill("solid", fgColor="F6F3FB")
            if type(cell.value) is float:
                cell.number_format = "#,##0.00"

    if report.chart:
        chart_data = workbook.create_sheet("Chart data")
        chart_data.append(["Period or group", "Observed or simulated value", "Forecast estimate"])
        for point in report.chart["points"]:
            value = float(point["value"])
            chart_data.append(
                [
                    spreadsheet_cell(point["label"]),
                    None if point.get("estimate") else value,
                    value if point.get("estimate") else None,
                ]
            )
        chart_data.freeze_panes = "A2"
        chart_data.column_dimensions["A"].width = 32
        chart_data.column_dimensions["B"].width = 28
        chart = LineChart() if report.chart["type"] == "line" else BarChart()
        chart.title = report.chart["label"]
        chart.width, chart.height = 26, 10
        last = chart_data.max_row
        count = 3 if any(point.get("estimate") for point in report.chart["points"]) else 2
        chart.add_data(
            Reference(chart_data, min_col=2, max_col=count, min_row=1, max_row=last),
            titles_from_data=True,
        )
        chart.set_categories(Reference(chart_data, min_col=1, min_row=2, max_row=last))
        cover.add_chart(chart, f"A{cover.max_row + 3}")
    stream = BytesIO()
    workbook.save(stream)
    return stream.getvalue()


def font(size, bold=False):
    candidates = [
        Path("C:/Windows/Fonts/" + ("arialbd.ttf" if bold else "arial.ttf")),
        Path(
            "/usr/share/fonts/truetype/dejavu/"
            + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")
        ),
    ]
    for path in candidates:
        if path.is_file():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default(size=size)


def chart_image(report):
    if not report.chart:
        raise HTTPException(422, "Choose a chart and a selection with measurable values.")
    chart = report.chart
    img = PillowImage.new("RGB", (1300, 490), PAPER)
    draw = ImageDraw.Draw(img)
    draw.text((32, 24), report.title[:72], fill=INK, font=font(31, True))
    draw.text(
        (34, 68),
        f"{provenance(report.scope)}  |  {report.scope['name']}  |  {date_range(report.scope)}",
        fill=MUTED,
        font=font(17),
    )
    draw.text((34, 410), chart["label"], fill=INK, font=font(18, True))
    draw.text((34, 446), "CommerceIQ", fill=VIOLET, font=font(15, True))
    points = chart["points"]
    values = [float(point["value"] or 0) for point in points]
    upper = max(max(values), 1)
    bottom, left, right, top = 352, 98, 1260, 112
    for index in range(5):
        y = bottom - (bottom - top) * index / 4
        draw.line((left, y, right, y), fill=LINE, width=2)
        draw.text(
            (left - 9, y), f"{upper * index / 4:,.0f}", anchor="rm", fill=MUTED, font=font(14)
        )
    step = (right - left) / len(points)
    positions = [
        (left + step * (index + 0.5), bottom - value * (bottom - top) / upper)
        for index, value in enumerate(values)
    ]
    label_font = font(14)
    chosen = (
        {round(i * (len(points) - 1) / 4) for i in range(5)}
        if len(points) > 5
        else set(range(len(points)))
    )
    for index, (point, (x, y)) in enumerate(zip(points, positions, strict=True)):
        color = ESTIMATE if point.get("estimate") else VIOLET
        if chart["type"] == "bar":
            width = max(2, min(90, step * 0.64))
            draw.rectangle((x - width / 2, y, x + width / 2, bottom), fill=color)
        else:
            if index:
                draw.line((positions[index - 1], (x, y)), fill=color, width=4)
            if len(points) < 32:
                draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=color)
        if index in chosen:
            label = str(point["label"])
            shortened = label if len(label) <= 24 else label[:21] + "…"
            draw.text((x, bottom + 12), shortened, anchor="mt", fill=MUTED, font=label_font)
    if any(point.get("estimate") for point in points):
        draw.text(
            (1258, 443),
            "Teal marks forecast estimates",
            anchor="ra",
            fill=ESTIMATE,
            font=font(16, True),
        )
    stream = BytesIO()
    img.save(stream, format="PNG", optimize=True)
    return stream.getvalue()


def pdf_report(report):
    stream = BytesIO()
    doc = SimpleDocTemplate(
        stream,
        pagesize=landscape(A4),
        leftMargin=38,
        rightMargin=38,
        topMargin=28,
        bottomMargin=38,
        title=report.title,
        author="CommerceIQ",
    )
    title = ParagraphStyle(
        "Title",
        fontName="Helvetica-Bold",
        fontSize=27,
        leading=32,
        textColor=colors.HexColor(INK),
        spaceAfter=8,
    )
    lead = ParagraphStyle(
        "Lead",
        fontName="Helvetica-Bold",
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor(VIOLET),
        spaceAfter=6,
    )
    body = ParagraphStyle(
        "Body",
        fontName="Helvetica",
        fontSize=9,
        leading=14,
        textColor=colors.HexColor(MUTED),
        spaceAfter=5,
    )
    sec = ParagraphStyle(
        "Section",
        fontName="Helvetica-Bold",
        fontSize=13,
        leading=17,
        textColor=colors.HexColor(INK),
        spaceBefore=10,
        spaceAfter=6,
    )
    header = ParagraphStyle(
        "Header",
        fontName="Helvetica-Bold",
        fontSize=8,
        leading=10,
        alignment=TA_LEFT,
        textColor=colors.white,
    )
    cell = ParagraphStyle(
        "Cell",
        fontName="Helvetica",
        fontSize=8,
        leading=11,
        textColor=colors.HexColor(INK),
        wordWrap="CJK",
    )
    story = [
        Paragraph("COMMERCEIQ / " + provenance(report.scope), lead),
        Paragraph(escape(report.title), title),
    ]
    for key, value in source_context(report):
        story.append(Paragraph(f"<b>{escape(key)}</b> &nbsp; {escape(str(value))}", body))
    if report.chart:
        story.append(Spacer(1, 8))
        image = Image(BytesIO(chart_image(report)), width=doc.width, height=doc.width * 490 / 1300)
        story.append(image)
    for heading, notes in (
        ("Findings", report.findings),
        ("Recommended actions", report.actions),
        ("Limitations", report.limitations),
    ):
        if notes:
            story.append(
                KeepTogether(
                    [Paragraph(heading, sec), *(Paragraph(escape(note), body) for note in notes)]
                )
            )
    story.append(Paragraph("Report detail", sec))

    def printable(value):
        if value is None:
            return "—"
        if isinstance(value, (Decimal, float)):
            return f"{value:,.2f}"
        if isinstance(value, int):
            return f"{value:,}"
        return str(value)

    values = [[Paragraph(escape(name), header) for name in report.headings]] + [
        [Paragraph(escape(printable(value)), cell) for value in row] for row in report.rows
    ]
    table = Table(
        values,
        repeatRows=1,
        hAlign="LEFT",
        colWidths=[doc.width / len(report.headings)] * len(report.headings),
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(INK)),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F6F3FB")]),
                ("LINEBELOW", (0, 0), (-1, 0), 1.2, colors.HexColor(VIOLET)),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(table)

    def footer(canvas, _document):
        canvas.setStrokeColor(colors.HexColor(LINE))
        canvas.line(38, 31, doc.pagesize[0] - 38, 31)
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor(MUTED))
        canvas.drawString(38, 18, f"CommerceIQ · {provenance(report.scope)}")
        canvas.drawRightString(doc.pagesize[0] - 38, 18, f"Page {canvas.getPageNumber()}")

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return stream.getvalue()


EXPORTERS = {"pdf": pdf_report, "xlsx": xlsx_report, "csv": csv_report, "png": chart_image}
