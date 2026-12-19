import Link from "next/link";
import { ArrowRight, ClipboardCheck, FileText, RadioTower, TriangleAlert, Waves } from "lucide-react";
import type { ShiftOperationsView } from "@/types/shift-operations";
import styles from "./shift-report-overview.module.css";

export function ShiftReportOverview({ view }: { view: ShiftOperationsView }) {
  const incidents = view.latest.filter(record => record.kind === "incident");
  const broadcasts = view.latest.filter(record => record.kind === "outside_broadcast");
  const missing = view.completeness.broadcastMissing;
  const ob = view.completeness.outsideBroadcast;
  const unresolved = incidents.filter(item => item.status !== "resolved").length;
  const needsReview = missing.length > 0 || ob === "missing" || ob === "conflicting";
  const items = [
    { icon: RadioTower, title: "Station checks", value: missing.length ? `${missing.length} outstanding` : "Complete",
      detail: missing.length ? "Stations awaiting verification" : "All required station checks are recorded.", href: "broadcast", attention: missing.length > 0 },
    { icon: TriangleAlert, title: "Faults and activities", value: `${incidents.length} recorded`,
      detail: `${unresolved} unresolved`, href: "faults", attention: unresolved > 0 },
    { icon: Waves, title: "Outside broadcasts", value: ob === "declared_none" ? "None declared" : ob === "missing" ? "Awaiting record" : ob === "conflicting" ? "Review needed" : `${broadcasts.length} recorded`,
      detail: ob === "missing" ? "Record activity or declare that none occurred." : "Review the shift’s outside broadcast entries.", href: "outside-broadcasts", attention: ob === "missing" || ob === "conflicting" },
  ] as const;
  return <section className={styles.overview} aria-label="Shift report overview">
    <header className={styles.hero}>
      <div className={styles.heading}>
        <span className={styles.heroIcon}><FileText size={24} aria-hidden="true" /></span>
        <div><p className={styles.eyebrow}>Shift operations</p><h2>Shift report overview</h2>
          <p>Review the latest shift records before opening the handover report.</p></div>
      </div>
      <span className={styles.status} data-attention={needsReview}>{needsReview ? "Review needed" : "Records up to date"}</span>
    </header>
    <div className={styles.grid}>{items.map(({ icon: Icon, title, value, detail, href, attention }) =>
      <article className={styles.card} key={href}>
        <div className={styles.cardTop}><span className={styles.icon}><Icon size={20} aria-hidden="true" /></span>
          <span className={styles.dot} data-attention={attention}>{attention ? "Review" : "Recorded"}</span></div>
        <h3>{title}</h3><strong className={styles.value}>{value}</strong><p>{detail}</p>
        {href === "broadcast" && missing.length > 0 && <ul className={styles.stations} aria-label="Outstanding stations">
          {missing.map(name => <li key={name}>{name}</li>)}
        </ul>}
        <Link className={styles.link} href={`/technician/operations?section=${href}`}>Review section <ArrowRight size={15} aria-hidden="true" /></Link>
      </article>)}</div>
    <div className={styles.feature}>
      <div className={styles.heading}><span className={styles.icon}><ClipboardCheck size={21} aria-hidden="true" /></span>
        <div><h3>Consolidated handover</h3><p>Review the full shift report and continue the handover process.</p></div></div>
      <Link className={styles.primary} href={`/technician/handovers/${encodeURIComponent(view.shiftId)}`}>Open handover report <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>
  </section>;
}
