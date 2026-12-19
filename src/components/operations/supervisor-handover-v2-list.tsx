import Link from "next/link";
import { ArrowLeft, ArrowRight, ClipboardCheck, ClipboardList, Users } from "lucide-react";

import { formatDateTime, humanize } from "@/lib/format";
import type { SupervisorV2HandoverRow, SupervisorV2ParticipantView } from "@/lib/operations/supervisor-handover-v2";

const panel = "rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)]";

function statusBadge(row: SupervisorV2HandoverRow) {
  if (row.ready === null) {
    return <span className="bg-[var(--elevated)] px-3 py-1 text-xs font-medium text-[var(--muted)]">Status unavailable</span>;
  }
  if (row.lifecycleStatus === "completed" || row.ready) {
    return <span className="shift-status-active border px-3 py-1 text-xs font-medium">{row.lifecycleStatus === "completed" ? "Completed" : "Ready"}</span>;
  }
  return <span className="bg-[var(--elevated)] px-3 py-1 text-xs font-medium text-[var(--muted)]">Not ready</span>;
}

function TeamPanel({ title, members }: { title: string; members: SupervisorV2ParticipantView[] }) {
  return (
    <div className="min-w-0 border border-[var(--border)] bg-[var(--background)] p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title}</h3>
      {members.length ? (
        <ul className="mt-2 space-y-2">
          {members.map((member, index) => (
            <li key={index} className="flex flex-wrap items-center justify-between gap-1 text-sm">
              <span className="font-medium">{member.name ?? "Unnamed technician"}</span>
              <span className="text-xs text-[var(--muted)]">
                {member.absent ? "Absent" : member.confirmed ? "Confirmed" : "Awaiting confirmation"}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-[var(--muted)]">No technicians listed.</p>}
    </div>
  );
}

export function SupervisorHandoverV2List({ rows }: { rows: SupervisorV2HandoverRow[] }) {
  return (
    <div className="space-y-6">
      <header>
        <Link href="/supervisor/handovers" className={`inline-flex min-h-10 items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)] ${focus}`}>
          <ArrowLeft size={16} aria-hidden="true" /> Back to handovers
        </Link>
        <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-[var(--muted)]">Supervisor workspace</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Technician team handovers</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Follow both teams’ progress and review their confirmations.</p>
      </header>

      <section className="supervisor-shift-panel flex flex-wrap items-center gap-4 border border-[var(--border)] p-5 sm:px-6" aria-label="Handover overview">
        <span className="grid size-12 shrink-0 place-items-center bg-[var(--elevated)] text-[var(--muted)]">
          <Users size={23} aria-hidden="true" />
        </span>
        <div className="flex-1">
          <h2 className="font-semibold">Team overview</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">You can review these handovers without making changes.</p>
        </div>
        <p className="bg-[var(--surface)] px-4 py-2 text-sm">
          <span className="text-lg font-semibold tabular-nums">{rows.length}</span>{" "}
          <span className="text-[var(--muted)]">{rows.length === 1 ? "handover" : "handovers"}</span>
        </p>
      </section>

      <section aria-labelledby="team-reports" className="space-y-3">
        <div className="flex items-center gap-3">
          <ClipboardList size={21} className="text-[var(--muted)]" aria-hidden="true" />
          <h2 id="team-reports" className="text-lg font-semibold">Handover reports</h2>
        </div>
        {rows.length === 0 ? (
          <div className={`${panel} flex flex-col items-center gap-3 px-5 py-10 text-center`}>
            <span className="grid size-12 place-items-center bg-[var(--elevated)] text-[var(--muted)]">
              <ClipboardCheck size={23} aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold">No team handovers yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">Reports will appear here when a technician team starts a handover.</p>
            </div>
          </div>
        ) : (
          <ul className="grid gap-4">
            {rows.map(row => (
              <li key={row.outgoingShiftId} className={`${panel} space-y-4 p-5 sm:p-6`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[var(--muted)]">Scheduled handover</p>
                    <h3 className="mt-1 text-lg font-semibold">{formatDateTime(row.scheduledStart)}</h3>
                    <p className="mt-1 text-sm text-[var(--muted)]">Started {formatDateTime(row.initiationAt)} · {humanize(row.lifecycleStatus)} · Revision {row.revision}</p>
                  </div>
                  {statusBadge(row)}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <TeamPanel title="Outgoing team" members={row.outgoingTeam} />
                  <TeamPanel title="Incoming team" members={row.incomingTeam} />
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[var(--muted)]">
                  <span><strong className="text-[var(--foreground)]">{row.confirmedCount}/{row.requiredConfirmations}</strong> confirmed</span>
                  <span><strong className="text-[var(--foreground)]">{row.absenceCount}</strong> absent</span>
                </div>
                {row.ready === null ? (
                  <p className="text-sm text-[var(--muted)]">Status details are unavailable. Open the report for more information.</p>
                ) : row.blockers.length ? (
                  <ul className="space-y-1 border-l-2 border-[var(--accent)] pl-3 text-sm text-[var(--muted)]">
                    {row.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}
                  </ul>
                ) : <p className="text-sm text-[var(--muted)]">No outstanding issues.</p>}
                <Link href={`/supervisor/handovers/v2/${encodeURIComponent(row.outgoingShiftId)}`}
                  className={`inline-flex min-h-10 items-center gap-2 border border-[var(--border)] px-4 text-sm font-semibold hover:bg-[var(--elevated)] ${focus}`}>
                  View report <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
