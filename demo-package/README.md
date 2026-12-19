# ShiftChange Standalone Demo Package

This package contains everything needed to run the ShiftChange HR presentation demo locally 
on any Windows computer with Node.js and Firebase CLI installed.

## Prerequisites

1. **Node.js** (v20+ recommended) - <https://nodejs.org/>
2. **Firebase CLI** - Install globally: 
pm install -g firebase-tools
3. **Java Development Kit** - For Firestore emulator: 
   - <https://adoptium.net/> or C:\Program Files\Android\Android Studio\jbr
4. **PowerShell** (built into Windows 10/11)

## Quick Start (3 commands)

### 1. Start the emulators (pristine checkpoint state)
`powershell
# From the package directory
& "C:\Users\Jonah\.qoder\bin\node-v24.18.0-win-x64\node.exe" "C:\Users\Jonah\.qoder\bin\firebase-tools\node_modules\firebase-tools\lib\bin\firebase.js" emulators:start --config firebase.presentation.json --project demo-shiftchange-v2 --only auth,firestore --log-verbosity=QUIET
`

### 2. Start the Next.js app
`powershell
cd C:\Users\Jonah\Desktop\KobbyProject\NOC-SHIFTCHANGE\demo-package
npm run dev -- --webpack --hostname 127.0.0.1 --port 3100
`
*Wait for the "Ready" message in the console.*

### 3. (Optional) Create a fresh shift window (~10 min before presenting)
`powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-presentation.ps1 -Service fresh -Scenario .demo\live-<timestamp>.json
`
*This retires the checkpoint's expired shift and activates a new global slot. Prints the new start time and activation deadline (start -15 min ... start +60 min).*

## Demo Credentials

The package includes pre-seeded accounts in .demo/credentials.json:

| Role | Name | Email | Password |
|------|------|-------|----------|
| Administrator | Nana Kwesi Boateng | dmin@shiftchange.test | AdminShift#2026 |
| Supervisor | Akosua Mensah | supervisor@shiftchange.test | SuperShift#2026 |
| Technician (Pair A) | Kwame Asante | kwame.asante@shiftchange.test | KwameAsante#2026 |
| Technician (Pair A) | Ama Owusu | ma.owusu@shiftchange.test | AmaOwusu#2026 |
| Technician (Pair B) | Yaw Darko | yaw.darko@shiftchange.test | YawDarko#2026 |
| Technician (Pair B) | Abena Sarpong | bena.sarpong@shiftchange.test | AbenaSarpong#2026 |

**Important**: The four technician accounts have their final passwords already set. 
If you want to demonstrate the password-change flow, create a new technician account 
via the admin panel with a Temp-<password> and force a change.

## Demo Sequence (from .demo/RUNBOOK.md)

1. **Supervisor sets up the team** - Sign in as Akosua Mensah, view technicians 
   and pairs (Kwame+Ama outgoing, Yaw+Abena incoming), verify shift scheduling
2. **Technicians sign in** - Use separate browser profiles per person
3. **Outgoing pair starts the shift** - Kwame: Dashboard ? Start Shift; 
   Ama: Dashboard ? Join Shift
4. **Broadcast checks** - Shift Operations ? Broadcast checks tab: pick station, 
   enter observation time, choose status, add remarks, Save record
5. **Faults and activities** - Log studio codec issue, both technicians can add 
   actions/updates, View immutable history
6. **Outside broadcasts** - Shift Operations ? Outside broadcasts tab: event name, 
   start time, **Radio Station**, running status, technical issues, remarks. 
   All six fields print in the technician consolidated report under **E. Outside broadcasts**
7. **Assigned tasks** - My Tasks: Accept Assignment ? Start Task ? Submit for 
   Verification. Leave one task open for the handover.
8. **Begin handover** - My Shift ? Hand Over Shift ? Begin handover. Either 
   outgoing technician can begin. Missing mandatory evidence blocks the step.
9. **Handover form** (Sections A–G) - Shift info + select Pair B; attendance; 
   broadcast status; faults; OB evidence; pending tasks; signature/acknowledgement. 
   Reserve incoming pair.
10. **Freeze + personal confirmations** - Outgoing technician: Prepare consolidated 
    report ? review ? type reason ? Review complete — freeze report. Each of the 4 
    participants confirms for themselves using their own account and password.
