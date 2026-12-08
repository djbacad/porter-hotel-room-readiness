import base64
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image

from porter.api import app
from porter.storage import Conflict, LocalStore, get_store


class ShiftWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {"PORTER_DATA_DIR": self.dir.name,
                                          "PORTER_STORAGE_PROVIDER": "local", "PORTER_LLM_PROVIDER": "demo"})
        self.env.start()
        get_store.cache_clear()
        self.client = TestClient(app)
        self.path = "/api/desks/" + str(uuid4())
        self.board = self.client.get(self.path).json()

    def tearDown(self):
        self.client.close()
        get_store.cache_clear()
        self.env.stop()
        self.dir.cleanup()

    def act(self, route, role="desk", *, expected=200, **values):
        result = self.client.post(self.path + route, headers={"X-Porter-Role": role},
                                  json={"revision": self.board["revision"], **values})
        self.assertEqual(result.status_code, expected, result.text[:300])
        if expected == 200:
            self.board = result.json()
        return result

    def room(self, number):
        return next(r for r in self.board["rooms"] if r["number"] == number)

    def test_complete_reopen_and_release_with_evidence(self):
        self.assertEqual(sum(r["status"] == "ready" for r in self.board["rooms"]), 6)
        work = "/tickets/WO-1042"
        self.act("/rooms/204/release", expected=409)
        self.act(work, action="start", expected=403)
        self.act(work, "maintenance", action="start")
        self.act(work, "maintenance", action="submit", expected=422)
        self.act(work, "maintenance", action="submit", photo="sample-after", note="Panel replaced.")
        self.act("/rooms/204/release", expected=409)
        self.act(work, action="approve")
        self.assertEqual(self.room("204")["status"], "review")
        self.act("/rooms/204/release")
        self.assertEqual(self.room("204")["status"], "ready")
        pdf = self.client.get(self.path + work + "/report")
        self.assertTrue(pdf.content.startswith(b"%PDF-"))
        self.assertIn(b"/Image", pdf.content)
        self.act(work, action="reopen", note="Refit the top hook.")
        self.assertEqual(self.room("204")["status"], "hold")
        self.act(work, "maintenance", action="submit", expected=422)
        self.assertEqual(len(self.board["tickets"][0]["photos"]), 2)
        self.assertEqual(self.client.get(self.path).json(), self.board)

    def test_report_and_upload_real_photo_isolated_by_desk(self):
        out = BytesIO()
        Image.new("RGB", (10, 10), "green").save(out, "PNG")
        url = "data:image/png;base64," + base64.b64encode(out.getvalue()).decode()
        self.act("/tickets", "housekeeping", room="101", title="Replace chair", photo=url)
        self.assertEqual(self.room("101")["status"], "hold")
        photo = self.board["tickets"][0]["photos"][0]["ref"]
        response = self.client.get(self.path + "/photos/" + photo)
        self.assertEqual(response.headers["content-type"], "image/jpeg")
        other = "/api/desks/" + str(uuid4())
        self.assertEqual(self.client.get(other + "/photos/" + photo).status_code, 404)
        self.assertEqual(self.client.get(other).json()["rooms"][1]["status"], "ready")
        shift_id = self.board["shiftId"]
        self.act("/reset")
        self.assertNotEqual(self.board["shiftId"], shift_id)
        self.assertEqual(self.client.get(self.path + "/photos/" + photo).status_code, 404)
        self.assertEqual(self.room("101")["status"], "ready")

    def test_conflicting_tabs_and_incomplete_checks(self):
        original = self.board["revision"]
        self.act("/rooms/102/release", expected=409)
        self.act("/rooms/102/checks/walkthrough", "housekeeping", done=True)
        stale = self.act("/rooms/102/release", revision=original, expected=409)
        self.assertEqual(stale.json()["code"], "stale_shift")
        blocked = self.act("/rooms/102/release", expected=409)
        self.assertNotIn("code", blocked.json())
        self.act("/rooms/102/submit", "housekeeping")
        self.act("/rooms/102/release")
        self.assertEqual(self.room("102")["status"], "ready")
        summary = self.client.post(self.path + "/handover").json()
        self.assertEqual(summary["provider"], "Built-in summary")
        self.assertIn("7 of 12", summary["text"])
        self.assertIn("204", summary["text"])
        self.assertEqual(summary["revision"], self.board["revision"])

    def test_turnover_submission_evidence_and_rework(self):
        self.act("/rooms/206/submit", "housekeeping", expected=409)
        self.act("/rooms/102/checks/walkthrough", "maintenance", done=True, expected=403)
        self.act("/rooms/102/checks/walkthrough", "housekeeping", done=True,
                 note="Curtain checked.", photo="sample-after")
        self.assertEqual(self.room("102")["status"], "progress")
        self.assertEqual(self.client.get(self.path + "/photos/sample-after").status_code, 200)
        self.act("/rooms/102/submit", "desk", expected=403)
        self.act("/rooms/102/submit", "housekeeping")
        self.act("/rooms/102/checks/walkthrough", "housekeeping", done=False, expected=409)
        pdf = self.client.get(self.path + "/rooms/102/report")
        self.assertTrue(pdf.content.startswith(b"%PDF-"))
        self.assertIn(b"/Image", pdf.content)
        self.act("/rooms/102/release")
        self.act("/rooms/102/reopen", "maintenance", note="Recheck the panel.", expected=403)
        self.act("/rooms/102/reopen", note="Recheck the panel.")
        room = self.room("102")
        self.assertEqual(room["status"], "progress")
        self.assertEqual(room["checks"][-1]["note"], "Curtain checked.")
        self.assertEqual(room["reworkNote"], "Recheck the panel.")
        self.assertFalse(room["released"])
        self.act("/rooms/102/submit", "housekeeping")
        self.assertNotIn("reworkNote", self.room("102"))

    def test_templates_snapshot_and_roles(self):
        items = ["Check reading lamps", "Restock bottled water"]
        self.act("/templates", "maintenance", name="Night arrival", items=items, expected=403)
        self.act("/templates", name="Night arrival", items=items)
        template = self.board["templates"][-1]["id"]
        self.act("/templates/" + template + "/assign", room="102", expected=409)
        self.act("/templates/" + template + "/assign", room="206")
        self.act("/templates/" + template + "/assign", room="206", expected=409)
        self.assertEqual([c["label"] for c in self.room("206")["checks"]], items)
        response = self.client.put(self.path + "/templates/" + template, headers={"X-Porter-Role": "desk"},
                                   json={"revision": self.board["revision"], "name": "Night arrival", "items": ["New item"]})
        self.assertEqual(response.status_code, 200)
        self.board = response.json()
        self.assertEqual([c["label"] for c in self.room("206")["checks"]], items)

    def test_old_shifts_remain_reviewable(self):
        import json
        from uuid import UUID
        from porter.api import prefix
        board = self.board
        del board["templates"], board["shiftId"]
        for room in board["rooms"]:
            del room["turnoverName"], room["turnoverSubmitted"]
        store = get_store()
        key = prefix(UUID(self.path.rsplit("/", 1)[-1])) + "/shift.json"
        store.put(key, json.dumps(board).encode(), store.get(key).version)
        self.board = self.client.get(self.path).json()
        self.assertEqual(self.board["shiftId"], "legacy")
        self.assertTrue(self.room("303")["turnoverSubmitted"])
        self.assertFalse(self.room("102")["turnoverSubmitted"])
        self.act("/rooms/303/release")

    def test_atomic_storage_writes_across_connections(self):
        store = LocalStore(Path(self.dir.name))
        store.put("race", b"before", None)
        old = store.get("race").version
        def write(value):
            try:
                store.put("race", value, old)
                return True
            except Conflict:
                return False
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(write, [b"one", b"two"])), [False, True])
        self.assertIn(store.get("race").data, (b"one", b"two"))
