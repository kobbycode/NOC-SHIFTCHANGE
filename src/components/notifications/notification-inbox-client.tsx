"use client";

import { InlineLoading } from "@/components/layout/inline-loading";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Bell, BellRing, CheckCheck, ClipboardList, Clock3, Inbox, RefreshCw } from "lucide-react";
import { enablePush, getInbox, markRead, watchForegroundPush, type InboxItem } from "@/lib/notifications/notification-api";
import { isPushRegistrationAvailableClient } from "@/lib/notifications/push-flags";

const ACCRA = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Accra",
});

const ACTIONABLE = new Set([
  "outgoing_confirmation_required", "incoming_acceptance_required", "task_assigned", "task_reassigned", "task_transfer_outstanding",
]);

function needsAction(item: InboxItem) {
  return ACTIONABLE.has(item.eventKind) && item.state !== "actioned";
}

export function NotificationInboxClient() {
  const router = useRouter();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread" | "history">("all");
  const [pushStatus, setPushStatus] = useState<"idle" | "working" | "enabled" | "denied" | "unsupported">("idle");

  const refresh = useCallback(async () => {
    try {
      const result = await getInbox();
      setItems(result.items);
      setUnread(result.unread);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 30_000);
    let cancelled = false;
    let cancel = () => {};
    void watchForegroundPush(() => void refresh()).then(fn => {
      if (cancelled) fn();
      else cancel = fn;
    }).catch(() => {});
    return () => { cancelled = true; clearInterval(interval); cancel(); };
  }, [refresh]);

  function open(item: InboxItem) {
    if (item.state === "unread") void markRead(item.id).then(() => void refresh()).catch(() => {});
    router.push(item.route);
  }

  async function onEnablePush() {
    setPushStatus("working");
    const result = await enablePush();
    setPushStatus(result.registered ? "enabled" : result.permission === "denied" ? "denied" : "unsupported");
  }

  const pending = items.filter(needsAction).filter(item => filter !== "unread" || item.state === "unread");
  const history = items.filter(item => !needsAction(item)).filter(item => filter !== "unread" || item.state === "unread");
  const pendingCount = items.filter(needsAction).length;

  function notificationRow(item: InboxItem, action: boolean) {
    const Icon = action ? ClipboardList : item.state === "actioned" ? CheckCheck : Bell;
    const date = new Date(item.createdAt);
    return <button key={item.id} type="button" className="notification-row" data-unread={item.state === "unread"}
      onClick={() => open(item)}>
      <span className="notification-row-icon"><Icon size={19} aria-hidden="true" /></span>
      <span className="notification-row-copy">
        <span className="notification-row-title">{item.title}</span>
        <span className="notification-row-meta">
          {Number.isFinite(date.getTime()) && <time dateTime={item.createdAt}>{ACCRA.format(date)}</time>}
          <span className="notification-state">{item.state === "actioned" ? "Actioned" : item.state === "unread" ? "Unread" : "Read"}</span>
        </span>
      </span>
      <ArrowUpRight size={17} className="notification-row-arrow" aria-hidden="true" />
    </button>;
  }

  return <section className="notification-page">
    <header className="notification-hero">
      <div className="notification-hero-title">
        <span className="notification-hero-icon"><BellRing size={25} aria-hidden="true" /></span>
        <div><p className="notification-eyebrow">Communication</p><h1>Notifications</h1>
          <p className="notification-subtitle">Your shift updates and items that need attention.</p></div>
      </div>
      <div className="notification-hero-actions">
        <button type="button" className="notification-refresh" onClick={() => void refresh()} aria-label="Refresh notifications"><RefreshCw size={17} /></button>
        {isPushRegistrationAvailableClient() && <button type="button" className="notification-push"
          disabled={pushStatus === "working" || pushStatus === "enabled"} onClick={() => void onEnablePush()}>
          {pushStatus === "enabled" ? "Alerts enabled" : pushStatus === "working" ? "Enabling…" : pushStatus === "denied" ? "Allow alerts in browser settings" : "Enable browser alerts"}
        </button>}
      </div>
    </header>

    <div className="notification-summary">
      <div><span className="notification-summary-icon"><Bell size={18} /></span><span><strong>{unread}</strong><small>Unread</small></span></div>
      <div><span className="notification-summary-icon"><ClipboardList size={18} /></span><span><strong>{pendingCount}</strong><small>Needs action</small></span></div>
    </div>

    <nav className="notification-filters" aria-label="Filter notifications">
      {(["all", "unread", "history"] as const).map(value => <button type="button" key={value}
        aria-pressed={filter === value} onClick={() => setFilter(value)}>
        {value === "all" ? "All notifications" : value === "unread" ? "Unread" : "History"}
      </button>)}
    </nav>

    {error && <p className="notification-error" role="alert">Couldn’t refresh notifications. <button type="button" onClick={() => void refresh()}>Try again</button></p>}
    {loading ? <div className="notification-empty"><InlineLoading label="Loading notifications" /></div> : <>
      {filter !== "history" && <section className="notification-section">
        <header><ClipboardList size={19} aria-hidden="true" /><h2>Needs your action</h2><span>{pending.length}</span></header>
        {pending.length ? <div className="notification-rows">{pending.map(item => notificationRow(item, true))}</div> :
          <div className="notification-empty"><CheckCheck size={22} aria-hidden="true" /><div><strong>All caught up</strong><p>No pending actions to show.</p></div></div>}
      </section>}
      <section className="notification-section">
        <header><Clock3 size={19} aria-hidden="true" /><h2>History</h2><span>{history.length}</span></header>
        {history.length ? <div className="notification-rows">{history.map(item => notificationRow(item, false))}</div> :
          <div className="notification-empty"><Inbox size={22} aria-hidden="true" /><div><strong>No notifications here</strong><p>Earlier updates will appear here.</p></div></div>}
      </section>
    </>}
  </section>;
}
