import type { EqualHandoverBroadcastRow } from "@/lib/operations/handover-form-v2-domain";
import { StationLogo } from "@/components/stations/station-logo";

function statusLabel(status: EqualHandoverBroadcastRow["status"]): string {
  switch (status) {
    case "on_air":
      return "On Air";
    case "off_air":
      return "Off Air";
    case "degraded":
      return "Degraded";
    case "not_verified":
      return "Not verified";
    default:
      return "Not recorded";
  }
}

export interface HandoverSectionCProps {
  rows: readonly EqualHandoverBroadcastRow[];
}

// Section C is the broadcast status page of the handover form. Every cell is
// the latest verified broadcast observation already recorded for the outgoing
// shift, so the form can never disagree with the evidence behind it.
export function HandoverSectionC({ rows }: HandoverSectionCProps) {
  return (
    <section
      aria-labelledby="handover-section-c"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section C
        </p>
        <h2 id="handover-section-c" className="mt-1 text-lg font-semibold">
          Broadcast Status (Outgoing Technician)
        </h2>
      </header>

      <table className="mt-4 w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--border)]">
            <th scope="col" className="w-1/4 py-2 pr-4 text-xs font-semibold text-[var(--muted)]">
              Brand
            </th>
            <th scope="col" className="w-1/4 py-2 pr-4 text-xs font-semibold text-[var(--muted)]">
              On-Air Status
            </th>
            <th scope="col" className="py-2 text-xs font-semibold text-[var(--muted)]">
              Remark
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.stationId} className="border-t border-[var(--border)]">
              <th scope="row" className="py-2.5 pr-4 align-top font-medium">
                <StationLogo
                  stationId={row.stationId}
                  stationName={row.stationName}
                  compact
                />
              </th>
              <td className="py-2.5 pr-4 align-top">{statusLabel(row.status)}</td>
              <td className="py-2.5 align-top">{row.remark ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {rows.length === 0 ? (
        <p className="mt-3 text-sm">No broadcast stations are configured for this shift.</p>
      ) : null}
    </section>
  );
}
