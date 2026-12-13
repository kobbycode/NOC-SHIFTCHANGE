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

function nameChips(values: readonly string[]) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <span
          key={value}
          className="rounded-full bg-[var(--elevated)] px-2.5 py-1 text-xs font-semibold"
        >
          {value}
        </span>
      ))}
    </span>
  );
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
    ["Outgoing Staff Name", outgoingStaff.length === 0 ? "—" : nameChips(outgoingStaff)],
    ["Incoming Staff Name", incomingSelector ?? (incomingStaff.length === 0 ? "Not yet reserved" : nameChips(incomingStaff))],
    ["Location Of the Shift", engineeringLocation ?? "—"],
  ];

  return (
    <section
      aria-labelledby="handover-section-a"
      className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--elevated)] px-5 py-4">
        <div>
          <p className="inline-flex rounded-full bg-[var(--foreground)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--background)]">
            Section A
          </p>
          <h2 id="handover-section-a" className="mt-1.5 text-lg font-semibold">
            Shift Information (Outgoing Technicians)
          </h2>
        </div>
        <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--muted)]">
          Shift identity
        </span>
      </header>
      <dl className="grid gap-px bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="bg-[var(--surface)] p-4">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
              {label}
            </dt>
            <dd className="mt-1 text-sm font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
