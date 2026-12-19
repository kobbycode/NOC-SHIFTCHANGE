"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, ClipboardList, FileCheck, Layers, Users } from "lucide-react";

import { formatDateTime, humanize } from "@/lib/format";
import type { HandoverWorkspaceData } from "@/lib/operations/handover-workspace";

const panel = "rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)]";
const field = "mt-1 block min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";

export function SupervisorHandoverWorkspace({ data, manager, showTechnicianHandovers = false }: {
  data: HandoverWorkspaceData;
  manager: boolean;
  showTechnicianHandovers?: boolean;
}) {
  const router = useRouter();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--muted)]">
          {manager ? "Supervisor workspace" : "Technician workspace"}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Shift handovers</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {manager ? "Prepare the next shift and review handover reports." : "Review your outgoing and incoming handovers."}
        </p>
      </header>

      {showTechnicianHandovers && (
        <section className="supervisor-shift-panel flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] p-5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center bg-[var(--elevated)] text-[var(--muted)]">
              <Users size={21} aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-semibold">Technician team handovers</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">See team progress and confirmations without making changes.</p>
            </div>
          </div>
          <Link href="/supervisor/handovers/v2" className={`inline-flex min-h-10 items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--elevated)] ${focus}`}>
            View technician handovers <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      )}

      {manager && (
        <section className={`${panel} space-y-4 p-5 sm:p-6`}>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center bg-[var(--elevated)] text-[var(--muted)]">
              <Layers size={20} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-semibold">Prepare the next handover</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Finish shift entries in <Link className={`font-medium underline underline-offset-2 ${focus}`} href="/supervisor/shifts">Shift Management</Link> before starting. Starting a handover locks further edits to the outgoing shift.
              </p>
            </div>
          </div>
          {data.availableShifts.length === 0 ? (
            <p className="border border-[var(--border)] bg-[var(--elevated)] px-4 py-3 text-sm text-[var(--muted)]">
              No shifts are waiting to be prepared right now.
            </p>
          ) : (
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={async event => {
              event.preventDefault();
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setError("");
              const values = new FormData(event.currentTarget);
              const shiftId = String(values.get("shiftId"));
              try {
                const response = await fetch(`/api/operations/shifts/${encodeURIComponent(shiftId)}/handover/reservation`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    incomingPermanentPairId: String(values.get("pairId")),
                    shiftType: String(values.get("shiftType")),
                    scheduledStart: new Date(String(values.get("start"))).toISOString(),
                    scheduledEnd: new Date(String(values.get("end"))).toISOString(),
                  }),
                });
                const result = await response.json();
                if (!response.ok || !result.success) throw new Error(result.error || "Could not prepare the handover.");
                router.push(`/supervisor/handovers/${encodeURIComponent(shiftId)}`);
                router.refresh();
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : "Could not prepare the handover.");
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}>
              <fieldset disabled={busy} className="contents">
                <label className="text-sm font-medium">Outgoing shift
                  <select className={field} name="shiftId" required>
                    {data.availableShifts.map(shift => <option key={shift.id} value={shift.id}>{humanize(shift.shiftType)} · {formatDateTime(shift.scheduledStart)}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">Incoming technician pair
                  <select className={field} name="pairId" required>
                    <option value="">Select pair</option>
                    {data.pairs.map(pair => <option key={pair.id} value={pair.id}>{pair.label}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">Shift type
                  <select className={field} name="shiftType"><option value="morning">Morning</option><option value="night">Night</option></select>
                </label>
                <div className="hidden sm:block" />
                <label className="text-sm font-medium">Incoming start (local time)<input className={field} name="start" type="datetime-local" required /></label>
                <label className="text-sm font-medium">Incoming end (local time)<input className={field} name="end" type="datetime-local" required /></label>
                <button disabled={busy} className={`btn-accent mt-2 min-h-10 px-4 text-sm font-semibold sm:justify-self-start ${focus}`}>
                  {busy ? "Preparing…" : "Prepare handover"}
                </button>
              </fieldset>
            </form>
          )}
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        </section>
      )}

      <section aria-labelledby="handover-reports-title" className="space-y-3">
        <div className="flex items-center gap-3">
          <ClipboardList size={21} className="text-[var(--muted)]" aria-hidden="true" />
          <h2 id="handover-reports-title" className="text-lg font-semibold">
            {manager ? "Handover reports" : "Your handovers"}
          </h2>
        </div>
        {data.reports.length === 0 ? (
          <div className={`${panel} flex items-center gap-4 p-5 sm:p-6`}>
            <span className="grid size-11 shrink-0 place-items-center bg-[var(--elevated)] text-[var(--muted)]">
              <FileCheck size={21} aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold">No handover reports yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">Reports will appear here when a handover is started.</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.reports.map(report => (
              <Link key={report.shiftId} href={`/${manager ? "supervisor" : "technician"}/handovers/${encodeURIComponent(report.shiftId)}`}
                className={`${panel} space-y-2 p-5 hover:border-[var(--accent)] ${focus}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">Handover report</p>
                  <span className="bg-[var(--elevated)] px-2 py-1 text-xs font-medium text-[var(--muted)]">{humanize(report.status)}</span>
                </div>
                <p className="text-sm text-[var(--muted)]">Incoming shift · {formatDateTime(report.scheduledStart)}</p>
                <p className="flex items-center gap-2 text-sm font-medium">Review report <ArrowRight size={15} aria-hidden="true" /></p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {data.v2Reports.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Technician team handovers</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {data.v2Reports.map(report => (
              <Link key={report.shiftId} href={`/technician/handovers/v2/${encodeURIComponent(report.shiftId)}`}
                className={`${panel} space-y-2 p-5 hover:border-[var(--accent)] ${focus}`}>
                <p className="font-semibold">Team handover</p>
                <p className="text-sm text-[var(--muted)]">{humanize(report.status)} · {formatDateTime(report.scheduledStart)}</p>
                <p className="flex items-center gap-2 text-sm font-medium">Open handover <ArrowRight size={15} aria-hidden="true" /></p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
