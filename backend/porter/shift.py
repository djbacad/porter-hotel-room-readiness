from datetime import datetime, timedelta, timezone
from uuid import uuid4

TEAMS = {"desk": "Front desk", "housekeeping": "Housekeeping", "maintenance": "Maintenance"}
STAFF = {"desk": "Alex Morgan", "housekeeping": "Maya Chen", "maintenance": "Leo Silva"}
CHECKLIST = {
    "linen": "Change bed linen and towels",
    "bathroom": "Clean bathroom and restock amenities",
    "walkthrough": "Complete the final room walkthrough",
}


class WorkflowError(ValueError):
    def __init__(self, message: str, status: int = 409):
        super().__init__(message)
        self.status = status


def now() -> datetime:
    return datetime.now(timezone.utc)


def event(board, room, role, kind, message, *, at=None):
    board["activity"].insert(0, {
        "id": uuid4().hex, "room": room, "role": role, "kind": kind, "message": message,
        "actor": STAFF[role], "at": (at or now()).isoformat(),
    })


def seed_board():
    moment = now()
    # Number, room category, estimated arrival, completed turnover checks, desk release.
    arrivals = [
        ("204", "Garden King", "15:00", 3, False), ("101", "Classic Queen", "15:00", 3, True),
        ("102", "Courtyard King", "15:00", 2, False), ("203", "Terrace Suite", "15:00", 3, True),
        ("105", "Garden Twin", "15:00", 1, False), ("301", "Loft Suite", "15:00", 3, True),
        ("206", "Garden King", "15:15", 0, False), ("202", "Classic Queen", "15:30", 3, True),
        ("303", "Terrace Suite", "15:30", 3, False), ("104", "Courtyard King", "16:00", 3, True),
        ("201", "Garden Twin", "16:15", 1, False), ("302", "Loft Suite", "16:30", 3, True),
    ]
    rooms = [{
        "number": number, "category": category, "arrival": arrival, "released": released,
        "checks": [{"id": key, "label": label, "done": idx < complete}
                   for idx, (key, label) in enumerate(CHECKLIST.items())],
    } for number, category, arrival, complete, released in arrivals]
    board = {
        "shiftId": uuid4().hex, "revision": uuid4().hex, "day": moment.astimezone().date().isoformat(),
        "hotel": "Alder House Hotel", "rooms": rooms, "tickets": [], "activity": [], "nextTicket": 1043,
    }
    board["tickets"] = [
        {"id": "WO-1042", "room": "204", "title": "Replace torn curtain", "team": "maintenance",
         "priority": "high", "stage": "open", "note": "The window-side linen curtain has a torn edge. Replace the panel before the guest arrives.",
         "reportedBy": "housekeeping", "createdAt": (moment - timedelta(minutes=18)).isoformat(),
         "photos": [{"ref": "sample-before", "kind": "before", "caption": "Torn window curtain"}],
         "updates": []},
        {"id": "WO-1041", "room": "105", "title": "Replace bedside lamp bulb", "team": "maintenance",
         "priority": "normal", "stage": "in_progress", "note": "The reading lamp beside the left bed has gone dark.",
         "reportedBy": "housekeeping", "createdAt": (moment - timedelta(minutes=55)).isoformat(),
         "photos": [], "updates": []},
    ]
    for minutes, number, role, kind, message in [
        (55, "105", "housekeeping", "issue", "Reported bedside lamp issue"),
        (43, "105", "maintenance", "work", "Started the lamp repair"),
        (32, "102", "housekeeping", "cleaning", "Completed the bathroom check"),
        (25, "203", "desk", "ready", "Released room for check-in"),
        (18, "204", "housekeeping", "issue", "Reported a torn curtain"),
        (9, "101", "desk", "ready", "Released room for check-in"),
    ]:
        event(board, number, role, kind, message, at=moment - timedelta(minutes=minutes))
    return prepare_board(board)


def prepare_board(board):
    """Provide stable defaults for saved shifts created before the workspace split."""
    board.setdefault("shiftId", "legacy")
    if "templates" not in board:
        board["templates"] = [
            {"id": "arrival", "name": "Arrival turnover", "items": list(CHECKLIST.values())},
            {"id": "amenities", "name": "Guest amenities check",
             "items": ["Restock the welcome tray", "Check robes and slippers", "Inspect the guest directory"]},
        ]
    for room in board["rooms"]:
        room.setdefault("turnoverName", "Arrival turnover")
        # Older shifts treated a finished checklist as submitted. Keep their review status.
        room.setdefault("turnoverSubmitted", room["released"] or all(c["done"] for c in room["checks"]))
    return board


def find_room(board, number):
    for room in board["rooms"]:
        if room["number"] == number:
            return room
    raise WorkflowError("Room not found in this shift.", 404)


def find_ticket(board, ticket_id):
    for ticket in board["tickets"]:
        if ticket["id"] == ticket_id:
            return ticket
    raise WorkflowError("Work ticket not found.", 404)


def room_state(board, room):
    if any(t["room"] == room["number"] and t["stage"] != "closed" for t in board["tickets"]):
        return "hold"
    if room["released"]:
        return "ready"
    if room["turnoverSubmitted"]:
        return "review"
    return "progress"


def require_role(role, expected):
    if role != expected:
        raise WorkflowError(f"Switch to {TEAMS[expected]} to do that.", 403)


