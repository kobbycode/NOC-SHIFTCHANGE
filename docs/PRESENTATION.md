# ShiftChange 2.0 presentation

This demonstration uses **only** `demo-shiftchange-v2` on local Firebase Authentication and Firestore emulators. Production settings and production records are not used. The application listens on loopback at `http://localhost:3100`.

## Who does what

The demonstration teaches one rule: **the supervisor organizes the workforce; each technician personally records the work and acknowledges the transfer of responsibility.**

- **Supervisor** — creates technician accounts, forms permanent pairs, schedules the initial shift. Does not start a shift, does not begin, prepare, freeze, confirm or commit a handover, and cannot accept a handover for a technician.
- **Technician** — every technician account is identical: same role, same status, no seniority and no ownership. Technicians start and join shifts, record operational evidence, and carry the handover on their own passwords.
- **Task responsibility** — "lead" and "support" exist only on a task assignment. They are a property of that assignment, never of the account.

## Start

Open two PowerShell terminals in the repository. Start from the preserved checkpoint, not from whatever ran last:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-presentation.ps1 -Service emulators -Checkpoint ready
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-presentation.ps1 -Service app
```

Keep both running. The app uses Webpack for this local demo because the existing Turbopack development cache had a Windows file-access failure. Production builds continue to use the normal configured build. The launcher also requires `firebase` on `PATH` and a JDK for the Firestore emulator.

In a third terminal, prepare a fresh shift window shortly before you present:

```powershell
$scenario = '.demo/live-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json'
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-presentation.ps1 -Service fresh -Scenario $scenario
```

`fresh` prints the new start time and the activation deadline (start −15 minutes … start +60 minutes). It authenticates all six accounts, retires the checkpoint's expired shift through the administrator's normal recovery API and the supervisor's task-cancellation API, then creates the new shift and tasks through supervisor APIs. Original references, credentials and exports remain untouched, and an existing scenario file is never overwritten.

**Always restore `-Checkpoint ready` before running `fresh`.** A shift occupies the single global operational slot until it is completed or recovered, so `fresh` fails with *"A shift can only be created for the current pending global slot"* against a stack that still holds a live shift. Running `fresh` twice in one morning fails the same way; the fix is to restore `ready` and run `fresh` again with a new filename.

## The accounts

Credentials are in the ignored local file **`.demo/credentials.json`**; scenario identifiers are in the `.demo/live-*.json` reference. Do not paste passwords into this guide, commit them, save them in the browser, or use them outside the local demo.

| Entry | Name | Email |
|---|---|---|
| Administrator | Nana Kwesi Boateng | `admin@shiftchange.test` |
| Supervisor | Akosua Mensah | `supervisor@shiftchange.test` |
| Outgoing pair | Kwame Asante | `kwame.asante@shiftchange.test` |
| Outgoing pair | Ama Owusu | `ama.owusu@shiftchange.test` |
| Incoming pair | Yaw Darko | `yaw.darko@shiftchange.test` |
| Incoming pair | Abena Sarpong | `abena.sarpong@shiftchange.test` |

One device can hold every participant at once. Sign in as the first person, then use the header account menu → **Add another account** for each of the others (up to four). Switching between them from the same menu is instant and never asks for a password, because each signed-in person keeps their own server session parked on the device. **Sign out** ends only the active account; **Sign out of all accounts** clears the device. Switching identity does not carry a password anywhere: every handover confirmation still requires that person's own password.

## What the checkpoint already contains

Two active permanent pairs; a scheduled shift for the outgoing pair; two open tasks assigned to the outgoing technicians. Attendance, operational entries and handover records are deliberately empty — the demonstration creates them.

## Demonstration order

The technician workspace **Shift Operations** is a single page with five tabs: **Broadcast checks**, **Faults and activities**, **Outside broadcasts**, **My tasks** and **Shift report preview**. The steps below name the tab to open; the heading above the tabs always shows the active tab's name.

### 1. Supervisor sets up the team

1. **Technicians**: the accounts exist; show the list and the create form. A new account must change its password before it can be paired.
2. **Technician Pairs**: two active pairs. "Ready to pair" reads 0 because both pairs already exist; the readiness panel explains why each technician is grouped where it is.
3. **Shift Management**: the scheduled initial shift for the outgoing pair.

### 2. Technician signs in and changes the password

Sign in with the account's assigned email and temporary password, complete the required change (a new password of 12–128 characters), then sign in again. Repeat for every account used in the demonstration; an account with a pending password change cannot be paired or start work.

Sign each following person in through the header account menu → **Add another account** rather than a second browser window. The menu lists everyone signed in on this device, marks the active account, and switches between them instantly.

### 3. Outgoing technicians start the shift

1. As the first outgoing technician, open **My Shift** and select **Start Shift**. A scheduled shift may start 15 minutes early through 60 minutes late, bounded by its end time.
2. As the second outgoing technician, open **My Shift** and select **Join Shift**.
3. Show the active shift and each technician's recorded participation.

Starting and joining are separate actions. This initial startup by button is specific to the first shift of a pair; later shifts start through handover acceptance.

### 4. Broadcast checks

In **Shift Operations**, open the **Broadcast checks** tab. For every required station select the station, enter the observation time, choose the observed status, add remarks where needed, then **Save record**. An unchecked station remains explicitly unverified, and a missing observation blocks the handover.

### 5. Fault and technical action

In **Shift Operations**, open the **Faults and activities** tab, for example:

> Studio codec audio drops intermittently. Backup audio path activated. Primary codec remains under investigation.

Record the title, detection time, category, equipment/location, severity, status, description and action taken, and optionally link a task. Then, as the second outgoing technician, open the same fault, select **Add action / update**, record further troubleshooting, and open **View immutable history**.

The record is continued, not replaced: the next team sees who acted, in which order, and what remains unresolved.

### 6. Outside broadcasts

In **Shift Operations**, open the **Outside broadcasts** tab and record the **OB Name**, start time, **Radio Station**, running status, technical issues and remarks. All six fields print in the technician consolidated report under **E. Outside broadcasts**, and the **OB Name** labels the record wherever the OB appears. For a shift with no outside broadcasts, use the explicit **No OB recorded during this shift** declaration instead; never combine it with a real outside-broadcast record.

### 7. Assigned tasks

Open **My Tasks** and walk the real sequence: **Accept Assignment**, **Start Task** where the responsibility permits it, **Submit for Verification** once the work is done. Submission is not verified completion. Leave one task unfinished so it appears in the handover.

Also show **Notifications**, **Sections Record** (a read-only summary that includes the shift's equipment and locations) and **Equipment** (the station checks and every equipment/location captured against faults and OBs), which help a technician review their own information.

### 8. Outgoing technician begins the handover

Check that every required broadcast observation and the outside-broadcast information are saved. From **My Shift** select **Hand Over Shift**, then **Begin handover**.

Either outgoing technician may begin, exactly once. Beginning moves the shift to handover pending and locks further operational entries, so records must be complete first. Missing mandatory evidence blocks the step and lists what needs attention.

### 9. Review the handover form and reserve the incoming pair

Walk through the sections with **Back** / **Next**:

| Section | What to show |
|---|---|
| A. Staff information | Outgoing details; select the incoming pair |
| B. Attendance and reporting | Attendance; record your own late reason when required |
| C. Broadcast status | Station observations |
| D. Faults and technical activities | The codec issue and the actions already taken |
| E. Outside broadcasts | The outside-broadcast evidence |
| F. Pending tasks | Unfinished work and the technicians responsible |
| G. Signature | Signatures come from each participant's personal confirmation |

Then set the incoming shift type and start/end times and select **Reserve incoming pair**. A late reason recorded in Section B is required before reserving.

Reservation prepares the next stage and opens the consolidated report. It does **not** activate the incoming shift.

### 10. Outgoing team prepares and freezes the report; participants confirm

1. An outgoing technician selects **Prepare consolidated report** and reviews the result, resolving any blockers.
2. That technician enters a freeze reason and selects **Review complete — freeze report**.
3. Each of the four participants opens the same frozen report and enters **their own current password** to select **Confirm this handover for myself**.

Freezing means "this exact reviewed version is what everyone acknowledges". A controlled correction creates a new immutable version and invalidates earlier confirmations. A colleague or a supervisor cannot confirm for anyone else. A genuinely absent participant is declared by a colleague and is shown separately from authenticated confirmations; an absence is not a confirmation.

### 11. Outgoing technician commits the handover

A personally confirmed outgoing technician enters their own current password and selects **Commit handover — await incoming acceptance**.

Committing requires the report to be frozen and readiness to be satisfied. It closes the handover as that technician. It does **not** create the incoming shift; the screen shows **Awaiting incoming acceptance**.

### 12. Incoming technicians accept and continue

At the acceptance console, select the incoming technician under **Who is accepting now?**, enter that technician's own current password, supply a late-arrival reason if requested, and select **Accept and start my shift**.

The first acceptance activates the reserved incoming shift exactly once, records that technician's attendance at the acceptance clock, replaces the console session with that technician, and revokes the outgoing technicians' sessions. Select **Continue to my shift** to work in Shift Operations.

The second incoming technician accepts personally and joins the same active shift with their own independent attendance evidence; the first technician's clock is never overwritten and no second shift is created.

Close by showing that the incoming technician can now work in Shift Operations. Task assignment acceptance remains a separate action and is never created by confirmation, commitment or acceptance.

## Questions to emphasize

| Technician's question | Answer |
|---|---|
| Do we wait for the supervisor to hand over? | No. The outgoing technicians initiate, review, confirm and commit the handover. |
| Which outgoing technician begins it? | Either technician in the outgoing pair. |
| Can I begin before finishing station checks? | No. Mandatory broadcast and outside-broadcast evidence must be recorded first. |
| Why can't I add records afterwards? | Beginning the handover locks operational entry for review. |
| Why freeze the report? | To establish the exact reviewed version every participant confirms. |
| Does confirming start the next shift? | No. Confirmation, outgoing commitment and incoming acceptance are separate stages. |
| Can my partner confirm or accept for me? | No. Each technician enters their own password. |
| Why can I log in but only see a read-only dashboard? | For later shifts, login alone does not grant operational write access; you must personally accept the handover. |
| What happens when the second incoming technician accepts? | They join the already active incoming shift with their own attendance evidence. |
| Is submitting a task the same as completing it? | No. The technician submits it for verification; verified completion is a separate stage. |

## Checkpoints, state and shutdown

The retained `.demo/ready-export` checkpoint holds the clean pre-demonstration state. The launcher exports running emulator state to `.demo/emulator-data` on a clean exit; `-Checkpoint current` imports that state when it exists, otherwise it falls back to `ready-export`. `-Checkpoint ready` and `-Checkpoint completed` restore their named snapshots and never overwrite them.

To save a new checkpoint while the emulators are running, both target sets are mandatory:

```powershell
firebase emulators:export .demo/ready-export --config firebase.presentation.json --project demo-shiftchange-v2 --only auth,firestore --force
```

A plain `firebase emulators:export` reads `firebase.json`, which defines no `auth` block, so it writes Firestore only and the restored stack cannot sign anyone in. Schedule timestamps in any restored checkpoint still obey the real activation windows; restoring an export never renews a schedule.

## Repeatable validation and local evidence

The legacy end-to-end HTTP scenario is exercised with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-presentation.ps1 -Service validate
```

