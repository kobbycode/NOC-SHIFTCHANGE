import type { EqualHandoverFaultActivityRow } from "@/lib/operations/handover-form-v2-domain";

const ACCRA = "Africa/Accra";

function accraTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return `${date.toLocaleString("en-GB", { timeZone: ACCRA })} (Africa/Accra)`;
}

function statusLabel(status: EqualHandoverFaultActivityRow["status"]): string {
  switch (status) {
    case "open":
      return "Open";
    case "investigating":
      return "Investigating";
    case "monitoring":
      return "Monitoring";
    default:
      return "Resolved";
  }
}

export interface HandoverSectionDProps {
  rows: readonly EqualHandoverFaultActivityRow[];
}

// Section D lists every fault and technical activity recorded this shift at its
// latest revision, so the incoming pair reads the current action and status.
export function HandoverSectionD({ rows }: HandoverSectionDProps) {
  return (
    <section
      aria-labelledby="handover-section-d"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section D
        </p>
        <h2 id="handover-section-d" className="mt-1 text-lg font-semibold">
          Active Fault/Activity (Outgoing Technician)
        </h2>
      </header>

      <div className="mt-4 space-y-6">
        {rows.map((row) => {
          const items: [string, string][] = [
            ["Describe Fault", row.description],
            ["Time Detected/Reported To You", accraTime(row.occurredAt)],
            ["Action Taken", row.actionTaken || "—"],
            ["Status", statusLabel(row.status)],
          ];
          return (
            <div key={row.recordId}>
              <h3 className="text-sm font-semibold">{row.title}</h3>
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
          <p className="text-sm">No faults or technical activities have been recorded for this shift.</p>
        ) : null}
      </div>
    </section>
  );
}
