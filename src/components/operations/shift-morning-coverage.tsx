"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { InlineLoading } from "@/components/layout/inline-loading";

type Coverage = { date: string; entries: { uid: string; fullName: string; state: "expected" | "present" | "absent" }[] };

export function ShiftMorningCoverage({ shiftId }: { shiftId: string }) {
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/operations/morning-coverage/current?shiftId=${encodeURIComponent(shiftId)}`, {
          cache: "no-store", signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error("Coverage unavailable");
        if (!controller.signal.aborted) { setCoverage(result.current); setError(false); setLoaded(true); }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [shiftId]);
  return <section className="shift-morning-coverage">
    <h4><Users size={17} aria-hidden="true" /> Additional morning technicians</h4>
    {error ? <p role="alert">Morning coverage could not be loaded.</p> : !loaded ? <InlineLoading label="Loading morning coverage" /> :
      coverage?.entries.length ? <ul>{coverage.entries.map(person => <li key={person.uid}>
        <span>{person.fullName}</span><small data-state={person.state}>{person.state === "expected" ? "Expected" : person.state === "present" ? "Present" : "Absent"}</small>
      </li>)}</ul> : <p>No additional technicians scheduled for this morning.</p>}
  </section>;
}
