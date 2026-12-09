import type { ReactNode } from "react";
import type { EqualHandoverAttendanceRow } from "@/lib/operations/handover-form-v2-domain";

const ACCRA = "Africa/Accra";

function accraTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return `${date.toLocaleString("en-GB", { timeZone: ACCRA })} (Africa/Accra)`;
}

function reportedLabel(row: EqualHandoverAttendanceRow): string {
  if (row.reportedForDuty === null) return "Not recorded";
  const source = row.reportedForDutySource === "shift_join" ? " — recorded at shift join" : "";
  return `${accraTime(row.reportedForDuty)}${source}`;
}

function lateLabel(row: EqualHandoverAttendanceRow): string {
  if (row.lateReporting === "unknown") return "Not determinable yet";
  if (row.lateReporting === "on_time") return "No — within the 15-minute grace";
  const minutes = row.latenessMinutes ?? 0;
  return `Yes — ${minutes} ${minutes === 1 ? "minute" : "minutes"} after scheduled start`;
}

function reasonLabel(row: EqualHandoverAttendanceRow): ReactNode {
  if (row.lateReporting !== "late") return "Not applicable";
  if (row.lateReason === null) return "Not yet recorded";
  return (
    <span>
      {row.lateReason.reason}
      <span className="block text-xs text-[var(--muted)]">
        Recorded {accraTime(row.lateReason.recordedAt)}
      </span>
    </span>
  );
}

export interface HandoverSectionBProps {
  rows: readonly EqualHandoverAttendanceRow[];
  lateReasonEditor?: ReactNode;
}

// Section B is the attendance page of the handover form. Every time is derived
// from the shift's activation and the technician's own attendance record; the
// only entered value is a late technician's own reason.
export function HandoverSectionB({ rows, lateReasonEditor }: HandoverSectionBProps) {
  return (
    <section
      aria-labelledby="handover-section-b"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section B
        </p>
        <h2 id="handover-section-b" className="mt-1 text-lg font-semibold">
          Attendance / Reporting (Outgoing Technician)
        </h2>
      </header>

      <div className="mt-4 space-y-6">
        {rows.map((row) => {
          const items: [string, ReactNode][] = [
            ["Time Reported For Duty", reportedLabel(row)],
            ["Time Shift Started", row.shiftStartedAt ? accraTime(row.shiftStartedAt) : "Not started"],
            [
              "Time Leaving Duty",
              row.leavingDuty ? accraTime(row.leavingDuty) : "Recorded when you personally confirm",
            ],
            [
              "Total Hours Worked",
              row.hoursWorked !== null
                ? `${row.hoursWorked.toFixed(2)} hours`
                : "Recorded when you personally confirm",
            ],
            ["Any Late Reporting", lateLabel(row)],
            ["Reason For Late Reporting", reasonLabel(row)],
          ];
          return (
            <div key={row.uid}>
              <h3 className="text-sm font-semibold">{row.name}</h3>
              <table className="mt-2 w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th
                      scope="col"
                      className="w-1/2 py-2 pr-4 text-xs font-semibold text-[var(--muted)] sm:w-2/5"
                    >
                      Item
                    </th>
                    <th
                      scope="col"
                      className="py-2 text-xs font-semibold text-[var(--muted)]"
                    >
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(([label, value]) => (
                    <tr key={label} className="border-t border-[var(--border)]">
                      <th
                        scope="row"
                        className="w-1/2 py-2.5 pr-4 align-top font-medium text-[var(--muted)] sm:w-2/5"
                      >
                        {label}
                      </th>
                      <td className="py-2.5 align-top">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {row.mayRecordLateReason && lateReasonEditor ? (
                <div className="mt-3 border-t border-[var(--border)] pt-3">
                  {lateReasonEditor}
                </div>
              ) : null}
            </div>
          );
        })}
        {rows.length === 0 ? (
          <p className="text-sm">Attendance records are unavailable for this shift.</p>
        ) : null}
      </div>
    </section>
  );
}
