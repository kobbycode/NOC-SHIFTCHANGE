"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

type DialogOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "default" | "danger" | "success";
};
type Request = DialogOptions & { alertOnly?: boolean; resolve: (result: boolean) => void };
type DialogApi = {
  confirm: (options: DialogOptions) => Promise<boolean>;
  alert: (options: DialogOptions) => Promise<void>;
};
const DialogContext = createContext<DialogApi | null>(null);

export function useActionDialog() {
  const context = useContext(DialogContext);
  if (!context) throw new Error("Action dialog provider is missing");
  return context;
}

export function useConfirmAction() {
  const { confirm } = useActionDialog();
  return useCallback((message: string) => {
    const [title, ...details] = message.split("?");
    return confirm({
      title: `${title}?`,
      description: details.join("?").trim(),
      confirmLabel: "Continue",
      tone: /remove|cancel|deactivate/i.test(title) ? "danger" : "default",
    });
  }, [confirm]);
}

export function ActionDialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const pending = useRef<Request[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const enqueue = useCallback((options: DialogOptions, alertOnly = false) => new Promise<boolean>((resolve) => {
    const item = { ...options, alertOnly, resolve };
    pending.current.push(item);
    if (pending.current.length === 1) setRequest(item);
  }), []);
  const confirm = useCallback((options: DialogOptions) => enqueue(options), [enqueue]);
  const alert = useCallback(async (options: DialogOptions) => { await enqueue(options, true); }, [enqueue]);

  const finish = useCallback((result: boolean) => {
    const item = pending.current.shift();
    item?.resolve(result);
    setRequest(pending.current[0] ?? null);
  }, []);

  useEffect(() => () => {
    pending.current.splice(0).forEach((item) => item.resolve(false));
  }, []);

  useEffect(() => {
    if (!request) return;
    const focusBefore = document.activeElement;
    previousFocus.current = focusBefore instanceof HTMLElement ? focusBefore : null;
    const element = panel.current;
    const focusable = () => Array.from(element?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? []);
    focusable()[0]?.focus();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); finish(false); }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); element?.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !element?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !element?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = oldOverflow;
      previousFocus.current?.focus();
    };
  }, [request, finish]);

  const Icon = request?.tone === "danger" ? AlertTriangle : request?.tone === "success" ? CheckCircle2 : Info;
  return <DialogContext.Provider value={{ confirm, alert }}>
    {children}
    {request && typeof document !== "undefined" && createPortal(
      <div className="action-dialog-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) finish(false); }}>
        <div ref={panel} className="action-dialog" data-tone={request.tone ?? "default"} role="alertdialog" aria-modal="true" aria-labelledby="action-dialog-title" aria-describedby="action-dialog-description" tabIndex={-1}>
          <span className="action-dialog-icon"><Icon size={23} aria-hidden="true" /></span>
          <h2 id="action-dialog-title">{request.title}</h2>
          <p id="action-dialog-description">{request.description}</p>
          <div className="action-dialog-actions">
            {!request.alertOnly && <button type="button" className="action-dialog-cancel" onClick={() => finish(false)}>Cancel</button>}
            <button type="button" className="action-dialog-confirm" onClick={() => finish(true)}>{request.confirmLabel ?? (request.alertOnly ? "OK" : "Confirm")}</button>
          </div>
        </div>
      </div>, document.body
    )}
  </DialogContext.Provider>;
}
