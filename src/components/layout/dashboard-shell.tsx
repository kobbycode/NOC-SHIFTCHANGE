"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { usePathname } from "next/navigation";

import type {
  ReactNode,
} from "react";

import type {
  UserRole,
} from "@/types/auth";

import {
  AppSidebar,
} from "./app-sidebar";

import {
  AppHeader,
} from "./app-header";

import { SignOutDialog } from "./sign-out-dialog";

import { WorkspaceEnhancements } from "./workspace-enhancements";
import { ChatUnreadProvider } from "@/components/chat/chat-unread-context";

const sidebarStorageKey = "shiftchange.sidebar.collapsed";
const sidebarChangeEvent = "shiftchange-sidebar-change";
let sidebarFallback = false;

function subscribeSidebar(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(sidebarChangeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(sidebarChangeEvent, listener);
  };
}

function sidebarSnapshot() {
  try {
    return window.localStorage.getItem(sidebarStorageKey) === "true";
  } catch {
    return sidebarFallback;
  }
}

function toggleSidebar() {
  const next = !sidebarSnapshot();
  sidebarFallback = next;
  try {
    window.localStorage.setItem(sidebarStorageKey, String(next));
  } catch {
    // Keep the preference in memory when storage is unavailable.
  }
  window.dispatchEvent(new Event(sidebarChangeEvent));
}

function sidebarServerSnapshot() { return false; }

interface DashboardShellProps {
  role: UserRole;
  fullName: string;
  children: ReactNode;
}

export function DashboardShell({
  role,
  fullName,
  children,
}: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  const collapsed = useSyncExternalStore(subscribeSidebar, sidebarSnapshot, sidebarServerSnapshot);
  const pathname = usePathname();
  const pageContentRef = useRef<HTMLDivElement>(null);
  const signOutDialog = useRef<HTMLDialogElement>(null);

  function requestSignOut() {
    signOutDialog.current?.showModal();
  }

  useEffect(() => {
    // Close the mobile drawer when the route changes.
    // The parent must also be able to close it manually.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const pageContent = pageContentRef.current;
    const motionPreference = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    if (
      !pageContent ||
      motionPreference.matches ||
      typeof pageContent.animate !== "function"
    ) {
      return;
    }

    const animation = pageContent.animate(
      [
        { opacity: 0.94, transform: "translateY(8px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      {
        duration: 200,
        easing: "cubic-bezier(0.22, 0.61, 0.36, 1)",
      }
    );

    function handleMotionPreferenceChange(
      event: MediaQueryListEvent
    ) {
      if (event.matches) {
        animation.cancel();
      }
    }

    motionPreference.addEventListener(
      "change",
      handleMotionPreferenceChange
    );

    return () => {
      motionPreference.removeEventListener(
        "change",
        handleMotionPreferenceChange
      );
      animation.cancel();
    };
  }, [pathname]);

  return (
    <ChatUnreadProvider>
      <WorkspaceEnhancements role={role} />
      <div
        className="
          dashboard-shell min-h-screen overflow-x-clip bg-[var(--background)]
          text-[var(--foreground)]
          dark:bg-[var(--midnight)]
          dark:text-[var(--foreground)]
        "
        data-sidebar-collapsed={collapsed ? "true" : "false"}
      >
        <AppSidebar
          role={role}
          fullName={fullName}
          collapsed={collapsed}
          onToggleCollapsed={toggleSidebar}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onRequestSignOut={requestSignOut}
        />

        <div className="dashboard-main min-h-screen overflow-x-clip print:pl-0">
          <AppHeader
            role={role}
            fullName={fullName}
            sidebarOpen={sidebarOpen}
            onMenuClick={() => setSidebarOpen(true)}
            onRequestSignOut={requestSignOut}
          />

          <main
            className="
              mx-auto w-full max-w-7xl
              p-4 sm:p-6 lg:p-8
            "
          >
            <div ref={pageContentRef} data-page-content>
              {children}
            </div>
          </main>
        </div>

        <SignOutDialog dialogRef={signOutDialog} onSignedOut={() => setSidebarOpen(false)} />
      </div>
    </ChatUnreadProvider>
  );
}
