"use client";

import { useRouter } from "next/navigation";

import { useRef, useState, type FormEvent } from "react";

const inputClass =
  "mt-1 block w-full rounded-lg border border-slate-300 bg-[var(--surface)] px-3 py-2 text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";

const buttonClass =
  "btn-accent rounded-lg px-4 py-2 font-medium disabled:opacity-50";

type Condition = "fault" | "new";
type Severity = "low" | "medium" | "high" | "critical";

// Client-side only: the equipment page itself stays a server component so it
// can read the session and the shift record through server-only modules.
export function EquipmentAddForm({ shiftId }: { shiftId: string }) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [condition, setCondition] = useState<Condition>("fault");
  const [severity, setSeverity] = useState<Severity>("low");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const inFlight = useRef(false);

  function close() {
    setOpen(false);
    setName("");
    setCondition("fault");
    setSeverity("low");
    setNotes("");
    setError(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (inFlight.current) return;

    const location = name.trim();
    const remark = notes.trim();
    const faulty = condition === "fault";

    setError(null);
    setMessage(null);

    if (!location) {
      setError("Enter the equipment or location name.");
      return;
    }

    inFlight.current = true;
    setSaving(true);

    try {
      const response = await fetch(
        `/api/operations/shifts/${encodeURIComponent(shiftId)}/records`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            details: {
              kind: "incident",
              // A fault stays open until it is worked through in Shift
              // Operations. New equipment is recorded as a technical activity
              // that is already complete, so it lists as "in service".
              category: faulty ? "fault" : "technical_activity",
              title: location,
              location,
              description:
                remark ||
                (faulty
                  ? `Faulty equipment recorded during the shift: ${location}.`
                  : `New equipment recorded during the shift: ${location}.`),
              actionTaken: remark,
              status: faulty ? "open" : "resolved",
              severity: faulty ? severity : "low",
              occurredAt: new Date().toISOString(),
              linkedTaskId: null,
            },
            recordId: null,
            expectedRevision: null,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error ?? "Unable to save the equipment.");
      }

      setMessage(
        faulty
          ? `${location} added as a faulty equipment record.`
          : `${location} added to the equipment list as in service.`,
      );
      close();
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The equipment could not be saved.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div>
        <h2 className="text-lg font-semibold">Add Equipment</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Record equipment that is new in service, or equipment that is faulty
          and needs attention.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700 dark:border-green-900 dark:bg-green-950 dark:text-green-300"
        >
          {message}
        </p>
      )}

      {open ? (
        <form onSubmit={save} className="space-y-4">
          <label className="block text-sm font-medium">
            Equipment / location
            <input
              className={inputClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={saving}
              required
              maxLength={500}
              placeholder="e.g. Joy FM codec"
              autoFocus
            />
          </label>

          <label className="block text-sm font-medium">
            Condition
            <select
              className={inputClass}
              value={condition}
              onChange={(event) =>
                setCondition(event.target.value as Condition)
              }
              disabled={saving}
            >
              <option value="fault">Faulty — needs attention</option>
              <option value="new">New / working equipment</option>
            </select>
          </label>

          {condition === "fault" && (
            <label className="block text-sm font-medium">
              Severity
              <select
                className={inputClass}
                value={severity}
                onChange={(event) =>
                  setSeverity(event.target.value as Severity)
                }
                disabled={saving}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </label>
          )}

          <label className="block text-sm font-medium">
            Notes (optional)
            <textarea
              className={inputClass}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={saving}
              rows={3}
              maxLength={5000}
              placeholder={
                condition === "fault"
                  ? "What is wrong, or what was done about it"
                  : "Where it was installed, who commissioned it"
              }
            />
          </label>

          <div className="flex flex-wrap gap-3">
            <button type="submit" className={buttonClass} disabled={saving}>
              {saving ? "Saving…" : "Save equipment"}
            </button>

            <button
              type="button"
              onClick={close}
              disabled={saving}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium hover:bg-[var(--elevated)] disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setMessage(null);
            setOpen(true);
          }}
          className="w-full rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--elevated)]"
        >
          Add Equipment
        </button>
      )}
    </div>
  );
}
