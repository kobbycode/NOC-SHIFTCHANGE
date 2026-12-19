"use client";

import type { HandoverReportView } from "@/types/handover-report";
import { StationLogo } from "@/components/stations/station-logo";
import { formatDateTime } from "@/lib/format";
import { ClipboardList, FileCheck2, ListChecks, Printer, Radio, Users } from "lucide-react";
import styles from "./handover-report-view.module.css";

// Report times are shown the same way as the rest of the console: an absolute
// Accra date and time instead of a raw ISO timestamp. An unparseable value is
// still surfaced rather than hidden.
const show = (value: string | null | undefined) => {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : formatDateTime(value);
};

const label = (value: string) => value.replaceAll("_", " ");

export function HandoverReport({ report }: { report: HandoverReportView }) {
  const { content, handover } = report;
  const { staff, operations } = content;
  const sections = [
    ["staff", "Staff", Users], ["attendance", "Attendance", FileCheck2],
    ["broadcast", "Broadcasts", Radio], ["work", "Activities", ClipboardList],
    ["outside", "Outside broadcasts", Radio], ["tasks", "Tasks", ClipboardList],
    ["completeness", "Readiness", ListChecks],
  ] as const;
  const staffName = (uid: string | null | undefined) =>
    uid
      ? [...staff.outgoing, ...staff.incoming].find(person => person.uid === uid)?.name ?? "Staff member unavailable"
      : "Staff member unavailable";

  return (
    <article className={`handover-print ${styles.report}`}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
            Technical Department
          </p>
          <h1 className="mt-2 text-2xl font-bold">Shift Handover Report</h1>
          <p className={styles.subtitle}>
            {staff.shiftDate} · {label(staff.shiftType)} ·{" "}
            {report.frozen
              ? "Frozen report evidence"
              : "Live preview — not authenticated report evidence"}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            All times shown in Africa/Accra (GMT)
          </p>
        </div>
        <button
          type="button"
          className={`print:hidden ${styles.printButton}`}
          onClick={() => window.print()}
        >
          <Printer size={16} aria-hidden="true" /> Print / Save as PDF
        </button>
      </header>

      <nav className={styles.sectionNav} aria-label="Report sections">
        {sections.map(([id, title, Icon]) => <a key={id} href={`#report-${id}`}>
          <Icon size={16} aria-hidden="true" /> {title}
        </a>)}
      </nav>
      <div className={styles.summary}>
        <div><span>Technicians listed</span><strong>{content.attendance.length}</strong></div>
        <div><span>Broadcast stations</span><strong>{operations.broadcast.length}</strong></div>
        <div><span>Pending tasks</span><strong>{content.pendingTasks.length}</strong></div>
        <div><span>Required items outstanding</span><strong>{content.completeness.blockers.length}</strong></div>
      </div>

      <section id="report-staff">
        <h2 className="mb-3 text-lg font-semibold">A. Staff information</h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-2 [&_dt]:mb-1">
          <div>
            <dt className="text-[var(--muted)]">Scheduled shift</dt>
            <dd>{show(staff.scheduledStart)} – {show(staff.scheduledEnd)}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Actual start</dt>
            <dd>{show(staff.actualStart)}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Outgoing technicians</dt>
            <dd>
              {staff.outgoing
                .map(person => person.name ?? "Unnamed technician")
                .join(" · ")}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Incoming technicians</dt>
            <dd>
              {staff.incoming.length
                ? staff.incoming
                    .map(person => person.name ?? "Unnamed technician")
                    .join(" · ")
                : "Not reserved"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Engineering / location</dt>
            <dd>{staff.engineeringLocation ?? "Not recorded"}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted)]">Handover state</dt>
            <dd>
              {handover ? label(handover.lifecycleStatus) : "Not initiated"} ·
              {" "}Started: {show(staff.handoverStartedAt)}
            </dd>
          </div>
        </dl>
      </section>

      <section id="report-attendance">
        <h2 className="mb-3 text-lg font-semibold">
          B. Attendance and reporting
        </h2>
        <div className="overflow-x-auto">
          <table className="attendance-report-table w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "Technician",
                  "Reporting confirmation",
                  "Clock-in",
                  "Clock-out",
                  "Hours",
                  "Attendance",
                ].map(title => (
                  <th className="border-b p-2" key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {content.attendance.map(row => (
                <tr key={row.uid}>
                  <td className="border-b p-2">
                    <strong>{row.name ?? "Unnamed technician"}</strong>
                  </td>
                  <td className="border-b p-2">{show(row.reportingTime)}</td>
                  <td className="border-b p-2">{show(row.evidence?.clockIn)}</td>
                  <td className="border-b p-2">{show(row.evidence?.clockOut)}</td>
                  <td className="border-b p-2">
                    {row.hoursWorked?.toFixed(2) ?? "Undetermined"}
                  </td>
                  <td className="border-b p-2">
                    {row.evidence ? label(row.evidence.status) : "Not recorded"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Reporting confirmation is attendance evidence, not a fabricated
          clock-in. Late reasons appear only when recorded by the attendance
          system.
        </p>
      </section>

      <section id="report-broadcast">
        <h2 className="mb-3 text-lg font-semibold">C. Broadcast status</h2>
        <div className="overflow-x-auto">
          <table className="broadcast-report-table w-full text-left text-sm">
            <thead>
              <tr>
                {["Station", "Status", "Last observed", "Recorded by", "Remarks"].map(title => (
                  <th className="border-b p-2" key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {operations.broadcast.map(row => {
                const observation = row.observation;
                return (
                  <tr key={row.stationId}>
                    <td className="border-b p-2">
                      <StationLogo
                        stationId={row.stationId}
                        stationName={row.stationName}
                        compact
                      />
                    </td>
                    <td className="border-b p-2">
                      {observation?.kind === "broadcast"
                        ? label(observation.status)
                        : "NOT VERIFIED — missing observation"}
                    </td>
                    <td className="border-b p-2">{show(observation?.occurredAt)}</td>
                    <td className="break-all border-b p-2">
                      {observation ? (
                        <>
                          <strong>{observation.authorName}</strong>
                          <p>Revision {observation.revision}</p>
                        </>
                      ) : "Not recorded"}
                    </td>
                    <td className="border-b p-2">
                      {observation?.kind === "broadcast"
                        ? observation.remarks
                        : "Not recorded"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section id="report-work">
        <h2 className="mb-3 text-lg font-semibold">
          D. Faults and technical activities
        </h2>
        {operations.latest.filter(record => record.kind === "incident").length === 0 &&
          <p className="text-sm">No fault or activity information submitted.</p>}
        {operations.latest
          .filter(record => record.kind === "incident")
          .map(record => record.kind === "incident" && (
            <div
              key={record.recordId}
              className="mb-3 space-y-2 rounded-lg border p-4 text-sm"
            >
              <h3 className="font-semibold">
                {record.title} · {label(record.category)} · {label(record.severity)} · {label(record.status)}
              </h3>
              <p>{record.description}</p>
              <p className="break-all">
                Location: {record.location || "Not recorded"}
              </p>
              <p>
                Reported {show(record.occurredAt)} by {record.originalReporterName}
              </p>
              <p>Related task: {record.linkedTaskId ? "Linked" : "None"}</p>
              <ol className="mt-2 space-y-1 border-t border-[var(--border)] pt-2 text-xs text-[var(--muted)]">
                {operations.events
                  .filter(event => event.recordId === record.recordId)
                  .sort((a, b) => a.revision - b.revision)
                  .map(event => (
                    <li key={event.id}>
                      {show(event.createdAt)} · {event.authorName}
                      {" "}· Revision {event.revision}:{" "}
                      {"actionTaken" in event
                        ? event.actionTaken || "No action recorded"
                        : ""}
                      {"status" in event ? ` (${label(event.status)})` : ""}
                    </li>
                  ))}
              </ol>
            </div>
          ))}
      </section>

      <section id="report-outside">
        <h2 className="mb-3 text-lg font-semibold">E. Outside broadcasts</h2>
        <p className="mb-3 text-sm">
          Section status: {label(operations.completeness.outsideBroadcast)}
        </p>
        {operations.latest.filter(record => record.kind === "outside_broadcast" || record.kind === "no_ob").length === 0 && (
          <p className="mb-3 text-sm">No OB recorded.</p>
        )}
        {operations.latest
          .filter(record => record.kind === "outside_broadcast" || record.kind === "no_ob")
          .map(record => (
            <div
              key={record.recordId}
              className="mb-3 space-y-2 rounded-lg border p-4 text-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Revision {record.revision}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {show(record.createdAt)}
                </p>
              </div>
              <p>Reported by {record.authorName}</p>
              {record.kind === "outside_broadcast" ? (
                <>
                  <h3 className="font-semibold">OB Name: {record.title}</h3>
                  <p>OB Event Name: {record.eventName || "Not recorded"}</p>
                  <p>Radio Station: {record.location}</p>
                  <p>Start time: {show(record.occurredAt)}</p>
                  <p>Running status: {label(record.runningStatus)}</p>
                  <p>Technical issues: {record.technicalIssues || "None recorded"}</p>
                  <p>Remarks: {record.remarks || "None"}</p>
                  <ol className="mt-2 space-y-1 border-t border-[var(--border)] pt-2 text-xs text-[var(--muted)]">
                    {operations.events
                      .filter(event => event.recordId === record.recordId)
                      .sort((a, b) => a.revision - b.revision)
                      .map(event => (
                        <li key={event.id}>
                          {show(event.createdAt)} · {event.authorName}
                          {" "}· Revision {event.revision}:{" "}
                          {"actionTaken" in event
                            ? event.actionTaken || "No action recorded"
                            : "remarks" in event ? event.remarks : ""}
                        </li>
                      ))}
                  </ol>
                </>
              ) : (
                <p>
                  No OB recorded during this shift — {record.authorName},
                  {" "}{show(record.createdAt)}
                </p>
              )}
            </div>
          ))}
      </section>

      <section id="report-tasks">
        <h2 className="mb-3 text-lg font-semibold">Pending tasks</h2>
        {content.pendingTasks.length === 0 &&
          <p className="text-sm">No unfinished tasks linked to this shift.</p>}
        {content.pendingTasks.map(task => (
          <div className="mb-3 space-y-2 rounded-lg border p-4 text-sm" key={task.id}>
            <h3 className="font-semibold">
              {task.title} · {label(task.priority)} · {label(task.status)}
            </h3>
            <p>
              Disposition: {label(task.disposition)} · Carry-forward eligible:{" "}
              {task.carryForwardEligible ? "Yes" : "No"}
            </p>
            {task.reason && <p>Reason: {task.reason}</p>}
            <ul className="mt-2 space-y-1 border-t border-[var(--border)] pt-2 text-xs text-[var(--muted)]">
              {task.assignments.map(assignment => (
                <li key={assignment.id}>
                  {staffName(assignment.technicianUid)} · {assignment.responsibility} · {assignment.acceptance}
                  {" "}· {assignment.responsibilityStatus}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-xs text-[var(--muted)]">
          Reviewing carry-forward tasks does not accept or create incoming task
          assignments.
        </p>
      </section>

      <section id="report-completeness">
        <h2 className="mb-3 text-lg font-semibold">Completeness</h2>
        {content.completeness.blockers.length === 0 ? (
          <p className="text-sm">Required operational and work sections are complete.</p>
        ) : (
          <ul className="list-inside list-disc text-sm text-red-700">
            {content.completeness.blockers.map(item => <li key={item}>{item}</li>)}
          </ul>
        )}
      </section>

      <div className="handover-final-evidence">
        {content.completeness.warnings.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-semibold">Completeness notes</h2>
            <ul className="list-inside list-disc text-sm text-amber-700">
              {content.completeness.warnings.map(item => <li key={item}>{item}</li>)}
            </ul>
          </section>
        )}

        {handover && (
          <section className="confirmation-evidence">
            <h2 className="mb-3 text-lg font-semibold">
              Participant evidence · Revision {handover.revision}
            </h2>
            <ul className="space-y-2 text-sm">
              {report.participants.map(participant => {
                const evidence = participant.state === "confirmed"
                  ? `Confirmed ${show(participant.confirmation.confirmedAt)} · revision ${participant.confirmation.revision}`
                  : participant.state === "absent"
                    ? `Absent: ${participant.absence.reason} · recorded ${show(participant.absence.recordedAt)} · revision ${participant.absence.revision}`
                    : participant.state === "supervisor_exception"
                      ? `Exception: ${participant.exception.reason} · authorized by a supervisor · recorded ${show(participant.exception.recordedAt)} · revision ${participant.exception.revision}`
                      : "Awaiting confirmation";
                return (
                  <li
                    key={participant.position}
                    className="participant-evidence-row rounded-lg border p-3"
                  >
                    <strong className="text-base">
                      {staffName(participant.technicianUid)}
                    </strong>
                    <p>
                      {label(participant.position)} · {label(participant.state)}
                    </p>
                    <p>{evidence}</p>
                  </li>
                );
              })}
            </ul>
            {!report.frozen && (
              <p className="mt-2 text-sm text-amber-700">
                Existing confirmations currently bind the work handover snapshot.
                This live report has not been frozen as authenticated report evidence.
              </p>
            )}
          </section>
        )}

        {content.corrections.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-semibold">Controlled report corrections</h2>
            <ol className="space-y-3 text-sm">
              {content.corrections.map(note => (
                <li key={note.id} className="break-all">
                  <p>{note.note}</p>
                  <p className="text-xs text-[var(--muted)]">
                    Recorded by {staffName(note.recordedBy)} · {show(note.recordedAt)} · Original evidence retained
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {report.receipt && (
          <section className="transfer-evidence">
            <h2 className="mb-3 text-lg font-semibold">Transfer receipt</h2>
            <p className="text-sm">
              {typeof report.receipt.outcome === "string"
                ? label(report.receipt.outcome)
                : "Completed"}{" "}
              · {show(typeof report.receipt.transferredAt === "string" ? report.receipt.transferredAt : null)}
            </p>
            {typeof report.receipt.actorUid === "string" && (
              <p className="mt-1 text-sm">
                Transferred by {staffName(report.receipt.actorUid)}
              </p>
            )}
          </section>
        )}
      </div>
    </article>
  );
}
