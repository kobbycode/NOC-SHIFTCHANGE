"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

export function MorningCoverageCheckIn({ uid }: { uid: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function checkIn() {
      try {
        const response = await fetch("/api/operations/morning-coverage/check-in", { method: "POST", signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !data.success) throw new Error(data.error ?? "Morning attendance could not be recorded.");
        if (data.recorded) {
          setNotice("Your morning shift attendance has been recorded.");
          router.refresh();
        } else if (data.state === "absent") {
          setNotice("You are marked absent for this morning shift. Contact your supervisor if this needs correction.");
        }
      } catch (error) {
        if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : "Morning attendance could not be recorded.");
      }
    }
    void checkIn();
    return () => controller.abort();
  }, [uid, pathname, router]);
  return notice ? <p role="status" className="morning-coverage-notice">{notice}
    <button type="button" onClick={() => setNotice("")}>Dismiss</button></p> : null;
}
