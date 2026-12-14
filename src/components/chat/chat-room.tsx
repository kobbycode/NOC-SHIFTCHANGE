"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { FormGuide } from "@/components/ui/form-guide";

import {
  Callout,
  EmptyState,
  Panel,
  Pill,
  fieldClass,
  labelClass,
  primaryButton,
  secondaryButton,
} from "@/components/ui/primitives";

import {
  toneClasses,
  type Tone,
} from "@/components/ui/tones";

import { formatDateTime } from "@/lib/format";

import { CHAT_READ_EVENT } from "@/lib/chat/read-events";

import {
  CHAT_MESSAGE_MAX_LENGTH,
  chatRoleLabel,
  type ChatMessage,
  type ChatViewer,
} from "@/types/chat";

const POLL_INTERVAL_MS = 5000;

const ROLE_TONES: Record<ChatViewer["role"], Tone> = {
  admin: "danger",
  supervisor: "warning",
  technician: "info",
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) return "?";

  const first = parts[0]?.charAt(0) ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.charAt(0) ?? "" : "";

  return `${first}${last}`.toUpperCase();
}

export function ChatRoom({
  viewer,
  initialMessages,
}: {
  viewer: ChatViewer;
  initialMessages: ChatMessage[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  // Sync failures (background refresh) are cleared automatically on the next
  // good poll; send failures stay until the person tries again so the unsent
  // text is not silently swallowed.
  const [syncError, setSyncError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const stickToBottom = useRef(true);
  const markedRef = useRef<string | null>(null);

  // Record that this person has seen the newest message on screen. The marker
  // is what the header badge counts against, so it is written as soon as the
  // conversation is displayed rather than when the page is left.
  const markRead = useCallback(async (current: ChatMessage[]) => {
    const latest = current[current.length - 1];

    if (!latest?.createdAt || markedRef.current === latest.id) return;

    markedRef.current = latest.id;

    try {
      const response = await fetch("/api/chat/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ through: latest.createdAt }),
      });

      if (!response.ok) {
        markedRef.current = null;
        return;
      }

      window.dispatchEvent(new Event(CHAT_READ_EVENT));
    } catch {
      // Retry with the next poll rather than blocking the conversation.
      markedRef.current = null;
    }
  }, []);

  useEffect(() => {
    void markRead(initialMessages);
  }, [initialMessages, markRead]);

  const refresh = useCallback(async () => {
    // Polling must never stack requests: skip a tick while one is in flight.
    if (busy.current) return;

    busy.current = true;

    try {
      const response = await fetch("/api/chat/messages", {
        cache: "no-store",
      });

      const data = (await response.json()) as {
        success?: boolean;
        messages?: ChatMessage[];
        error?: string;
      };

      if (!response.ok || !data.success || !data.messages) {
        throw new Error(data.error ?? "The conversation could not be refreshed.");
      }

      setMessages(data.messages);
      setSyncError(null);
      void markRead(data.messages);
    } catch (caught) {
      setSyncError(
        caught instanceof Error
          ? caught.message
          : "The conversation could not be refreshed.",
      );
    } finally {
      busy.current = false;
    }
  }, [markRead]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);

    window.addEventListener("focus", refresh);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    const node = listRef.current;

    // Follow the conversation only when the reader is already at the bottom,
    // so a poll arriving while someone reads older messages does not yank the
    // scroll position away from them.
    if (node && stickToBottom.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages.length]);

  function handleListScroll() {
    const node = listRef.current;

    if (!node) return;

    stickToBottom.current =
      node.scrollHeight - node.scrollTop - node.clientHeight < 120;
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = draft.trim();

    if (!text || sending) return;

    setSending(true);
    setSendError(null);

    try {
      const response = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      const data = (await response.json()) as {
        success?: boolean;
        message?: ChatMessage;
        error?: string;
      };

      const savedMessage = data.message;

      if (!response.ok || !data.success || !savedMessage) {
        throw new Error(data.error ?? "The message could not be sent.");
      }

      setDraft("");
      stickToBottom.current = true;

      setMessages((current) =>
        current.some((message) => message.id === savedMessage.id)
          ? current
          : [...current, savedMessage],
      );

      // Pick up anything other people sent between polls straight away.
      await refresh();
    } catch (caught) {
      setSendError(
        caught instanceof Error
          ? caught.message
          : "The message could not be sent.",
      );
    } finally {
      setSending(false);
    }
  }

  function handleComposeKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const remaining = CHAT_MESSAGE_MAX_LENGTH - draft.length;

  return (
    <div className="space-y-4">
      <FormGuide
        title="How this conversation works"
        intro="Everyone signed in to ShiftChange shares this one conversation. Use it for hand-over notes, coordination and questions that the whole team should see."
        steps={[
          "Type in the box at the bottom, then press Enter to send. Shift+Enter starts a new line.",
          "Each message is stamped with your name, your role and the time it was sent.",
          "The conversation refreshes every five seconds, so replies from other people appear without reloading the page.",
          "Press Refresh to pull the latest messages immediately.",
        ]}
        note="Messages are stored as part of the operational record. Keep them professional and do not paste passwords or other secrets."
      />

      {sendError && (
        <Callout tone="danger" title="Your message was not sent">
          {sendError}
        </Callout>
      )}

      {syncError && (
        <Callout tone="warning" title="The conversation could not sync">
          {syncError}
        </Callout>
      )}

      <Panel
        marker="info"
        title="Conversation"
        description="Newest activity appears at the bottom. The latest 100 messages are kept in view."
        count={messages.length}
        actions={
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              void refresh();
            }}
          >
            Refresh
          </button>
        }
      >
        <div
          ref={listRef}
          role="log"
          aria-live="polite"
          aria-label="Chat messages"
          onScroll={handleListScroll}
          className="max-h-[30rem] space-y-3 overflow-y-auto pr-1"
        >
          {messages.length === 0 ? (
            <EmptyState
              title="No messages yet"
              tone="info"
            >
              Start the conversation. Say who you are, which shift you are on,
              and anything the next person should know.
            </EmptyState>
          ) : (
            messages.map((message) => {
              const tone = ROLE_TONES[message.authorRole];
              const mine = message.authorUid === viewer.uid;

              return (
                <article
                  key={message.id}
                  className="border border-[var(--border)] bg-[var(--surface)] p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden
                      className={`flex size-8 shrink-0 items-center justify-center text-xs font-bold ${toneClasses[tone]}`}
                    >
                      {initials(message.authorName)}
                    </span>

                    <p className="text-sm font-semibold">
                      {message.authorName}
                    </p>

                    <Pill tone={tone}>
                      {chatRoleLabel(message.authorRole)}
                    </Pill>

                    {mine && <Pill tone="neutral">You</Pill>}

                    <time
                      dateTime={message.createdAt ?? undefined}
                      className="ml-auto text-xs text-[var(--muted)]"
                    >
                      {formatDateTime(message.createdAt)}
                    </time>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {message.text}
                  </p>
                </article>
              );
            })
          )}
        </div>

        <form
          onSubmit={send}
          className="mt-4 space-y-2 border-t border-[var(--border)] pt-4"
        >
          <label className={labelClass} htmlFor="chat-draft">
            Message
          </label>

          <textarea
            id="chat-draft"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposeKeyDown}
            rows={3}
            maxLength={CHAT_MESSAGE_MAX_LENGTH}
            disabled={sending}
            placeholder="Write to the team…"
            className={`${fieldClass} resize-y`}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--muted)]">
              {remaining} characters left · Enter sends, Shift+Enter adds a
              line.
            </p>

            <button
              type="submit"
              className={primaryButton}
              disabled={sending || draft.trim().length === 0}
            >
              {sending ? "Sending…" : "Send message"}
            </button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
