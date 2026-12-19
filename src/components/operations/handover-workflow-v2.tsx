"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { EqualHandoverReportState } from "@/lib/operations/equal-handover-report-firestore";
import type { EqualHandoverReportV2Content } from "@/types/handover-report-v2";
import { reportAttendanceLabels, reportNoticeCategory } from "@/lib/operations/handover-report-attendance-view";
import { PasswordInput } from "@/components/ui/password-input";
import { InlineLoading } from "@/components/layout/inline-loading";

import { IncomingAcceptanceAtomicPanel } from "./incoming-acceptance-atomic";
import {
  HandoverSessionNotice,
  IncomingIdentityPicker,
  type ConsoleIncomingIdentity,
  type HandoverSessionOutcome,
} from "./handover-console-session";
import { HandoverSectionA } from "./handover-section-a";
import { StationLogo } from "@/components/stations/station-logo";
const field = "block w-full rounded-lg border bg-transparent p-2";

// Visual vocabulary for this screen. Everything is built from the shared theme
// tokens so the light and dark palettes stay in step; the tones below add the
// colour coding the raw evidence needs (state, side, severity) instead of
// printing one long wall of body text.
const panel = "rounded-2xl border border-[var(--border)] bg-[var(--surface)]";
const panelMuted = "rounded-xl border border-[var(--border)] bg-[var(--elevated)]";
const eyebrow = "text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]";
const primaryButton = "btn-accent inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";

function lifecycleTone(status: string): string {
  switch (status) {
    case "collecting_confirmations":
      return "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300";
    case "awaiting_incoming_acceptance":
      return "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300";
    case "completed":
      return "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300";
    case "cancelled":
    case "superseded":
      return "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300";
    default:
      return "bg-[var(--elevated)] text-[var(--muted)]";
  }
}

function participantTone(state: string): string {
  switch (state) {
    case "confirmed":
      return "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300";
    case "absent":
      return "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300";
    default:
      return "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300";
  }
}

function observationTone(status: string | null): string {
  switch (status) {
    case "on_air":
      return "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300";
    case "degraded":
      return "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300";
    case "off_air":
      return "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300";
    default:
      return "bg-[var(--elevated)] text-[var(--muted)]";
  }
}

function severityTone(severity: string): string {
  return severity === "high" || severity === "critical"
    ? "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300"
    : severity === "medium"
      ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"
      : "bg-[var(--elevated)] text-[var(--muted)]";
}

const POSITION_LABELS: { position: string; side: "outgoing" | "incoming"; label: string }[] = [
  { position: "outgoing_tech_a", side: "outgoing", label: "Outgoing technician A" },
  { position: "outgoing_tech_b", side: "outgoing", label: "Outgoing technician B" },
  { position: "incoming_tech_a", side: "incoming", label: "Incoming technician A" },
  { position: "incoming_tech_b", side: "incoming", label: "Incoming technician B" },
];

const accraFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Accra",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function accra(value: string | null): string {
  if (value === null) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : accraFormat.format(date);
}

