import type { ReactNode } from "react";

/**
 * Plain-English explanation shown at the top of a form.
 *
 * The console records evidence that people are later held to, so a form must
 * say what it is for, what the order of operations is, and what happens when
 * it is submitted — without assuming the reader knows the domain vocabulary.
 * `steps` is deliberately an ordered list: every form in this app has a
 * beginning (what to choose), a middle (what to enter) and an end (what the
 * submission actually causes).
 */
export function FormGuide({
  title = "What this form does",
  intro,
  steps,
  note,
}: {
  title?: string;
  intro: ReactNode;
  steps: readonly ReactNode[];
  note?: ReactNode;
}) {
  return (
    <div className="border border-[var(--border)] bg-[var(--elevated)] p-4 text-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
        {title}
      </p>
      <p className="mt-1">{intro}</p>
      {steps.length > 0 && (
        <ol className="mt-3 space-y-1.5">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-2">
              <span
                aria-hidden
                className="mt-0.5 grid size-5 shrink-0 place-items-center border border-[var(--border)] bg-[var(--surface)] text-[11px] font-bold"
              >
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
      {note && (
        <p className="mt-3 border-l-2 border-[var(--accent)] pl-2 text-xs text-[var(--muted)]">
          {note}
        </p>
      )}
    </div>
  );
}
