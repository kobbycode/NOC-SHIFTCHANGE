"use client";

import Link from "next/link";

import { usePathname } from "next/navigation";

import { MessagesSquare } from "lucide-react";

import { useChatUnread } from "./chat-unread-context";

export function ChatHeaderLink() {
  const pathname = usePathname();
  const { unread, mentions } = useChatUnread();

  // While the conversation is open its own polling marks every message read,
  // so a badge would only show a count for messages already on screen.
  const active = pathname === "/chat";

  return (
    <Link
      href="/chat"
      aria-label={
        (unread > 0 || mentions > 0) && !active
          ? `Central Chat, ${unread} unread, ${mentions} mentions`
          : "Central Chat"
      }
      title={mentions > 0 ? "Central Chat · " + mentions + " mentions" : "Central Chat"}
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

      {(unread > 0 || mentions > 0) && !active && (
        <span
          aria-hidden="true"
          className="absolute right-0 top-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[var(--accent)] px-0.5 text-[10px] font-semibold leading-none text-[var(--accent-foreground)] pointer-coarse:right-1.5 pointer-coarse:top-1.5"
        >
          {mentions > 0 ? "@" : unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