11. **Commit** - Outgoing technician enters their current password ? Commit handover 
    — await incoming acceptance. Show "Awaiting incoming acceptance".
12. **Incoming acceptance** - At acceptance console: Choose Who is accepting now? 
    Incoming technician enters their own current password ? Accept and start my shift ? 
    Continue to my shift. The first acceptance activates the shift and switches the 
    console to that technician; the second acceptance joins the same active shift 
    with their own attendance evidence.

**Key talking points** (from RUNBOOK Q&A):
- "The first acceptance replaces the console session with that incoming technician 
  and revokes the outgoing technicians' sessions — that is the control working, 
  not a fault."
- "No second shift is created. The partner joins the already active shift with their 
  own clock."
- "Task assignment acceptance is still a separate action."
- "Missing mandatory evidence (broadcast stations, outside broadcasts) blocks 
  beginning the handover — the app tells you exactly what's missing."
- "Freezing the report fixes the exact version everyone confirms — no one can 
  confirm for anyone else."

## What's Included

### Source code changes (identifier-free UI)
- src/lib/operations/user-display-names.ts — New utility to resolve Firestore UIDs to display names
- src/components/operations/handover-recovery-panel.tsx — equestedBy/oidedBy/executedBy show resolved names
- src/components/admin/handover-review-workspace.tsx — "Handover reference" replaced with name-based picker; evidence paths labeled
- src/lib/operations/handover-admin-review-firestore.ts — Absence records include ullName
- src/types/handover-admin-review.ts — Added ullName?: string to HandoverReviewAbsenceView
- src/lib/operations/handover-report.ts — ow.name ?? "an unnamed technician" instead of ow.uid
- src/lib/operations/handover-report-attendance.ts — const name = row.name ?? "an unnamed technician"
- src/lib/operations/handover-workspace.ts — Technician names resolved from UIDs, defaulting to "Unnamed technician"
- src/lib/operations/handover-initiation-v2.ts — Technician names resolved from UIDs
- src/components/reports/handover-report-register.tsx — rozenBy resolved to name via existing 
ames map
- src/lib/operations/report-register.ts — Added rozenByName: string | null to HandoverReportRow

### Configuration
- irebase.presentation.json — Emulator config (auth:127.0.0.1:9099, firestore:127.0.0.1:8080)
- scripts/start-presentation.ps1 — Orchestrator: emulators, app, fresh, prepare, validate
- scripts/prepare-presentation.mjs — Creates 6 presentation accounts (admin, supervisor, 4 technicians)
  - Technicians start with Temp-<final> passwords, then forced change via /api/auth/change-password
  - Creates permanent technician pairs and morning shift with two tasks
- scripts/fresh-presentation.mjs — Creates a new shift window (retires expired checkpoint shift)
- package.json / 	sconfig.json — TypeScript/Eslint configuration

### Documentation
- docs/PRESENTATION.md — Complete demo script matching the required sequence
- .demo/RUNBOOK.md — Presenter runbook with step-by-step instructions and talking points
- .demo/credentials.json — 6 account passwords (for documentation)
- .demo/ — Emulator exports, logs, scenario JSONs

### Test results (all passed in isolated emulator suites)
- un-shift-operations-emulator.ps1: **26/26** passed
- un-handover-admin-review-emulator.ps1: **22/22** passed
- un-handover-recovery-approval-v2-emulator.ps1: **26/26** passed
- 	sc --noEmit: **0 errors**
- eslint: clean on all modified modules

## Running on a Different Computer

1. Copy the entire demo-package directory to the target machine
2. Install prerequisites (Node.js, Firebase CLI, JDK for Firestore emulator)
3. Run the 3-command quick start above
4. The app will be available at http://localhost:3100

The package is designed to be self-contained. The only external dependency 
beyond the files included is the Firebase emulator CLI, which can be installed 
with 
pm install -g firebase-tools if not already present.

## Notes

- Data lives only in the demo-shiftchange-v2 emulators. Production is never touched.
- All four technicians are identical: ole: technician, no seniority, no lead.
- "Lead"/"Support" only exists per task assignment.
- The package includes checkpoint exports (eady-export) for instant warm start.
- If ports 8080/9099 are already in use, close stale terminals first.
- For the full password-change demonstration, create a new technician account 
  via the admin panel with Temp-<password> as the password.