This drives the **legacy (v1) handover contract**: supervisor-started shift, supervisor-begun handover, supervisor reservation and supervisor transfer, with technician password confirmations. It checks actual password authentication and application sessions, operational records by both outgoing users, stale review rejection, confirmations, atomic transfer, replay, retained task identity, no fabricated incoming assignments, and server-rendered completed report pages. It does **not** exercise the equal-technician v2 flow described above; that flow is covered by the v2 emulator and browser suites under `tests/` (`run-handover-v2-*.ps1`). Successful validation writes `.demo/validation.json` without credentials or tokens. **HTTP validation does not substitute for browser interaction or print-layout inspection.**

Use `-Scenario .demo/<rehearsal-name>.json` to validate a separate rehearsal; its evidence is written beside that reference as `<rehearsal-name>.validation.json`. Do not run validation against the fresh live scenario: it deliberately completes the shift.

For a completed rehearsal, verify the actual browser PDF from another terminal while the app and emulators are running:

```powershell
$scenario = '.demo/presentation.json' # Or the completed rehearsal's scenario file
$env:DEMO_PRINT_BROWSER = 'msedge' # Use 'chrome' when Chrome is preferred
node scripts/verify-presentation-print.mjs $scenario
```

This tracked verifier authenticates the local supervisor, checks print CSS and required report evidence, creates uniquely named PDF/preview/JSON artifacts under ignored `.demo`, parses the PDF to verify A4 page sizes and required text, and confirms the authenticated report binding and receipt did not change during printing. It requires installed Edge or Chrome and reads the local credentials file; no credentials or generated artifacts are committed.

