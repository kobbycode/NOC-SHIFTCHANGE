"use client";

import { InlineLoading } from "@/components/layout/inline-loading";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowDown, AtSign, FileText, MoreHorizontal, Paperclip, Pin, Plus, RefreshCw, Reply, Search, Send, Smile, Star, UsersRound, X } from "lucide-react";
import { ChatMessageActions } from "./chat-message-actions";
import { ChatVoiceRecorder } from "./chat-voice-recorder";
import { ChatReplyGesture } from "./chat-reply-gesture";
import { formatDate } from "@/lib/format";
import { CHAT_READ_EVENT } from "@/lib/chat/read-events";
import {
  CHAT_MESSAGE_MAX_LENGTH, chatRoleLabel,
  type ChatActivity, type ChatChannel, type ChatMessage, type ChatPerson, type ChatReaction, type ChatReadReceipt, type ChatViewer,
} from "@/types/chat";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit" });
const emptyActivity: ChatActivity = { starred: [], pinned: [], typing: [], mentions: [] };

function dayKey(message: ChatMessage) {
  return message.createdAt ? formatDate(message.createdAt) : "Undated";
}

function timeOf(message: ChatMessage) {
  const date = message.createdAt ? new Date(message.createdAt) : null;
  return date && Number.isFinite(date.getTime()) ? clock.format(date) : "";
}

function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "?";
}

async function action(body: Record<string, unknown>) {
  const response = await fetch("/api/chat/activity", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: body.action === "typing",
  });
  const result = await response.json() as { success?: boolean; error?: string; message?: ChatMessage };
  if (!response.ok || !result.success) throw new Error(result.error ?? "The chat action could not be completed.");
  return result;
}

function chatUrl(path: string, channel: ChatChannel) {
  return path + (path.includes("?") ? "&" : "?") + "channel=" + channel;
}

