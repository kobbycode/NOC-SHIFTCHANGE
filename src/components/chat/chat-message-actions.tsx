"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info, MoreHorizontal, Pin, Reply, Smile, Star } from "lucide-react";
import { CHAT_REACTIONS, type ChatMessage, type ChatReaction } from "@/types/chat";

export function ChatMessageActions({ message, starred, onReply, onAction, onInfo }: {
  message: ChatMessage;
  starred: boolean;
  onInfo?: (message: ChatMessage) => void;
  onReply: (message: ChatMessage) => void;
  onAction: (id: string, action: "pin" | "react" | "star", emoji?: ChatReaction) => void;
}) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!position) return;
    function closeOutside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setPosition(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") { setPosition(null); trigger.current?.focus(); }
    }
    function closeOnMove() { setPosition(null); }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", closeOnMove, true);
    window.addEventListener("resize", closeOnMove);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", closeOnMove, true);
      window.removeEventListener("resize", closeOnMove);
    };
  }, [position]);

  function toggle() {
    if (position) { setPosition(null); return; }
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      left: Math.max(8, Math.min(rect.right - 190, window.innerWidth - 198)),
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 245)),
    });
  }

  return (
    <div className="flex shrink-0 items-center">
      <button type="button" className="chat-tool chat-quick-reply" aria-label="Reply to message" onClick={() => onReply(message)}><Reply size={17} /></button>
      <button ref={trigger} type="button" className="chat-tool chat-action-trigger" aria-label="Message actions"
        aria-expanded={Boolean(position)} onClick={toggle}><MoreHorizontal size={17} /></button>
      {position && createPortal(
        <div ref={menu} style={{ position: "fixed", top: position.top, left: position.left, width: 190 }}
          className="z-50 space-y-1 border border-[var(--border)] bg-[var(--surface)] p-2 shadow-md">
          <button type="button" className="flex w-full items-center gap-2 px-2 py-2 text-left text-sm hover:bg-[var(--elevated)]"
            onClick={() => { onReply(message); setPosition(null); }}><Reply size={16} /> Reply</button>
          <button type="button" className="flex w-full items-center gap-2 px-2 py-2 text-left text-sm hover:bg-[var(--elevated)]"
            onClick={() => { onAction(message.id, "pin"); setPosition(null); }}><Pin size={16} /> {message.pinned ? "Unpin" : "Pin"}</button>
          <button type="button" className="flex w-full items-center gap-2 px-2 py-2 text-left text-sm hover:bg-[var(--elevated)]"
            onClick={() => { onAction(message.id, "star"); setPosition(null); }}><Star size={16} /> {starred ? "Unstar" : "Star"}</button>
          {onInfo && <button type="button" className="flex w-full items-center gap-2 px-2 py-2 text-left text-sm hover:bg-[var(--elevated)]"
            onClick={() => { onInfo?.(message); setPosition(null); }}><Info size={16} /> Message info</button>}
          <p className="flex items-center gap-2 px-2 pt-1 text-xs text-[var(--muted)]"><Smile size={14} /> React</p>
          <div className="flex">
            {CHAT_REACTIONS.map(emoji => <button type="button" key={emoji} aria-label={"React with " + emoji}
              className="px-1.5 py-1 text-lg hover:bg-[var(--elevated)]"
              onClick={() => { onAction(message.id, "react", emoji); setPosition(null); }}>{emoji}</button>)}
          </div>
        </div>, document.body
      )}
    </div>
  );
}
