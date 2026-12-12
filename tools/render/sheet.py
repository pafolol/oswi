"""One-page presentation sheet. Input job.json: name, category, status badges, dimensions, materials, hero image."""

import json
import sys
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

INK, MUTED, LINE = HexColor("#1b1a2e"), HexColor("#6b6a80"), HexColor("#dcdbe6")
BADGE = {"ok": HexColor("#1f8a4c"), "warn": HexColor("#b5701a"), "todo": HexColor("#4b47e5")}


def fit(text, font, size, width, pdf):
    while pdf.stringWidth(text, font, size) > width and len(text) > 4:
        text = text[:-2].rstrip() + "…"
    return text


def main(job_path):
    base = Path(job_path).parent
    job = json.loads(Path(job_path).read_text())
    width, height = landscape(A4)
    pdf = canvas.Canvas(str(base / job["out"]), pagesize=(width, height))
    pdf.setTitle(job["name"])
    margin = 34
    pdf.setFillColor(INK)
    pdf.setFont("Helvetica-Bold", 26)
    pdf.drawString(margin, height - margin - 20, fit(job["name"], "Helvetica-Bold", 26, width - 2 * margin, pdf))
    pdf.setFont("Helvetica", 11)
    pdf.setFillColor(MUTED)
    pdf.drawString(margin, height - margin - 40, fit(job["category"], "Helvetica", 11, width - 2 * margin, pdf))

    # Hero
    top = height - margin - 58
    box_w, box_h = width * 0.60, height - margin - 58 - margin - 30
    pdf.setStrokeColor(LINE)
    pdf.roundRect(margin, top - box_h, box_w, box_h, 8, stroke=1, fill=0)
    image = ImageReader(str(base / job["hero"]))
    iw, ih = image.getSize()
    scale = min((box_w - 8) / iw, (box_h - 8) / ih)
    pdf.drawImage(image, margin + (box_w - iw * scale) / 2, top - box_h + (box_h - ih * scale) / 2, iw * scale, ih * scale)

    x = margin + box_w + 22
    column = width - margin - x
    y = top - 4

    def heading(text):
        nonlocal y
        pdf.setFillColor(MUTED)
        pdf.setFont("Helvetica-Bold", 8.5)
        pdf.drawString(x, y, text.upper())
        y -= 15

    def row(left, right):
        nonlocal y
        pdf.setFont("Helvetica", 10.5)
        right = fit(right, "Helvetica", 10.5, column * 0.6, pdf)
        room = column - pdf.stringWidth(right, "Helvetica", 10.5) - 10
        pdf.setFillColor(INK)
        pdf.drawString(x, y, fit(left, "Helvetica", 10.5, room, pdf))
        pdf.setFillColor(MUTED)
        pdf.drawRightString(x + column, y, right)
        y -= 15

    heading("Estado")
    for badge in job["badges"]:
        pdf.setFillColor(BADGE[badge["tone"]])
        label = badge["label"]
        pdf.setFont("Helvetica-Bold", 9.5)
        w = pdf.stringWidth(label, "Helvetica-Bold", 9.5) + 14
        pdf.roundRect(x, y - 4, w, 16, 8, stroke=0, fill=1)
        pdf.setFillColor(HexColor("#ffffff"))
        pdf.drawString(x + 7, y, label)
        pdf.setFillColor(MUTED)
        pdf.setFont("Helvetica", 8.5)
        pdf.drawString(x + 2, y - 14, fit(badge["note"], "Helvetica", 8.5, column - 2, pdf))
        y -= 34
    y -= 8
    heading("Medidas")
    for left, right in job["dimensions"]:
        row(left, right)
    y -= 8
    heading("Materiales y piezas")
    for left, right in job["materials"][:12]:
        row(left, right)
    if len(job["materials"]) > 12:
        row(f"y {len(job['materials']) - 12} más", "")
    pdf.setFillColor(MUTED)
    pdf.setFont("Helvetica", 8)
    pdf.drawString(margin, margin - 4, fit(job["footer"], "Helvetica", 8, width - 2 * margin, pdf))
    pdf.showPage()
    pdf.save()
    print("OK")


main(sys.argv[1])
