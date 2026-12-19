"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LockKeyhole, LogOut, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import shiftChangeLogo from "@/app/icon.svg";
import type { UserRole } from "@/types/auth";
import { ROLE_NAVIGATION, type NavigationItem } from "@/config/navigation";
import { navigationGroups as groups } from "@/config/navigation-presentation";
import { useChatUnread } from "@/components/chat/chat-unread-context";

interface AppSidebarProps {
  role: UserRole;
  fullName: string;
  open: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onClose: () => void;
  onRequestSignOut: () => void;
}

const roleTitles = {
  admin: "Administrator",
  supervisor: "Supervisor",
  technician: "Technician",
};

function getMostSpecificMatch(pathname: string, section: string | null, items: NavigationItem[]) {
  let best: NavigationItem | null = null;
  let bestLength = -1;
  for (const item of items) {
    if (!item.implemented) continue;
    const [path, query] = item.href.split("?");
    if (pathname !== path && !pathname.startsWith(path + "/")) continue;
    const itemSection = query ? new URLSearchParams(query).get("section") : null;
    if (itemSection !== null) {
      if (itemSection === section) return item;
      continue;
    }
    if (path.length > bestLength) {
      best = item;
      bestLength = path.length;
    }
  }
  return best;
}

const desktopQuery = "(min-width: 1024px)";
function subscribeDesktop(listener: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
function desktopSnapshot() { return window.matchMedia(desktopQuery).matches; }
function desktopServerSnapshot() { return true; }

export function AppSidebar({
  role, fullName, open, collapsed, onToggleCollapsed, onClose, onRequestSignOut,
}: AppSidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isDesktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, desktopServerSnapshot);
  const navigation = ROLE_NAVIGATION[role];
  const { unread } = useChatUnread();
  const matched = getMostSpecificMatch(pathname, searchParams.get("section"), navigation);
  const drawerAccessible = open || isDesktop;
  const initials = fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "SC";
  const knownLabels = new Set(groups.flatMap(group => group.labels));
  const sections = [
    ...groups.map(group => ({
      title: group.title,
      items: group.labels.flatMap(label => navigation.filter(item => item.label === label)),
    })),
    { title: "More", items: navigation.filter(item => !knownLabels.has(item.label)) },
  ];

  return (
    <>
      <button type="button" aria-label="Close navigation" aria-hidden={!open}
        tabIndex={open ? 0 : -1} disabled={!open} onClick={onClose}
        data-open={open ? "true" : "false"}
        className="sidebar-backdrop fixed inset-0 z-40 bg-black/50 lg:hidden" />
      <aside id="mobile-navigation" aria-label="Main navigation"
        aria-hidden={!drawerAccessible} inert={drawerAccessible ? undefined : true}
        data-open={open ? "true" : "false"} data-collapsed={collapsed ? "true" : "false"}
        className="sidebar-drawer modern-sidebar fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-[var(--surface)]">
        <div className="sidebar-brand">
          <Image src={shiftChangeLogo} alt="" width={42} height={42} unoptimized className="sidebar-logo" />
          <div className="sidebar-brand-copy">
            <div className="sidebar-brand-name">ShiftChange</div>
            <div className="sidebar-brand-caption">Technical Operations</div>
          </div>
          <button type="button" className="sidebar-toggle sidebar-desktop-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={onToggleCollapsed}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button type="button" className="sidebar-toggle sidebar-mobile-toggle"
            aria-label="Close sidebar" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="sidebar-workspace">{roleTitles[role]} workspace</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {sections.filter(section => section.items.length > 0).map(section => (
            <div className="sidebar-group" data-group={section.title.toLowerCase()} key={section.title}>
              <div className="sidebar-group-title">{section.title}</div>
              {section.items.map(item => {
                const Icon = item.icon;
                const active = matched?.href === item.href;
                const badge = item.href === "/chat" && !active && unread > 0 ? unread : 0;
                if (!item.implemented) return (
                  <div key={item.href} className="sidebar-link sidebar-disabled" aria-disabled="true" title="Coming soon">
                    <Icon size={20} aria-hidden="true" /><span className="sidebar-link-label">{item.label}</span>
                    <LockKeyhole size={14} className="sidebar-link-label" aria-hidden="true" />
                  </div>
                );
                return (
                  <Link key={item.href} href={item.href} onClick={onClose}
                    className="sidebar-link" data-active={active ? "true" : "false"}
                    aria-current={active ? "page" : undefined}
                    aria-label={badge ? item.label + ", " + badge + " unread" : item.label}
                    title={collapsed && isDesktop ? item.label : undefined}>
                    <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
                    <span className="sidebar-link-label">{item.label}</span>
                    {badge > 0 && <span className="sidebar-badge" aria-hidden="true">{badge > 99 ? "99+" : badge}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-profile" title={collapsed && isDesktop ? fullName + " · " + roleTitles[role] : undefined}>
            <div className="sidebar-avatar" aria-hidden="true">{initials}</div>
            <div className="sidebar-profile-copy">
              <div className="sidebar-profile-name">{fullName}</div>
              <div className="sidebar-profile-role">{roleTitles[role]}</div>
            </div>
          </div>
          <button type="button" className="sidebar-logout" aria-haspopup="dialog"
            aria-label="Log out" title={collapsed && isDesktop ? "Log out" : undefined}
            onClick={onRequestSignOut}>
            <LogOut size={18} aria-hidden="true" /><span className="sidebar-link-label">Log out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
