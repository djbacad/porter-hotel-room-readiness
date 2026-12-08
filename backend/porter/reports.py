from io import BytesIO
from xml.sax.saxutils import escape

from PIL import Image as PillowImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer

from .evidence import photo_bytes
from .shift import STAFF, TEAMS


def render_report(board, reference, title, sections, store, desk):
    out = BytesIO()
    doc = SimpleDocTemplate(out, pagesize=A4, topMargin=44, bottomMargin=44,
                            leftMargin=50, rightMargin=50, title=f"Porter | {reference}")
    styles = {
        "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=23, leading=29, spaceAfter=12),
        "heading": ParagraphStyle("heading", fontName="Helvetica-Bold", fontSize=11, leading=15,
                                  textColor=colors.HexColor("#504467"), spaceBefore=8, spaceAfter=5),
        "text": ParagraphStyle("text", fontName="Helvetica", fontSize=11, leading=16, spaceAfter=6),
    }
    def line(value, style):
        return Paragraph(escape(str(value)).replace("\n", "<br/>"), styles[style])
    story = [line(f"PORTER / {board['hotel'].upper()}", "heading"), line(title, "title")]
    for kind, value in sections:
        if kind != "photo":
            story.append(line(value, kind))
            continue
        data, _ = photo_bytes(store, desk, value["ref"])
        with PillowImage.open(BytesIO(data)) as original:
            original.thumbnail((1200, 900))
            buf = BytesIO()
            original.convert("RGB").save(buf, "JPEG", quality=83)
            width, height = original.size
        scale = min(455 / width, 213 / height, 1)
        buf.seek(0)
        story.append(KeepTogether([line(value["caption"], "heading"),
                                   Image(buf, width=width * scale, height=height * scale, hAlign="LEFT"), Spacer(1, 8)]))
    doc.build(story)
    return out.getvalue()


def ticket_pdf(board, ticket, store, desk):
    sections = [
        ("text", f"{ticket['id']} | {board['day']} | {ticket['stage'].replace('_', ' ').title()}"),
        ("text", f"Assigned to {TEAMS[ticket['team']]} | Reported by {STAFF[ticket['reportedBy']]}"),
        ("text", ticket["note"] or "No additional notes."),
    ]
    for photo in ticket["photos"]:
        label = "Original evidence" if photo["kind"] == "before" else "Verification evidence"
        sections.append(("photo", {**photo, "caption": f"{label} | {photo['caption']}"}))
    if ticket["updates"]:
        sections.append(("heading", "Work history"))
        for item in ticket["updates"]:
            sections.append(("text", f"{item['at'][:16].replace('T', ' ')} UTC | {item['actor']} | "
                                     f"{item['action'].title()}  {item['note']}"))
    return render_report(board, ticket["id"], f"Room {ticket['room']} | {ticket['title']}", sections, store, desk)


def turnover_pdf(board, room, store, desk):
    stage = "Released" if room["released"] else "Submitted" if room["turnoverSubmitted"] else "Outstanding"
    sections = [("text", f"{board['day']} | Arrival {room['arrival']} | {stage}"),
                ("text", f"Housekeeping | {STAFF['housekeeping']}")]
    if room.get("reworkNote"):
        sections.append(("text", "Rework instructions: " + room["reworkNote"]))
    for index, check in enumerate(room["checks"], start=1):
        status = "Complete" if check["done"] else "Outstanding"
        sections.append(("heading", f"{index}. {check['label']} | {status}"))
        if check.get("note"):
            sections.append(("text", check["note"]))
        sections.extend(("photo", photo) for photo in check.get("photos", []))
    return render_report(board, room["number"], f"Room {room['number']} | {room['turnoverName']}", sections, store, desk)
