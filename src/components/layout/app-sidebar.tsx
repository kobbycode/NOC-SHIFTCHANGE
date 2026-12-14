"use client";

import { useSyncExternalStore } from "react";

import Image from "next/image";
import Link from "next/link";
import shiftChangeLogo from "@/app/icon.svg";

import {
  usePathname,
  useSearchParams,
} from "next/navigation";

import {
  LockKeyhole,
  LogOut,
  X,
} from "lucide-react";

import type { UserRole } from "@/types/auth";

import type {
  NavigationItem,
} from "@/config/navigation";

import {
  ROLE_NAVIGATION,
} from "@/config/navigation";

import {
  useChatUnread,
} from "@/components/chat/chat-unread-context";

interface AppSidebarProps {
  role: UserRole;
  open: boolean;
  onClose: () => void;
  onRequestSignOut: () => void;
}

const NOT_IMPLEMENTED_HINT =
  "Not implemented in this milestone. No page is served at this link.";

function splitNavigationHref(href: string): {
  path: string;
  section: string | null;
} {
  const [path, query] = href.split("?");

  return {
    path,
    section: query
      ? new URLSearchParams(query).get("section")
      : null,
  };
}

function getMostSpecificMatch(
  pathname: string,
  currentSection: string | null,
  items: NavigationItem[],
): NavigationItem | null {
  let best: NavigationItem | null = null;
  let bestLength = -1;

  for (const item of items) {
    if (!item.implemented) continue;

    const { path, section } = splitNavigationHref(item.href);

    const onPath =
      pathname === path ||
      pathname.startsWith(`${path}/`);

    if (!onPath) continue;

    if (section !== null) {
      if (section === currentSection) return item;

      continue;
    }

    // The dashboard root also matches every child path, so the longest
    // matching path is the page actually being shown.
    if (path.length > bestLength) {
      best = item;
      bestLength = path.length;
    }
  }

  return best;
}

const DESKTOP_NAV_QUERY = "(min-width: 1024px)";

function subscribeDesktopNav(onStoreChange: () => void) {
  const media = window.matchMedia(DESKTOP_NAV_QUERY);

  media.addEventListener("change", onStoreChange);

  return () => {
    media.removeEventListener("change", onStoreChange);
  };
}

function getDesktopNavSnapshot() {
  return window.matchMedia(DESKTOP_NAV_QUERY).matches;
}

function getDesktopNavServerSnapshot() {
  // Hydration must match SSR. After mount, the client snapshot
  // updates mobile viewports without throwing a mismatch.
  return true;
}

