import base64
import binascii
import hashlib
import re
import warnings
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

from .settings import ROOT
from .shift import WorkflowError
from .storage import Conflict, Store

SAMPLES = {"sample-before": "curtain-before.webp", "sample-after": "curtain-after.webp"}


def photo_for(store: Store, desk: str, value: str, kind: str) -> dict:
    if value == f"sample-{kind}":
        return {"ref": value, "kind": kind, "caption": "Torn window curtain" if kind == "before" else "Replacement curtain"}
    match = re.fullmatch(r"data:image/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)", value)
    if not match:
        raise WorkflowError("Choose a JPEG, PNG or WebP photo.", 422)
    try:
        raw = base64.b64decode(match[1], validate=True)
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as img:
                if img.width * img.height > 24_000_000:
                    raise WorkflowError("Choose a photo under 24 megapixels.", 422)
                img.thumbnail((1600, 1600))
                normalized = ImageOps.exif_transpose(img).convert("RGB")
                output = BytesIO()
                normalized.save(output, "JPEG", quality=86, optimize=True)
    except (binascii.Error, ValueError, UnidentifiedImageError, OSError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as exc:
        if isinstance(exc, WorkflowError):
            raise
        raise WorkflowError("This image could not be read. Choose a JPEG, PNG or WebP photo.", 422) from exc
    data = output.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    key = f"{desk}/photos/{digest}"
    for _ in range(3):
        try:
            store.put(key, data, None)
            break
        except Conflict:
            # A cloud conflict can precede a completed upload. Confirm the bytes
            # are readable before attaching their reference to the ticket.
            existing = store.get(key)
            if existing and existing.data == data:
                break
    else:
        raise Conflict
    return {"ref": digest, "kind": kind, "caption": "Reported issue" if kind == "before" else "Completed work"}


def photo_bytes(store: Store, desk: str, ref: str) -> tuple[bytes, str]:
    if ref in SAMPLES:
        path = ROOT / "frontend" / "public" / "images" / SAMPLES[ref]
        return path.read_bytes(), "image/webp"
    if re.fullmatch("[a-f0-9]{64}", ref):
        obj = store.get(f"{desk}/photos/{ref}")
        if obj:
            return obj.data, "image/jpeg"
    raise WorkflowError("Photo not found.", 404)