export function EqualHandoverWorkflowV2({ uid, initialState, atomicAcceptanceEnabled }: { uid: string; initialState: EqualHandoverReportState; atomicAcceptanceEnabled: boolean }) {
  const router = useRouter();
  const [state, setState] = useState(initialState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);

  const { aggregate, guard, preparation, frozenReport, live, preparationDrifted, readiness } = state;
  const isOutgoing = aggregate.identity.outgoingTechnicianIds.includes(uid);
  const isIncoming = aggregate.identity.incomingTechnicianIds.includes(uid);
  const content: EqualHandoverReportV2Content = (frozenReport?.content ?? preparation?.content ?? live.content);
  // The last page of the A–E form is a shared console: whoever is signed in may
  // hand it to one of the TWO reserved incoming identities, and only those two
  // are ever offered. An incoming technician starts on their own identity; an
  // outgoing console must name the person accepting before anything is read.
  const [acceptingUid, setAcceptingUid] = useState(() => (isIncoming ? uid : ""));
  // Identity-scoped local receipts: a committed acceptance stays closed for that
  // person even when its status can no longer be re-read from this console.
  const [acceptedUids, setAcceptedUids] = useState<string[]>([]);
  const [acceptedSession, setAcceptedSession] = useState<{ session: HandoverSessionOutcome; label: string } | null>(null);
  const incomingIdentities: ConsoleIncomingIdentity[] = aggregate.identity.incomingTechnicianIds.map((id, index) => {
    const participant = content.participants.find((item) => item.uid === id && item.side === "incoming");
    return { uid: id, label: `${participant?.name ?? "Unnamed technician"} (incoming technician ${index === 0 ? "A" : "B"})` };
  });
  const participantName = (participantUid: string) =>
    content.participants.find((participant) => participant.uid === participantUid)?.name ?? "Unnamed technician";
  const outgoingStaffNames = aggregate.identity.outgoingTechnicianIds.map(participantName);
  const incomingStaffNames = aggregate.identity.incomingTechnicianIds.map(participantName);
  const declaredLateReasons: Record<string, string> = Object.fromEntries(
    aggregate.absences
      .filter((item) => item.absenceType === "not_yet_in" && aggregate.identity.incomingTechnicianIds.includes(item.technicianUid))
      .map((item) => [item.technicianUid, item.reason]),
  );
  const base = `/api/operations/shifts/${encodeURIComponent(aggregate.identity.outgoingShiftId)}/handover/v2`;
  const run = async (path: string, method: "POST" | "DELETE", body: Record<string, unknown>, success: string) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "The v2 report action failed.");
      setNotice(success);
      const refreshed = await fetch(`${base}/report`, { headers: { Accept: "application/json" } });
      const refreshResult = await refreshed.json();
      if (refreshed.ok && refreshResult.success) setState(refreshResult.report);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The v2 report action failed.");
    } finally {
      lock.current = false; setBusy(false);
    }
  };

  // Read-only refresh of the authoritative report state, shared with the
  // atomic acceptance panel so its success/failure display always reflects
  // persisted evidence rather than an optimistic local guess.
  const refreshReport = async () => {
    const refreshed = await fetch(`${base}/report`, { headers: { Accept: "application/json" } });
    const refreshResult = await refreshed.json();
    if (refreshed.ok && refreshResult.success) setState(refreshResult.report);
    router.refresh();
  };

  const prepare = async (form: HTMLFormElement) => {
    const values = new FormData(form);
    const reason = String(values.get("reason") ?? "").trim();
    await run("/report", "POST", { reason: reason || null }, preparation ? "Report re-prepared for review." : "Consolidated report prepared for review.");
  };

  const declareAbsence = async (form: HTMLFormElement) => {
    const values = new FormData(form);
    const technicianUid = String(values.get("subject") ?? "");
    const subject = content.participants.find((item) => item.uid === technicianUid);
    const departure = String(values.get("departure") ?? "");
    await run("/absence", "POST", {
      technicianUid,
      absenceType: subject?.side === "outgoing" ? "absent_left_office" : "not_yet_in",
      reason: String(values.get("reason") ?? ""),
      reportedDepartureTime: subject?.side === "outgoing" && departure ? new Date(departure).toISOString() : null,
      expectedRevision: aggregate.revision,
      expectedSnapshotHash: state.snapshotHash,
    }, "Absence declaration recorded. Re-prepare the report to include it.");
  };

  const clearAbsence = (technicianUid: string) => run("/absence", "DELETE", {
    technicianUid,
    expectedRevision: aggregate.revision,
    expectedSnapshotHash: state.snapshotHash,
  }, "Absence declaration cleared. Re-prepare the report to include the change.");

  const freeze = async (form: HTMLFormElement) => {
    if (!preparation || !guard) return;
    const values = new FormData(form);
    const correctionNote = String(values.get("correctionNote") ?? "").trim();
    await run("/report/freeze", "POST", {
      expectedRevision: aggregate.revision,
      expectedSnapshotHash: state.snapshotHash,
      expectedGuardRevision: guard.guardRevision,
      expectedFencingEpoch: guard.fencingEpoch,
      preparationRevision: preparation.preparationRevision,
      contentDigest: preparation.contentDigest,
      evidenceSnapshotHash: preparation.evidenceSnapshotHash,
      workSnapshotVersion: preparation.workSnapshotVersion,
      reason: String(values.get("reason") ?? ""),
      correctionNote: correctionNote || null,
    }, frozenReport ? "Corrected report frozen as a new immutable version." : "Report frozen. It is now immutable.");
  };

  // §4 — confirming is a personal act: the participant submits their OWN
  // current password, verified server-side outside any transaction. For an
  // outgoing participant that verified password also finalizes their personal
  // confirmation attendance evidence. The password lives only in the transient
  // form field, is never logged, and is cleared as soon as the request settles.
  const confirmSelf = async (form: HTMLFormElement) => {
    const password = String(new FormData(form).get("password") ?? "");
    if (!password) { setError("Your password is required to confirm this handover."); return; }
    try {
      await run("/confirmation", "POST", {
        expectedRevision: aggregate.revision,
        expectedSnapshotHash: state.snapshotHash,
        password,
      }, "Your personal confirmation has been recorded.");
    } finally {
      form.reset();
    }
  };

  // The two-stage lifecycle (§1 addendum) replaces M07's atomic transfer. The
  // outgoing commit closes the reviewed handover into `awaiting_incoming_acceptance`
  // without creating any shift, membership or attendance; the incoming
  // acceptance is what activates the reserved shift with the technician's own
  // password. Closing the handover is an outgoing action taken as that person,
  // so the committing technician submits their OWN current password too. The
  // button enable state below is only a display convenience — the server
  // re-derives every authority and prerequisite inside its own transaction
  // (§10), so a client-forged flag cannot bypass either step.
  const reviewedBinding = () => ({
    expectedRevision: aggregate.revision,
    expectedSnapshotHash: state.snapshotHash,
    expectedGuardRevision: guard?.guardRevision ?? 0,
    expectedFencingEpoch: guard?.fencingEpoch ?? 0,
  });

  const commitOutgoing = async (form: HTMLFormElement) => {
    if (lock.current || !guard) return;
    const password = String(new FormData(form).get("password") ?? "");
    if (!password) { setError("Your password is required to commit this handover."); return; }
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`${base}/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...reviewedBinding(), password }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "The v2 handover commit failed.");
      setNotice(result.replayed
        ? "This handover was already committed — an incoming technician must now accept with their own password."
        : "Committed for incoming acceptance. The incoming shift activates only when a reserved incoming technician accepts with their own password.");
      const refreshed = await fetch(`${base}/report`, { headers: { Accept: "application/json" } });
      const refreshResult = await refreshed.json();
      if (refreshed.ok && refreshResult.success) setState(refreshResult.report);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The v2 handover commit failed.");
    } finally {
      form.reset();
      lock.current = false; setBusy(false);
    }
  };

  // §4 — the accept console submits the SELECTED incoming technician's OWN
  // current password, verified server-side outside any transaction, and always
  // names that technician: accepting signs them in on this shared console.
  const acceptIncoming = async (form: HTMLFormElement) => {
    if (lock.current || !guard) return;
    if (!acceptingUid) { setError("Select the incoming technician who is accepting at this console."); return; }
    const values = new FormData(form);
    const password = String(values.get("password") ?? "");
    if (!password) { setError("Your password is required to accept this handover."); return; }
    const submittingUid = acceptingUid;
    const label = incomingIdentities.find((identity) => identity.uid === submittingUid)?.label ?? "selected incoming technician";
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`${base}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...reviewedBinding(), technicianUid: submittingUid, password }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "The v2 handover acceptance failed.");
      // §12 — the notice NEVER claims an activated shift until the server has
      // confirmed the committed operation; the status below is the authoritative
      // outcome returned by the accept route.
      if (result.status === "ACTIVATED") {
        setNotice(`Handover accepted. The incoming shift is now active from ${accra(result.receipt?.activatedAt ?? null)}.`);
      } else if (result.status === "JOINED") {
        setNotice("Joined the active incoming shift. Attendance is recorded independently at the acceptance clock.");
      } else if (result.status === "ALREADY_JOINED") {
        setNotice("This acceptance is already recorded — no duplicate shift or attendance was created.");
      } else {
        setNotice("Handover acceptance succeeded.");
      }
      setAcceptedUids((current) => current.includes(submittingUid) ? current : [...current, submittingUid]);
      if (result.session) setAcceptedSession({ session: result.session as HandoverSessionOutcome, label });
      // The acceptance may have replaced this console session. Re-reading the
      // report through a session that was just revoked would only fail.
      if (result.session?.issued === false) return;
      const refreshed = await fetch(`${base}/report`, { headers: { Accept: "application/json" } });
      const refreshResult = await refreshed.json();
      if (refreshed.ok && refreshResult.success) setState(refreshResult.report);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The v2 handover acceptance failed.");
    } finally {
      // The credential never outlives the request.
      const passwordInput = form.elements.namedItem("password");
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = "";
      lock.current = false; setBusy(false);
    }
  };

  const absence = aggregate.absences[0] ?? null;
  // A position is the participant's exact slot, not just their side: index 0 of
  // the outgoing pair is outgoing_tech_a and index 1 is outgoing_tech_b (and the
  // same for the incoming pair), so each technician maps to exactly one position.
  const outgoingIds = aggregate.identity.outgoingTechnicianIds;
  const incomingIds = aggregate.identity.incomingTechnicianIds;
  const myPosition =
    outgoingIds[0] === uid ? "outgoing_tech_a"
      : outgoingIds[1] === uid ? "outgoing_tech_b"
        : incomingIds[0] === uid ? "incoming_tech_a"
          : incomingIds[1] === uid ? "incoming_tech_b"
            : null;
  const myConfirmation = myPosition ? aggregate.confirmations.find((c) => c.position === myPosition) : undefined;
  const myAbsence = myPosition ? aggregate.absences.find((a) => a.position === myPosition) : undefined;

  const participantState = (position: string) => {
    if (aggregate.confirmations.some((c) => c.position === position)) return "confirmed";
    if (aggregate.absences.some((a) => a.position === position)) return "absent";
    return "awaiting_confirmation";
  };

  const canConfirm = myPosition !== null && !myConfirmation && !myAbsence &&
    aggregate.lifecycleStatus === "collecting_confirmations" && aggregate.reportBinding !== null;

  const isAwaitingAcceptance = aggregate.lifecycleStatus === "awaiting_incoming_acceptance";
  const isCompleted = aggregate.lifecycleStatus === "completed";
  const isConfirmedOutgoing = isOutgoing && myConfirmation !== undefined;
  const blockers = content.completeness.blockers;
  // Display prerequisite only — never a substitute for the server's own
  // authorization: a personally confirmed outgoing technician, a bound and
  // current frozen report, satisfied readiness and no visible blockers.
  const canCommit = isConfirmedOutgoing && guard !== null &&
    aggregate.lifecycleStatus === "collecting_confirmations" && aggregate.reportBinding !== null &&
    readiness.ready && blockers.length === 0 && !preparationDrifted;

  // The commit panel doubles as the checklist it gates on: each row shows its own
  // satisfied or outstanding state, so the disabled button always explains itself.
  const commitChecks: { ok: boolean; text: string }[] = [
    {
      ok: aggregate.reportBinding !== null,
      text: aggregate.reportBinding !== null ? "Consolidated report frozen" : "Consolidated report not frozen yet",
    },
    {
      ok: myConfirmation !== undefined,
      text: myConfirmation ? "You have personally confirmed this handover" : "You must personally confirm this handover first",
    },
    {
      ok: readiness.confirmedCount >= readiness.requiredConfirmations,
      text: `Confirmations: ${readiness.confirmedCount}/${readiness.requiredConfirmations} · supported absences: ${readiness.absenceCount}/${readiness.supportedAbsences}`,
    },
    {
      ok: blockers.length === 0,
      text: blockers.length === 0 ? "No report completeness blockers" : `${blockers.length} blocker(s) must be resolved`,
    },
    {
      ok: !preparationDrifted,
      text: preparationDrifted ? "Sources changed since review — re-prepare and freeze" : "Review is current",
    },
  ];
  // The acceptance console is available to ANY participant of the reserved pair,
  // because it is a shared console: an outgoing technician hands it over by
  // letting one of the two reserved incoming identities accept here.
  const isConsoleParticipant = isOutgoing || isIncoming;
  const canAccept = isConsoleParticipant && guard !== null && acceptingUid !== "" &&
    !acceptedUids.includes(acceptingUid) && (isAwaitingAcceptance || isCompleted);

  const pendingParticipants = POSITION_LABELS.filter(
    ({ position }) => participantState(position) === "awaiting_confirmation",
  );
  const collecting = aggregate.lifecycleStatus === "collecting_confirmations";
  let nextStep = "Review the handover evidence below.";
  let action: { label: string; target: string } | undefined;

  if (isCompleted) {
    nextStep = "The incoming shift has been activated.";
    if (isIncoming && guard) {
      nextStep += " Check your acceptance status below.";
      action = { label: "View acceptance", target: "handover-acceptance" };
    }
  } else if (isAwaitingAcceptance) {
    nextStep = "Waiting for a reserved incoming technician to accept and activate the next shift.";
    if (isConsoleParticipant && guard) {
      action = { label: "Go to acceptance", target: "handover-acceptance" };
    }
  } else if (collecting) {
    if (!aggregate.reportBinding || preparationDrifted) {
      nextStep = preparationDrifted
        ? "The evidence changed. The outgoing team needs to review and freeze an updated report."
        : "The outgoing team needs to freeze the report before participants can confirm.";
      if (isOutgoing) {
        action = { label: "Go to report preparation", target: "handover-preparation" };
      }
    } else if (canConfirm) {
      nextStep = "Review the frozen report and record your own confirmation.";
      action = { label: "Go to your confirmation", target: "handover-confirmation" };
    } else if (canCommit) {
      nextStep = "The handover is ready for you to commit for incoming acceptance.";
      action = { label: "Go to commit", target: "handover-commit" };
    } else if (pendingParticipants.length > 0) {
      nextStep = "Waiting for participant confirmations or supported absences.";
    } else if (!readiness.ready || blockers.length > 0 || !guard) {
      nextStep = "The outgoing team needs to resolve the remaining readiness checks.";
    } else {
      nextStep = "Waiting for a confirmed outgoing technician to commit the handover.";
    }
  }

  return <div className="space-y-6">
    {busy && <div className="print:hidden"><InlineLoading label="Updating handover" /></div>}
    <header className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[var(--accent)] via-[var(--accent)] to-[var(--signal-blue)]" />
      <div className="pl-3 sm:pl-4">
        <p className={eyebrow}>Technician handover · protocol v2</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Equal-technician handover report</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full px-3 py-1 font-semibold capitalize ${lifecycleTone(aggregate.lifecycleStatus)}`}>
            {aggregate.lifecycleStatus.replaceAll("_", " ")}
          </span>
          <span className="rounded-full border border-[var(--border)] px-3 py-1 font-medium text-[var(--muted)]">
            Revision {aggregate.revision}
          </span>
          <span className={`rounded-full px-3 py-1 font-medium ${guard ? "bg-[var(--elevated)] text-[var(--foreground)]" : "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300"}`}>
            {guard ? "Guard active" : "Guard unavailable"}
          </span>
        </div>
        <dl className="mt-4 grid gap-3 rounded-xl bg-[var(--elevated)] p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className={eyebrow}>Scheduled window</dt>
            <dd className="mt-1 font-medium">{accra(aggregate.reservation.scheduledStart)} – {accra(aggregate.reservation.scheduledEnd)}</dd>
          </div>
          <div>
            <dt className={eyebrow}>Time zone</dt>
            <dd className="mt-1">Africa/Accra (GMT)</dd>
          </div>
        </dl>
      </div>
    </header>

    <HandoverSectionA
      shiftDate={content.staff.shiftDate}
      shiftType={content.staff.shiftType}
      handoverStartedAt={content.staff.handoverStartedAt}
      outgoingStaff={outgoingStaffNames}
      incomingStaff={incomingStaffNames}
      engineeringLocation={content.staff.engineeringLocation}
    />

    <section aria-labelledby="handover-next-step" className={`${panel} p-5`}>
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--foreground)] text-base font-bold text-[var(--background)]">→</span>
        <div className="min-w-0 flex-1">
          <h2 id="handover-next-step" className={eyebrow}>Next step</h2>
          <p className="mt-1 text-base font-semibold">{nextStep}</p>
          {collecting && pendingParticipants.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-[var(--muted)]">Awaiting confirmation:</span>
              {pendingParticipants.map(({ label, position }) => (
                <span key={position} className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
                  {position === myPosition ? `${label} (you)` : label}
                </span>
              ))}
            </div>
          )}
          {action && (
            <a href={`#${action.target}`} className={`${primaryButton} mt-4`}>
              {action.label}
            </a>
          )}
        </div>
      </div>
    </section>

    {isCompleted && <section aria-label="Handover activated" className="space-y-2 rounded-2xl border border-emerald-600/40 bg-emerald-50 p-5 text-sm text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100">
      <h2 className="text-base font-semibold">Handover activated</h2>
      <p>This equal-technician handover is complete. The outgoing shift is closed and the incoming shift was activated by the first reserved incoming technician&rsquo;s password acceptance. Every subsequent incoming acceptance joins the same active shift with its own independent attendance clock.</p>
      <p>Frozen report {frozenReport ? `version ${frozenReport.version}` : "unavailable"} · guard {guard ? "active" : "unavailable"}. This record is immutable; further acceptance attempts replay this result.</p>
    </section>}

    {isAwaitingAcceptance && <section aria-label="Awaiting incoming acceptance" className="space-y-2 rounded-2xl border border-sky-600/40 bg-sky-50 p-5 text-sm text-sky-950 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-100">
      <h2 className="text-base font-semibold">Awaiting incoming acceptance</h2>
      <p>The outgoing pair has committed this handover. The reserved incoming shift has NOT been created yet — an incoming technician must now accept with their OWN current password, and that first authorized acceptance is what activates the shift exactly once.</p>
      <p>The outgoing shift remains handover_pending and continues to own the operational slot until acceptance; no shift, membership or attendance is fabricated while acceptance is pending.</p>
    </section>}

    <section aria-label="Handover readiness" className={`${panel} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <h2 className="text-base font-semibold">Readiness</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${readiness.ready ? participantTone("confirmed") : "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300"}`}>
          {readiness.ready ? "Ready" : "Not ready"}
        </span>
      </div>
      <div className="px-5 pt-3">
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--elevated)]" role="presentation">
          <div
            className={`h-full rounded-full transition-all ${readiness.ready ? "bg-emerald-500" : "bg-[var(--accent)]"}`}
            style={{ width: `${Math.round((readiness.confirmedCount / Math.max(readiness.requiredConfirmations, 1)) * 100)}%` }}
          />
        </div>
        <p className="mt-2 text-sm">
          Confirmed {readiness.confirmedCount} of {readiness.requiredConfirmations} · absences {readiness.absenceCount} of {readiness.supportedAbsences} supported · report {readiness.boundReportId ? `v${readiness.boundReportVersion} (newest v${readiness.newestReportVersion})` : "not frozen"}.
        </p>
      </div>
      <div className="space-y-3 px-5 pb-5 pt-3 text-sm">
        {!readiness.ready && <ul className="flex flex-wrap gap-2">{readiness.reasons.map((reason) => (
          <li key={reason} className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-medium text-rose-900 dark:bg-rose-950 dark:text-rose-300">
            {reason.replaceAll("_", " ")}
          </li>
        ))}</ul>}
        <p className="text-xs italic text-[var(--muted)]">Readiness is derived from authoritative evidence and is not a completed handover or a transfer authorization.</p>
      </div>
    </section>

    {myPosition && !isCompleted && !isAwaitingAcceptance && <section id="handover-confirmation" className={`scroll-mt-24 ${panel} border-l-4 ${canConfirm ? "border-l-[var(--accent)]" : "border-l-[var(--border)]"} p-5 space-y-3 text-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Your confirmation</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${participantTone(participantState(myPosition))}`}>
          {participantState(myPosition).replaceAll("_", " ")}
        </span>
      </div>
      <p className="text-[var(--muted)]">Position: <span className="font-medium text-[var(--foreground)]">{POSITION_LABELS.find((item) => item.position === myPosition)?.label}</span></p>
      {myConfirmation && <p className="rounded-xl bg-emerald-100 px-3 py-2 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">You personally confirmed at {accra(myConfirmation.confirmedAt)} against the frozen report version bound to your confirmation.</p>}
      {myAbsence && <p className="rounded-xl bg-rose-100 px-3 py-2 text-rose-900 dark:bg-rose-950 dark:text-rose-200">A colleague recorded you as {myAbsence.absenceType.replaceAll("_", " ")}; an absence is not a personal confirmation.</p>}
      {canConfirm && <form className="grid max-w-md gap-3" onSubmit={event => { event.preventDefault(); void confirmSelf(event.currentTarget as HTMLFormElement); }}>
        <p className="rounded-xl bg-[var(--elevated)] p-3 text-[var(--muted)]">Confirming is a personal act: it requires <strong className="text-[var(--foreground)]">your own current password</strong>, verified server-side before any write and never stored, logged or included in a receipt (§4). A colleague or a supervisor cannot confirm for you.</p>
        <label className="text-sm">Your current password<PasswordInput className={field} name="password" autoComplete="current-password" required maxLength={256}/></label>
        <button disabled={busy} className={`${primaryButton} w-fit`}>{busy ? "Working…" : "Confirm this handover for myself"}</button>
      </form>}
      {aggregate.reportBinding === null && <p className="rounded-xl bg-amber-100 px-3 py-2 text-amber-900 dark:bg-amber-950 dark:text-amber-200">Confirmation is available only after the consolidated report is frozen.</p>}
    </section>}

    <section aria-label="Participant confirmations" className={`${panel} overflow-hidden`}>
      <div className="px-5 pt-5">
        <p className={eyebrow}>Participants</p>
        <h2 className="mt-1 text-lg font-semibold">Participant confirmations</h2>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-[var(--elevated)] text-[var(--muted)]"><tr>
            <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide">Participant</th>
            <th className="px-3 py-3 text-xs font-semibold uppercase tracking-wide">Side</th>
            <th className="px-3 py-3 text-xs font-semibold uppercase tracking-wide">Technician</th>
            <th className="px-3 py-3 text-xs font-semibold uppercase tracking-wide">State</th>
            <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide">Report binding</th>
          </tr></thead>
          <tbody className="divide-y divide-[var(--border)]">{POSITION_LABELS.map((item) => {
            const confirmation = aggregate.confirmations.find((c) => c.position === item.position);
            const positionAbsence = aggregate.absences.find((a) => a.position === item.position);
            const uidFor = item.side === "outgoing" ? aggregate.identity.outgoingTechnicianIds : aggregate.identity.incomingTechnicianIds;
            const technicianUid = (item.position === "outgoing_tech_a" || item.position === "incoming_tech_a") ? uidFor[0] : uidFor[1];
            const technician = content.participants.find((participant) => participant.uid === technicianUid)?.name ?? "Unnamed technician";
            const isMe = technicianUid === uid;
            return <tr key={item.position} className={isMe ? "bg-[var(--elevated)]" : undefined}>
              <td className="px-5 py-3 align-top">
                <span className="font-medium">{item.label}</span>
                {isMe && <span className="ml-2 rounded-full bg-[var(--foreground)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--background)]">you</span>}
              </td>
              <td className="px-3 py-3 align-top">
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.side === "outgoing" ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" : "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300"}`}>{item.side}</span>
              </td>
              <td className="px-3 py-3 align-top">{technicianUid === uid ? `${technician} (you)` : technician}</td>
              <td className="px-3 py-3 align-top">
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${participantTone(participantState(item.position))}`}>{participantState(item.position).replaceAll("_", " ")}</span>
              </td>
              <td className="px-5 py-3 align-top">
                {confirmation
                  ? <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">bound</span>
                  : positionAbsence
                    ? <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-medium text-rose-900 dark:bg-rose-950 dark:text-rose-300">{positionAbsence.absenceType.replaceAll("_", " ")}</span>
                    : <span className="text-[var(--muted)]">—</span>}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>

    {frozenReport && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-600/30 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-100">
      <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">v{frozenReport.version}</span>
      <p>Frozen report version {frozenReport.version}{frozenReport.supersedesReportId ? " (supersedes an earlier version)" : ""} frozen by {content.participants.find((participant) => participant.uid === frozenReport.frozenBy)?.name ?? "an unavailable profile"} at {accra(frozenReport.frozenAt)}.</p>
    </div>}
    {preparationDrifted && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-600/40 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
      <span className="rounded-full bg-amber-600 px-2.5 py-1 text-xs font-bold text-white">Drift</span>
      <p>The authoritative sources changed since the last preparation. Re-prepare and review the consolidated report before freezing.</p>
    </div>}
    {!preparation && !preparationDrifted && !frozenReport && <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--elevated)] px-4 py-3 text-sm text-[var(--muted)]">No preparation exists yet. Prepare the consolidated report to begin the review.</div>}
    {notice && <p className="rounded-xl border border-emerald-600/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</p>}
    {error && <p role="alert" className="rounded-xl border border-rose-600/30 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}

    {isOutgoing && !isCompleted && !isAwaitingAcceptance && <section id="handover-preparation" className={`scroll-mt-24 ${panel} space-y-4 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Outgoing technician actions</h2>
        <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--muted)]">Technicians only</span>
      </div>

      <div className={`${panelMuted} space-y-3 p-4`}>
        <div>
          <p className={eyebrow}>Step 1 · compile</p>
          <h3 className="mt-1 font-semibold">Prepare the consolidated report</h3>
        </div>
        <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void prepare(event.currentTarget as HTMLFormElement); }}>
          <label className="text-sm">Optional preparation note<input className={field} name="reason" maxLength={2000} placeholder="Why this revision is being prepared"/></label>
          <button disabled={busy || aggregate.lifecycleStatus !== "collecting_confirmations"} className={`${primaryButton} w-fit`}>{busy ? "Working…" : preparationDrifted || !preparation ? "Prepare consolidated report" : "Re-prepare identical report"}</button>
        </form>
      </div>

      <div className={`${panelMuted} space-y-3 p-4`}>
        <div>
          <p className={eyebrow}>Optional · exception</p>
          <h3 className="mt-1 font-semibold">Record a colleague&rsquo;s absence</h3>
          <p className="mt-1 text-xs text-[var(--muted)]">Declared by a colleague, never self. At most one supported absence.</p>
        </div>
        <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void declareAbsence(event.currentTarget as HTMLFormElement); }}>
          <label className="text-sm">Absent colleague<select className={field} name="subject" required>
            <option value="">Select participant</option>
            {content.participants.filter(item => item.uid !== uid).map(item => <option key={item.uid} value={item.uid}>{item.name ?? "Unnamed technician"} ({item.side})</option>)}
          </select></label>
          <label className="text-sm">Reason<input className={field} name="reason" required maxLength={1000}/></label>
          <label className="text-sm">Reported departure time (outgoing absences only)<input className={field} name="departure" type="datetime-local"/></label>
          <button disabled={busy} className={`${primaryButton} w-fit`}>Declare absence</button>
        </form>
        {absence && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-600/30 bg-rose-50 px-3 py-2 text-sm text-rose-950 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-100">
          <span>Declared: <strong>{absence.absenceType.replaceAll("_", " ")}</strong> · {content.participants.find((participant) => participant.uid === absence.technicianUid)?.name ?? "Unnamed technician"}</span>
          <button disabled={busy} className="rounded-lg border border-current px-3 py-1.5 text-xs font-semibold disabled:opacity-50" onClick={() => void clearAbsence(absence.technicianUid)}>Clear declaration</button>
        </div>}
      </div>

      <div className={`${panelMuted} space-y-3 p-4`}>
        <div>
          <p className={eyebrow}>Step 2 · lock</p>
          <h3 className="mt-1 font-semibold">Freeze the report</h3>
          <p className="mt-1 text-xs text-[var(--muted)]">Freezing locks the reviewed evidence as an immutable version. Re-freezing later invalidates every confirmation already recorded.</p>
        </div>
        <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void freeze(event.currentTarget as HTMLFormElement); }}>
          <label className="text-sm">Freeze reason<input className={field} name="reason" required maxLength={1000}/></label>
          {frozenReport && <label className="text-sm">Correction note (required for a later version)<input className={field} name="correctionNote" required maxLength={4000}/></label>}
          <button disabled={busy || !preparation || preparationDrifted || !guard || aggregate.lifecycleStatus !== "collecting_confirmations"} className={`${primaryButton} w-fit`}>Review complete — freeze report</button>
        </form>
      </div>

      <p className="text-sm text-[var(--muted)]">Confirm the handover for yourself using the &ldquo;Your confirmation&rdquo; section above.</p>
    </section>}

    {isOutgoing && !isCompleted && !isAwaitingAcceptance && <section id="handover-commit" aria-label="Commit for incoming acceptance" className={`scroll-mt-24 ${panel} space-y-4 border-l-4 ${canCommit ? "border-l-emerald-500" : "border-l-[var(--accent)]"} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Commit for incoming acceptance</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${canCommit ? participantTone("confirmed") : "bg-[var(--elevated)] text-[var(--muted)]"}`}>
          {canCommit ? "All prerequisites met" : "Prerequisites outstanding"}
        </span>
      </div>

      <ul className="grid gap-2 text-sm">{commitChecks.map((check) => <li key={check.text} className="flex items-start gap-3">
        <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${check.ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}`}>{check.ok ? "✓" : "○"}</span>
        <span className={check.ok ? undefined : "text-[var(--muted)]"}>{check.text}</span>
      </li>)}</ul>

      {!isConfirmedOutgoing && <p className="rounded-xl bg-[var(--elevated)] px-3 py-2 text-sm text-[var(--muted)]">Only an outgoing technician who has personally confirmed (not declared absent) can commit this handover for incoming acceptance.</p>}

      <form className="grid max-w-md gap-3" onSubmit={event => { event.preventDefault(); void commitOutgoing(event.currentTarget as HTMLFormElement); }}>
        <label className="text-sm">Your current password<PasswordInput className={field} name="password" autoComplete="current-password" required maxLength={256}/></label>
        <button
          disabled={!canCommit || busy}
          className={`${primaryButton} w-fit`}
        >{busy ? "Working…" : "Commit handover — await incoming acceptance"}</button>
      </form>
      {!canCommit && !busy && <p className="text-sm text-[var(--muted)]">Committing is available only when every prerequisite above is satisfied.</p>}
      <p className="rounded-xl bg-[var(--elevated)] p-3 text-xs text-[var(--muted)]">Committing closes the handover as <em>you</em>, so it requires your own current password; the password is verified server-side before any write and is never stored, logged or included in the commitment receipt. This display gate is not an authorization: the server re-derives your authority, the reviewed evidence, readiness and completeness inside its own transaction and can still reject the request even when this button is enabled. Committing does NOT create the incoming shift — that only happens on a reserved incoming technician&rsquo;s own password acceptance.</p>
      {!isConfirmedOutgoing && !myConfirmation && !myAbsence && myPosition && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">You have not confirmed yet — use the confirmation section above.</p>}
    </section>}

    {isConsoleParticipant && (isAwaitingAcceptance || isCompleted) && <div id="handover-acceptance" className="scroll-mt-24">{atomicAcceptanceEnabled
      ? <IncomingAcceptanceAtomicPanel
          base={base}
          consoleUid={uid}
          incomingIdentities={incomingIdentities}
          declaredLateReasons={declaredLateReasons}
          scheduledStart={aggregate.reservation.scheduledStart}
          lifecycleSignature={`${aggregate.lifecycleStatus}:${aggregate.revision}:${state.snapshotHash}`}
          onAuthoritativeChange={refreshReport}
        />
      : <section aria-label="Accept handover" className="space-y-3 rounded-2xl border border-emerald-600/40 bg-emerald-50 p-5 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100">
        <h2 className="text-lg font-semibold">Accept handover with a password</h2>
        <p className="text-sm">
          {isAwaitingAcceptance
            ? <>This is the shared console. The selected reserved incoming technician accepts with <strong>their own current password</strong>; that acceptance activates the reserved incoming shift exactly once and records <em>their</em> attendance at the authoritative acceptance clock. Their partner joins the same active shift when they accept later.</>
            : <>The incoming shift is already active. Accepting joins that same shift with an independent attendance time; the first technician&rsquo;s clock is never overwritten and no new shift is created.</>}
        </p>
        <p className="text-sm opacity-80">The password is verified server-side before any write and is never stored, logged, or included in the audit receipt (§4). A supervisor or an outgoing technician cannot accept this handover for the incoming technician (§10). The accepting technician is signed in on this console by their acceptance.</p>
        <IncomingIdentityPicker
          identities={incomingIdentities}
          value={acceptingUid}
          disabled={busy}
          onChange={(identityUid) => { setAcceptingUid(identityUid); setError(""); setNotice(""); }}
        />
        {canAccept && <form className="grid max-w-md gap-3" onSubmit={event => { event.preventDefault(); void acceptIncoming(event.currentTarget as HTMLFormElement); }}>
          <label className="text-sm">{incomingIdentities.find((identity) => identity.uid === acceptingUid)?.label ?? "Select an incoming technician"}&rsquo;s own current password<PasswordInput className={field} name="password" autoComplete="current-password" required maxLength={256}/></label>
          <button disabled={busy} className={`${primaryButton} w-fit`}>{busy ? "Working…" : "Accept and start my shift"}</button>
        </form>}
        {acceptedUids.includes(acceptingUid) && <p className="rounded-xl bg-emerald-100 px-3 py-2 text-sm dark:bg-emerald-900/60">This acceptance was recorded from this console. A further attempt for the same technician would replay it.</p>}
        {!canAccept && !acceptedUids.includes(acceptingUid) && <p className="text-sm opacity-80">Acceptance is available only for a reserved incoming technician of this pair on an active reservation.</p>}
        {acceptedSession && <HandoverSessionNotice session={acceptedSession.session} label={acceptedSession.label} />}
      </section>}</div>}

    {!isOutgoing && !isIncoming && <div className="rounded-2xl border border-[var(--border)] bg-[var(--elevated)] p-5 text-sm text-[var(--muted)]">You are not a participant in this reserved pair. This report is read-only for you.</div>}
    {isIncoming && aggregate.lifecycleStatus === "collecting_confirmations" && <div className="rounded-2xl border border-sky-600/40 bg-sky-50 p-5 text-sm text-sky-950 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-100">You are an incoming technician for this reserved pair. Your report view is read-only until the outgoing pair commits the handover. You can confirm this handover for yourself in the &ldquo;Your confirmation&rdquo; section once the report is frozen; accepting and activating the incoming shift becomes available only after the commit.</div>}


    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <p className={eyebrow}>Report content</p>
          <h2 className="mt-1 text-xl font-semibold">{frozenReport ? "Frozen report content (immutable)" : preparation && !preparationDrifted ? "Prepared report (awaiting review)" : "Live consolidated evidence"}</h2>
        </div>
        <p className="rounded-full bg-[var(--elevated)] px-3 py-1 text-xs font-medium text-[var(--muted)]">All times: Africa/Accra (GMT)</p>
      </div>

      <div className={`${panel} p-5`}>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {([
            ["Scheduled start", accra(content.staff.scheduledStart)],
            ["Scheduled end", accra(content.staff.scheduledEnd)],
            ["Actual start", accra(content.staff.actualStart)],
            ["Successor slot generation", String(content.slotLineage.successorGeneration)],
          ] as const).map(([label, value]) => (
            <div key={label} className="rounded-xl bg-[var(--elevated)] p-3">
              <dt className={eyebrow}>{label}</dt>
              <dd className="mt-1 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={`${panel} space-y-4 p-5 text-sm`}>
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden className="size-2.5 rounded-full bg-sky-500" />
          <h3 className="text-base font-semibold">Attendance and absences</h3>
          <span className="rounded-full bg-[var(--elevated)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted)]">{content.attendance.length} technicians</span>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {content.attendance.map(row => {
            const labels = reportAttendanceLabels(row, content.outgoingShiftId);
            const clockText = (value: string | null) =>
              value === null ? (labels.clocks === "Not yet due" ? "Not yet due" : "Unknown") : accra(value);
            const evidence = row.reportingEvidence
              ? `${row.reportingEvidence.kind} · ${row.reportingEvidence.personallyAuthenticated ? "personal" : row.reportingEvidence.attestedByUid ? `attested by ${content.participants.find((participant) => participant.uid === row.reportingEvidence?.attestedByUid)?.name ?? "an unavailable profile"}` : "reporting record only"} · ${accra(row.reportingEvidence.eventTime)}`
              : row.legacyAttendance ? "legacy record (see reporting status)" : "No evidence recorded";
            return (
              <article key={row.position} className={`space-y-3 rounded-xl border border-[var(--border)] border-l-4 bg-[var(--elevated)] p-4 ${row.side === "incoming" ? "border-l-sky-500" : "border-l-[var(--accent)]"}`}>
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">{row.name ?? "Unnamed technician"}</p>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${row.side === "incoming" ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300" : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"}`}>{row.side}</span>
                </header>
                <dl className="grid grid-cols-2 gap-3">
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Reporting</dt><dd className="mt-0.5 font-medium">{labels.reporting}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Worked hours</dt><dd className="mt-0.5 font-medium">{labels.hours}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Clock-in</dt><dd className="mt-0.5 font-medium">{clockText(row.clockIn)}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Clock-out</dt><dd className="mt-0.5 font-medium">{clockText(row.clockOut)}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Clock evidence</dt><dd className="mt-0.5 font-medium">{labels.clocks}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Payable</dt><dd className="mt-0.5 font-medium">{row.payableHours?.replaceAll("_", " ") ?? "—"}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Departure</dt><dd className="mt-0.5 font-medium">{row.departureProvenance?.replaceAll("_", " ") ?? "—"}</dd></div>
                  <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Absence</dt><dd className="mt-0.5 font-medium">{row.absenceDeclared?.replaceAll("_", " ") ?? "—"}</dd></div>
                </dl>
                <p className="break-words rounded-lg bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]">Evidence: {evidence}</p>
              </article>
            );
          })}
        </div>
        <p className="rounded-xl bg-[var(--elevated)] px-3 py-2 text-xs text-[var(--muted)]">Reporting confirmation does not establish personal clock-in, clock-out or worked hours. Unknown clocks and hours remain unknown.</p>
      </div>

      <div className={`${panel} space-y-3 p-5 text-sm`}>
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden className="size-2.5 rounded-full bg-emerald-500" />
          <h3 className="text-base font-semibold">Broadcast operations</h3>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">{content.operations.broadcast.map(item => {
          const status = item.observation ? (item.observation.kind === "broadcast" ? item.observation.status : "observed") : null;
          return <li key={item.stationId} className={`${panelMuted} flex flex-wrap items-center gap-2 px-3 py-2`}>
            <StationLogo stationId={item.stationId} stationName={item.stationName} compact />
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${observationTone(status)}`}>{status ?? "no verified observation"}</span>
            {item.observation && <span className="text-xs text-[var(--muted)]">{accra(item.observation.occurredAt)}</span>}
          </li>;
        })}</ul>
        <p className="rounded-xl bg-[var(--elevated)] px-3 py-2">Outside broadcasts: <strong>{content.operations.completeness.outsideBroadcast.replaceAll("_", " ")}</strong></p>
        <p className="text-xs italic text-[var(--muted)]">A missing fault record is not proof that no faults occurred.</p>
      </div>

      <div className={`${panel} overflow-hidden text-sm`}>
        <details className="group">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="size-2.5 rounded-full bg-indigo-500" />
            <h3 className="text-base font-semibold">Event log</h3>
            <span className="rounded-full bg-[var(--elevated)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">{content.operations.events.length}</span>
            <span aria-hidden className="ml-auto text-xs text-[var(--muted)] transition-transform group-open:rotate-180">▼</span>
          </summary>
          <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {content.operations.events.some(event => event.kind === "outside_broadcast" || event.kind === "no_ob") ? null : <li className="px-5 py-3 text-[var(--muted)]">No OB recorded.</li>}
            {content.operations.events.map(event => {
              const label = event.kind === "incident" ? "fault" : event.kind === "broadcast" ? "broadcast" : event.kind === "outside_broadcast" ? "OB" : "no OB";
              const tone = event.kind === "incident" ? severityTone(event.severity) : event.kind === "broadcast" ? observationTone(event.status) : event.kind === "outside_broadcast" ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300" : "bg-[var(--elevated)] text-[var(--muted)]";
              const detail = event.kind === "incident" ? `${event.title} (${event.severity})` : event.kind === "broadcast" ? `${event.stationName} ${event.status}` : event.kind === "outside_broadcast" ? `OB Name: ${event.title}${event.eventName ? ` · OB Event Name: ${event.eventName}` : ""}` : "No outside broadcast declared";
              return <li key={event.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
                <time className="font-mono text-[11px] text-[var(--muted)]">{accra(event.occurredAt)}</time>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                <span>{detail}</span>
              </li>;
            })}
          </ul>
        </details>
      </div>

      <div className={`${panel} space-y-4 p-5 text-sm`}>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-amber-500" />
            <h3 className="text-base font-semibold">Pending tasks ({content.pendingTasks.length})</h3>
          </div>
          {content.pendingTasks.length === 0 && <p className="text-[var(--muted)]">No pending tasks recorded.</p>}
          <ul className="space-y-2">{content.pendingTasks.map(task => <li key={task.id} className={`${panelMuted} space-y-2 border-l-4 border-l-amber-500 p-3`}>
            <p className="font-semibold">{task.title}</p>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 font-medium text-[var(--muted)]">{task.status.replaceAll("_", " ")}</span>
              <span className={`rounded-full px-2 py-0.5 font-medium ${severityTone(task.priority)}`}>{task.priority}</span>
              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 font-medium text-[var(--muted)]">disposition: {task.disposition.replaceAll("_", " ")}</span>
              {task.carryForwardEligible && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900 dark:bg-sky-950 dark:text-sky-300">carry-forward eligible</span>}
            </div>
          </li>)}</ul>
        </div>
        <div className="space-y-2 border-t border-[var(--border)] pt-4">
          <h3 className="text-base font-semibold">Terminal task evidence ({content.terminalTaskEvidence.length})</h3>
          {content.terminalTaskEvidence.length === 0 && <p className="text-[var(--muted)]">No tasks completed or cancelled during this shift.</p>}
          <ul className="space-y-1 text-xs text-[var(--muted)]">{content.terminalTaskEvidence.map(task => <li key={task.id}>{task.title} · {task.status} · closed {accra(task.updatedAt)}</li>)}</ul>
        </div>
        <p className="break-all rounded-xl bg-[var(--elevated)] px-3 py-2 font-mono text-xs text-[var(--muted)]">Work snapshot {content.workSnapshot.version}</p>
      </div>

      <div className={`${panel} space-y-4 p-5 text-sm`}>
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden className={`size-2.5 rounded-full ${content.completeness.blockers.length > 0 ? "bg-rose-500" : "bg-emerald-500"}`} />
          <h3 className="text-base font-semibold">Completeness</h3>
        </div>
        <div className={`space-y-2 rounded-xl border p-4 ${content.completeness.blockers.length > 0 ? "border-rose-600/30 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-950/40" : panelMuted}`}>
          <p className={`font-semibold ${content.completeness.blockers.length > 0 ? "text-rose-900 dark:text-rose-200" : "text-emerald-800 dark:text-emerald-300"}`}>Blockers ({content.completeness.blockers.length})</p>
          {content.completeness.blockers.length === 0
            ? <p className="text-[var(--muted)]">No blockers.</p>
            : <ul className="list-inside list-disc space-y-1 text-rose-950 dark:text-rose-100">{content.completeness.blockers.map(item => <li key={item}>{item}</li>)}</ul>}
        </div>
        <div className="space-y-3 border-t border-[var(--border)] pt-4">
          <p className="font-semibold">Evidence notices ({content.completeness.warnings.length})</p>
          {["Evidence required", "Not yet due", "Information", "Historical / unclassified"].map(category => {
            const notices = content.completeness.warnings.filter(item => reportNoticeCategory(item) === category);
            return notices.length > 0 && <div key={category} className={`${panelMuted} space-y-1 border-l-4 p-3 ${category === "Evidence required" ? "border-l-rose-500" : category === "Not yet due" ? "border-l-amber-500" : category === "Information" ? "border-l-sky-500" : "border-l-[var(--border)]"}`}><p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{category} ({notices.length})</p><ul className="list-inside list-disc space-y-1">{notices.map(item => <li key={item}>{item}</li>)}</ul></div>;
          })}
        </div>
      </div>

      {content.corrections.length > 0 && <div className="space-y-3 rounded-2xl border border-sky-600/30 bg-sky-50 p-5 text-sm dark:border-sky-500/30 dark:bg-sky-950/40"><h3 className="text-base font-semibold">Report corrections</h3>
        <ul className="space-y-2">{content.corrections.map(item => <li key={item.id} className="rounded-xl bg-[var(--surface)] p-3"><p>{item.note}</p><p className="mt-1 text-xs text-[var(--muted)]">{accra(item.recordedAt)} · {content.participants.find((participant) => participant.uid === item.recordedBy)?.name ?? "recorded by an unavailable profile"}</p></li>)}</ul></div>}

      {preparation && <div className={`${panel} space-y-3 p-5 text-sm`}>
        <h3 className="text-base font-semibold">Preparation revision {preparation.preparationRevision}</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-[var(--elevated)] p-3"><dt className={eyebrow}>Reviewed against reservation revision</dt><dd className="mt-1 font-semibold">{preparation.aggregateRevision}</dd></div>
          <div className="rounded-xl bg-[var(--elevated)] p-3"><dt className={eyebrow}>First prepared</dt><dd className="mt-1 font-semibold">{accra(preparation.createdAt)}</dd></div>
          <div className="rounded-xl bg-[var(--elevated)] p-3"><dt className={eyebrow}>Last updated</dt><dd className="mt-1 font-semibold">{accra(preparation.updatedAt)}</dd></div>
          <div className="rounded-xl bg-[var(--elevated)] p-3"><dt className={eyebrow}>Work snapshot</dt><dd className="mt-1 break-all font-mono text-xs">{preparation.workSnapshotVersion}</dd></div>
        </dl>
        <details className="rounded-xl border border-[var(--border)] px-3 py-2"><summary className="cursor-pointer font-semibold">Revision history ({preparation.revisionHistory.length})</summary>
          <ul className="mt-2 space-y-1 text-xs text-[var(--muted)]">{preparation.revisionHistory.map(entry => <li key={entry.preparationRevision}>Revision {entry.preparationRevision} · {accra(entry.preparedAt)} · {content.participants.find((participant) => participant.uid === entry.preparedBy)?.name ?? "an unavailable profile"}{entry.reason ? ` · ${entry.reason}` : ""}</li>)}</ul>
        </details>
      </div>}

      {frozenReport && <div className="space-y-3 rounded-2xl border border-emerald-600/30 bg-emerald-50 p-5 text-sm dark:border-emerald-500/30 dark:bg-emerald-950/40">
        <h3 className="text-base font-semibold">Freeze binding</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className={eyebrow}>Preparation revision</dt><dd className="mt-1 font-semibold">{frozenReport.preparationRevision}</dd></div>
          <div><dt className={eyebrow}>Aggregate revision</dt><dd className="mt-1 font-semibold">{frozenReport.aggregateRevision}</dd></div>
          <div><dt className={eyebrow}>Frozen by</dt><dd className="mt-1 font-semibold">{content.participants.find((participant) => participant.uid === frozenReport.frozenBy)?.name ?? "an unavailable profile"} · {accra(frozenReport.frozenAt)}</dd></div>
          <div><dt className={eyebrow}>Reason</dt><dd className="mt-1 font-semibold">{frozenReport.reason}{frozenReport.correctionNote ? ` · Correction: ${frozenReport.correctionNote}` : ""}</dd></div>
        </dl>
      </div>}
    </section>
  </div>;
}
