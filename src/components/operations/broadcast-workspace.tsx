"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, CircleOff, Clock3, HelpCircle, Radio, RadioTower, Save, TriangleAlert } from "lucide-react";
import { StationLogo } from "@/components/stations/station-logo";
import { formatDateTime } from "@/lib/format";
import type { BroadcastStatus, ShiftOperationsView } from "@/types/shift-operations";

const statuses: { value: BroadcastStatus; label: string; icon: typeof Radio }[] = [
  { value: "on_air", label: "On air", icon: Radio },
  { value: "off_air", label: "Off air", icon: CircleOff },
  { value: "degraded", label: "Degraded", icon: TriangleAlert },
  { value: "not_verified", label: "Not verified", icon: HelpCircle },
];

function statusInfo(status: BroadcastStatus) {
  return statuses.find(item => item.value === status) ?? statuses[3]!;
}

function localNow() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function BroadcastWorkspace({ view, saving, formVersion, onSave }: {
  view: ShiftOperationsView;
  saving: boolean;
  formVersion: number;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [stationId, setStationId] = useState(view.stations[0]?.id ?? "");
  const [statusSelection, setStatusSelection] = useState<{ version: number; value: BroadcastStatus }>({
    version: formVersion, value: "not_verified",
  });
  const status = statusSelection.version === formVersion ? statusSelection.value : "not_verified";
  function setStatus(value: BroadcastStatus) {
    setStatusSelection({ version: formVersion, value });
  }
  const formRef = useRef<HTMLFormElement>(null);
  const stationSelect = useRef<HTMLSelectElement>(null);
  const observations = view.broadcast.map(row => ({
    ...row,
    status: row.observation?.kind === "broadcast" ? row.observation.status : "not_verified" as BroadcastStatus,
  }));
  const records = view.latest.filter(event => event.kind === "broadcast");

  function selectStation(id: string) {
    setStationId(id);
    setStatus("not_verified");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "center" });
    stationSelect.current?.focus({ preventScroll: true });
  }

  return <div className="broadcast-workspace">
    <section className="broadcast-overview" aria-labelledby="broadcast-overview-title">
      <div className="broadcast-section-heading">
        <span className="broadcast-heading-icon"><RadioTower size={21} aria-hidden="true" /></span>
        <div><h2 id="broadcast-overview-title">Broadcast overview</h2><p>Latest recorded status for each station this shift.</p></div>
      </div>
      <div className="broadcast-stats">
        <div><strong>{observations.length}</strong><span>Stations</span></div>
        {statuses.map(({ value, label }) => <div key={value} data-status={value}>
          <strong>{observations.filter(row => row.status === value).length}</strong><span>{label}</span>
        </div>)}
      </div>
      <div className="broadcast-station-grid">
        {observations.map(row => {
          const info = statusInfo(row.status);
          const Icon = info.icon;
          return <article className="broadcast-station-card" key={row.stationId} data-status={row.status}>
            <div className="broadcast-card-top">
              <StationLogo stationId={row.stationId} stationName={row.stationName} />
              <span className="broadcast-status"><Icon size={14} aria-hidden="true" /> {info.label}</span>
            </div>
            <div className="broadcast-card-bottom">
              <span><Clock3 size={15} aria-hidden="true" /> {row.observation ? formatDateTime(row.observation.occurredAt) : "No check recorded"}</span>
              {view.writable && <button type="button" onClick={() => selectStation(row.stationId)}>
                Record check <ArrowRight size={15} aria-hidden="true" />
              </button>}
            </div>
          </article>;
        })}
      </div>
      {!observations.length && <p className="broadcast-empty">No stations are available for this shift.</p>}
    </section>

    {view.writable && view.stations.length > 0 && <form ref={formRef} key={formVersion} onSubmit={onSave} className="broadcast-form">
      <div className="broadcast-section-heading">
        <span className="broadcast-heading-icon"><Save size={20} aria-hidden="true" /></span>
        <div><h2>Record broadcast check</h2><p>Save an observation for the selected station.</p></div>
      </div>
      <input type="hidden" name="kind" value="broadcast" />
      <div className="broadcast-fields">
        <label>Station
          <select ref={stationSelect} name="stationId" value={stationId} required onChange={event => { setStationId(event.target.value); setStatus("not_verified"); }}>
            {view.stations.map(station => <option key={station.id} value={station.id}>{station.name}</option>)}
          </select>
        </label>
        <label>Observation time
          <input name="occurredAt" type="datetime-local" required defaultValue={localNow()} />
        </label>
      </div>
      <fieldset className="broadcast-status-picker">
        <legend>On-air status</legend>
        <input type="hidden" name="status" value={status} />
        {statuses.map(({ value, label, icon: Icon }) => <button key={value} type="button"
          data-status={value} aria-pressed={status === value} onClick={() => setStatus(value)}>
          <Icon size={17} aria-hidden="true" /> {label}
        </button>)}
      </fieldset>
      <label className="broadcast-remarks">Remarks <span>Optional</span>
        <textarea name="remarks" rows={3} maxLength={5000} placeholder="Add any relevant observations…" />
      </label>
      <div className="broadcast-form-actions"><button type="submit" className="btn-accent" disabled={saving}>
        <Save size={16} aria-hidden="true" /> {saving ? "Saving…" : "Save check"}
      </button></div>
    </form>}

    <section className="broadcast-records" aria-labelledby="broadcast-records-title">
      <div className="broadcast-section-heading">
        <span className="broadcast-heading-icon"><CheckCircle2 size={20} aria-hidden="true" /></span>
        <div><h2 id="broadcast-records-title">Shared records</h2><p>Latest observations and their recorded history.</p></div>
      </div>
      {records.length === 0 ? <div className="broadcast-empty">
        <RadioTower size={25} aria-hidden="true" />
        <strong>No broadcast checks recorded yet</strong>
        <p>{view.writable ? "Select a station above to save the first observation." : "Checks will appear here when the shift team records them."}</p>
      </div> : <div className="broadcast-record-list">
        {records.map(record => {
          const info = statusInfo(record.status);
          const Icon = info.icon;
          return <article key={record.recordId} className="broadcast-record">
            <div className="broadcast-card-top">
              <StationLogo stationId={record.stationId} stationName={record.stationName} compact />
              <span className="broadcast-status" data-status={record.status}><Icon size={14} aria-hidden="true" /> {info.label}</span>
            </div>
            {record.remarks && <p className="broadcast-record-remarks">{record.remarks}</p>}
            <p className="broadcast-record-meta">Observed {formatDateTime(record.occurredAt)} · {record.authorName}</p>
            <details><summary>Record history</summary>
              <ol>{view.events.filter(event => event.recordId === record.recordId).sort((a, b) => a.revision - b.revision).map(event =>
                <li key={event.id}>Revision {event.revision} · {event.authorName} · {formatDateTime(event.createdAt)}</li>
              )}</ol>
            </details>
          </article>;
        })}
      </div>}
    </section>
  </div>;
}
