import Image from "next/image";
import shiftChangeLogo from "@/app/icon.svg";

interface AppLoadingScreenProps {
  label: string;
}

export function AppLoadingScreen({ label }: AppLoadingScreenProps) {
  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--background)] px-6"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{label}</span>
      <Image
        src={shiftChangeLogo}
        alt=""
        width={72}
        height={72}
        unoptimized
        aria-hidden="true"
        className="app-loading-logo size-[72px]"
      />
      <div
        aria-hidden="true"
        className="page-loading-track h-1 w-48 rounded-full bg-[var(--elevated)]"
      />
    </main>
  );
}
