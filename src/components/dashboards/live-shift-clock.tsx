"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";

const clockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});

export function LiveShiftClock({ scheduledEnd }: { scheduledEnd?: string | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);
  const end = scheduledEnd ? Date.parse(scheduledEnd) : NaN;
  const remaining = now !== null && Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : null;
  const duration = remaining === null ? null : [
    Math.floor(remaining / 3600),
    Math.floor((remaining % 3600) / 60),
    remaining % 60,
  ].map(value => String(value).padStart(2, "0")).join(":");

  return <div className="live-shift-clock">
    <span className="live-clock-icon"><Clock3 size={19} aria-hidden="true" /></span>
    <div>
      <p className="live-clock-label">Accra time</p>
      <time className="live-clock-time" dateTime={now === null ? undefined : new Date(now).toISOString()}>
        {now === null ? "––:––:––" : clockFormat.format(now)}
      </time>
    </div>
    {duration && <div className="live-clock-remaining">
      <p className="live-clock-label">Scheduled time left</p>
      <p className="live-clock-time">{duration}</p>
    </div>}
  </div>;
}
