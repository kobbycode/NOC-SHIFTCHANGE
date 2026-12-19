"use client";

import { useRef, type FormEvent } from "react";
import { Activity, AlertTriangle, ArrowUpRight, CalendarClock, ClipboardList, History, Plus, RadioTower, Save, Waves } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { LogoLoader } from "@/components/layout/logo-loader";
import type { ShiftOperationEvent, ShiftOperationsView } from "@/types/shift-operations";

type Kind = "incident" | "outside_broadcast";
const readable = (value: string) => value.replaceAll("_", " ").replace(/^./, char => char.toUpperCase());
function localTime(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function OperationRecordWorkspace({ kind, view, editing, setEditing, saving, formVersion, onSave }: {
  kind: Kind; view: ShiftOperationsView; editing: ShiftOperationEvent | null;
  setEditing: (record: ShiftOperationEvent | null) => void; saving: boolean; formVersion: number;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const incident = kind === "incident";
  const current = editing?.kind === kind ? editing : null;
  const form = useRef<HTMLFormElement>(null);
  const records = view.latest.filter(item => item.kind === kind || (!incident && item.kind === "no_ob"));
  const value = (name: string, fallback = "") => current && name in current
    ? String((current as unknown as Record<string, unknown>)[name] ?? fallback) : fallback;
  const Icon = incident ? AlertTriangle : Waves;

  function edit(record: ShiftOperationEvent) {
    setEditing(record);
    requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      form.current?.querySelector<HTMLInputElement>("input[name='title']")?.focus({ preventScroll: true });
    });
  }
  function field(name: string, title: string, required = false, placeholder = "") {
    return <label className="operations-field">{title}
      <input name={name} required={required} maxLength={name === "title" || name === "eventName" ? 200 : 5000}
        defaultValue={value(name)} placeholder={placeholder} />
    </label>;
  }
  function select(name: string, title: string, options: string[], fallback: string) {
    return <label className="operations-field">{title}
      <select name={name} defaultValue={value(name, fallback)}>
        {options.map(option => <option key={option} value={option}>{readable(option)}</option>)}
      </select>
    </label>;
  }
  function area(name: string, title: string, required = false, placeholder = "") {
    return <label className="operations-field">{title}
      <textarea name={name} required={required} maxLength={5000} rows={3} defaultValue={value(name)} placeholder={placeholder} />
    </label>;
  }
  return <div className="operations-record-workspace">
    <section className="operations-panel">
      <div className="operations-panel-heading">
        <span className="operations-icon"><Icon size={21} aria-hidden="true" /></span>
        <div><h2>{incident ? "Faults and activities" : "Outside broadcast overview"}</h2>
          <p>{incident ? "Track technical observations and updates throughout the shift." : "Keep outside broadcast activity and technical notes together."}</p></div>
      </div>
      <div className="operations-metrics">
        <div><strong>{records.filter(r => r.kind !== "no_ob").length}</strong><span>{incident ? "Records" : "Broadcasts"}</span></div>
        {incident ? <>
          <div><strong>{records.filter(r => r.kind === "incident" && r.status !== "resolved").length}</strong><span>Unresolved</span></div>
          <div><strong>{records.filter(r => r.kind === "incident" && r.severity === "critical").length}</strong><span>Critical</span></div>
        </> : <>
          <div><strong>{records.filter(r => r.kind === "outside_broadcast" && r.runningStatus === "running").length}</strong><span>Running</span></div>
          <div><strong>{view.completeness.outsideBroadcast === "declared_none" ? "Yes" : "No"}</strong><span>No activity declared</span></div>
        </>}
      </div>
    </section>

    {view.writable && <form ref={form} key={`${kind}-${formVersion}-${current?.id ?? "new"}`} onSubmit={onSave} className="operations-panel operations-editor">
      <div className="operations-panel-heading">
        <span className="operations-icon"><Plus size={20} aria-hidden="true" /></span>
        <div><h2>{current ? "Add a record update" : incident ? "New fault or activity" : "New outside broadcast"}</h2>
          <p>{current ? `Adding revision ${current.revision + 1}. Earlier entries remain in the history.` : "Enter the details below to add a shared shift record."}</p></div>
      </div>
      <input type="hidden" name="kind" value={kind} />
      <div className="operations-fields">
        {field("title", incident ? "Title" : "OB name", true, incident ? "e.g. Studio audio interruption" : "Name of the outside broadcast")}
        <label className="operations-field">{incident ? "Detection / report time" : "Broadcast start time"}
          <input name="occurredAt" type="datetime-local" required readOnly={!!current} defaultValue={localTime(current?.occurredAt ?? new Date().toISOString())} />
        </label>
        {incident ? select("category", "Category", ["fault", "technical_activity"], "fault") : field("eventName", "OB event name", true, "Event or programme name")}
        {field("location", incident ? "Station / equipment / location" : "Radio station", !incident, incident ? "Where did this occur?" : "Station name")}
        {incident ? <>
          {select("status", "Current status", ["open", "investigating", "monitoring", "resolved"], "open")}
          {select("severity", "Severity", ["low", "medium", "high", "critical"], "medium")}
        </> : select("runningStatus", "Running status", ["planned", "running", "ended", "cancelled"], "running")}
      </div>
      <div className="operations-editor-notes">
        {incident ? <>{area("description", "Description", true, "Describe what was observed…")}
          {area("actionTaken", "Action taken / update", false, "Add the work completed or the latest update…")}</> : <>
          {area("technicalIssues", "Technical issues", false, "Note any technical issues…")}
          {area("remarks", "Remarks", false, "Add other relevant details…")}
        </>}
      </div>
      <div className="operations-actions">
        {current && <button type="button" className="operations-secondary" onClick={() => setEditing(null)}>Cancel update</button>}
        <button type="submit" className="operations-primary" disabled={saving}>{saving ? <LogoLoader size={16} /> : <Save size={16} aria-hidden="true" />} {saving ? "Saving…" : current ? "Save update" : "Save record"}</button>
      </div>
    </form>}

    {!incident && view.writable && <form onSubmit={onSave} className="operations-panel operations-declaration">
      <div className="operations-panel-heading"><span className="operations-icon"><RadioTower size={20} aria-hidden="true" /></span>
        <div><h2>No outside broadcasts</h2><p>Declare this only when none took place during the shift.</p></div></div>
      <input type="hidden" name="kind" value="no_ob" />
      <input type="hidden" name="occurredAt" value={new Date().toISOString()} />
      <input type="hidden" name="remarks" value="No outside broadcasts during this shift" />
      <button type="submit" className="operations-secondary" disabled={saving || !!current}>Declare no OB activity</button>
    </form>}

    <section className="operations-panel">
      <div className="operations-panel-heading"><span className="operations-icon"><ClipboardList size={20} aria-hidden="true" /></span>
        <div><h2>Shared records</h2><p>Latest entries with their original authors and revision history.</p></div></div>
      {!records.length ? <div className="operations-empty"><Icon size={26} aria-hidden="true" />
        <strong>{incident ? "No faults or activities yet" : "No outside broadcast records yet"}</strong>
        <span>{view.writable ? "New records will appear here after saving." : "Records will appear here when the team adds them."}</span>
      </div> : <div className="operations-record-grid">{records.map(record => <article className="operations-record" key={record.recordId}>
        <div className="operations-record-top">
          <span className="operations-tag" data-tone={record.kind === "incident" ? record.severity : undefined}>
            {record.kind === "incident" ? readable(record.severity) + " severity" : record.kind === "outside_broadcast" ? readable(record.runningStatus) : "No activity"}
          </span>
          <span className="operations-record-time"><CalendarClock size={14} aria-hidden="true" /> {formatDateTime(record.occurredAt)}</span>
        </div>
        <h3>{record.kind === "no_ob" ? "No outside broadcasts" : "title" in record ? record.title : "Record"}</h3>
        {record.kind === "incident" && <p className="operations-record-meta"><Activity size={14} aria-hidden="true" /> {readable(record.category)} · {readable(record.status)}{record.location ? ` · ${record.location}` : ""}</p>}
        {record.kind === "outside_broadcast" && <p className="operations-record-meta">{record.eventName} · {record.location}</p>}
        {record.kind === "incident" && <p>{record.description}</p>}
        {record.kind === "incident" && record.actionTaken && <p><strong>Action</strong> · {record.actionTaken}</p>}
        {record.kind === "outside_broadcast" && record.technicalIssues && <p><strong>Technical issues</strong> · {record.technicalIssues}</p>}
        {record.kind === "outside_broadcast" && record.remarks && <p>{record.remarks}</p>}
        {record.kind === "incident" && record.linkedTaskId && <p>Related task · Linked</p>}
        <p className="operations-record-meta">Reported by {record.originalReporterName} · Updated by {record.authorName}</p>
        <details className="operations-history"><summary><History size={15} aria-hidden="true" /> Record history</summary>
          <ol>{view.events.filter(event => event.recordId === record.recordId).sort((a, b) => a.revision - b.revision).map(event =>
            <li key={event.id}>Revision {event.revision} · {event.authorName} · {formatDateTime(event.createdAt)}
              {"actionTaken" in event && event.actionTaken && <p>{event.actionTaken}</p>}
              {"remarks" in event && event.remarks && <p>{event.remarks}</p>}
            </li>)}</ol>
        </details>
        {view.writable && record.kind !== "no_ob" && <button type="button" className="operations-secondary" disabled={saving} onClick={() => edit(record)}>
          Add update <ArrowUpRight size={15} aria-hidden="true" /></button>}
      </article>)}</div>}
    </section>
  </div>;
}
