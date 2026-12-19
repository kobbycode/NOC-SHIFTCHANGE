"use client";

import { LogoLoader } from "@/components/layout/logo-loader";


import {
  Check,
  ChevronDown,
  Search,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Plus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import {
  ROLE_HOME,
  isUserRole,
  type UserRole,
} from "@/types/auth";

import {
  ROLE_NAVIGATION,
} from "@/config/navigation";

import type {
  NavigationItem,
} from "@/config/navigation";

import {
  ThemeToggle,
} from "./theme-toggle";

import {
  NotificationBell,
} from "./notification-bell";

import {
  ChatHeaderLink,
} from "@/components/chat/chat-header-link";

import { usePathname } from "next/navigation";
import { openWorkspaceSearch } from "./workspace-enhancements";
import { navigationGroupForLabel } from "@/config/navigation-presentation";

interface AppHeaderProps {
  role: UserRole;
  fullName: string;
  sidebarOpen: boolean;
  onMenuClick: () => void;
  onRequestSignOut: () => void;
}

interface SignedInAccount {
  slot: string;
  uid: string;
  fullName: string;
  email: string;
  role: UserRole;
}

const ROLE_TITLE: Record<UserRole, string> = {
  admin: "Administrator",
  supervisor: "Supervisor",
  technician: "Technician",
};

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return (first + last).toUpperCase();
}

