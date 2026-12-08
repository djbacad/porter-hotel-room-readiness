import json
from collections.abc import Callable
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import handover, shift
from .evidence import photo_bytes, photo_for
from .reports import ticket_pdf, turnover_pdf
from .settings import ROOT, LLM_NAMES, STORAGE_NAMES, ConfigurationError, llm_provider, storage_provider
from .storage import Conflict, Store, get_store

app = FastAPI(title="Porter hotel desk", docs_url=None, redoc_url=None)
Role = Annotated[Literal["desk", "housekeeping", "maintenance"], Header(alias="X-Porter-Role")]
Photo = Annotated[str, Field(min_length=1, max_length=8_500_000)]


class Revision(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    revision: str = Field(pattern=r"^[a-f0-9]{32}$")


class CheckChange(Revision):
    done: bool
    note: str | None = Field(default=None, max_length=1200)
    photo: Photo | None = None


class Rework(Revision):
    note: str = Field(min_length=1, max_length=1200)


class TemplateInput(Revision):
    name: str = Field(min_length=1, max_length=80)
    items: list[Annotated[str, Field(min_length=1, max_length=160)]] = Field(min_length=1, max_length=30)


class AssignTemplate(Revision):
    room: str = Field(pattern=r"^\d{3}$")


class TicketInput(Revision):
    room: str = Field(pattern=r"^\d{3}$")
    title: str = Field(min_length=1, max_length=100)
    note: str = Field(default="", max_length=1200)
    team: Literal["maintenance", "housekeeping"] = "maintenance"
    priority: Literal["normal", "high"] = "normal"
    photo: Photo | None = None


class TicketChange(Revision):
    action: Literal["start", "submit", "approve", "reopen"]
    note: str = Field(default="", max_length=1200)
    photo: Photo | None = None


@app.exception_handler(shift.WorkflowError)
async def workflow_error(_request: Request, exc: shift.WorkflowError):
    return JSONResponse({"detail": str(exc)}, status_code=exc.status)


@app.exception_handler(ConfigurationError)
async def config_error(_request: Request, exc: ConfigurationError):
    return JSONResponse({"detail": str(exc)}, status_code=503)


@app.exception_handler(handover.HandoverUnavailable)
async def assistant_error(_request: Request, exc: handover.HandoverUnavailable):
    return JSONResponse({"detail": str(exc)}, status_code=502)


@app.exception_handler(Conflict)
async def conflict_error(_request: Request, _exc: Conflict):
    return JSONResponse({"code": "stale_shift",
                         "detail": "Another team member updated this shift. Review the refreshed details and try again."},
                        status_code=409)


@app.middleware("http")
async def api_headers(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        size = request.headers.get("content-length", "")
        if size.isdigit() and int(size) > 9_000_000:
            return JSONResponse({"detail": "Choose a photo under 6 MB."}, status_code=413)
    result = await call_next(request)
    if request.url.path.startswith("/api/"):
        result.headers["Cache-Control"] = "no-store"
        result.headers["X-Content-Type-Options"] = "nosniff"
    return result


@app.get("/api/services")
def services():
    storage, llm = storage_provider(), llm_provider()
    return {"storage": {"id": storage, "label": STORAGE_NAMES[storage]},
            "assistant": {"id": llm, "label": LLM_NAMES[llm]}}


@app.get("/api/provider-guide")
def provider_guide():
    return FileResponse(ROOT / "PROVIDERS.md", media_type="text/plain; charset=utf-8")


def prefix(desk: UUID):
    return f"porter-demo/v1/desks/{desk.hex}"


def encode(board: dict):
    return json.dumps(board, ensure_ascii=False, separators=(",", ":")).encode()


def read_board(store: Store, folder: str):
    key = f"{folder}/shift.json"
    for _ in range(4):
        try:
            stored = store.get(key)
            if stored:
                return shift.prepare_board(json.loads(stored.data)), stored.version
            store.put(key, encode(shift.seed_board()), None)
        except Conflict:
            continue
    raise Conflict


def displayed(board):
    return {**board, "rooms": [{**room, "status": shift.room_state(board, room)} for room in board["rooms"]]}


def update(desk: UUID, revision: str, change: Callable):
    store, folder = get_store(), prefix(desk)
    board, token = read_board(store, folder)
    if board["revision"] != revision:
        raise Conflict
    change(board, store, folder)
    board["revision"] = uuid4().hex
    store.put(f"{folder}/shift.json", encode(board), token)
    return displayed(board)


@app.get("/api/desks/{desk}")
def get_board(desk: UUID):
    board, _ = read_board(get_store(), prefix(desk))
    return displayed(board)


@app.post("/api/desks/{desk}/rooms/{number}/checks/{check}")
def set_check(desk: UUID, number: str, check: str, payload: CheckChange, role: Role):
    def save(board, store, folder):
        make_photo = (lambda: photo_for(store, folder, payload.photo, "after")) if payload.photo else None
        shift.set_check(board, number, check, payload.done, role, payload.note, make_photo)
    return update(desk, payload.revision, save)


@app.post("/api/desks/{desk}/rooms/{number}/submit")
def submit_room(desk: UUID, number: str, payload: Revision, role: Role):
    return update(desk, payload.revision, lambda b, *_: shift.submit_turnover(b, number, role))


@app.post("/api/desks/{desk}/rooms/{number}/reopen")
def reopen_room(desk: UUID, number: str, payload: Rework, role: Role):
    return update(desk, payload.revision, lambda b, *_: shift.reopen_turnover(b, number, role, payload.note))


@app.post("/api/desks/{desk}/templates")
def new_template(desk: UUID, payload: TemplateInput, role: Role):
    return update(desk, payload.revision, lambda b, *_: shift.save_template(b, role, None, payload.name, payload.items))


@app.put("/api/desks/{desk}/templates/{template_id}")
def edit_template(desk: UUID, template_id: str, payload: TemplateInput, role: Role):
    return update(desk, payload.revision, lambda b, *_: shift.save_template(b, role, template_id, payload.name, payload.items))


@app.post("/api/desks/{desk}/templates/{template_id}/assign")
def assign_template(desk: UUID, template_id: str, payload: AssignTemplate, role: Role):
    return update(desk, payload.revision, lambda b, *_: shift.assign_template(b, payload.room, role, template_id))


@app.post("/api/desks/{desk}/rooms/{number}/release")
def release(desk: UUID, number: str, payload: Revision, role: Role):
    return update(desk, payload.revision, lambda b, *_: shift.release_room(b, number, role))


@app.post("/api/desks/{desk}/tickets")
def new_ticket(desk: UUID, payload: TicketInput, role: Role):
    def create(board, store, folder):
        shift.find_room(board, payload.room)
        photo = photo_for(store, folder, payload.photo, "before") if payload.photo else None
        shift.create_ticket(board, payload, role, photo)
    return update(desk, payload.revision, create)


@app.post("/api/desks/{desk}/tickets/{ticket_id}")
def ticket_action(desk: UUID, ticket_id: str, payload: TicketChange, role: Role):
    return update(desk, payload.revision, lambda b, s, f: shift.change_ticket(
        b, ticket_id, role, payload, lambda value, kind: photo_for(s, f, value, kind)))


@app.get("/api/desks/{desk}/photos/{ref}")
def read_photo(desk: UUID, ref: str):
    store, folder = get_store(), prefix(desk)
    board, _ = read_board(store, folder)
    evidence_sets = [t["photos"] for t in board["tickets"]]
    evidence_sets.extend(c.get("photos", []) for r in board["rooms"] for c in r["checks"])
    if not any(p["ref"] == ref for photos in evidence_sets for p in photos):
        raise shift.WorkflowError("Photo not found in this shift.", 404)
    data, mime = photo_bytes(store, folder, ref)
    return Response(data, media_type=mime)


@app.get("/api/desks/{desk}/tickets/{ticket_id}/report")
def report(desk: UUID, ticket_id: str):
    store, folder = get_store(), prefix(desk)
    board, _ = read_board(store, folder)
    ticket = shift.find_ticket(board, ticket_id)
    pdf = ticket_pdf(board, ticket, store, folder)
    name = f"Porter-Room-{ticket['room']}-{ticket['id']}.pdf"
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@app.get("/api/desks/{desk}/rooms/{number}/report")
def room_report(desk: UUID, number: str):
    store, folder = get_store(), prefix(desk)
    board, _ = read_board(store, folder)
    room = shift.find_room(board, number)
    return Response(turnover_pdf(board, room, store, folder), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="Porter-Room-{number}-turnover.pdf"'})


@app.post("/api/desks/{desk}/handover")
def make_handover(desk: UUID):
    board, _ = read_board(get_store(), prefix(desk))
    return {"text": handover.generate(board), "provider": LLM_NAMES[llm_provider()], "revision": board["revision"]}


@app.post("/api/desks/{desk}/reset")
def reset(desk: UUID, payload: Revision, role: Role):
    shift.require_role(role, "desk")
    return update(desk, payload.revision, lambda board, *_: board.update(shift.seed_board()))


dist = ROOT / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
