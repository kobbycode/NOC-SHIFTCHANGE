import type { ReactNode } from "react";

/**
 * One colour vocabulary for the whole console.
 *
 * State is never communicated by wording alone: every status, severity and
 * side gets the same tint pair everywhere, so a red pill means the same thing
 * on a technician page as it does in an admin review. Tints are standard
 * Tailwind palette pairs rather than alpha modifiers on CSS variables,
 * because a runtime `var()` colour cannot be alpha-blended by Tailwind.
 */
export type Tone = "neutral" | "positive" | "warning" | "danger" | "info" | "accent";

export const toneClasses: Record<Tone, string> = {
  neutral: "bg-[var(--elevated)] text-[var(--muted)]",
  positive: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
  warning: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  danger: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300",
  info: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300",
  accent: "bg-[var(--accent)] text-[var(--accent-foreground)]",
};

export const toneBorderClasses: Record<Tone, string> = {
  neutral: "border-[var(--border)]",
  positive: "border-emerald-600/40 dark:border-emerald-500/40",
  warning: "border-amber-600/40 dark:border-amber-500/40",
  danger: "border-rose-600/40 dark:border-rose-500/40",
  info: "border-sky-600/40 dark:border-sky-500/40",
  accent: "border-[var(--accent)]",
};

export const markerClasses: Record<Tone, string> = {
  neutral: "bg-[var(--muted)]",
  positive: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
  info: "bg-sky-500",
  accent: "bg-[var(--accent)]",
};

/** Broad status vocabulary used across shifts, tasks and handovers. */
export function statusTone(status: string | null | undefined): Tone {
  switch (status) {
    case "active":
    case "present":
    case "completed":
    case "resolved":
    case "confirmed":
    case "on_air":
    case "running":
    case "accepted":
    case "ready":
      return "positive";
    case "scheduled":
    case "planned":
    case "monitoring":
    case "investigating":
    case "late":
    case "degraded":
    case "collecting_confirmations":
    case "awaiting_incoming_acceptance":
    case "handover_pending":
    case "pending":
    case "awaiting_confirmation":
      return "warning";
    case "absent":
    case "cancelled":
    case "off_air":
    case "failed":
    case "rejected":
    case "superseded":
    case "critical":
    case "high":
      return "danger";
    case "in_progress":
    case "incoming":
      return "info";
    default:
      return "neutral";
  }
}

export function severityTone(severity: string | null | undefined): Tone {
  switch (severity) {
    case "critical":
    case "high":
      return "danger";
    case "medium":
      return "warning";
    case "low":
      return "neutral";
    default:
      return "neutral";
  }
}

export function priorityTone(priority: string | null | undefined): Tone {
  return severityTone(priority);
}

export function sideTone(side: string | null | undefined): Tone {
  return side === "incoming" ? "info" : side === "outgoing" ? "warning" : "neutral";
}

export function toneForScore(value: number, total: number): Tone {
  if (total === 0) return "neutral";
  if (value === total) return "positive";
  if (value === 0) return "danger";
  return "warning";
}
