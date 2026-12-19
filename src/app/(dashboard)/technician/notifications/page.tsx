import type { Metadata } from "next";
import { notificationsEnabled } from "@/lib/notifications/notification-outbox";
import { NotificationUnavailable } from "@/components/notifications/notification-unavailable";
import { NotificationInboxClient } from "@/components/notifications/notification-inbox-client";

export const metadata: Metadata = { title: "ShiftChange" };
export const dynamic = "force-dynamic";

// TECH-HO-RECOVERY-09L — technician notification history surface. The inbox is a
// durable, individually-attributable record; opening an item is display metadata
// and never a handover confirmation, task acceptance, or attendance record.
export default function TechnicianNotificationsPage() {
  // The durable in-app inbox is the documented emulator fallback surface; only
  // real push registration is reserved for a live project (server APIs enforce
  // the same server-side gate, so this page never shows data when disabled).
  const active = notificationsEnabled();
  if (!active) return <NotificationUnavailable />;
  return <NotificationInboxClient />;
}
