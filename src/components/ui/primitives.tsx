import type { ReactNode } from "react";

import {
  markerClasses,
  toneBorderClasses,
  toneClasses,
  type Tone,
} from "./tones";

/**
 * Shared surfaces, controls and labels.
 *
 * Every page draws from the same three levels: a page header, flat panels for
 * grouped evidence, and raised tiles inside a panel. Keeping the strings here
 * means a table on the admin audit log and a table in the technician console
 * cannot drift apart again.
 */

export const panel = "border border-[var(--border)] bg-[var(--surface)]";
export const raised = "border border-[var(--border)] bg-[var(--elevated)]";
export const eyebrow = "text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]";

export const fieldClass =
  "mt-1 block w-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] outline-none transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25 disabled:cursor-not-allowed disabled:opacity-60";
export const labelClass = "block text-sm font-medium text-[var(--foreground)]";
export const primaryButton =
  "btn-accent inline-flex min-h-11 items-center justify-center gap-2 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold transition-colors hover:bg-[var(--elevated)] disabled:cursor-not-allowed disabled:opacity-50";
export const dangerButton =
  "inline-flex min-h-11 items-center justify-center gap-2 border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200";
export const tableClass = "w-full border-collapse text-left text-sm";
export const tableHeadClass =
  "bg-[var(--elevated)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]";
export const tableCellClass = "px-3 py-3 align-top";

export function PageHeader({
  eyebrow: kicker,
  title,
  description,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
      <div className="max-w-3xl">
        {kicker && <p className={eyebrow}>{kicker}</p>}
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({
  title,
  description,
  marker = "neutral",
  count,
  actions,
  children,
  className = "",
  as: Tag = "section",
}: {
  title?: ReactNode;
  description?: ReactNode;
  marker?: Tone;
  count?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
}) {
  return (
    <Tag className={`${panel} ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-start gap-3">
            {title && <span aria-hidden className={`mt-2 size-2.5 shrink-0 ${markerClasses[marker]}`} />}
            <div>
              {title && (
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                  {title}
                  {count !== undefined && (
                    <span className="bg-[var(--elevated)] px-2 py-0.5 text-xs font-semibold text-[var(--muted)]">
                      {count}
                    </span>
                  )}
                </h2>
              )}
              {description && <p className="mt-1 text-sm text-[var(--muted)]">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </Tag>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className={`${panel} border-t-4 p-4`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-[var(--muted)]">{label}</p>
        <span aria-hidden className={`mt-1 size-2 ${markerClasses[tone]}`} />
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

export function Pill({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold ${toneClasses[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Callout({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`border p-4 text-sm ${toneBorderClasses[tone]} ${toneClasses[tone]} ${className}`}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? "mt-1" : ""}>{children}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  tone = "neutral",
}: {
  title: ReactNode;
  children?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className={`border border-dashed p-6 text-center ${toneBorderClasses[tone]}`}>
      <p className="font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-prose text-sm text-[var(--muted)]">{children}</p>}
    </div>
  );
}

export function KeyValue({
  label,
  value,
  raised: isRaised = true,
}: {
  label: ReactNode;
  value: ReactNode;
  raised?: boolean;
}) {
  return (
    <div className={isRaised ? `${raised} p-3` : ""}>
      <dt className={eyebrow}>{label}</dt>
      <dd className="mt-1 text-sm font-medium break-words">{value}</dd>
    </div>
  );
}
