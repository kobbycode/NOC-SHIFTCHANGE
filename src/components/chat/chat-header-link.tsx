"use client";

import Link from "next/link";

import { usePathname } from "next/navigation";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { MessagesSquare } from "lucide-react";

import { CHAT_READ_EVENT } from "@/lib/chat/read-events";

/** Slow poll: the badge is a prompt, not a live feed. */
const UNREAD_POLL_MS = 20000;

export function ChatHeaderLink() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;

    busy.current = true;

    try {
      const response = await fetch("/api/chat/unread", {
        cache: "no-store",
      });

      if (!response.ok) return;

      const data = (await response.json()) as { unread?: number };

      setUnread(typeof data.unread === "number" ? data.unread : 0);
    } catch {
      // The badge is supplementary: keep the last known count and try again
      // on the next poll rather than showing an error in the header.
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    // The badge is an external system (the server's unread count); fetch it on
    // mount and let the subscription below keep it current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();

    const timer = window.setInterval(() => {
      void load();
    }, UNREAD_POLL_MS);

    const onFocus = () => {
      void load();
    };

    // The chat panel clears the badge the moment it records a read marker.
    const onRead = () => setUnread(0);

    window.addEventListener("focus", onFocus);
    window.addEventListener(CHAT_READ_EVENT, onRead);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(CHAT_READ_EVENT, onRead);
    };
  }, [load]);

  // While the conversation is open its own polling marks every message read,
  // so a badge would only show a count for messages already on screen.
  const active = pathname === "/chat";

  return (
    <Link
      href="/chat"
      aria-label={
        unread > 0 && !active
          ? `Central Chat, ${unread} unread`
          : "Central Chat"
      }
      title="Central Chat"
      aria-current={active ? "page" : undefined}
      className={`
        relative grid size-8 place-items-center rounded-lg
        pointer-coarse:size-11
        transition-[background-color,color] duration-[160ms] ease-atelier
        focus-visible:outline-none focus-visible:ring-2
        focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2
        motion-reduce:transition-none
        ${
          active
            ? "bg-[var(--elevated)] text-[var(--foreground)]"
            : "text-[var(--muted)] hover:bg-[var(--elevated)]"
        }
      `}
    >
      <MessagesSquare size={16} strokeWidth={1.75} aria-hidden="true" />

      {unread > 0 && !active && (
        <span
          aria-hidden="true"
          className="absolute right-0 top-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[var(--accent)] px-0.5 text-[10px] font-semibold leading-none text-[var(--accent-foreground)] pointer-coarse:right-1.5 pointer-coarse:top-1.5"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
