import Link from "next/link";
import { ArrowRight, Bell, BellOff, ClipboardList, MessagesSquare, ArrowLeftRight } from "lucide-react";

const shortcuts = [
  { label: "My tasks", description: "Review your assigned work", href: "/technician/tasks", icon: ClipboardList },
  { label: "Handovers", description: "Review shift handover reports", href: "/technician/handovers", icon: ArrowLeftRight },
  { label: "Central Chat", description: "Read team conversations", href: "/chat", icon: MessagesSquare },
];

export function NotificationUnavailable() {
  return <section className="notification-page">
    <header className="notification-hero">
      <div className="notification-hero-title">
        <span className="notification-hero-icon"><Bell size={25} aria-hidden="true" /></span>
        <div>
          <p className="notification-eyebrow">Communication</p>
          <h1>Notifications</h1>
          <p className="notification-subtitle">Your shift updates and items that need attention.</p>
        </div>
      </div>
    </header>

    <div className="notification-unavailable">
      <div className="notification-illustration" aria-hidden="true">
        <span><BellOff size={30} strokeWidth={1.6} /></span>
      </div>
      <p className="notification-eyebrow">Notification inbox</p>
      <h2>Notifications aren’t available here</h2>
      <p>Your inbox will appear when notifications are enabled. You can still check your tasks, handovers and team chat below.</p>
    </div>

    <section className="notification-shortcuts" aria-labelledby="notification-shortcuts-title">
      <div className="notification-shortcuts-heading">
        <h2 id="notification-shortcuts-title">Continue to your workspace</h2>
        <p>Open the latest work directly.</p>
      </div>
      <div className="notification-shortcut-grid">
        {shortcuts.map(({ label, description, href, icon: Icon }) => <Link href={href} key={href} className="notification-shortcut">
          <span className="notification-summary-icon"><Icon size={19} aria-hidden="true" /></span>
          <span><strong>{label}</strong><small>{description}</small></span>
          <ArrowRight size={16} className="notification-shortcut-arrow" aria-hidden="true" />
        </Link>)}
      </div>
    </section>
  </section>;
}
