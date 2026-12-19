"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDownUp, ArrowRight, CalendarClock, CheckCircle2, ClipboardList, FileCheck, Layers3 } from "lucide-react";
import { formatDateTime, humanize } from "@/lib/format";

type Report = { shiftId: string; status: string; revision: number; scheduledStart: string };
type ReportFilter = "all" | "progress" | "completed";

function statusLabel(status: string) {
  if (status === "collecting_confirmations") return "Awaiting confirmations";
  if (status === "awaiting_incoming_acceptance") return "Awaiting incoming team";
  return humanize(status);
}

function inProgress(status: string) {
  return status === "collecting_confirmations" || status === "awaiting_incoming_acceptance";
}

export function HandoverPageIntro({ reports, v2Reports, manager }: {
  reports: Report[]; v2Reports: Report[]; manager: boolean;
}) {
  const all = [...reports, ...v2Reports];
  const stats = [
    { label: "In progress", value: all.filter(item => inProgress(item.status)).length, icon: CalendarClock },
    { label: "Completed", value: all.filter(item => item.status === "completed").length, icon: CheckCircle2 },
  ];
  return <>
    <header className="handover-page-hero">
      <div className="handover-hero-heading">
        <span className="handover-hero-icon"><ArrowDownUp size={25} aria-hidden="true" /></span>
        <div>
          <p className="handover-eyebrow">{manager ? "Supervisor workspace" : "Technician workspace"}</p>
          <h1>Shift handovers</h1>
          <p className="handover-hero-description">{manager
            ? "Prepare the next shift and review handover progress."
            : "Review your shift handovers and open reports that need your attention."}</p>
        </div>
      </div>
    </header>
    <div className="handover-stats">
      {stats.map(({ label, value, icon: Icon }) => <div key={label}>
        <span className="handover-stat-icon"><Icon size={20} aria-hidden="true" /></span>
        <span><strong>{value}</strong><small>{label}</small></span>
      </div>)}
    </div>
  </>;
}

export function HandoverReportList({ reports, v2Reports, manager }: {
  reports: Report[]; v2Reports: Report[]; manager: boolean;
}) {
  const [filter, setFilter] = useState<ReportFilter>("all");
  const combined = [
    ...reports.map(report => ({ ...report, version: "standard" as const })),
    ...v2Reports.map(report => ({ ...report, version: "team" as const })),
  ].sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart));
  const visible = combined.filter(report => filter === "all" ||
    (filter === "progress" ? inProgress(report.status) : report.status === "completed"));

  return <section className="handover-report-section" aria-labelledby="handover-report-title">
    <div className="handover-report-heading">
      <div className="handover-section-title">
        <span className="handover-section-icon"><ClipboardList size={20} aria-hidden="true" /></span>
        <div><h2 id="handover-report-title">{manager ? "Handover reports" : "Your handovers"}</h2>
          <p>Open a report to see its details and available actions.</p></div>
      </div>
      {combined.length > 0 && <nav className="handover-filters" aria-label="Filter handovers">
        {(["all", "progress", "completed"] as const).map(value => <button type="button" key={value}
          aria-pressed={filter === value} onClick={() => setFilter(value)}>
          {value === "all" ? "All" : value === "progress" ? "In progress" : "Completed"}
        </button>)}
      </nav>}
    </div>
    {visible.length === 0 ? <div className="handover-empty">
      <span className="handover-empty-icon"><FileCheck size={30} aria-hidden="true" /></span>
      <h3>{combined.length ? "No matching handovers" : "No handovers yet"}</h3>
      <p>{combined.length ? "Choose another filter to see your reports."
        : "Your outgoing and incoming shift reports will appear here when they are available."}</p>
      {!combined.length && <Link href={manager ? "/supervisor/shifts" : "/technician/operations"} className="handover-empty-link">
        {manager ? "View shifts" : "View shift operations"} <ArrowRight size={16} aria-hidden="true" />
      </Link>}
    </div> : <div className="handover-report-grid">
      {visible.map(report => {
        const href = report.version === "team"
          ? "/technician/handovers/v2/" + encodeURIComponent(report.shiftId)
          : "/" + (manager ? "supervisor" : "technician") + "/handovers/" + encodeURIComponent(report.shiftId);
        const Icon = report.version === "team" ? Layers3 : ClipboardList;
        return <Link key={report.version + report.shiftId} href={href} className="handover-report-card">
          <div className="handover-card-top">
            <span className="handover-card-icon"><Icon size={21} aria-hidden="true" /></span>
            <span className="handover-status" data-status={report.status}>{statusLabel(report.status)}</span>
          </div>
          <h3>{report.version === "team" ? "Team handover" : "Handover report"}</h3>
          <div className="handover-card-meta">
            <span><CalendarClock size={15} aria-hidden="true" /> Incoming {formatDateTime(report.scheduledStart)}</span>
            <span>Revision {report.revision}</span>
          </div>
          <div className="handover-card-footer">Open report <ArrowRight size={16} aria-hidden="true" /></div>
        </Link>;
      })}
    </div>}
  </section>;
}
