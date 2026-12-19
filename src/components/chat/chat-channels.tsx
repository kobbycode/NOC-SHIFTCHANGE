"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatRoom } from "./chat-room";
import { CHAT_CHANNELS, type ChatChannel, type ChatMessage, type ChatViewer } from "@/types/chat";

const labels: Record<ChatChannel, string> = { central: "Central", morning: "Morning shift", night: "Night shift" };

export function ChatChannels({ viewer, initialMessages }: { viewer: ChatViewer; initialMessages: ChatMessage[] }) {
  const [channel, setChannel] = useState<ChatChannel>("central");
  const [rooms, setRooms] = useState<Partial<Record<ChatChannel, ChatMessage[]>>>({ central: initialMessages });
  const [pending, setPending] = useState<ChatChannel | null>(null);
  const [error, setError] = useState("");
  const cache = useRef<Partial<Record<ChatChannel, ChatMessage[]>>>({ central: initialMessages });
  const requests = useRef<Partial<Record<ChatChannel, Promise<ChatMessage[]>>>>({});
  const selection = useRef(0);

  const load = useCallback((target: ChatChannel): Promise<ChatMessage[]> => {
    const saved = cache.current[target];
    if (saved) return Promise.resolve(saved);
    const inFlight = requests.current[target];
    if (inFlight) return inFlight;
    const request = (async () => {
      const response = await fetch("/api/chat/messages?channel=" + target, { cache: "no-store" });
      const data = await response.json() as { success?: boolean; messages?: ChatMessage[]; error?: string };
      if (!response.ok || !data.success || !data.messages) throw new Error(data.error ?? "Could not open this chat.");
      const messages = data.messages;
      cache.current[target] = messages;
      setRooms(current => ({ ...current, [target]: messages }));
      return messages;
    })().finally(() => { delete requests.current[target]; });
    requests.current[target] = request;
    return request;
  }, []);

  useEffect(() => {
    // Warm the other conversations while the current one remains usable.
    for (const target of CHAT_CHANNELS) {
      if (target !== "central") void load(target).catch(() => {});
    }
  }, [load]);

  async function select(target: ChatChannel) {
    const version = ++selection.current;
    setError("");
    if (cache.current[target]) {
      setPending(null); setChannel(target); return;
    }
    setPending(target);
    try {
      await load(target);
      if (version === selection.current) setChannel(target);
    } catch (cause) {
      if (version === selection.current) setError(cause instanceof Error ? cause.message : "Could not open this chat.");
    } finally {
      if (version === selection.current) setPending(null);
    }
  }

  return <div className="chat-channels space-y-3">
    <nav aria-label="Chat groups" className="chat-tabs relative flex flex-wrap gap-1 border-b border-[var(--border)]">
      {CHAT_CHANNELS.map(item => <button key={item} type="button" aria-current={item === channel ? "page" : undefined}
        aria-busy={pending === item}
        className={"chat-tab border-b-2 px-4 py-2 text-sm font-medium " + (item === channel ? "border-[var(--accent)] text-[var(--foreground)]" : "border-transparent text-[var(--muted)] hover:bg-[var(--elevated)]")}
        onClick={() => void select(item)}>{labels[item]}{pending === item && <span className="ml-1 text-xs">…</span>}</button>)}
    </nav>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {CHAT_CHANNELS.map(item => rooms[item] && (
      <div key={item} className="chat-channel-panel" hidden={channel !== item}>
        <ChatRoom channel={item} active={channel === item} viewer={viewer} initialMessages={rooms[item]!} />
      </div>
    ))}
  </div>;
}