export function AppHeader({
  role,
  fullName,
  sidebarOpen,
  onMenuClick,
  onRequestSignOut,
}: AppHeaderProps) {
  const pathname = usePathname();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const navigation = ROLE_NAVIGATION[role];
  const roleTitle = ROLE_TITLE[role];

  // Password-required switching state.
  const [passwordPromptSlot, setPasswordPromptSlot] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  // Accounts signed in on this device. Fetched only when the menu opens, so the
  // header costs nothing on every page.
  const [accounts, setAccounts] = useState<SignedInAccount[]>([]);
  const [activeUid, setActiveUid] = useState("");
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [switchError, setSwitchError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!accountOpen) return;

    let cancelled = false;

    async function loadAccounts() {
      setAccountsLoading(true);
      setSwitchError("");

      try {
        const response = await fetch("/api/auth/accounts", {
          credentials: "same-origin",
          cache: "no-store",
        });

        if (!response.ok) throw new Error("Unable to load accounts.");

        const result = await response.json();

        if (cancelled) return;

        const list: SignedInAccount[] = Array.isArray(result.accounts)
          ? result.accounts.filter(
              (entry: unknown): entry is SignedInAccount =>
                Boolean(entry) &&
                typeof entry === "object" &&
                typeof (entry as SignedInAccount).uid === "string" &&
                isUserRole((entry as SignedInAccount).role)
            )
          : [];

        setAccounts(list);
        setActiveUid(typeof result.activeUid === "string" ? result.activeUid : "");
      } catch {
        if (!cancelled) setSwitchError("Unable to load signed-in accounts.");
      } finally {
        if (!cancelled) setAccountsLoading(false);
      }
    }

    void loadAccounts();

    return () => {
      cancelled = true;
    };
  }, [accountOpen]);

  // Opens the password modal for the chosen account and closes the menu so the
  // dialog is the only thing competing for attention.
  function openPasswordPrompt(slot: string) {
    setPasswordPromptSlot(slot);
    setPasswordInput("");
    setPasswordError("");
    setAccountOpen(false);
  }

  function closePasswordPrompt() {
    if (busy !== null) return;
    setPasswordPromptSlot(null);
    setPasswordInput("");
    setPasswordError("");
  }

  async function handleSwitchWithPassword(slot: string) {
    if (busy !== null) return;
    if (!passwordInput) {
      setPasswordError("Enter this account's password to continue.");
      return;
    }

    setPasswordError("");
    setBusy(slot);

    try {
      const response = await fetch("/api/auth/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ slot, password: passwordInput }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error ?? "Unable to switch account.");
      }

      const nextRole: unknown = result.user?.role;

      if (!isUserRole(nextRole)) throw new Error("Invalid account role.");

      // A full load makes every server component re-render under the new
      // identity; a client-side refresh would keep stale server payloads.
      window.location.assign(ROLE_HOME[nextRole]);
    } catch (error) {
      setPasswordError(
        error instanceof Error ? error.message : "Unable to switch account."
      );
      setBusy(null);
    }
  }

  async function handleSignOutAll() {
    if (busy !== null) return;

    setBusy("all");
    setSwitchError("");

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ scope: "all" }),
      });

      if (!response.ok) throw new Error("Unable to sign out.");

      // A hard load is deliberate: the session identity is gone, so every
      // client and router-cache payload must be discarded.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    } catch (error) {
      setSwitchError(
        error instanceof Error ? error.message : "Unable to sign out."
      );
      setBusy(null);
    }
  }

  useEffect(() => {
    if (!accountOpen) return;

    function closeOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof Node && !accountRef.current?.contains(event.target)) {
        setAccountOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [accountOpen]);

  // Escape closes the password modal, unless a switch is already in flight.
  useEffect(() => {
    if (!passwordPromptSlot) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && busy === null) {
        setPasswordPromptSlot(null);
        setPasswordInput("");
        setPasswordError("");
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [passwordPromptSlot, busy]);

  function getSectionItem(path: string, navItems: NavigationItem[]) {
    let bestMatch: NavigationItem | null = null;
    let bestLength = -1;
    for (const item of navItems) {
      const pathOnly = item.href.split("?")[0];
      if ((path === pathOnly || path.startsWith(pathOnly + "/")) && pathOnly.length > bestLength) {
        bestMatch = item;
        bestLength = pathOnly.length;
      }
    }
    return bestMatch;
  }

  const sectionItem = getSectionItem(pathname, navigation);
  const sectionTitle = sectionItem?.label ?? "Workspace";
  const SectionIcon = sectionItem?.icon ?? LayoutGrid;
  const sectionGroup = navigationGroupForLabel(sectionTitle);

  const passwordTarget = passwordPromptSlot
    ? accounts.find((account) => account.slot === passwordPromptSlot) ?? null
    : null;

  return (
    <>
    <header data-dashboard-header data-group={sectionGroup}
      className="
        modern-header sticky top-0 z-30
        flex h-16 min-w-0 items-center
        justify-between gap-2
        border-b border-[var(--border)]
        bg-[var(--surface)]
        px-3
        dark:border-[var(--border)]
        dark:bg-[var(--midnight)]
        sm:h-[72px] sm:gap-4 sm:px-6 lg:px-8
      "
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation"
          aria-expanded={sidebarOpen}
          aria-controls="mobile-navigation"
          className="
            flex h-11 w-11 shrink-0 items-center justify-center rounded-xl
            text-[var(--muted)]
            transition-[background-color,color,transform] duration-[160ms]
            ease-atelier
            hover:bg-[var(--elevated)]
            active:scale-[0.96]
            focus-visible:outline-none focus-visible:ring-2
            focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2
            dark:text-[var(--muted)] dark:hover:bg-[var(--elevated)]
            motion-reduce:transition-none motion-reduce:active:scale-100
            lg:hidden
          "
        >
          <Menu size={22} />
        </button>

        <div className="header-page-icon" aria-hidden="true">
          <SectionIcon size={22} strokeWidth={1.8} />
        </div>
        <div className="min-w-0">
          <h2
            className="
              header-page-title truncate whitespace-nowrap text-base font-semibold
              text-[var(--foreground)] sm:text-lg
              dark:text-[var(--foreground)]
            "
          >
            {sectionTitle}
          </h2>

          <p className="header-workspace hidden truncate text-xs text-[var(--muted)] sm:block">
            {roleTitle} Workspace
          </p>
        </div>
      </div>

      <div className="header-actions flex shrink-0 items-center gap-1">
        <button type="button" aria-label="Search workspace" title="Search workspace (Ctrl or ⌘ + K)" onClick={openWorkspaceSearch}>
          <Search size={17} aria-hidden="true" />
        </button>
        <ChatHeaderLink />

        <ThemeToggle />

        {role === "technician" && <NotificationBell />}

        <div
          ref={accountRef}
          className="relative"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setAccountOpen(false);
          }}
          onKeyDown={(event) => {
            if (accountOpen && event.key === "Escape") {
              setAccountOpen(false);
              accountButton.current?.focus();
            }
          }}
        >
          <button
            ref={accountButton}
            type="button"
            aria-label="Account"
            aria-expanded={accountOpen}
            aria-controls={accountOpen ? "dashboard-account-panel" : undefined}
            onClick={() => setAccountOpen((open) => !open)}
            className="header-account-button group"
          >
            <span className="header-avatar" aria-hidden="true">{initials(fullName)}</span>
            <span className="header-account-copy" data-header-account-name>
              <span className="header-account-name">{fullName}</span>
              <span className="header-account-role">{roleTitle}</span>
            </span>
            <ChevronDown className="header-account-chevron" size={15} aria-hidden="true" />
          </button>

          {accountOpen && (
            <div
              id="dashboard-account-panel"
              className="header-account-panel absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-lg"
            >
              <div className="border-b border-[var(--border)] px-4 py-3">
                <p className="text-sm font-semibold wrap-anywhere">{fullName}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{roleTitle}</p>
              </div>

              {accountsLoading && (
                <p className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3 text-xs text-[var(--muted)]">
                  <LogoLoader size={14} className="animate-spin" aria-hidden="true" />
                  Loading signed-in accounts…
                </p>
              )}

              {!accountsLoading && accounts.length > 1 && (
                <div className="border-b border-[var(--border)] py-1">
                  <p className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Switch account
                  </p>

                  {accounts.map((account) => {
                    const isActive = account.uid === activeUid;
                    const isBusy = busy === account.slot;

                    return (
                      <button
                        key={account.slot || account.uid}
                        type="button"
                        disabled={isActive || busy !== null}
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => openPasswordPrompt(account.slot)}
                        className="flex min-h-11 w-full items-start gap-3 px-4 py-2 text-left hover:bg-[var(--elevated)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foreground)] disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[var(--elevated)] text-[11px] font-semibold"
                        >
                          {initials(account.fullName)}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {account.fullName}
                          </span>
                          <span className="block truncate text-xs text-[var(--muted)]">
                            {account.email}
                          </span>
                        </span>

                        {isActive && (
                          <Check
                            size={16}
                            className="mt-1 shrink-0"
                            aria-label="Current account"
                          />
                        )}{isBusy && !isActive && (
                          <LogoLoader
                            size={16}
                            className="mt-1 shrink-0 animate-spin"
                            aria-label="Switching account"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {switchError && (
                <p
                  role="alert"
                  className="border-b border-[var(--border)] px-4 py-2 text-xs text-red-600 dark:text-red-400"
                >
                  {switchError}
                </p>
              )}

              <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2">
                <span className="text-sm font-medium">Appearance</span>
                <ThemeToggle />
              </div>

              <Link
                href="/login?add=1"
                onClick={() => setAccountOpen(false)}
                className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-sm font-medium hover:bg-[var(--elevated)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foreground)]"
              >
                <Plus size={16} aria-hidden="true" />
                Add another account
              </Link>

              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  accountButton.current?.focus();
                  setAccountOpen(false);
                  onRequestSignOut();
                }}
                className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] px-4 py-2 text-left text-sm font-medium hover:bg-[var(--elevated)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foreground)]"
              >
                <LogOut size={16} aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>

      {passwordTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closePasswordPrompt();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="switch-account-title"
            className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="switch-account-title"
                  className="flex items-center gap-2 text-base font-semibold"
                >
                  <Lock size={16} aria-hidden="true" />
                  Switch account
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Enter this account&apos;s password to continue.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={closePasswordPrompt}
                disabled={busy !== null}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--elevated)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foreground)] disabled:opacity-50"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSwitchWithPassword(passwordTarget.slot);
              }}
            >
              <div className="flex items-center gap-3 rounded-xl bg-[var(--elevated)] px-3 py-2">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-xs font-semibold text-[var(--accent-foreground)]"
                >
                  {initials(passwordTarget.fullName)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {passwordTarget.fullName}
                  </span>
                  <span className="block truncate text-xs text-[var(--muted)]">
                    {passwordTarget.email}
                  </span>
                </span>
              </div>

              <label
                htmlFor="switch-password"
                className="block text-xs font-medium text-[var(--muted)]"
              >
                Password
              </label>
              <input
                id="switch-password"
                type="password"
                autoFocus
                autoComplete="current-password"
                value={passwordInput}
                onChange={(event) => setPasswordInput(event.target.value)}
                aria-describedby="switch-password-help"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              />
              <p id="switch-password-help" className="text-[11px] text-[var(--muted)]">
                This verifies you are the account owner. Each account keeps its own session.
              </p>

              {passwordError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {passwordError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closePasswordPrompt}
                  disabled={busy !== null}
                  className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-[var(--elevated)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foreground)] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy !== null || passwordInput.length === 0}
                  className="flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === passwordTarget.slot ? (
                    <>
                      <LogoLoader size={14} className="animate-spin" aria-hidden="true" />
                      Switching…
                    </>
                  ) : (
                    "Switch account"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