## Expected safeguards

Incomplete broadcast or outside-broadcast information blocks beginning the handover and freezing the report. Incorrect passwords, unrelated technicians, blocked accounts, stale revisions, changed source evidence, unconfirmed participants and oversized reports fail closed. Work changes require review and a new freeze. Revisions retain prior immutable reports and audit evidence. Repeated exact confirmations, commitments and acceptances replay the original receipt instead of advancing operational control twice. The server re-derives every authorization and prerequisite inside its own transaction; a disabled or enabled button is not authorization.

Legacy handovers preserve their original work-snapshot contract. New handovers require `handover-report-v1` evidence in addition to the unchanged `handover-work-v2` contract.

## Current limitations

- Reporting confirmation is available; authoritative clock-in/out and late reasons are shown only when actually recorded, so hours may remain undetermined.
- Missing fault information is labeled as missing, never interpreted as a declaration of no faults.
- Conflicting outside-broadcast and no-outside-broadcast records block freezing and require investigation; a correction note does not erase original operational evidence.
- Printing uses the browser's Print / Save as PDF facility. No custom server PDF generator is included. Verify Chromium/Edge PDF output separately from manual print-dialog interaction and HTTP/emulator results.
- **Legacy supervisor controls remain visible.** While a shift is active, **Shift Management** still offers a legacy **Begin Handover** button that calls the v1 endpoint, which authorizes administrators and supervisors only. Do not use it in this demonstration: it moves the shift to handover pending through the legacy contract, after which the technician-owned v2 handover is no longer available. The v2 begin endpoint itself rejects non-technicians.
- `-Checkpoint completed` requires `.demo/completed-export`, which is not present in this checkout; only `.demo/ready-export` is retained here.
- Newly provisioned accounts include explicit inactive cleanup metadata. Older profiles missing that required metadata remain blocked by the protected handover guards and require administrator review; production data was not migrated during this sprint.
