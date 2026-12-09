import type { EqualHandoverPendingTaskRow } from "@/lib/operations/handover-form-v2-domain";

export interface HandoverSectionFProps {
  rows: readonly EqualHandoverPendingTaskRow[];
}

// Section F lists the outgoing pair's unfinished tasks. Each task title is the
// item under which the task description and responsible technicians sit.
export function HandoverSectionF({ rows }: HandoverSectionFProps) {
  return (
    <section
      aria-labelledby="handover-section-f"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section F
        </p>
        <h2 id="handover-section-f" className="mt-1 text-lg font-semibold">
          Pending Task (Outgoing Technician)
        </h2>
      </header>

      <div className="mt-4 space-y-6">
        {rows.map((row) => {
          const items: [string, string][] = [
            ["Task", row.task || "—"],
            ["Assigned To", row.assignedTo.join(", ") || "—"],
          ];
          return (
            <div key={row.taskId}>
              <h3 className="text-sm font-semibold">{row.item}</h3>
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
          <p className="text-sm">No pending tasks have been recorded for this shift.</p>
        ) : null}
      </div>
    </section>
  );
}
