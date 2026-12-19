import {
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Users,
  UsersRound,
} from "lucide-react";

const icons = {
  shifts: CalendarClock,
  attendance: ClipboardCheck,
  tasks: ClipboardList,
  pairs: UsersRound,
  technicians: Users,
  reports: FileText,
};

export function SupervisorPageHeader({ title, description, area }: {
  title: string;
  description: string;
  area: keyof typeof icons;
}) {
  const Icon = icons[area];
  return (
    <header className="supervisor-shift-panel flex items-start gap-4 border border-[var(--border)] p-5 shadow-sm sm:p-6">
      <span className="grid size-12 shrink-0 place-items-center bg-[var(--elevated)] text-[var(--muted)]">
        <Icon size={23} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--muted)]">Supervisor workspace</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{description}</p>
      </div>
    </header>
  );
}
