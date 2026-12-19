"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CheckCircle2, Command, Info, Search, X } from "lucide-react";
import { ROLE_NAVIGATION } from "@/config/navigation";
import type { UserRole } from "@/types/auth";
import { useChatUnread } from "@/components/chat/chat-unread-context";

const openEvent = "shiftchange-open-command";
const toastEvent = "shiftchange-toast";

type ToastMessage = { title: string; description?: string; tone?: "info" | "success" };

export function openWorkspaceSearch() {
  window.dispatchEvent(new Event(openEvent));
}

export function notifyWorkspace(message: ToastMessage) {
  window.dispatchEvent(new CustomEvent(toastEvent, { detail: message }));
}

export function WorkspaceEnhancements({ role }: { role: UserRole }) {
  const router = useRouter();
  const pathname = usePathname();
  const { unread } = useChatUnread();
  const previousUnread = useRef<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [toasts, setToasts] = useState<(ToastMessage & { id: number })[]>([]);
  const nextId = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    return ROLE_NAVIGATION[role].filter(item => item.implemented && item.label.toLowerCase().includes(term));
  }, [query, role]);

  useEffect(() => {
    function open() {
      if (dialog.current?.open) return;
      setQuery("");
      setSelected(0);
      dialog.current?.showModal();
      input.current?.focus();
    }
    function key(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    }
    function receive(event: Event) {
      const message = (event as CustomEvent<ToastMessage>).detail;
      const id = ++nextId.current;
      setToasts(current => [...current.slice(-2), { ...message, id }]);
      timers.current.push(setTimeout(() => setToasts(current => current.filter(item => item.id !== id)), 4500));
    }
    window.addEventListener(openEvent, open);
    window.addEventListener("keydown", key);
    window.addEventListener(toastEvent, receive);
    return () => {
      window.removeEventListener(openEvent, open);
      window.removeEventListener("keydown", key);
      window.removeEventListener(toastEvent, receive);
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, []);

  useEffect(() => {
    if (previousUnread.current !== null && unread > previousUnread.current && pathname !== "/chat") {
      notifyWorkspace({ title: "New chat activity", description: "Open Central Chat to see the latest messages." });
    }
    previousUnread.current = unread;
  }, [unread, pathname]);

  function navigate(index: number) {
    const item = matches[index];
    if (!item) return;
    dialog.current?.close();
    router.push(item.href);
  }

  return <>
    <dialog ref={dialog} className="workspace-command" aria-label="Search workspace"
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="workspace-command-inner">
        <div className="workspace-command-input">
          <Search size={20} aria-hidden="true" />
          <input ref={input} value={query} placeholder="Search workspace pages…" aria-label="Search workspace pages"
            onChange={event => { setQuery(event.target.value); setSelected(0); }}
            onKeyDown={event => {
              if (event.key === "ArrowDown" && matches.length) { event.preventDefault(); setSelected(current => (current + 1) % matches.length); }
              if (event.key === "ArrowUp" && matches.length) { event.preventDefault(); setSelected(current => (current - 1 + matches.length) % matches.length); }
              if (event.key === "Enter") { event.preventDefault(); navigate(selected); }
            }} />
          <button type="button" aria-label="Close search" onClick={() => dialog.current?.close()}><X size={18} /></button>
        </div>
        <div className="workspace-command-list">
          <p className="workspace-command-caption"><Command size={14} /> Workspace navigation</p>
          {matches.length ? matches.map((item, index) => {
            const Icon = item.icon;
            return <button type="button" key={item.href} data-selected={selected === index}
              onMouseEnter={() => setSelected(index)} onClick={() => navigate(index)}>
              <Icon size={18} aria-hidden="true" /> {item.label}
            </button>;
          }) : <p className="workspace-command-caption">No matching pages.</p>}
        </div>
        <p className="workspace-command-hint">↑ ↓ to navigate · Enter to open · Esc to close</p>
      </div>
    </dialog>
    <div className="workspace-toasts" aria-live="polite" aria-atomic="false">
      {toasts.map(item => <div key={item.id} className="workspace-toast">
        {item.tone === "success" ? <CheckCircle2 size={20} /> : <Info size={20} />}
        <div><strong>{item.title}</strong>{item.description && <p>{item.description}</p>}</div>
        <button type="button" aria-label="Dismiss notification" onClick={() => setToasts(current => current.filter(toast => toast.id !== item.id))}><X size={16} /></button>
      </div>)}
    </div>
  </>;
}
