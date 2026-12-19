import { LogoLoader } from "./logo-loader";

export function InlineLoading({ label }: { label: string }) {
  return <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
    <LogoLoader size={20} /> <span>{label}…</span>
  </span>;
}
