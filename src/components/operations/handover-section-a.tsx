import type { ReactNode } from "react";

const ACCRA = "Africa/Accra";

function accraDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    timeZone: ACCRA,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function accraTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleString("en-GB", { timeZone: ACCRA });
}

function shiftLabel(value: string | null): string {
  if (!value) return "—";
  const label = value.replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function nameList(values: readonly string[], fallback: string): string {
  return values.length === 0 ? fallback : values.join(", ");
}

export interface HandoverSectionAProps {
  shiftDate: string | null;
  shiftType: string | null;
  handoverStartedAt: string | null;
  outgoingStaff: readonly string[];
  incomingStaff: readonly string[];
  engineeringLocation: string | null;
  incomingSelector?: ReactNode;
}

// Section A is the shift-identity page of the handover form. Every value is
// derived from the authoritative shift, reservation and participant records.
export function HandoverSectionA({
  shiftDate,
  shiftType,
  handoverStartedAt,
  outgoingStaff,
  incomingStaff,
  engineeringLocation,
  incomingSelector,
}: HandoverSectionAProps) {
  const rows: [string, ReactNode][] = [
    ["Date", shiftDate ? accraDate(shiftDate) : "—"],
    ["Shift", shiftLabel(shiftType)],
    ["Handover Time", handoverStartedAt ? `${accraTime(handoverStartedAt)} (Africa/Accra)` : "Not yet begun"],
    ["Outgoing Staff Name", nameList(outgoingStaff, "—")],
    ["Incoming Staff Name", incomingSelector ?? nameList(incomingStaff, "Not yet reserved")],
    ["Location Of the Shift", engineeringLocation ?? "—"],
  ];

  return (
    <section
      aria-labelledby="handover-section-a"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
          Section A
        </p>
        <h2 id="handover-section-a" className="mt-1 text-lg font-semibold">
          Shift Information (Outgoing Technicians)
        </h2>
      </header>
      <table className="mt-4 w-full border-collapse text-left text-sm">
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
          {rows.map(([label, value]) => (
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
    </section>
  );
}
