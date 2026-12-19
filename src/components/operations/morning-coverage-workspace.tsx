"use client";

import { InlineLoading } from "@/components/layout/inline-loading";
import { LogoLoader } from "@/components/layout/logo-loader";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Users } from "lucide-react";
import { isWeekendCoverageDate } from "@/lib/scheduling/morning-coverage";
import { useConfirmAction } from "@/components/layout/action-dialog-provider";

type Person = { uid: string; fullName: string };
type Entry = { technicianUid: string; technicianName: string; date: string | null };
type Coverage = { eligible: Person[]; weekdays: Entry[]; weekends: Entry[]; legacy: Person[] };
type CurrentCoverage = { shiftId: string; date: string; entries: (Person & { state: "present" | "absent" | "expected" })[] };

export function MorningCoverageWorkspace() {
  const confirm = useConfirmAction();
  const [data, setData] = useState<Coverage | null>(null);
  const [weekdayUid, setWeekdayUid] = useState("");
  const [weekendUid, setWeekendUid] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState("");
  const refreshInProgress = useRef(false);
  const requestVersion = useRef(0);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState<CurrentCoverage | null>(null);
  const [absentUid, setAbsentUid] = useState("");
  const [reason, setReason] = useState("");
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    const [response, currentResponse] = await Promise.all([
      fetch("/api/operations/morning-coverage", { cache: "no-store" }),
      fetch("/api/operations/morning-coverage/current", { cache: "no-store" }),
    ]);
    const [result, currentResult] = await Promise.all([response.json(), currentResponse.json()]);
    if (!response.ok || !result.success) throw new Error(result.error ?? "Could not load morning coverage.");
    if (!currentResponse.ok || !currentResult.success) throw new Error(currentResult.error ?? "Could not load current coverage.");
    if (version === requestVersion.current) {
      setData(result);
      setCurrent(currentResult.current);
    }
  }, []);
  async function refreshCoverage() {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    setRefreshing(true); setRefreshMessage(""); setError("");
    try {
      await load();
      const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" }).format(new Date());
      setRefreshMessage(`Coverage refreshed at ${time} GMT.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh coverage.");
    } finally {
      refreshInProgress.current = false;
      setRefreshing(false);
    }
  }
  useEffect(() => {
    void load().catch(cause => setError(cause.message));
    const refresh = () => {
      if (document.visibilityState === "visible" && !refreshInProgress.current) void load().catch(() => {});
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [load]);

  async function update(scope: "weekday" | "weekend", uid: string, remove: boolean, entryDate: string | null = null) {
    if (!uid || busy) return;
    if (remove && !await confirm("Remove this technician from morning coverage? This will not change recorded attendance.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/operations/morning-coverage", {
        method: remove ? "DELETE" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, technicianUid: uid, date: entryDate }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? "Could not update coverage.");
      setWeekdayUid(""); setWeekendUid("");
      window.dispatchEvent(new Event("morning-coverage-changed"));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update coverage."); }
    finally { setBusy(false); }
  }
  async function markAbsent() {
    if (!current || !absentUid || !reason.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/operations/morning-coverage/current", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shiftId: current.shiftId, technicianUid: absentUid, reason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? "Could not mark absence.");
      setAbsentUid(""); setReason(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not mark absence."); }
    finally { setBusy(false); }
  }
  async function clearAbsence(uid: string) {
    if (!current || busy || !await confirm("Clear this morning absence? The technician may then check in.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/operations/shifts/${encodeURIComponent(current.shiftId)}/member-absences?technicianUid=${encodeURIComponent(uid)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? "Could not clear absence.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not clear absence."); }
    finally { setBusy(false); }
  }
  const selector = (value: string, set: (value: string) => void, excluded: string[], label: string) =>
    <select aria-label={label} value={value} onChange={event => set(event.target.value)} disabled={busy}>
      <option value="">Select an unpaired technician</option>
      {data?.eligible.filter(person => !excluded.includes(person.uid)).map(person =>
        <option value={person.uid} key={person.uid}>{person.fullName}</option>)}
    </select>;
  const reserved = data ? [
    ...data.weekdays.map(entry => entry.technicianUid),
    ...data.weekends.filter(entry => entry.date && entry.date >= new Date().toISOString().slice(0, 10)).map(entry => entry.technicianUid),
  ] : [];
  return <section className="morning-coverage">
    <div className="morning-coverage-heading"><span><Users size={22} aria-hidden="true" /></span>
      <div><h2>Additional morning technicians</h2><p>One shared roster for every permanent pair.</p></div></div>
    {error && <p role="alert">{error}</p>}
    {!data ? (error ? <button type="button" onClick={() => { setError(""); void load().catch(cause => setError(cause.message)); }}>Retry loading</button> : <InlineLoading label="Loading morning coverage" />) : <>
      <div className="morning-coverage-block">
        <h3>Weekday roster</h3><p>Applies to Monday–Friday morning shifts.</p>
        {data.weekdays.length ? <ul>{data.weekdays.map(entry => <li key={entry.technicianUid}>
          {entry.technicianName}{!data.eligible.some(person => person.uid === entry.technicianUid) ? " · Currently ineligible" : ""}
          <button type="button" disabled={busy} onClick={() => void update("weekday", entry.technicianUid, true)}>Remove</button>
        </li>)}</ul> : <p>No standing technicians added yet.</p>}
        <div className="morning-coverage-controls">
          {selector(weekdayUid, setWeekdayUid, reserved, "Weekday technician")}
          <button type="button" disabled={busy || !weekdayUid} onClick={() => void update("weekday", weekdayUid, false)}>Add to weekdays</button>
        </div>
      </div>
      <div className="morning-coverage-block">
        <h3><CalendarDays size={17} aria-hidden="true" /> Weekend morning coverage</h3>
        <p>Choose a Saturday or Sunday date. Each selection applies to that morning only.</p>
        {data.weekends.length > 0 && <ul>{[...data.weekends].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")).map(entry =>
          <li key={`${entry.date}_${entry.technicianUid}`}>{entry.date} · {entry.technicianName}
            <button type="button" disabled={busy} onClick={() => void update("weekend", entry.technicianUid, true, entry.date)}>Remove</button>
          </li>)}</ul>}
        <div className="morning-coverage-controls">
          <input type="date" aria-label="Weekend date" value={date} onChange={event => { setDate(event.target.value); setWeekendUid(""); }} />
          <fieldset className="morning-coverage-choices">
            <legend>Choose a technician for this date</legend>
            {data.eligible.filter(person => !data.weekends.some(entry => entry.date === date && entry.technicianUid === person.uid)).map(person =>
              <label key={person.uid}><input type="radio" name="weekendTechnician" value={person.uid}
                checked={weekendUid === person.uid} onChange={() => setWeekendUid(person.uid)} /> {person.fullName}</label>)}
          </fieldset>
          <button type="button" disabled={busy || !weekendUid || !isWeekendCoverageDate(date)}
            onClick={() => void update("weekend", weekendUid, false, date)}>Add for date</button>
        </div>
        {date && !isWeekendCoverageDate(date) && <p>Choose a Saturday or Sunday.</p>}
      </div>
      {data.legacy.length > 0 && <p>Previous pair rosters include {data.legacy.map(person => person.fullName).join(", ")}.
        Review these names and add them to the shared roster if still needed.</p>}
      {current && <div className="morning-coverage-block">
        <h3>Current morning · {current.date}</h3>
        <p>Attendance is recorded on sign-in for expected technicians. Mark an absence before check-in.</p>
        <ul>{current.entries.map(person => <li key={person.uid}>{person.fullName} · {person.state}
          {person.state === "absent" && <button type="button" disabled={busy} onClick={() => void clearAbsence(person.uid)}>Clear absence</button>}
          {person.state === "expected" && <button type="button" disabled={busy} onClick={() => { setAbsentUid(person.uid); setReason(""); }}>Mark absent</button>}
        </li>)}</ul>
        {!current.entries.length && <p>No additional technicians expected.</p>}
        {absentUid && <form className="morning-coverage-controls" onSubmit={event => { event.preventDefault(); void markAbsent(); }}>
          <input aria-label="Absence reason" placeholder="Reason for absence" required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
          <button disabled={busy || !reason.trim()}>Confirm absence</button>
          <button type="button" disabled={busy} onClick={() => setAbsentUid("")}>Cancel</button>
        </form>}
      </div>}
      {!current && <p>No active morning shift is available for coverage status.</p>}
      <div className="morning-coverage-controls">
        <button type="button" disabled={busy || refreshing} onClick={() => void refreshCoverage()}>
          {refreshing ? <><LogoLoader size={16} /> Refreshing…</> : "Refresh coverage"}
        </button>
        {refreshMessage && <span role="status">{refreshMessage}</span>}
      </div>
    </>}
  </section>;
}
