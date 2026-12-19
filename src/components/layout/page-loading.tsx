import { LogoLoader } from "./logo-loader";

export function PageLoading({ label }: { label: string }) {
  return <div className="brand-loading" role="status" aria-live="polite">
    <LogoLoader size={48} />
    <span>{label}…</span>
  </div>;
}
