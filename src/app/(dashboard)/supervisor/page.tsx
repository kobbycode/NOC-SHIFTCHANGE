import { LiveShiftClock } from "@/components/dashboards/live-shift-clock";
import { ActivityTimeline } from "@/components/dashboards/activity-timeline";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Handshake,
  Users,
  UsersRound,
} from "lucide-react";

import { getCurrentUser } from "@/lib/auth/session";
import { getDashboardOverview } from "@/lib/operations/dashboard-overview";

const panel = "rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)]";

const workspaces = [
  { title: "Shift management", description: "Manage shifts and operational coverage.", href: "/supervisor/shifts", icon: CalendarClock },
  { title: "Technician pairs", description: "Review technician pair assignments.", href: "/supervisor/technician-pairs", icon: UsersRound },
  { title: "Task management", description: "Review and manage operational tasks.", href: "/supervisor/tasks", icon: ClipboardList },
  { title: "Handovers", description: "Review handover confirmations.", href: "/supervisor/handovers", icon: Handshake },
];

export default async function SupervisorDashboardPage() {
  const actor = await getCurrentUser();
  if (!actor) return null;

  const overview = await getDashboardOverview(actor);
  const [shiftName, shiftStatus] = overview.currentShift.split(" · ");
  const hasShift = Boolean(shiftStatus);
  const metrics = [
    { label: "Technicians on duty", value: overview.techniciansOnDuty, detail: "Recorded present", href: "/supervisor/attendance", icon: Users },
    { label: "Unfinished tasks", value: overview.openTasks, detail: "Open operational work", href: "/supervisor/tasks", icon: ClipboardList },
    { label: "Pending handovers", value: overview.pendingHandovers, detail: "Awaiting confirmation", href: "/supervisor/handovers", icon: ClipboardCheck },
  ];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--muted)]">Supervisor workspace</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Supervisor Overview</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Monitor shift coverage, open work, and handover reviews.</p>
      </header>

      <LiveShiftClock scheduledEnd={overview.scheduledEnd} />

      <section aria-labelledby="current-shift-title" className="supervisor-shift-panel relative overflow-hidden rounded-2xl border border-[var(--border)] px-5 py-6 text-[var(--foreground)] shadow-sm sm:px-7 sm:py-7">
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--elevated)] text-[var(--muted)]">
              <CalendarClock size={23} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="current-shift-title" className="text-sm font-medium text-[var(--muted)]">Current shift</h2>
              <p className="mt-1 text-2xl font-semibold capitalize tracking-tight">{shiftName}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">Operational shift ownership</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {hasShift && (
              <span className={shiftStatus === "active" ? "shift-status-active inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium capitalize" : "inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--elevated)] px-3 py-1.5 text-xs font-medium capitalize text-[var(--muted)]"}>
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                {shiftStatus}
              </span>
            )}
            <Link href="/supervisor/shifts" className="inline-flex min-h-10 items-center gap-2 rounded-lg btn-accent px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)]">
              View shifts <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section aria-label="Operational metrics" className="grid gap-4 md:grid-cols-3">
        {metrics.map(({ label, value, detail, href, icon: Icon }) => (
          <Link key={label} href={href} className={`${panel} ${focus} group p-5 transition-colors hover:border-[var(--accent)]`}>
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-[var(--elevated)] text-[var(--foreground)]">
                <Icon size={20} aria-hidden="true" />
              </span>
              <ArrowUpRight size={17} className="text-[var(--muted)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden="true" />
            </div>
            <p className="mt-4 text-sm font-medium text-[var(--muted)]">{label}</p>
            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{detail}</p>
          </Link>
        ))}
      </section>

      <section aria-labelledby="workspace-links-title" className={`${panel} overflow-hidden`}>
        <header className="border-b border-[var(--border)] px-5 py-4 sm:px-6">
          <h2 id="workspace-links-title" className="text-lg font-semibold tracking-tight">Workspace shortcuts</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Go directly to your supervisory tools.</p>
        </header>
        <div className="grid gap-px bg-[var(--border)] sm:grid-cols-2">
          {workspaces.map(({ title, description, href, icon: Icon }) => (
            <Link key={href} href={href} className={`flex min-w-0 items-center gap-3 bg-[var(--surface)] px-5 py-4 hover:bg-[var(--elevated)] sm:px-6 ${focus}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)]">
                <Icon size={19} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-0.5 block text-xs text-[var(--muted)]">{description}</span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
      <ActivityTimeline entries={overview.recentActivity} />
    </div>
  );
}
