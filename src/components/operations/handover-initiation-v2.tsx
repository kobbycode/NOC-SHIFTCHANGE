"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, ClipboardCheck, Lock, RadioTower, RefreshCw, Waves } from "lucide-react";
import { LogoLoader } from "@/components/layout/logo-loader";
import styles from "./handover-initiation-v2.module.css";
import type { EqualHandoverInitiationContext } from "@/lib/operations/handover-initiation-v2";
import { deriveSignatureParticipants } from "@/lib/operations/handover-form-v2-signature";
import { HandoverSectionA } from "./handover-section-a";
import { HandoverSectionB } from "./handover-section-b";
import { HandoverSectionC } from "./handover-section-c";
import { HandoverSectionD } from "./handover-section-d";
import { HandoverSectionE } from "./handover-section-e";
import { HandoverSectionF } from "./handover-section-f";
import { HandoverSectionG } from "./handover-section-g";

const field = "block w-full rounded-lg border bg-transparent p-2";
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;

function toLocalInputValue(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function clock(value: string | null): string {
  return value === null ? "—" : new Date(value).toLocaleString();
}

// One intended reservation maps to one key: the key is derived from the
// selection alone, never from the acting technician, so a double click, a
// page reload with the same choices, or the partner technician submitting the
// identical reservation all replay the same deterministic proposal instead of
// creating a second one.
async function reservationIdempotencyKey(input: {
  outgoingShiftId: string;
  incomingPermanentPairId: string;
  shiftType: string;
  scheduledStart: string;
  scheduledEnd: string;
}): Promise<string> {
  const material = [
    "equal-handover-v2-initialize",
    input.outgoingShiftId,
    input.incomingPermanentPairId,
    input.shiftType,
    input.scheduledStart,
    input.scheduledEnd,
  ].join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

type Outcome = { ok: boolean; status: number; error: string | null; payload: Record<string, unknown> };

// Entry point for the technician handover list: an outgoing shift that is ready
// to begin or reserve has no v2 aggregate yet, so the existing aggregate list
// cannot link to it.
export function EqualHandoverInitiationEntries({ initiations }: { initiations: readonly EqualHandoverInitiationContext[] }) {
  const router = useRouter();
  return <section aria-labelledby="v2-initiation-entries" className="handover-initiation-panel mb-6 space-y-3">
    <h2 id="v2-initiation-entries" className="text-lg font-semibold">Start a team handover</h2>
    <label className="block max-w-xl text-sm">Outgoing shift
      <select className={field} defaultValue=""
        onChange={event => { if (event.target.value) router.push(`/technician/handovers/v2/${encodeURIComponent(event.target.value)}`); }}>
        <option value="">Select a shift</option>
        {initiations.map(item => <option key={item.outgoingShiftId} value={item.outgoingShiftId}>
          {clock(item.outgoingWindow.scheduledStart)} – {clock(item.outgoingWindow.scheduledEnd)} · {item.shiftStatus?.replaceAll("_", " ") ?? "unknown"} · {item.step === "begin" ? "begin the handover" : "reserve the incoming pair"}
        </option>)}
      </select>
    </label>
    <p className="text-sm">Either technician can open the shift to continue the shared handover.</p>
  </section>;
}

export function EqualHandoverInitiationV2({ context }: { context: EqualHandoverInitiationContext }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [missingEvidence, setMissingEvidence] = useState<string[]>([]);
  const [pairId, setPairId] = useState("");
  const [section, setSection] = useState<"a" | "b" | "c" | "d" | "e" | "f" | "g">("a");
  const lock = useRef(false);

  const base = `/api/operations/shifts/${encodeURIComponent(context.outgoingShiftId)}/handover/v2`;
  const { candidates, suggested } = context;
  const selectedCandidate = candidates.find(candidate => candidate.pairId === pairId) ?? null;
  const actorAttendance = context.attendanceRows.find(row => row.uid === context.actorUid) ?? null;
  const [lateReasonText, setLateReasonText] = useState(() => actorAttendance?.lateReason?.reason ?? "");
  const [lateReasonError, setLateReasonError] = useState("");
  const [lateReasonNotice, setLateReasonNotice] = useState("");
  const lateReasonOutstanding = actorAttendance !== null &&
    actorAttendance.lateReporting === "late" && actorAttendance.lateReason === null;

  const post = async (path: string, body: Record<string, unknown>): Promise<Outcome> => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    const success = payload?.success === true;
    return {
      ok: response.ok && success,
      status: response.status,
      error: response.ok && success ? null
        : typeof payload?.error === "string" ? payload.error
          : response.status === 401 ? "Your session expired. Sign in again and retry."
            : response.status === 404 ? "The equal-technician handover workflow is not available."
              : "The v2 handover action failed. Please try again.",
      payload: payload as Record<string, unknown>,
    };
  };

  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setMissingEvidence([]);
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The v2 handover action failed.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const begin = () => run(async () => {
    const result = await post("/begin", {});
    // A completeness rejection is not a state conflict: nothing changed on
    // the server, so show exactly which mandatory evidence is missing and
    // send the technician to the operational-record workflow instead of
    // refreshing or implying the handover started.
    if (!result.ok && result.payload?.code === "HANDOVER_OPERATIONAL_EVIDENCE_INCOMPLETE") {
      setMissingEvidence(Array.isArray(result.payload.missingRequirements)
        ? result.payload.missingRequirements.filter((item): item is string => typeof item === "string")
        : []);
      setError(result.error ?? "Record the missing operational evidence before beginning this handover.");
      return;
    }
    // A concurrent begin by the partner technician surfaces as a conflict; in
    // every conflict case the server state is authoritative, so reload it and
    // let the workflow (or the reservation step) render instead of a dead end.
    if (!result.ok && result.status === 409) {
      setError(result.error ?? "The handover state changed.");
      router.refresh();
      return;
    }
    if (!result.ok) {
      setError(result.error ?? "Unable to begin this handover.");
      return;
    }
    setNotice("Handover begun. The outgoing shift is now awaiting the incoming pair reservation.");
    router.refresh();
  });

  const reserve = async (form: HTMLFormElement) => {
    const values = new FormData(form);
    const incomingPermanentPairId = pairId;
    const shiftType = String(values.get("shiftType") ?? "morning");
    const scheduledStart = new Date(String(values.get("start") ?? "")).toISOString();
    const scheduledEnd = new Date(String(values.get("end") ?? "")).toISOString();
    if (!incomingPermanentPairId) { setError("Select the incoming permanent pair in Section A."); return; }
    if (!Number.isFinite(Date.parse(String(values.get("start")))) || !Number.isFinite(Date.parse(String(values.get("end"))))) {
      setError("Provide both incoming start and end times."); return;
    }
    const span = Date.parse(scheduledEnd) - Date.parse(scheduledStart);
    if (span <= 0 || span > MAX_WINDOW_MS) {
      setError("The incoming shift must end after it starts and last no more than 24 hours."); return;
    }
    await run(async () => {
      const idempotencyKey = await reservationIdempotencyKey({
        outgoingShiftId: context.outgoingShiftId, incomingPermanentPairId, shiftType, scheduledStart, scheduledEnd,
      });
      const result = await post("/reservation", { incomingPermanentPairId, shiftType, scheduledStart, scheduledEnd, idempotencyKey });
      if (!result.ok) {
        setError(result.error ?? "Unable to reserve the incoming pair.");
        // "A reservation already exists" and lineage conflicts are settled by
        // the server: reload so the existing reservation renders.
        if (result.status === 409) router.refresh();
        return;
      }
      // The route wraps the writer result: { reservation: { aggregate, replayed, ... } }.
      const reservation = result.payload?.reservation as
        | { replayed?: boolean; aggregate?: { identity?: { incomingTechnicianIds?: string[] } } }
        | undefined;
      setNotice(reservation?.replayed
        ? "This reservation was already recorded for the same incoming pair and window — no duplicate was created."
        : `Incoming pair reserved (${reservation?.aggregate?.identity?.incomingTechnicianIds?.length ?? 2} technicians). The v2 report workflow is now open for review and confirmation.`);
      form.reset();
      router.refresh();
    });
  };

  const saveLateReason = () => {
    setLateReasonError("");
    setLateReasonNotice("");
    const lateReason = lateReasonText.trim();
    if (!lateReason) {
      setLateReasonError("Enter your reason for reporting late.");
      return;
    }
    void run(async () => {
      const result = await post("/form/section-b", { lateReason });
      if (!result.ok) {
        setLateReasonError(result.error ?? "Unable to record your late reason.");
        return;
      }
      setLateReasonNotice("Your late reason has been recorded.");
      router.refresh();
    });
  };

  const lateReasonEditor = actorAttendance?.mayRecordLateReason
    ? <div className="space-y-2">
      <label className="block text-sm" htmlFor="late-reason">
        Your reason for reporting late
        <textarea
          id="late-reason"
          name="lateReason"
          rows={3}
          maxLength={1000}
          className={`${field} mt-1 min-h-24`}
          value={lateReasonText}
          disabled={busy}
          onChange={event => setLateReasonText(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={saveLateReason}
          disabled={busy}
          className="btn-accent rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          {busy ? "Working…" : "Save late reason"}
        </button>
        {lateReasonError && <p role="alert" className="text-sm text-red-700">{lateReasonError}</p>}
        {lateReasonNotice && <p role="status" className="text-sm text-green-800">{lateReasonNotice}</p>}
      </div>
    </div>
    : null;

  return <div className={styles.page}>
    <header className={styles.hero}>
      <div className={styles.titleGroup}>
        <span className={styles.heroIcon}><ClipboardCheck size={25} aria-hidden="true" /></span>
        <div><p className={styles.eyebrow}>Shift handover</p>
          <h1>{context.step === "begin" ? "Begin handover" : "Handover workspace"}</h1>
          <p className={styles.muted}>Prepare the outgoing shift for its next team.</p></div>
      </div>
      <div className={styles.shiftDetails}>
        <span className={styles.status} data-active={context.shiftStatus === "active"}><span /> {context.shiftStatus?.replaceAll("_", " ") ?? "Unknown"}</span>
        <span><CalendarClock size={16} aria-hidden="true" /> {clock(context.outgoingWindow.scheduledStart)} – {clock(context.outgoingWindow.scheduledEnd)}</span>
      </div>
    </header>

    {notice && <p role="status" aria-live="polite" className="rounded-xl border border-green-600 p-3 text-sm text-green-800">{notice}</p>}
    {error && <p role="alert" className="rounded-xl border border-red-600 p-3 text-sm text-red-700">{error}</p>}
    {missingEvidence.length > 0 && <section role="alert" aria-labelledby="v2-missing-evidence" className="rounded-xl border border-amber-600 p-3 text-sm">
      <h3 id="v2-missing-evidence" className="font-semibold">The handover has not started — record this mandatory evidence first:</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">{missingEvidence.map(item => <li key={item}>{item}</li>)}</ul>
      <p className="mt-2">Add the missing records on the <a className="text-blue-600 underline" href="/technician/operations">shift operations page</a>, then begin the handover again. This shift is still active and operational edits remain open.</p>
    </section>}

    {context.step === "begin" && <section aria-labelledby="v2-begin-heading" className={styles.panel}>
      <div><p className={styles.eyebrow}>Before you begin</p>
        <h2 id="v2-begin-heading">Check the shift records</h2>
        <p className={styles.muted}>Make sure these records are complete before starting the handover.</p></div>
      <div className={styles.requirements}>
        <article><span className={styles.icon}><RadioTower size={20} aria-hidden="true" /></span>
          <h3>Station broadcast checks</h3><p>Record a verified observation for every station.</p></article>
        <article><span className={styles.icon}><Waves size={20} aria-hidden="true" /></span>
          <h3>Outside broadcasts</h3><p>Record the activity or declare that none occurred.</p></article>
      </div>
      <Link className={styles.textLink} href="/technician/operations">Review shift operations <ArrowRight size={15} aria-hidden="true" /></Link>
      <div className={styles.actionBar}>
        <div className={styles.titleGroup}><span className={styles.icon}><Lock size={19} aria-hidden="true" /></span>
          <div><h3>What happens next</h3><p className={styles.muted}>The shift moves to handover pending and operational edits close. Either outgoing technician can begin it once.</p></div></div>
        <button type="button" disabled={busy} onClick={begin} aria-busy={busy} className={styles.primary}>
          {busy ? <LogoLoader size={18} /> : <ClipboardCheck size={17} aria-hidden="true" />} {busy ? "Starting…" : "Begin handover"}
        </button>
      </div>
    </section>}

    {context.step === "reserve" && <>
      {section === "a"
        ? <HandoverSectionA
          shiftDate={context.outgoingWindow.scheduledStart?.slice(0, 10) ?? null}
          shiftType={context.shiftType}
          handoverStartedAt={context.handoverStartedAt}
          outgoingStaff={context.outgoingTechnicianNames}
          incomingStaff={selectedCandidate?.technicianNames ?? []}
          engineeringLocation={context.engineeringLocation}
          incomingSelector={candidates.length === 0
            ? <p>No other active permanent pair is available to receive this shift. A supervisor must create or activate a pair first.</p>
            : <div className="space-y-2">
              <select
                name="pairId"
                aria-label="Incoming technician pair"
                className={field}
                value={pairId}
                disabled={busy}
                onChange={event => setPairId(event.target.value)}
              >
                <option value="">Select pair</option>
                {candidates.map(candidate => <option key={candidate.pairId} value={candidate.pairId}>{candidate.label}</option>)}
              </select>
              <p className="text-xs text-[var(--muted)]">{selectedCandidate ? selectedCandidate.technicianNames.join(", ") : "Not yet reserved"}</p>
            </div>}
        />
        : section === "b"
          ? <HandoverSectionB rows={context.attendanceRows} lateReasonEditor={lateReasonEditor} />
          : section === "c"
            ? <HandoverSectionC rows={context.broadcastStatusRows} />
            : section === "d"
              ? <HandoverSectionD rows={context.faultActivityRows} />
              : section === "e"
                ? <HandoverSectionE rows={context.outsideBroadcastRows} />
                : section === "f"
                  ? <HandoverSectionF rows={context.pendingTaskRows} />
                  : <HandoverSectionG rows={deriveSignatureParticipants({
                    outgoingNames: context.outgoingTechnicianNames,
                    incomingNames: selectedCandidate?.technicianNames ?? [],
                  })} />}

      <nav aria-label="Handover sections" className="flex flex-wrap gap-3">
        {section !== "a" && <button
          type="button"
          onClick={() => setSection(section === "g" ? "f" : section === "f" ? "e" : section === "e" ? "d" : section === "d" ? "c" : section === "c" ? "b" : "a")}
          className="inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] px-4 text-sm font-semibold"
        >Back</button>}
        {section !== "g" && <button
          type="button"
          onClick={() => setSection(section === "a" ? "b" : section === "b" ? "c" : section === "c" ? "d" : section === "d" ? "e" : section === "e" ? "f" : "g")}
          className="btn-accent inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold"
        >Next</button>}
      </nav>
    </>}

    {context.step === "reserve" && <section aria-labelledby="v2-reserve-heading" className="space-y-3 rounded-xl border p-5">
      <h2 id="v2-reserve-heading" className="text-lg font-semibold">Reserve the incoming pair</h2>
      <p className="text-sm">The pair you chose in Section A gets its shift time reserved. This creates a v2 reservation and opens the review report. The shift only starts when the incoming technician accepts it using their password.</p>
      {candidates.length > 0 && <form className="grid gap-3 sm:grid-cols-2" aria-busy={busy} onSubmit={event => { event.preventDefault(); void reserve(event.currentTarget as HTMLFormElement); }}>
        <fieldset disabled={busy} className="contents">
          <label className="text-sm">Shift type
            <select className={field} name="shiftType" defaultValue={suggested?.shiftType ?? "morning"}>
              <option value="morning">Morning</option>
              <option value="night">Night</option>
            </select>
          </label>
          <span className="hidden sm:block" aria-hidden="true" />
          <label className="text-sm">Incoming start (local time)
            <input className={field} name="start" type="datetime-local" required defaultValue={toLocalInputValue(suggested?.scheduledStart ?? null)} />
          </label>
          <label className="text-sm">Incoming end (local time)
            <input className={field} name="end" type="datetime-local" required defaultValue={toLocalInputValue(suggested?.scheduledEnd ?? null)} />
          </label>
          {!pairId && <p className="text-sm text-[var(--muted)] sm:col-span-2">Choose the incoming technician pair in Section A first.</p>}
          {lateReasonOutstanding && <p className="text-sm text-[var(--muted)] sm:col-span-2">Record your reason for reporting late in Section B before reserving.</p>}
          <button type="submit" disabled={busy || !pairId || lateReasonOutstanding} className="btn-accent w-fit rounded-lg p-3 disabled:opacity-60">
            {busy ? "Working…" : "Reserve incoming pair"}
          </button>
        </fieldset>
      </form>}
    </section>}

    {context.step === "unavailable" && <section aria-label="Initiation unavailable" className="space-y-2 rounded-xl border border-neutral-500 p-5 text-sm">
      <h2 className="font-semibold">This shift cannot start an equal-technician handover yet</h2>
      <ul className="space-y-1">{context.blockers.map(blocker => <li key={blocker}>• {blocker.replaceAll("_", " ")}</li>)}</ul>
      <p className="italic">These conditions are display-only. The server re-derives every authorization and prerequisite before it records anything.</p>
    </section>}

    <div className={styles.refresh}><span>Expecting an existing handover?</span><button type="button" onClick={() => router.refresh()}><RefreshCw size={15} aria-hidden="true" /> Refresh view</button></div>
  </div>;
}