export function AppSidebar({
  role,
  open,
  onClose,
  onRequestSignOut,
}: AppSidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isDesktopNav = useSyncExternalStore(
    subscribeDesktopNav,
    getDesktopNavSnapshot,
    getDesktopNavServerSnapshot
  );

  const navigation = ROLE_NAVIGATION[role];
  const { unread: chatUnread } = useChatUnread();

  const roleTitle = {
    admin: "Administrator",
    supervisor: "Supervisor",
    technician: "Technician",
  }[role];

  const matchedItem = getMostSpecificMatch(
    pathname,
    searchParams.get("section"),
    navigation,
  );

  const drawerAccessible = open || isDesktopNav;

  return (
    <>
      <button
        type="button"
        aria-label="Close navigation"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        disabled={!open}
        onClick={onClose}
        data-open={open ? "true" : "false"}
        className="
          sidebar-backdrop
          fixed inset-0 z-40
          bg-black/50 lg:hidden
        "
      />

      <aside
        id="mobile-navigation"
        aria-label="Main navigation"
        aria-hidden={!drawerAccessible}
        inert={drawerAccessible ? undefined : true}
        data-open={open ? "true" : "false"}
        className="
          sidebar-drawer
          fixed inset-y-0 left-0 z-50
          flex w-72 max-w-[85vw] flex-col
          border-r border-border
          bg-[var(--surface)]
          dark:border-border
          dark:bg-[var(--midnight)]
        "
      >
        <div
          className="
            flex h-20 items-center justify-between
            border-b border-border px-6
            dark:border-slate-800
          "
        >
          <div className="flex items-center gap-3">
            <Image
              src={shiftChangeLogo}
              alt=""
              width={44}
              height={44}
              className="size-11 shrink-0"
              unoptimized
            />

            <div>
              <h1
                className="
                  text-lg font-bold text-[var(--foreground)]
                  dark:text-[var(--foreground)]
                "
              >
                ShiftChange
              </h1>

              <p className="text-xs text-[var(--muted)]">
                Technical Operations
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            tabIndex={open ? 0 : -1}
            className="
              flex h-11 w-11 items-center justify-center rounded-lg
              text-[var(--muted)]
              transition-[background-color,color,transform] duration-[160ms]
              ease-atelier
              hover:bg-[var(--elevated)]
              active:scale-[0.96]
              focus-visible:outline-none focus-visible:ring-2
              focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2
              motion-reduce:transition-none motion-reduce:active:scale-100
              dark:hover:bg-[var(--elevated)]
              lg:hidden
            "
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 py-5">
          <p
            className="
              text-xs font-semibold uppercase
              tracking-wider text-[var(--muted)]
            "
          >
            {roleTitle} Workspace
          </p>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex-1 space-y-1 overflow-y-auto px-3"
        >
          {navigation.map((item) => {
            const Icon = item.icon;

            const available = item.implemented;

            if (!available) {
              return (
                <div
                  key={item.href}
                  aria-disabled="true"
                  title={NOT_IMPLEMENTED_HINT}
                  className="
                    flex cursor-not-allowed
                    items-center gap-3
                    rounded-xl px-4 py-3
                    text-sm text-[var(--muted)]
                    dark:text-[var(--muted)]
                  "
                >
                  <Icon size={19} />

                  <span className="flex-1">
                    {item.label}

                    <span className="mt-0.5 block text-[11px] font-normal normal-case tracking-normal opacity-80">
                      Not implemented in this milestone
                    </span>
                  </span>

                  <LockKeyhole size={13} />
                </div>
              );
            }

            const isActive = matchedItem?.href === item.href;
            const isChat = item.href === "/chat";
            const showChatBadge = isChat && !isActive && chatUnread > 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                aria-current={isActive ? "page" : undefined}
                aria-label={
                  showChatBadge
                    ? `${item.label}, ${chatUnread} unread`
                    : undefined
                }
                className={`
                  relative flex items-center gap-3
                  rounded-xl px-4 py-3
                  text-sm font-medium
                  transition-[color,background-color] duration-[180ms]
                  ease-atelier
                  focus-visible:outline-none focus-visible:ring-2
                  focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2
                  motion-reduce:transition-none
                  ${
                    isActive
                      ? "bg-[var(--elevated)] text-[var(--foreground)]"
                      : `
                        text-[var(--foreground)]
                        hover:bg-[var(--elevated)]
                        dark:text-[var(--muted)]
                        dark:hover:bg-[var(--elevated)]
                      `
                  }
                `}
              >
                <span
                  aria-hidden="true"
                  className={`
                    absolute top-1/2 left-0 h-6 w-0.5
                    -translate-y-1/2 rounded-full
                    bg-[var(--accent)]
                    transition-opacity duration-[200ms] ease-atelier
                    motion-reduce:transition-none
                    ${isActive ? "opacity-100" : "opacity-0"}
                  `}
                />

                <Icon
                  size={19}
                  className="
                    transition-colors duration-[160ms] ease-atelier
                    motion-reduce:transition-none
                  "
                />

                <span className="flex-1">{item.label}</span>

                {showChatBadge && (
                  <span
                    aria-hidden="true"
                    className="flex h-5 min-w-5 shrink-0 items-center justify-center bg-[var(--accent)] px-1 text-[10px] font-semibold leading-none text-[var(--accent-foreground)]"
                  >
                    {chatUnread > 99 ? "99+" : chatUnread}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div
          className="
            border-t border-[var(--border)]
            p-5 dark:border-slate-800
          "
        >
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onRequestSignOut}
            className="
              flex w-full items-center
              justify-center gap-2
              rounded-xl border
              border-[var(--border)] px-4 py-2.5
              text-sm font-medium
              text-slate-700
              focus-visible:outline-none focus-visible:ring-2
              focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2
              transition-colors duration-[160ms] ease-atelier
              hover:bg-[var(--elevated)]
              motion-reduce:transition-none
              dark:border-[var(--border)]
              dark:text-slate-200
              dark:hover:bg-[var(--midnight)]
            "
          >
            <LogOut size={17} aria-hidden="true" />
            Log out
          </button>

          <p className="mt-4 text-xs text-[var(--muted)]">
            ShiftChange 2.0
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Technical Department
          </p>
        </div>
      </aside>
    </>
  );
}
