import Image from "next/image";

const STATION_LOGOS: Record<string, { src: string; alt: string }> = {
  "joy-fm": { src: "/stations/joy-fm.jpg", alt: "Joy FM logo" },
  "adom-fm": { src: "/stations/adom-fm.jpg", alt: "Adom FM logo" },
  "asempa-fm": { src: "/stations/asempa-fm.jpg", alt: "Asempa FM logo" },
  "hitz-fm": { src: "/stations/hitz-fm.jpg", alt: "Hitz FM logo" },
};

function stationKey(stationId: string, stationName: string): string {
  const normalizedId = stationId.trim().toLowerCase();
  if (STATION_LOGOS[normalizedId]) return normalizedId;

  const normalizedName = stationName.trim().toLowerCase();
  if (normalizedName.includes("joy")) return "joy-fm";
  if (normalizedName.includes("adom")) return "adom-fm";
  if (normalizedName.includes("asempa")) return "asempa-fm";
  if (normalizedName.includes("hitz")) return "hitz-fm";
  return "";
}

interface StationLogoProps {
  stationId: string;
  stationName: string;
  showName?: boolean;
  className?: string;
  compact?: boolean;
  /** Prominent square tile used on the sign-in screen. */
  large?: boolean;
}

export function StationLogo({
  stationId,
  stationName,
  showName = true,
  className = "",
  compact = false,
  large = false,
}: StationLogoProps) {
  const key = stationKey(stationId, stationName);
  const logo = key ? STATION_LOGOS[key] : null;
  const initial = stationName.trim().charAt(0).toUpperCase() || "S";
  const tileClass = large
    ? "h-24 w-24 rounded-2xl p-3 shadow-sm sm:h-28 sm:w-28"
    : `rounded-lg ${compact ? "h-8 w-12" : "h-12 w-16"}`;

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <span
        className={`flex shrink-0 items-center justify-center overflow-hidden border border-[var(--border)] bg-white ${tileClass}`}
      >
        {logo ? (
          <Image
            src={logo.src}
            alt={logo.alt}
            width={large ? 96 : compact ? 48 : 64}
            height={large ? 96 : compact ? 32 : 48}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-sm font-bold text-slate-700" aria-hidden="true">
            {initial}
          </span>
        )}
      </span>
      {showName ? (
        <span className="min-w-0 break-words font-semibold">{stationName}</span>
      ) : null}
    </span>
  );
}
