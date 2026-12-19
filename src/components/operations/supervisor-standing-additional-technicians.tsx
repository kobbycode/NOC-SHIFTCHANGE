"use client";

import { useConfirmAction } from "@/components/layout/action-dialog-provider";

import { useEffect, useState } from "react";

import type { TechnicianPairMember } from "@/lib/technician-pairs/technician-pair-display";

type RosterEntry = {
  id: string;
  technicianUid: string;
  technicianName?: string | null;
};

type RosterResponse = {
  success?: boolean;
  error?: string;
  technicians?: RosterEntry[];
  eligible?: TechnicianPairMember[];
};

const endpoint = "/api/operations/standing-additional";

async function readResponse(response: Response): Promise<RosterResponse> {
  const data: RosterResponse = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error ?? "The standing roster could not be updated.");
  }
  return data;
}

export function SupervisorStandingAdditionalTechnicians({
  pairId,
  pairTechnicians,
}: {
  pairId: string;
  pairTechnicians: TechnicianPairMember[];
}) {
  const confirmAction = useConfirmAction();
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [eligible, setEligible] = useState<TechnicianPairMember[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function loadRoster(signal?: AbortSignal) {
    const query = new URLSearchParams({ pairId, includeEligible: "true" });
    const data = await readResponse(await fetch(`${endpoint}?${query}`, {
      cache: "no-store",
      signal,
    }));
    setRoster(data.technicians ?? []);
    setEligible(data.eligible ?? []);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function initialize() {
      setLoading(true);
      setError("");
      setSelected("");
      try {
        await loadRoster(controller.signal);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load the roster.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void initialize();
    return () => controller.abort();
    // The roster is identified by the pair ID.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairId]);

  async function updateRoster(method: "POST" | "DELETE", technicianUid: string) {
    if (!technicianUid || saving) return;
    setSaving(true);
    setError("");
    try {
      await readResponse(await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairId, technicianUid }),
      }));
      setSelected("");
      await loadRoster();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the roster.");
    } finally {
      setSaving(false);
    }
  }

  const pairUids = new Set(pairTechnicians.map((technician) => technician.uid));
  const options = eligible.filter((technician) => !pairUids.has(technician.uid));

  return (
    <section className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
      <div>
        <h3 className="font-semibold">Additional Morning Technicians</h3>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Manage the standing roster for future morning shifts.
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {loading ? (
        <p role="status" className="text-sm text-[var(--muted)]">Loading roster…</p>
      ) : (
        <>
          {roster.length ? (
            <ul className="space-y-2">
              {roster.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{entry.technicianName || entry.technicianUid}</span>
                  <button type="button" disabled={saving} className="border border-[var(--border)] px-3 py-1.5 disabled:opacity-50"
                    onClick={async () => {
                      if (await confirmAction("Remove this technician from the standing roster?")) {
                        void updateRoster("DELETE", entry.technicianUid);
                      }
                    }}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-[var(--muted)]">No additional technicians assigned.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Eligible technician" value={selected} onChange={(event) => setSelected(event.target.value)}
              disabled={saving} className="min-h-10 border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
              <option value="">Select a technician</option>
              {options.map((technician) => <option key={technician.uid} value={technician.uid}>{technician.fullName}</option>)}
            </select>
            <button type="button" disabled={!selected || saving} onClick={() => void updateRoster("POST", selected)}
              className="btn-accent min-h-10 px-4 text-sm font-medium disabled:opacity-50">
              {saving ? "Saving…" : "Add technician"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
