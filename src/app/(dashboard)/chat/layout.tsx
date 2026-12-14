import type { ReactNode } from "react";

import { requireUser } from "@/lib/auth/session";

import { DashboardShell } from "@/components/layout/dashboard-shell";

interface ChatLayoutProps {
  children: ReactNode;
}

export default async function ChatLayout({ children }: ChatLayoutProps) {
  // The central chat is shared by every role, so it only requires a signed-in
  // account. The shell still receives the real role so the right navigation
  // is rendered around it.
  const user = await requireUser();

  return (
    <DashboardShell role={user.role} fullName={user.fullName}>
      {children}
    </DashboardShell>
  );
}
