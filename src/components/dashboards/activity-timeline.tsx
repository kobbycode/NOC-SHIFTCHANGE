import { Activity, CalendarClock, ClipboardList, Handshake } from "lucide-react";

export type WorkspaceActivity = { id: string; kind: "task" | "shift" | "handover"; label: string; at: string };

export function ActivityTimeline({ entries }: { entries: WorkspaceActivity[] }) {
  const icons = { task: ClipboardList, shift: CalendarClock, handover: Handshake };
  return <section className="activity-timeline" aria-labelledby="activity-timeline-title">
    <header>
      <span className="activity-heading-icon"><Activity size={19} aria-hidden="true" /></span>
      <div><h2 id="activity-timeline-title">Recent activity</h2><p>Latest recorded operational updates</p></div>
    </header>
    {entries.length ? <ol>
      {entries.map(entry => {
        const Icon = icons[entry.kind];
        return <li key={entry.id}>
          <span className="activity-item-icon"><Icon size={16} aria-hidden="true" /></span>
          <div><p>{entry.label}</p><time dateTime={entry.at}>{new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Accra", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
          }).format(new Date(entry.at))}</time></div>
        </li>;
      })}
    </ol> : <p className="activity-empty">No recent activity to display yet.</p>}
  </section>;
}
