import type { SVGProps } from "react";

type LogoLoaderProps = SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number | string };

export function LogoLoader({ size = 24, className = "", strokeWidth: _strokeWidth, ...props }: LogoLoaderProps) {
  return (
    <svg {...props} width={size} height={size} viewBox="0 0 64 64" className={`logo-loader ${className}`} aria-hidden={props["aria-label"] ? undefined : true}>
      <rect width="64" height="64" rx="14" fill="#151A26" />
      <path className="logo-loader-mark" d="M14 23h35m-10-10 10 10-10 10M50 41H15m10-10L15 41l10 10" fill="none" stroke="#C8AD80" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
