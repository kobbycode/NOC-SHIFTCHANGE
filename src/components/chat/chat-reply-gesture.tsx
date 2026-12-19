"use client";

import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { Reply } from "lucide-react";

export function ChatReplyGesture({ children, onReply }: { children: ReactNode; onReply: () => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const distance = useRef(0);
  const [offset, setOffset] = useState(0);

  function begin(event: TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !touch) return;
    start.current = { x: touch.clientX, y: touch.clientY };
    distance.current = 0;
  }

  function move(event: TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0];
    if (!start.current || !touch) return;
    const dx = touch.clientX - start.current.x;
    const dy = touch.clientY - start.current.y;
    if (Math.abs(dy) > 20 && Math.abs(dy) > Math.abs(dx)) {
      start.current = null; distance.current = 0; setOffset(0); return;
    }
    distance.current = Math.max(0, Math.min(dx, 72));
    setOffset(distance.current);
  }

  function finish(cancelled = false) {
    const shouldReply = !cancelled && Boolean(start.current) && distance.current >= 52;
    start.current = null; distance.current = 0; setOffset(0);
    if (shouldReply) onReply();
  }

  return (
    <div className="chat-reply-gesture relative min-w-0" onTouchStart={begin} onTouchMove={move}
      onTouchEnd={() => finish()} onTouchCancel={() => finish(true)}>
      {offset > 0 && <span aria-hidden="true" className={"chat-swipe-indicator absolute left-0 top-1/2 " + (offset >= 52 ? "chat-swipe-ready" : "")}>
        <Reply size={17} />
      </span>}
      <div style={offset ? { transform: "translateX(" + offset + "px)" } : undefined}>{children}</div>
    </div>
  );
}
