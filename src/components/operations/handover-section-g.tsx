import type { EqualHandoverSignatureParticipant } from "@/lib/operations/handover-form-v2-signature";

export interface HandoverSectionGProps {
  rows: readonly EqualHandoverSignatureParticipant[];
}

// Section G is the signature record. It names every participant on both sides;
// the signature and its date come from each technician's own password
// confirmation of the frozen report, so nothing is typed here.
export function HandoverSectionG({ rows }: HandoverSectionGProps) {
  return (
    <section
      aria-labelledby="handover-section-g"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section G
        </p>
        <h2 id="handover-section-g" className="mt-1 text-lg font-semibold">
          Signature / Acknowledgement
        </h2>
      </header>

      <table className="mt-4 w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--border)]">
            <th scope="col" className="py-2 pr-4 text-xs font-semibold text-[var(--muted)]">
              Participant
            </th>
            <th scope="col" className="py-2 pr-4 text-xs font-semibold text-[var(--muted)]">
              Name
            </th>
            <th scope="col" className="py-2 pr-4 text-xs font-semibold text-[var(--muted)]">
              Signature
            </th>
            <th scope="col" className="py-2 text-xs font-semibold text-[var(--muted)]">
              Date &amp; Time
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.side}-${index}`} className="border-t border-[var(--border)]">
              <th scope="row" className="py-2.5 pr-4 align-top font-medium text-[var(--muted)]">
                {row.side === "outgoing" ? "Outgoing technician" : "Incoming technician"}
              </th>
              <td className="py-2.5 pr-4 align-top">{row.name}</td>
              <td className="py-2.5 pr-4 align-top">Pending</td>
              <td className="py-2.5 align-top">—</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 text-sm">
        Each technician signs by confirming the frozen handover report with their
        own password; the signature and date are recorded at that moment.
      </p>
    </section>
  );
}