export function ChatRoom({ viewer, initialMessages, channel, active }: { viewer: ChatViewer; initialMessages: ChatMessage[]; channel: ChatChannel; active: boolean }) {
  const chatAction = useCallback((body: Record<string, unknown>) => action({ ...body, channel }), [channel]);
  const [messages, setMessages] = useState(initialMessages);
  const [activity, setActivity] = useState<ChatActivity>(emptyActivity);
  const [draft, setDraft] = useState("");
  const [focusedMessage, setFocusedMessage] = useState<ChatMessage | null>(null);
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [voice, setVoice] = useState(false);
  const [receiptMessage, setReceiptMessage] = useState<ChatMessage | null>(null);
  const [readers, setReaders] = useState<ChatReadReceipt[] | null>(null);
  const [mentions, setMentions] = useState<ChatPerson[]>([]);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [composeToolsOpen, setComposeToolsOpen] = useState(false);
  const [drawer, setDrawer] = useState<"pins" | "mentions" | "stars" | null>(null);
  const [showJump, setShowJump] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  const scrollPosition = useRef(0);
  const composeRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const stickToBottom = useRef(true);
  const markedRef = useRef<string | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTyping = useRef(0);

  const markRead = useCallback(async (current: ChatMessage[]) => {
    const latest = current[current.length - 1];
    if (!latest?.createdAt || markedRef.current === latest.id || !stickToBottom.current || !activeRef.current || document.visibilityState !== "visible") return;
    markedRef.current = latest.id;
    try {
      const response = await fetch("/api/chat/read", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ through: latest.createdAt, channel }),
      });
      if (!response.ok) { markedRef.current = null; return; }
      window.dispatchEvent(new Event(CHAT_READ_EVENT));
    } catch { markedRef.current = null; }
  }, [channel]);

  const refreshActivity = useCallback(async () => {
    try {
      const response = await fetch(chatUrl("/api/chat/activity", channel), { cache: "no-store" });
      const result = await response.json() as ChatActivity & { success?: boolean };
      if (response.ok && result.success) setActivity({ starred: result.starred, pinned: result.pinned, typing: result.typing, mentions: result.mentions });
    } catch { /* Activity refresh retries on the next poll. */ }
  }, [channel]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const response = await fetch(chatUrl("/api/chat/messages", channel), { cache: "no-store" });
      const result = await response.json() as { success?: boolean; messages?: ChatMessage[]; error?: string };
      if (!response.ok || !result.success || !result.messages) throw new Error(result.error ?? "Unable to refresh chat.");
      setMessages(result.messages);
      setSyncError("");
      void markRead(result.messages);
      void refreshActivity();
    } catch (cause) {
      setSyncError(cause instanceof Error ? cause.message : "Unable to refresh chat.");
    } finally { busy.current = false; }
  }, [markRead, refreshActivity]);

  useLayoutEffect(() => {
    activeRef.current = active;
    const node = listRef.current;
    if (active && node) {
      node.scrollTop = stickToBottom.current ? node.scrollHeight : scrollPosition.current;
    }
  }, [active]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (lastTyping.current) {
        lastTyping.current = 0;
        void chatAction({ action: "typing", active: false }).catch(() => {});
      }
    };
  }, [active, chatAction, refresh]);

  useEffect(() => {
    if (active) void markRead(messages);
  }, [active, messages, markRead]);

  useLayoutEffect(() => {
    if (active && listRef.current && stickToBottom.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [active, messages.length]);

  const mentionMatch = draft.match(/(?:^|\s)@([^@\n]{0,40})$/);
  const mentionQuery = mentionMatch && !mentions.some(person => mentionMatch[1] === person.name + " ") ? mentionMatch[1] : null;
  useEffect(() => {
    if (mentionQuery === null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(chatUrl("/api/chat/activity?people=" + encodeURIComponent(mentionQuery), channel), { signal: controller.signal });
        const result = await response.json() as { people?: ChatPerson[] };
        if (!controller.signal.aborted) setPeople((result.people ?? []).filter(person => person.uid !== viewer.uid));
      } catch { /* Suggestions can be retried by typing. */ }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [mentionQuery, viewer.uid, channel]);

  function updateDraft(value: string) {
    setDraft(value);
    if (!value.trim()) return;
    const now = Date.now();
    if (now - lastTyping.current > 4000) {
      lastTyping.current = now;
      void chatAction({ action: "typing", active: true }).catch(() => {});
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      lastTyping.current = 0;
      void chatAction({ action: "typing", active: false }).catch(() => {});
    }, 5000);
  }

  function chooseMention(person: ChatPerson) {
    const at = draft.lastIndexOf("@");
    const next = draft.slice(0, at) + "@" + person.name + " ";
    if (next.length > CHAT_MESSAGE_MAX_LENGTH) return;
    setDraft(next);
    setMentions(current => [...current.filter(item => item.uid !== person.uid), person]);
    composeRef.current?.focus();
  }

  function insertEmoji(emoji: string) {
    const input = composeRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    if (next.length > CHAT_MESSAGE_MAX_LENGTH) return;
    updateDraft(next);
    setEmojiOpen(false);
    window.requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + emoji.length, start + emoji.length); });
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || (!draft.trim() && !file)) return;
    setSending(true); setError("");
    try {
      const body = new FormData();
      body.set("text", draft.trim());
      if (reply) body.set("replyId", reply.id);
      body.set("mentionUids", JSON.stringify(mentions.filter(person => draft.includes("@" + person.name)).map(person => person.uid)));
      if (file) body.set("file", file);
      if (voice) body.set("voice", "true");
      const response = await fetch(chatUrl("/api/chat/messages", channel), { method: "POST", body });
      const result = await response.json() as { success?: boolean; message?: ChatMessage; error?: string };
      if (!response.ok || !result.success || !result.message) throw new Error(result.error ?? "Message could not be sent.");
      const saved = result.message;
      setMessages(current => current.some(item => item.id === saved.id) ? current : [...current, saved]);
      setDraft(""); setReply(null); setFile(null); setVoice(false); setMentions([]); setEmojiOpen(false);
      if (fileRef.current) fileRef.current.value = "";
      stickToBottom.current = true; setShowJump(false);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      lastTyping.current = 0;
      void chatAction({ action: "typing", active: false }).catch(() => {});
      await refresh();
      composeRef.current?.focus();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Message could not be sent."); }
    finally { setSending(false); }
  }

  async function messageAction(id: string, kind: "pin" | "react" | "star", emoji?: ChatReaction) {
    setError("");
    try {
      const result = await chatAction({ action: kind, id, emoji });
      if (result.message) {
        const updated = result.message;
        setMessages(current => current.map(item => item.id === id ? updated : item));
      }
      await refreshActivity();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chat action failed."); }
  }

  async function jumpTo(id: string) {
    const loaded = messages.some(message => message.id === id);
    setDrawer(null);
    if (loaded) {
      setQuery(""); setSearchOpen(false); setFocusedMessage(null);
      window.requestAnimationFrame(() => {
        const node = document.getElementById("chat-message-" + id);
        if (!node) return;
        node.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        node.classList.add("chat-reply-highlight");
        window.setTimeout(() => node.classList.remove("chat-reply-highlight"), 1800);
      });
      return;
    }
    try {
      const response = await fetch(chatUrl("/api/chat/activity?messageId=" + encodeURIComponent(id), channel), { cache: "no-store" });
      const result = await response.json() as { success?: boolean; message?: ChatMessage };
      if (!response.ok || !result.success || !result.message) throw new Error("Message could not be loaded.");
      setFocusedMessage(result.message);
    } catch { setError("The referenced message could not be loaded."); }
  }
  async function showReceipts(message: ChatMessage) {
    setReceiptMessage(message); setReaders(null);
    try {
      const response = await fetch(chatUrl("/api/chat/activity?receipts=" + encodeURIComponent(message.id), channel), { cache: "no-store" });
      const result = await response.json() as { success?: boolean; readers?: ChatReadReceipt[] };
      if (!response.ok || !result.success || !result.readers) throw new Error();
      setReaders(result.readers);
    } catch { setReceiptMessage(null); setError("Message information could not be loaded."); }
  }

  function handleScroll() {
    const node = listRef.current;
    if (!node) return;
    if (!activeRef.current) return;
    scrollPosition.current = node.scrollTop;
    stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 120;
    setShowJump(!stickToBottom.current);
    if (stickToBottom.current) void markRead(messages);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault(); event.currentTarget.form?.requestSubmit();
    }
  }

  const visible = query.trim() ? messages.filter(message =>
    (message.authorName + " " + message.text + " " + (message.attachment?.name ?? "")).toLowerCase().includes(query.trim().toLowerCase())
  ) : messages;

  return (
    <section className="chat-conversation flex flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface)] shadow-sm" aria-label={channel + " chat"}>
      <header className="chat-room-header flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3 sm:px-5">
        <div className="chat-room-identity flex items-center gap-3">
          <span className="chat-group-avatar grid size-11 place-items-center"><UsersRound size={22} aria-hidden="true" /></span>
          <div><h1 className="text-lg font-semibold">{channel === "central" ? "Central Chat" : channel === "morning" ? "Morning shift chat" : "Night shift chat"}</h1><p className="text-xs text-[var(--muted)]">Shared team conversation</p></div>
        </div>
        <div className="chat-header-tools flex items-center gap-1">
          <button type="button" className="chat-tool" aria-label="Starred messages" aria-expanded={drawer === "stars"} onClick={() => setDrawer(drawer === "stars" ? null : "stars")}><Star size={18} /></button>
          <button type="button" className="chat-tool" aria-label="Pinned messages" aria-expanded={drawer === "pins"} onClick={() => setDrawer(drawer === "pins" ? null : "pins")}><Pin size={18} /></button>
          <button type="button" className="chat-tool" aria-label="Your mentions" aria-expanded={drawer === "mentions"} onClick={() => setDrawer(drawer === "mentions" ? null : "mentions")}><AtSign size={18} /></button>
          <button type="button" className="chat-tool" aria-label="Search loaded messages" aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); if (searchOpen) setQuery(""); }}><Search size={19} /></button>
          <button type="button" className="chat-tool" aria-label="Refresh conversation" onClick={() => void refresh()}><RefreshCw size={18} /></button>
        </div>
        <details className="chat-mobile-header-menu">
          <summary className="chat-tool" aria-label="Conversation options"><MoreHorizontal size={22} /></summary>
          <div className="chat-mobile-menu-items" onClick={event => {
            if ((event.target as HTMLElement).closest("button")) event.currentTarget.closest("details")?.removeAttribute("open");
          }}>
            <button type="button" onClick={() => setDrawer(drawer === "stars" ? null : "stars")}><Star size={17} /> Starred messages</button>
            <button type="button" onClick={() => setDrawer(drawer === "pins" ? null : "pins")}><Pin size={17} /> Pinned messages</button>
            <button type="button" onClick={() => setDrawer(drawer === "mentions" ? null : "mentions")}><AtSign size={17} /> Your mentions</button>
            <button type="button" onClick={() => { setSearchOpen(!searchOpen); if (searchOpen) setQuery(""); }}><Search size={17} /> Search</button>
            <button type="button" onClick={() => void refresh()}><RefreshCw size={17} /> Refresh</button>
          </div>
        </details>
      </header>
      {searchOpen && <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2">
        <Search size={17} /><input aria-label="Search loaded messages" className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" placeholder="Search recent messages" value={query} onChange={event => setQuery(event.target.value)} />
        <button type="button" className="chat-tool" aria-label="Close search" onClick={() => { setSearchOpen(false); setQuery(""); }}><X size={16} /></button>
      </div>}
      {drawer && <section className="max-h-48 overflow-y-auto border-b border-[var(--border)] bg-[var(--background)] px-4 py-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{drawer === "pins" ? "Pinned messages" : drawer === "stars" ? "Your starred messages" : "Your mentions"}</h2>
          <button type="button" aria-label="Close panel" className="chat-tool" onClick={() => setDrawer(null)}><X size={16} /></button></div>
        {(drawer === "pins" ? activity.pinned : drawer === "stars" ? activity.starred : activity.mentions).length === 0
          ? <p className="text-sm text-[var(--muted)]">{drawer === "pins" ? "No pinned messages yet." : drawer === "stars" ? "No starred messages yet." : "No mentions yet."}</p>
          : <ul className="space-y-1">{(drawer === "pins" ? activity.pinned : drawer === "stars" ? activity.starred : activity.mentions).map(item =>
            <li key={item.id} className="flex items-center gap-1 bg-[var(--surface)]">
              <button type="button" className="min-w-0 flex-1 px-3 py-2 text-left text-sm" onClick={() => void jumpTo(item.id)}>
                <strong>{item.authorName}</strong> · {item.text || item.attachment?.name || "Attachment"}
              </button>
              {drawer === "stars" && <button type="button" className="chat-tool" aria-label="Remove star" onClick={() => void messageAction(item.id, "star")}><Star size={16} /></button>}
            </li>)}</ul>}
      </section>}
      {receiptMessage && <section className="max-h-48 overflow-y-auto border-b border-[var(--border)] bg-[var(--elevated)] px-4 py-3 text-sm">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Message info</h2>
          <button type="button" aria-label="Close message info" onClick={() => setReceiptMessage(null)}><X size={17} /></button></div>
        <p className="mt-1 text-[var(--muted)]">Read by</p>
        {readers === null ? <InlineLoading label="Loading" /> : readers.length ? <ul>{readers.map(reader => <li key={reader.uid}>{reader.name}{reader.readAt ? " · Last chat read " + new Date(reader.readAt).toLocaleString() : ""}</li>)}</ul> : <p>No read receipts yet.</p>}
      </section>}
      {focusedMessage && <section className="border-b border-[var(--border)] bg-[var(--elevated)] px-4 py-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <strong>Referenced message · {focusedMessage.authorName}</strong>
          <button type="button" aria-label="Close referenced message" onClick={() => setFocusedMessage(null)}><X size={17} /></button>
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words">{focusedMessage.text}</p>
        {focusedMessage.attachment && <a className="underline" href={chatUrl("/api/chat/attachments/" + encodeURIComponent(focusedMessage.id), channel)}>{focusedMessage.attachment.name}</a>}
        <button type="button" className="mt-2 font-medium underline" onClick={() => { setReply(focusedMessage); setFocusedMessage(null); composeRef.current?.focus(); }}>Reply</button>
      </section>}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={listRef} role="log" aria-live="polite" aria-label="Chat messages" onScroll={handleScroll}
          className="chat-wall flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-4 sm:px-6">
          {!visible.length ? <div className="m-auto text-center text-sm text-[var(--muted)]">{query ? "No matching messages." : "Share a shift update or question with the team."}</div>
          : visible.map((message, index) => {
            const previous = visible[index - 1];
            const mine = message.authorUid === viewer.uid;
            const newDay = !previous || dayKey(previous) !== dayKey(message);
            const first = newDay || previous.authorUid !== message.authorUid ||
              !previous.createdAt || !message.createdAt || Date.parse(message.createdAt) - Date.parse(previous.createdAt) > 300000;
            return <Fragment key={message.id}>
              {newDay && <div className="my-4 flex justify-center"><span className="chat-date px-3 py-1 text-xs">{dayKey(message)}</span></div>}
              <article id={"chat-message-" + message.id} className={"flex items-end gap-2 " + (mine ? "justify-end " : "justify-start ") + (first ? "mt-2" : "")}>
                {!mine && <span className="chat-person-avatar grid size-8 shrink-0 place-items-center text-xs font-semibold" aria-hidden="true">{first ? initials(message.authorName) : ""}</span>}
                <div className="chat-message-content min-w-0 max-w-[80%] sm:max-w-[68%]">
                  <div className="flex items-end gap-1">
                    <ChatReplyGesture onReply={() => { setReply(message); composeRef.current?.focus(); }}>
                    <div className={"chat-bubble min-w-0 px-3 py-2 " + (mine ? "chat-bubble-mine" : "chat-bubble-team")}>
                      {first && <p className="mb-1 text-xs font-semibold">{mine ? "You" : message.authorName} <span className="font-normal text-[var(--muted)]">· {chatRoleLabel(message.authorRole)}</span></p>}
                      {message.pinned && <p className="mb-1 flex items-center gap-1 text-xs text-[var(--muted)]"><Pin size={12} /> Pinned</p>}
                      {message.reply && <button type="button" onClick={() => void jumpTo(message.reply!.id)}
                        className="chat-quoted-message mb-2 block w-full border-l-3 border-[var(--accent)] bg-[var(--elevated)] px-3 py-2 text-left text-xs">
                        <strong>{message.reply.authorName}</strong><span className="block text-[var(--muted)]">{message.reply.text}</span>
                      </button>}
                      {message.text && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.text}</p>}
                      {message.attachment?.voice && <audio controls preload="none" className="my-1 max-w-full"
                        src={chatUrl("/api/chat/attachments/" + encodeURIComponent(message.id), channel)} />}
                      {message.attachment && !message.attachment.voice && <a href={chatUrl("/api/chat/attachments/" + encodeURIComponent(message.id), channel)}
                        className="mt-1 flex items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm font-medium">
                        <FileText size={17} /> <span className="break-all">{message.attachment.name}</span>
                      </a>}
                      <p className="mt-1 text-right text-[11px] text-[var(--muted)]">{timeOf(message)}</p>
                    </div>
                    </ChatReplyGesture>
                    {active && <ChatMessageActions message={message} starred={activity.starred.some(item => item.id === message.id)} onInfo={mine ? item => void showReceipts(item) : undefined} onReply={item => { setReply(item); composeRef.current?.focus(); }}
                      onAction={(id, kind, emoji) => void messageAction(id, kind, emoji)} />}
                  </div>
                  {!!message.reactions?.length && <div className="mt-1 flex flex-wrap gap-1">
                    {message.reactions.map(reaction => <button key={reaction.emoji} type="button" aria-pressed={reaction.reacted}
                      className={"border px-2 py-0.5 text-xs " + (reaction.reacted ? "border-[var(--accent)] bg-[var(--elevated)]" : "border-[var(--border)] bg-[var(--surface)]")}
                      onClick={() => void messageAction(message.id, "react", reaction.emoji)}>{reaction.emoji} {reaction.count}</button>)}
                  </div>}
                </div>
              </article>
            </Fragment>;
          })}
        </div>
        {showJump && !query && <button type="button" className="chat-jump absolute bottom-3 right-4 inline-flex items-center gap-1 px-3 py-2 text-xs"
          onClick={() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; stickToBottom.current = true; setShowJump(false); }}><ArrowDown size={15} /> Latest</button>}
      </div>
      {activity.typing.length > 0 && <p role="status" className="border-t border-[var(--border)] px-4 py-1 text-xs text-[var(--muted)]">
        {activity.typing.map(person => person.name).join(", ")} {activity.typing.length === 1 ? "is" : "are"} typing…
      </p>}
      {(error || syncError) && <p role="status" className="border-t border-[var(--border)] px-4 py-2 text-sm text-[var(--muted)]">{error || syncError}
        <button type="button" className="ml-2 underline" onClick={() => { setError(""); setSyncError(""); }}>Dismiss</button></p>}
      <form onSubmit={send} className="chat-compose-form relative border-t border-[var(--border)] px-3 py-3 sm:px-4">
        {reply && (
          <div className="chat-reply-preview mb-3 flex items-center gap-3 border-l-3 border-[var(--accent)] bg-[var(--elevated)] px-3 py-2">
            <Reply size={18} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold">Replying to {reply.authorUid === viewer.uid ? "yourself" : reply.authorName}</p>
              <p className="truncate text-xs text-[var(--muted)]">{reply.text || reply.attachment?.name || "Attachment"}</p>
            </div>
            <button type="button" className="chat-tool shrink-0" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={17} /></button>
          </div>
        )}
        {file && <div className="mb-2 flex items-center justify-between gap-2 border border-[var(--border)] px-3 py-2 text-sm">
          <span className="flex items-center gap-2"><Paperclip size={16} />{voice ? "Voice note · " : ""}{file.name}</span>
          <button type="button" aria-label="Remove attachment" onClick={() => { setFile(null); setVoice(false); if (fileRef.current) fileRef.current.value = ""; }}><X size={16} /></button></div>}
        {mentionQuery !== null && people.length > 0 && <div className="chat-emoji-panel absolute bottom-full left-3 mb-2 max-h-48 overflow-y-auto border border-[var(--border)] bg-[var(--surface)] p-2 shadow-md">
          {people.map(person => <button key={person.uid} type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-[var(--elevated)]" onClick={() => chooseMention(person)}>@{person.name}</button>)}
        </div>}
        {emojiOpen && <div className="chat-emoji-panel absolute bottom-full left-3 mb-2 flex flex-wrap gap-1 border border-[var(--border)] bg-[var(--surface)] p-2 shadow-md">
          {["🙂", "👍", "✅", "👋", "🙏", "⚠️", "📌", "🎉"].map(emoji => <button key={emoji} type="button" className="chat-tool text-lg" onClick={() => insertEmoji(emoji)}>{emoji}</button>)}
        </div>}
        <div className="chat-compose-row flex items-end gap-1 sm:gap-2">
          <button type="button" className="chat-mobile-compose-toggle chat-tool shrink-0" aria-label="Message tools" aria-expanded={composeToolsOpen} onClick={() => setComposeToolsOpen(!composeToolsOpen)}><Plus size={22} /></button>
          <div className="chat-compose-tools" data-open={composeToolsOpen ? "true" : "false"}>
          <button type="button" className="chat-tool shrink-0" aria-label="Choose emoji" aria-expanded={emojiOpen} onClick={() => { setEmojiOpen(!emojiOpen); setComposeToolsOpen(false); }}><Smile size={20} /></button>
          <button type="button" className="chat-tool shrink-0" aria-label="Attach file" onClick={() => { setComposeToolsOpen(false); fileRef.current?.click(); }}><Paperclip size={20} /></button>
          </div>
          {active && <ChatVoiceRecorder onRecorded={recording => { setFile(recording); setVoice(true); }} />}
          <input ref={fileRef} type="file" className="hidden" accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.docx,.xlsx,.txt,.csv"
            onChange={event => {
              const chosen = event.target.files?.[0];
              if (chosen && chosen.size > 5 * 1024 * 1024) { setError("Attachments must be 5 MB or smaller."); event.target.value = ""; return; }
              setFile(chosen ?? null); setVoice(false);
            }} />
          <label htmlFor={"chat-draft-" + channel} className="sr-only">Message</label>
          <textarea ref={composeRef} id={"chat-draft-" + channel} value={draft} onChange={event => updateDraft(event.target.value)} onKeyDown={onKeyDown}
            spellCheck={true} autoCorrect="on" autoCapitalize="sentences" lang="en"
            rows={1} maxLength={CHAT_MESSAGE_MAX_LENGTH} disabled={sending} placeholder="Message…"
            className="chat-composer min-h-11 min-w-0 flex-1 resize-y border border-[var(--border)] px-4 py-3 text-sm outline-none focus:border-[var(--accent)]" />
          <button type="submit" aria-label="Send message" disabled={sending || (!draft.trim() && !file)}
            className="chat-send grid size-11 shrink-0 place-items-center disabled:opacity-50"><Send size={19} /></button>
        </div>
        {draft.length > CHAT_MESSAGE_MAX_LENGTH - 100 && <p className="mt-1 text-right text-xs text-[var(--muted)]">{CHAT_MESSAGE_MAX_LENGTH - draft.length} characters left</p>}
      </form>
    </section>
  );
}