def set_check(board, number, check_id, done, role, note=None, make_photo=None):
    require_role(role, "housekeeping")
    room = find_room(board, number)
    if room["turnoverSubmitted"]:
        raise WorkflowError("The submitted checklist is read-only. Front desk can reopen it for corrections.")
    check = next((check for check in room["checks"] if check["id"] == check_id), None)
    if check is None:
        raise WorkflowError("Checklist item not found.", 404)
    if note is not None:
        check["note"] = note
    if make_photo:
        check.setdefault("photos", []).append(make_photo())
    if check["done"] != done:
        check["done"] = done
        verb = "Completed" if done else "Reopened"
        event(board, number, role, "cleaning", f"{verb} check · {check['label']}")
    elif make_photo or note is not None:
        event(board, number, role, "cleaning", f"Updated check · {check['label']}")


def submit_turnover(board, number, role):
    require_role(role, "housekeeping")
    room = find_room(board, number)
    if room["turnoverSubmitted"] or not all(c["done"] for c in room["checks"]):
        raise WorkflowError("Complete all outstanding items before submitting this checklist.")
    room["turnoverSubmitted"] = True
    room["turnoverSubmittedAt"] = now().isoformat()
    room.pop("reworkNote", None)
    event(board, number, role, "review", "Submitted turnover for front desk review")


def reopen_turnover(board, number, role, note):
    require_role(role, "desk")
    room = find_room(board, number)
    if not room["turnoverSubmitted"]:
        raise WorkflowError("Only a submitted turnover can be reopened.")
    room.update(turnoverSubmitted=False, released=False, reworkNote=note)
    room.pop("turnoverSubmittedAt", None)
    event(board, number, role, "issue", f"Reopened turnover · {note}")


def save_template(board, role, template_id, name, items):
    require_role(role, "desk")
    targets = board["templates"]
    if any(t["name"].casefold() == name.casefold() and t["id"] != template_id for t in targets):
        raise WorkflowError("A template already uses that name.")
    if template_id:
        template = find_template(board, template_id)
        template.update(name=name, items=items)
    else:
        targets.append({"id": uuid4().hex, "name": name, "items": items})


def find_template(board, template_id):
    for template in board["templates"]:
        if template["id"] == template_id:
            return template
    raise WorkflowError("Template not found.", 404)


def assign_template(board, number, role, template_id):
    require_role(role, "desk")
    template = find_template(board, template_id)
    room = find_room(board, number)
    if room["turnoverSubmitted"] or room.get("reworkNote") or any(
        c["done"] or c.get("note") or c.get("photos") for c in room["checks"]
    ):
        raise WorkflowError("Choose a room whose turnover has not started.")
    if room["turnoverName"] == template["name"] and [c["label"] for c in room["checks"]] == template["items"]:
        raise WorkflowError("This room already has this checklist.")
    room["turnoverName"] = template["name"]
    room["checks"] = [{"id": uuid4().hex, "label": item, "done": False} for item in template["items"]]
    event(board, number, role, "work", f"Assigned checklist · {template['name']}")


def release_room(board, number, role):
    require_role(role, "desk")
    room = find_room(board, number)
    if room_state(board, room) != "review":
        raise WorkflowError("Complete the turnover checklist and close all work tickets before release.")
    room["released"] = True
    event(board, number, role, "ready", "Released room for check-in")


def create_ticket(board, payload, role, photo):
    room = find_room(board, payload.room)
    ticket_id = f"WO-{board['nextTicket']}"
    board["nextTicket"] += 1
    ticket = {
        "id": ticket_id, "room": payload.room, "title": payload.title, "note": payload.note,
        "team": payload.team, "priority": payload.priority, "stage": "open", "reportedBy": role,
        "createdAt": now().isoformat(), "photos": [photo] if photo else [], "updates": [],
    }
    board["tickets"].insert(0, ticket)
    room["released"] = False
    event(board, payload.room, role, "issue", f"Opened ticket · {payload.title}")


def change_ticket(board, ticket_id, role, payload, make_photo):
    ticket = find_ticket(board, ticket_id)
    action, stage = payload.action, ticket["stage"]
    next_stage, valid_from, actor = {
        "start": ("in_progress", {"open"}, ticket["team"]),
        "submit": ("review", {"in_progress"}, ticket["team"]),
        "approve": ("closed", {"review"}, "desk"),
        "reopen": ("in_progress", {"review", "closed"}, "desk"),
    }[action]
    require_role(role, actor)
    if stage not in valid_from:
        raise WorkflowError("This ticket changed. Review its current stage and try again.")
    if action == "submit":
        if not payload.photo:
            raise WorkflowError("Attach a verification photo before submitting the work.", 422)
        ticket["photos"].append(make_photo(payload.photo, "after"))
    if action == "reopen" and not payload.note:
        raise WorkflowError("Add a note so the team knows what to revisit.", 422)
    ticket["stage"] = next_stage
    find_room(board, ticket["room"])["released"] = False
    verb, kind = {"start": ("Started", "work"), "submit": ("Submitted for review", "review"),
                  "approve": ("Approved repair", "ready"), "reopen": ("Requested rework", "issue")}[action]
    ticket["updates"].append({"at": now().isoformat(), "actor": STAFF[role], "action": action,
                              "note": payload.note})
    event(board, ticket["room"], role, kind, f"{verb} · {ticket['title']}")
