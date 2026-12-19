import { LogoLoader } from "./logo-loader";

export function AppLoadingScreen({ label }: { label: string }) {
  return <main className="brand-loading brand-loading-full" role="status" aria-live="polite">
    <LogoLoader size={72} />
    <span>{label}…</span>
  </main>;
}
