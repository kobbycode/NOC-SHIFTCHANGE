"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { ShiftOperationEvent, ShiftOperationsView } from "@/types/shift-operations";
import {
  DEFAULT_OPERATIONAL_SECTION,
  OPERATIONAL_SECTIONS,
  type OperationalSection,
} from "@/config/operational-sections";
import { statusTone } from "@/components/ui/tones";
import { StationLogo } from "@/components/stations/station-logo";
import { Pill } from "@/components/ui/primitives";
const inputClass="mt-1 block w-full rounded-lg border border-slate-300 bg-[var(--surface)] px-3 py-2 text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";
const buttonClass="btn-accent rounded-lg px-4 py-2 font-medium disabled:opacity-50";
function localTime(iso:string){const date=new Date(iso);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function timestamp(value:string){return new Date(value).toLocaleString();}
function label(value:string){return value.replaceAll("_"," ");}

export function ShiftOperationsWorkspace({initial,section=DEFAULT_OPERATIONAL_SECTION,lockReason}:{initial:ShiftOperationsView;section?:OperationalSection;lockReason?:string|null}) {
  const [view,setView]=useState(initial),[editing,setEditing]=useState<ShiftOperationEvent|null>(null);
  const [saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null),[message,setMessage]=useState<string|null>(null),[formVersion,setFormVersion]=useState(0);
  async function reload(){const response=await fetch(`/api/operations/shifts/${encodeURIComponent(view.shiftId)}/records`,{cache:"no-store"});const data=await response.json();if(!response.ok||!data.success)throw new Error(data.error??"Unable to retrieve records.");setView(data.operations);}
  async function refresh(){setSaving(true);setError(null);try{await reload();}catch(error){setError(error instanceof Error?error.message:"Unable to refresh.");}finally{setSaving(false);}}
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const form=event.currentTarget,fields=Object.fromEntries(new FormData(form));
    const details:Record<string,unknown>={...fields,occurredAt:editing?.occurredAt??new Date(String(fields.occurredAt)).toISOString()};
    if (kind === "incident" && !("linkedTaskId" in details)) {
      details.linkedTaskId =
        editing && "linkedTaskId" in editing ? editing.linkedTaskId : null;
    }
    if("linkedTaskId" in details && details.linkedTaskId === "")details.linkedTaskId=null;
    setSaving(true);setError(null);setMessage(null);
    try{
      const response=await fetch(`/api/operations/shifts/${encodeURIComponent(view.shiftId)}/records`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({details,recordId:editing?.recordId??null,expectedRevision:editing?.revision??null})});
      const data=await response.json();if(!response.ok||!data.success)throw new Error(data.error??"Unable to save.");
      setEditing(null);setFormVersion(version=>version+1);setMessage("Record saved with your authorship and audit history.");await reload();
    }catch(error){setError(error instanceof Error?error.message:"Unable to save.");}finally{setSaving(false);}
  }
  const kind=section==="broadcast"?"broadcast":section==="faults"?"incident":"outside_broadcast";
  const value=(key:string,fallback="")=>editing&&key in editing?String((editing as unknown as Record<string,unknown>)[key]??fallback):fallback;
  const field=(name:string,title:string,required=false,type="text",fallback="")=><label className="block text-sm font-medium">{title}<input className={inputClass} name={name} type={type} required={required} maxLength={name==="title"||name==="eventName"?200:5000} defaultValue={value(name,fallback)} /></label>;
  const area=(name:string,title:string,required=false)=><label className="block text-sm font-medium">{title}<textarea className={inputClass} name={name} required={required} maxLength={5000} rows={3} defaultValue={value(name)} /></label>;
  const select=(name:string,title:string,options:string[],fallback:string)=><label className="block text-sm font-medium">{title}<select className={inputClass} name={name} defaultValue={value(name,fallback)}>{options.map(option=><option key={option} value={option}>{label(option)}</option>)}</select></label>;
  const records=view.latest.filter(event=>event.kind===kind || (kind==="outside_broadcast"&&event.kind==="no_ob"));
  const sectionLabel=OPERATIONAL_SECTIONS.find(item=>item.key===section)?.label??"Shift operations";
  return <section className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Shift operations</p><h1 className="mt-1 text-2xl font-bold">{sectionLabel}</h1><p className="mt-1 text-sm text-[var(--muted)]">Shared shift records · Individual authorship · {view.events.length} history events</p></div><button className={buttonClass} onClick={refresh} disabled={saving}>Refresh records</button></div>
    {!view.writable&&<p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">{lockReason??"Record entry is locked because handover has begun. Review the shared records below."}</p>}
    <nav aria-label="Shift operations sections" className="flex flex-wrap gap-2">{OPERATIONAL_SECTIONS.map(item=><Link key={item.key} href={item.href} aria-current={section===item.key?"page":undefined} className={`rounded-lg border px-3 py-2 text-sm ${section===item.key?"border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]":"border-slate-300"}`}>{item.label}</Link>)}</nav>
    {error&&<p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">{error}</p>}{message&&<p role="status" className="rounded-lg border border-green-300 bg-green-50 p-4 text-green-800">{message}</p>}
    {section==="tasks"?<div className="rounded-xl border p-6"><p className="my-3">Use the existing task workspace for assignment responses, work updates, and completion.</p><Link className="text-blue-600 underline" href="/technician/tasks">Open my assigned tasks</Link></div>:section==="report"?<div className="space-y-4 rounded-xl border p-6"><p>Broadcast checks outstanding: {view.completeness.broadcastMissing.join(", ")||"None"}</p><p>Outside broadcasts: {view.completeness.outsideBroadcast === "missing" ? "No OB recorded" : label(view.completeness.outsideBroadcast)}</p><p>{view.latest.filter(item=>item.kind==="incident").length} faults and activities recorded by the shift team.</p><Link className="btn-accent inline-block rounded-lg px-4 py-2" href={`/technician/handovers/${encodeURIComponent(view.shiftId)}`}>Open consolidated handover report</Link></div>:<>
      {section==="broadcast"&&<div className="grid gap-3 sm:grid-cols-2">{view.broadcast.map(row=><article className="rounded-xl border p-4" key={row.stationId}><h2><StationLogo stationId={row.stationId} stationName={row.stationName}/></h2><Pill tone={statusTone((row.observation as any)?.status ?? "not_verified")}>{(row.observation as any)?.status?.replace("_", "-")?.toUpperCase() ?? "NOT-VERIFIED"}</Pill></article>)}</div>}
      {view.writable&&<form key={`${section}-${formVersion}-${editing?.id??"new"}`} onSubmit={save} className="space-y-4 rounded-xl border bg-[var(--surface)] p-5 dark:bg-slate-950">
        <h2 className="text-lg font-semibold">{editing?`Add chronological update · revision ${editing.revision}`:`New ${label(kind)}`}</h2><input type="hidden" name="kind" value={kind}/>
        <div className="grid gap-4 sm:grid-cols-2">
          {kind==="broadcast"?<label className="block text-sm font-medium">Station<select className={inputClass} name="stationId">{view.stations.map(station=><option key={station.id} value={station.id}>{station.name}</option>)}</select></label>:field("title",kind==="incident"?"Title":"OB Name",true)}{kind==="outside_broadcast"&&field("eventName","OB Event Name",true)}
          <label className="block text-sm font-medium">{kind==="broadcast"?"Observation time":kind==="incident"?"Original detection/report time":"OB start time"}<input className={inputClass} type="datetime-local" name="occurredAt" required readOnly={!!editing} defaultValue={localTime(editing?.occurredAt??new Date().toISOString())}/></label>
          {kind==="broadcast"?select("status","On-air status",["not_verified","on_air","off_air","degraded"],"not_verified"):<>{kind==="incident"?select("category","Category",["fault","technical_activity"],"fault"):select("runningStatus","Running status",["planned","running","ended","cancelled"],"running")}{field("location",kind==="outside_broadcast"?"Radio Station":"Station / equipment / location",kind==="outside_broadcast")}{kind==="incident"&&select("status","Current status",["open","investigating","monitoring","resolved"],"open")}{kind==="incident"&&select("severity","Severity",["low","medium","high","critical"],"medium")}</>}
        </div>
        {kind==="incident"&&area("description","Description",true)}{kind==="incident"&&area("actionTaken","Action taken / update")}{kind==="outside_broadcast"&&area("technicalIssues","Technical issues")}{kind!=="incident"&&area("remarks","Remarks")}
        <div className="flex gap-3"><button className={buttonClass} disabled={saving}>{saving?"Saving…":"Save record"}</button>{editing&&<button type="button" className="rounded-lg border px-4 py-2" onClick={()=>setEditing(null)}>Cancel update</button>}</div>
      </form>}
      {kind==="outside_broadcast"&&view.writable&&<form onSubmit={save} className="space-y-3 rounded-xl border p-5"><h2 className="font-semibold">Explicit no-activity declaration</h2><p className="text-sm text-[var(--muted)]">Use only when there were no outside broadcasts. Missing records are never treated as no activity.</p><input type="hidden" name="kind" value="no_ob"/><input type="hidden" name="occurredAt" value={new Date().toISOString()}/><input type="hidden" name="remarks" value="No outside broadcasts during this shift"/><button disabled={saving||!!editing} className="rounded-lg border px-4 py-2">No OB recorded during this shift</button></form>}
      <div className="space-y-4"><h2 className="text-lg font-semibold">Shared records</h2>{records.length===0&&<p>{kind==="outside_broadcast"?"No OB recorded.":kind==="incident"?"No faults or activities recorded.":kind==="broadcast"?"No broadcast checks recorded.":"No records submitted yet."}</p>}{records.map(record=><article key={record.recordId} className="space-y-3 rounded-xl border p-5"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{record.kind==="outside_broadcast"?<><span className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">OB Name</span>{record.title}<span className="mt-2 block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">OB Event Name</span>{record.eventName || "—"}</>:"title" in record?record.title:record.kind==="broadcast"?<StationLogo stationId={record.stationId} stationName={record.stationName} compact/>:"No OB recorded"}</h3>{"status" in record&&<Pill tone={statusTone((record.status as any))}>{(record.status as any)?.replace("_", "-")?.toUpperCase() ?? "NOT-VERIFIED"}</Pill>}</div>{record.kind==="outside_broadcast"&&<p className="text-sm"><Pill tone={statusTone((record.runningStatus as any))}>{(record.runningStatus as any)?.replace("_", "-")?.toUpperCase() ?? "NOT-VERIFIED"}</Pill> · {record.location}</p>}<p className="text-sm">{"description" in record?record.description:"remarks" in record?record.remarks:""}</p>{record.kind==="outside_broadcast"&&record.technicalIssues&&<p className="text-sm">Technical issues: {record.technicalIssues}</p>}{"actionTaken" in record&&<p>Action: {record.actionTaken||"No action recorded"}</p>}{record.kind==="incident"&&record.linkedTaskId&&<p className="text-sm">Related task: Linked</p>}<p className="text-xs text-[var(--muted)]">Original reporter: {record.originalReporterName} · {timestamp(record.occurredAt)} · Updated by {record.authorName} at {timestamp(record.createdAt)}</p><details><summary className="cursor-pointer text-sm text-blue-600">View immutable history</summary><ol className="mt-3 space-y-2">{view.events.filter(event=>event.recordId===record.recordId).sort((a,b)=>a.revision-b.revision).map(event=><li key={event.id} className="rounded-lg border p-3 text-sm">Revision {event.revision} · {event.authorName} · {timestamp(event.createdAt)}<p>{"actionTaken" in event?event.actionTaken:"remarks" in event?event.remarks:""}</p>{"status" in event&&<p>Status: {label(event.status)}</p>}</li>)}</ol></details>{view.writable&&["incident","outside_broadcast"].includes(record.kind)&&<button className="rounded-lg border px-3 py-2 text-sm" onClick={()=>{setEditing(record);setError(null);setMessage(null);}}>Add {record.kind==="incident"?"action / update":"update"}</button>}</article>)}</div>
    </>}
  </section>;
}
