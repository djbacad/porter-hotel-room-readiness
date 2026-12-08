# Porter

Porter is a working room-readiness demo for **Alder House Hotel**, a fictional 12-room property. The front desk tracks arrivals, housekeeping completes room checks, and maintenance submits photo evidence for review. Each browser starts with its own shift. Opening the same desk link in another browser joins that shift.

## Run locally

From the project directory on Windows, with Python 3.10+ and Node.js 22.12+ installed, run the launcher.

~~~powershell
.\start.ps1
~~~

Open [Porter on localhost](http://127.0.0.1:8768). The launcher uses the backend virtual environment, builds the frontend, then serves the whole application from one port. Subsequent runs can use `.\start.ps1 -SkipBuild` after a successful build. Stop the server with Ctrl+C.

The default setup needs no accounts. SQLite stores room records and uploaded photos in `.porter/porter.sqlite3`. The built-in summary prepares handovers locally. The API reads `backend/.env`. Either service changes only when its `PORTER_..._PROVIDER` selector changes. Environment variables already set in the process take precedence.

## Workspaces

The workspace switcher in the top bar opens the selected role's home. The three roles share one shift. The role and open detail are included in the URL, so bookmarks, refresh, and browser Back work during a demo.

| Workspace | Home and actions |
| --- | --- |
| [Front desk](http://127.0.0.1:8768/#front-desk/tracker) | Tracker for all arrivals, work tickets, checklist templates, submissions, rework and room release. |
| [Housekeeping](http://127.0.0.1:8768/#housekeeping/assigned) | **Assigned to me** lists room turnovers and tickets assigned to housekeeping. Open a room, choose a checklist item, save notes or photos, then review and submit the turnover. |
| [Maintenance](http://127.0.0.1:8768/#maintenance/assigned) | **Assigned to me** lists maintenance repairs. Start the job, attach verification and submit it to front desk. |

Both field homes group outstanding work by arrival time and put submitted work in **Completed**. A desk reviewer can reopen a ticket or turnover and send it back with instructions. On the tracker, **Templates** lets front desk edit the order of checklist items, preview the field view, and assign a copy to an unstarted room. Previously assigned copies retain their items.

## A two-minute walkthrough

1. Start in **Front desk → Tracker**. Twelve arrivals are expected, six rooms have been released, and two are on hold. Open the **Room 204 · Replace torn curtain** priority ticket to see housekeeping's original photo.
2. Switch to **Maintenance**. In **Assigned to me**, open **Replace torn curtain**, start work and choose **Use sample photo** or upload a verification photo. **Mark up** lets you circle a detail or draw an arrow. Choose **Review & submit → Confirm submission**.
3. Switch to **Front desk → Work tickets → Awaiting review**. Open the curtain ticket, approve the repair, then choose **View room release → Release room**. The ready count increases. **Download ticket PDF** includes both photos.
4. To demonstrate housekeeping, switch to **Housekeeping** and open room 102's **Arrival turnover**. Open the final item, add a note or photo, and mark it complete. The review opens with the saved evidence. Choose **Confirm submission** to send it to the desk, or **Keep reviewing** to revisit any item. The desk can release the room or return its checklist for corrections.
5. Open **Shift handover → Generate handover** for a brief from the updated board. **Demo settings** shows the active providers and setup examples.

To demonstrate reporting from scratch, switch to **Housekeeping**, open any room, and choose **Report issue**. A new ticket puts even a previously released room on hold. A desk reviewer can request rework and leave instructions. Rework retains the history and requires fresh verification.

## Services

| Capability | Default | Other backends |
| --- | --- | --- |
| Room, ticket, activity and photo storage | Local SQLite | Azure Blob Storage, Google Cloud Storage, Amazon S3 |
| Shift handover | Built-in deterministic summary | Local Ollama, OpenAI, Azure OpenAI, Google Gemini, Amazon Bedrock and OpenAI-compatible endpoints |
| Photo markup and PDF reports | Browser canvas and local Python PDF renderer | Run alongside any selected storage and assistant |

[Provider setup guide](PROVIDERS.md) includes the exact selectors, credentials, install commands, and model settings. [Environment template](backend/.env.example) contains placeholders. The frontend receives provider names and labels. It never needs a provider key.

## Show it on two devices

Run `.\start.ps1 -SkipBuild -ListenAddress 0.0.0.0` on a trusted LAN. Visit `http://<laptop-LAN-IP>:8768` on the laptop. **Front desk → Demo settings → Share this shift** contains links for all three workspaces. Copy the desired workspace link to the phone. The `desk` parameter identifies the shared shift. The board refreshes on focus and every seven seconds while visible and outside an unsaved edit.

**Reset demo** restores just the current desk. A fresh browser profile starts a separate shift. Demo links and role switching are for fictional data and presentation. A permanently public service with paid providers would also need authentication, rate limiting, and a retention policy for uploads. Resetting a shift removes its photo references from the app. Content-addressed uploads remain in the selected store.

## Development

The React/TypeScript frontend uses Vite. The Python API uses FastAPI. During UI work, start the API and frontend in separate terminals.

~~~powershell
.\backend\.venv\Scripts\python.exe -m pip install -e ./backend
.\backend\.venv\Scripts\python.exe -m uvicorn porter.api:app --port 8768 --reload
~~~

~~~powershell
cd frontend
npm ci
npm run dev
~~~

Open the Vite URL. It proxies `/api` requests to port 8768. `npm run build` type-checks and builds the frontend. From the project root, `.\backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests` runs the workflow and adapter checks.

The assignment, evidence, completion and reopen flow adapts the field-inspection pattern to hotel operations. An explicit front desk release connects the repair to the arrival board. Storage uses conditional writes so two team members cannot silently overwrite one another's work.

## Demo photography

The [room evidence photos](frontend/public/images) were created with the built-in ImageGen tool. The original evidence prompt requested a housekeeper's close-up of torn oatmeal linen at an oak-framed window. The matching edit kept the viewpoint and replaced the torn curtain panel. The interface uses locally bundled [Inter](frontend/public/fonts/Inter-LICENSE.txt).
