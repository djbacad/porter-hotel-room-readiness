# Porter

Porter is a room-readiness demo for Alder House Hotel, a fictional 12-room property. Housekeeping reports a torn curtain before a 3 p.m. check-in, maintenance sends a photo of the replacement, and the front desk reviews the repair and releases the room.

![The front desk tracks 12 arrivals. Six rooms are ready for check-in, and Room 204 is on hold for a torn curtain.](screenshots/01-front-desk-arrivals.png)

<details>
<summary>More screenshots · Housekeeping, maintenance, repair review, and shift handover</summary>

**Housekeeping picks up Room 102 and completes the turnover**

<p>
  <a href="screenshots/02-housekeeping-assignments.png"><img src="screenshots/02-housekeeping-assignments.png" width="350" alt="Housekeeping’s phone queue groups assignments by arrival time. Room 102 has two of three checks complete."></a>
  <a href="screenshots/03-housekeeping-room-turnover.png"><img src="screenshots/03-housekeeping-room-turnover.png" width="350" alt="Housekeeping has completed all three checks for Room 102, saved a walkthrough note, and can submit the turnover."></a>
</p>

**Maintenance verifies the repair and the front desk reviews Room 204**

<p>
  <a href="screenshots/04-maintenance-verification-photo.png"><img src="screenshots/04-maintenance-verification-photo.png" width="350" alt="Maintenance adds a work note and marks the edge of the replacement curtain on the verification photo for Room 204."></a>
  <a href="screenshots/05-front-desk-repair-review.png"><img src="screenshots/05-front-desk-repair-review.png" width="350" alt="The front desk compares the torn curtain with the replacement, reads the repair history, and can approve the work or request rework."></a>
</p>

**Handing the shift to the next team**

![After Room 204 is released, the handover shows seven rooms ready, the lamp repair in Room 105 still open, and Rooms 102 and 303 awaiting release.](screenshots/06-shift-handover.png)

</details>

## Try the demo

Use the workspace switcher in the top bar to follow the same shift across all three roles.

- Start in **Front desk → Tracker**. Room 204 has all three turnover checks complete. Open its priority ticket to see the torn curtain holding up check-in, then close the panel.
- In **Housekeeping → Assigned to me**, open Room 102’s **Arrival turnover**. Add a note to the final walkthrough, mark it complete, and confirm the submission. **Report issue** lets you send a new repair to maintenance from any room.
- In **Maintenance → Assigned to me**, open **Replace torn curtain** and choose **Start work**. Choose **Use sample photo → Mark up** to point out the repaired edge. Save with **Use photo**, then choose **Review & submit → Confirm submission**.
- Return to **Front desk → Work tickets → Awaiting review**. Open the curtain ticket to compare both photos or download the ticket PDF. Choose **Approve repair → View room release → Release room**.

Close the panel and choose **Shift handover → Generate handover**. The next shift sees seven rooms ready and the lamp repair still open in Room 105.

To try a different checklist, open **Front desk → Templates** and choose **Edit → Field preview** on **Guest amenities check**. Close the preview and use **Assign** to send the checklist to Room 206.

## Run locally

Use Python 3.10 or later and Node.js 22.12 or later on Windows. From the project root, run the launcher in PowerShell.

```powershell
.\start.ps1
```

The default demo stores shift records and uploaded photos in `.porter/porter.sqlite3` and generates handovers locally. API keys are optional. [Open Porter in your browser](http://127.0.0.1:8768)

<details>
<summary>What can I change in <code>backend/.env</code>?</summary>

| Setting | What you can change |
| --- | --- |
| Shift storage | `PORTER_STORAGE_PROVIDER` selects SQLite (`local`, the default), Azure Blob Storage (`azure`), Google Cloud Storage (`gcs`), or Amazon S3 (`s3`). |
| Handover assistant | `PORTER_LLM_PROVIDER` selects the built-in summary (`demo`), Ollama (`ollama`), OpenAI (`openai`), Azure OpenAI (`azure`), Gemini (`gemini`), Amazon Bedrock (`bedrock`), or an OpenAI-compatible endpoint (`compatible`). |
| Model and writing style | `PORTER_LLM_MODEL` selects the model or deployment. `PORTER_LLM_INSTRUCTIONS` adds property-specific guidance for model-generated handovers. |

Storage and the handover assistant can be switched independently. For example, you can keep the shift in SQLite and use Ollama for the handover. Restart Porter after editing `backend/.env`. **Demo settings** shows the active providers. [Example environment file](backend/.env.example) · [Provider setup and credentials](PROVIDERS.md)

</details>

## Try it on two devices

1. Connect the laptop and phone to the same trusted Wi-Fi. Stop the launcher with Ctrl+C and restart it with `.\start.ps1 -SkipBuild -ListenAddress 0.0.0.0`.
2. On the laptop, open `http://<laptop-LAN-IP>:8768`. In **Front desk → Demo settings → Share this shift**, copy the **Housekeeping** or **Maintenance** link and open it on the phone.
3. Submit work on the phone and watch it appear at the front desk. **Demo settings → Reset demo** restores the original arrivals and tickets for that shift.

<details>
<summary>Development commands</summary>

After the launcher installs the dependencies, run the FastAPI backend and the React frontend in separate PowerShell windows, starting from the project root.

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn porter.api:app --port 8768 --reload
```

```powershell
cd frontend
npm run dev
```

Use `npm run build` in `frontend` to type-check and build. From the project root, `.\backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests` runs the workflow and provider tests.

</details>

The sample curtain photos were created with ImageGen. [Demo photos](frontend/public/images) · [Inter font license](frontend/public/fonts/Inter-LICENSE.txt)
