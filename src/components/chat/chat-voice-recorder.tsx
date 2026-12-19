"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";

export function ChatVoiceRecorder({ onRecorded }: { onRecorded: (file: File) => void }) {
  const [phase, setPhase] = useState<"idle" | "recording" | "preview">("idle");
  const [seconds, setSeconds] = useState(0);
  const [preview, setPreview] = useState("");
  const [recorded, setRecorded] = useState<File | null>(null);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelled = useRef(false);
  const url = useRef("");

  function cleanup() {
    if (timer.current) clearInterval(timer.current);
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = "";
  }

  useEffect(() => () => {
    cancelled.current = true;
    if (recorder.current?.state === "recording") recorder.current.stop();
    if (timer.current) clearInterval(timer.current);
    stream.current?.getTracks().forEach(track => track.stop());
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  function cancel() {
    cancelled.current = true;
    if (recorder.current?.state === "recording") recorder.current.stop();
    cleanup(); setPreview(""); setRecorded(null); setPhase("idle"); setSeconds(0);
  }

  async function start() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is unavailable in this browser."); return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) { cleanup(); setError("This browser cannot record a supported audio format."); return; }
      const recording = new MediaRecorder(media, { mimeType: mime });
      recorder.current = recording;
      const chunks: Blob[] = [];
      cancelled.current = false;
      recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recording.onstop = () => {
        if (timer.current) clearInterval(timer.current);
        media.getTracks().forEach(track => track.stop());
        if (cancelled.current) return;
        const type = mime.split(";")[0]!;
        const blob = new Blob(chunks, { type });
        if (!blob.size || blob.size > 5 * 1024 * 1024) { setPhase("idle"); setError("Recording must be between 1 byte and 5 MB."); return; }
        const extension = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm";
        const file = new File([blob], "Voice note." + extension, { type });
        url.current = URL.createObjectURL(file);
        setRecorded(file); setPreview(url.current); setPhase("preview");
      };
      recording.start();
      setSeconds(0); setPhase("recording");
      let elapsed = 0;
      timer.current = setInterval(() => {
        elapsed += 1; setSeconds(elapsed);
        if (elapsed >= 120 && recording.state === "recording") recording.stop();
      }, 1000);
    } catch { cleanup(); setError("Microphone access was unavailable. Check your browser permission and try again."); }
  }

  return (
    <div className="space-y-2">
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      {phase === "idle" && <button type="button" className="chat-tool" aria-label="Record voice note" onClick={() => void start()}><Mic size={20} /></button>}
      {phase === "recording" && <div className="flex items-center gap-2 text-sm">
        <span className="size-2 animate-pulse rounded-full bg-red-500" />
        <span>Recording {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        <button type="button" className="chat-tool" aria-label="Stop recording" onClick={() => recorder.current?.stop()}><Square size={17} /></button>
        <button type="button" className="chat-tool" aria-label="Cancel recording" onClick={cancel}><X size={17} /></button>
      </div>}
      {phase === "preview" && <div className="flex flex-wrap items-center gap-2">
        <audio controls src={preview} className="h-10 max-w-full" />
        <button type="button" className="btn-accent px-3 py-2 text-sm font-medium" onClick={() => { if (recorded) onRecorded(recorded); cancel(); }}>Attach voice note</button>
        <button type="button" className="chat-tool" aria-label="Discard recording" onClick={cancel}><X size={17} /></button>
      </div>}
    </div>
  );
}
