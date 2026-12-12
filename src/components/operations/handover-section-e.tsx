import { formatDateTime } from "@/lib/format";

import type { EqualHandoverOutsideBroadcastRow } from "@/lib/operations/handover-form-v2-domain";

function statusLabel(status: EqualHandoverOutsideBroadcastRow["runningStatus"]): string {
  switch (status) {
    case "planned":
      return "Planned";
    case "running":
      return "Running";
    case "cancelled":
      return "Cancelled";
    default:
      return "Ended";
  }
}

export interface HandoverSectionEProps {
  rows: readonly EqualHandoverOutsideBroadcastRow[];
}

// Section E lists every outside broadcast recorded this shift at its latest
// revision, so the incoming pair reads the current running state and issues.
export function HandoverSectionE({ rows }: HandoverSectionEProps) {
  return (
    <section
      aria-labelledby="handover-section-e"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section E
        </p>
        <h2 id="handover-section-e" className="mt-1 text-lg font-semibold">
          Outside Broadcast (Outgoing Technician)
        </h2>
      </header>

      <div className="mt-4 space-y-6">
        {rows.map((row) => {
          const items: [string, string][] = [
            ["OB Event Name", row.eventName || "—"],
            ["Start time", formatDateTime(row.occurredAt)],
            ["Radio Station", row.location],
            ["OB Running?", statusLabel(row.runningStatus)],
            ["Any Issues?", row.technicalIssues || "—"],
            ["Remarks", row.remarks || "-"],
          ];
          return (
            <div key={row.recordId}>
              <h3 className="text-sm font-semibold">OB Name: {row.title}</h3>
              <table className="mt-2 w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th
                      scope="col"
                      className="w-1/2 py-2 pr-4 text-xs font-semibold text-[var(--muted)] sm:w-2/5"
                    >
                      Item
                    </th>
                    <th scope="col" className="py-2 text-xs font-semibold text-[var(--muted)]">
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
            </div>
          );
        })}
        {rows.length === 0 ? (
          <p className="text-sm">No OB recorded.</p>
        ) : null}
      </div>
    </section>
  );
}
