"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { CHAT_READ_EVENT } from "@/lib/chat/read-events";

/**
 * One unread count for the whole dashboard shell.
 *
 * Both the header icon and the sidebar entry read from this provider, so the
 * count is fetched once per interval instead of once per badge. Opening the
 * conversation clears it immediately via `CHAT_READ_EVENT`.
 */

/** Slow poll: the badge is a prompt, not a live feed. */
const UNREAD_POLL_MS = 20000;

interface ChatUnreadValue {
  unread: number;
  mentions: number;
  refresh: () => void;
}

const ChatUnreadContext = createContext<ChatUnreadValue>({
  unread: 0,
  mentions: 0,
  refresh: () => {},
});

export function ChatUnreadProvider({ children }: { children: ReactNode }) {
  const [unread, setUnread] = useState(0);
  const [mentions, setMentions] = useState(0);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;

    busy.current = true;

    try {
      const response = await fetch("/api/chat/unread", {
        cache: "no-store",
      });

      if (!response.ok) return;

      const data = (await response.json()) as { unread?: number; mentions?: number };

      setUnread(typeof data.unread === "number" ? data.unread : 0);
      setMentions(typeof data.mentions === "number" ? data.mentions : 0);
    } catch {
      // The badge is supplementary: keep the last known count and retry on the
      // next poll rather than showing an error in the chrome.
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    // The badge mirrors server state; fetch on mount and subscribe below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();

    const timer = window.setInterval(() => {
      void refresh();
    }, UNREAD_POLL_MS);

    const onFocus = () => {
      void refresh();
    };

    // The chat panel clears the badge the moment it records a read marker.
    const onRead = () => { setUnread(0); setMentions(0); };

    window.addEventListener("focus", onFocus);
    window.addEventListener(CHAT_READ_EVENT, onRead);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(CHAT_READ_EVENT, onRead);
    };
  }, [refresh]);

  return (
    <ChatUnreadContext.Provider value={{ unread, mentions, refresh }}>
      {children}
    </ChatUnreadContext.Provider>
  );
}

export function useChatUnread(): ChatUnreadValue {
  return useContext(ChatUnreadContext);
}
