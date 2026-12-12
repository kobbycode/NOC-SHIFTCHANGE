import Link from "next/link";

import { RecordPageNotice } from "@/components/dashboards/record-page-notice";

import { getCurrentUser } from "@/lib/auth/session";

import { formatDateTime, humanize } from "@/lib/format";
import { StationLogo } from "@/components/stations/station-logo";

import { AssignmentOperationError } from "@/lib/operations/assignment-transaction";

import { getTechnicianCurrentShift } from "@/lib/operations/get-technician-current-shift";

import { ShiftOperationsError } from "@/lib/operations/shift-operations-domain";

import { getTechnicianEquipmentView } from "@/lib/operations/technician-operations-views";

export const dynamic = "force-dynamic";

function broadcastTone(status: string | null): string {
  switch (status) {
    case "on_air":
      return "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300";
    case "degraded":
      return "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300";
    case "off_air":
      return "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300";
    default:
      return "bg-[var(--elevated)] text-[var(--muted)]";
  }
}

function recordTone(status: string): string {
  switch (status) {
    case "resolved":
    case "running":
      return "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300";
    case "monitoring":
    case "investigating":
    case "planned":
      return "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300";
    case "open":
    case "cancelled":
    case "off_air":
      return "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300";
    default:
      return "bg-[var(--elevated)] text-[var(--muted)]";
  }
}

export default async function TechnicianEquipmentPage() {
  const actor = await getCurrentUser();

  if (!actor) return null;

  let current;

  try {
    current = await getTechnicianCurrentShift(actor);
  } catch (error) {
    if (!(error instanceof AssignmentOperationError)) throw error;

    return (
      <RecordPageNotice
        title="Equipment"
        description="Stations and locations referenced in your current shift records."
        heading="Equipment view unavailable"
        body={error.message}
      />
    );
  }

  if (!current) {
    return (
      <RecordPageNotice
        title="Equipment"
        description="Stations and locations referenced in your current shift records."
        heading="No current operational shift"
        body="Equipment locations appear once a shift is assigned to you and active."
      />
    );
  }

  if (current.status === "scheduled") {
    return (
      <RecordPageNotice
        title="Equipment"
        description="Stations and locations referenced in your current shift records."
        heading="This shift has not started yet"
        body={`The shift is scheduled to begin at ${formatDateTime(current.scheduledStart)}.`}
      />
    );
  }

  let view;

  try {
    view = await getTechnicianEquipmentView(actor, current.id);
  } catch (error) {
    if (
      !(error instanceof ShiftOperationsError) &&
      !(error instanceof AssignmentOperationError)
    ) {
      throw error;
    }

    return (
      <RecordPageNotice
        title="Equipment"
        description="Stations and locations referenced in your current shift records."
        heading="This shift record is not available"
        body={error.message}
      />
    );
  }

  const stats = [
    ["Stations monitored", view.counts.totalStations],
    ["Verified this shift", `${view.counts.verifiedStations}/${view.counts.totalStations}`],
    ["Locations in use", view.counts.locations],
    ["Outside broadcasts", view.counts.outsideBroadcasts],
  ] as const;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Equipment</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Broadcast stations and the equipment or locations captured against
            faults and outside broadcasts in your current shift.
          </p>
        </div>

        <Link
          className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--elevated)]"
          href="/technician/operations"
        >
          Open Shift Operations
        </Link>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)]"
          >
            <p className="text-sm text-[var(--muted)]">{label}</p>
            <p className="mt-2 text-2xl font-bold">{value}</p>
          </div>
        ))}
      </div>

      <section
        aria-labelledby="equipment-stations-title"
        className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <div>
          <h2 id="equipment-stations-title" className="text-lg font-semibold">
            Broadcast stations
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            The latest check recorded for each station this shift.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {view.stations.map((station) => (
            <article
              key={station.name}
              className="rounded-xl border border-[var(--border)] bg-[var(--elevated)] p-4"
            >
              <StationLogo stationId="" stationName={station.name} />

              <div className="mt-3">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${broadcastTone(
                    station.status,
                  )}`}
                >
                  {station.status ? humanize(station.status) : "Not checked"}
                </span>
              </div>

              <p className="mt-3 text-xs text-[var(--muted)]">
                {station.occurredAt
                  ? `${formatDateTime(station.occurredAt)} · ${station.authorName ?? "Unknown"}`
                  : "No observation recorded this shift."}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="equipment-locations-title"
        className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="equipment-locations-title" className="text-lg font-semibold">
              Equipment &amp; locations
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Each location recorded against a fault or outside broadcast, at
              its latest update.
            </p>
          </div>

          <p
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              view.counts.outsideBroadcasts === 0
                ? "bg-[var(--elevated)] text-[var(--muted)]"
                : "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300"
            }`}
          >
            {view.counts.outsideBroadcasts === 0
              ? "No OB recorded."
              : `${view.counts.outsideBroadcasts} OB recorded`}
          </p>
        </div>

        {view.locations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
            <p>No equipment or location records this shift yet.</p>
            <p className="mt-1">
              Faults and outside broadcasts add their station or equipment
              location here.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {view.locations.map((location) => (
              <article
                key={`${location.section}-${location.name}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--elevated)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-base font-semibold">{location.name}</p>
                  <span className="shrink-0 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--muted)]">
                    {location.section}
                  </span>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {location.section === "Outside broadcast"
                      ? "OB Name"
                      : "Fault / activity"}
                  </p>
                  <p className="text-sm font-medium">{location.title}</p>
                  {location.section === "Outside broadcast" && location.eventName && (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      OB Event Name: {location.eventName}
                    </p>
                  )}
                </div>

                <div className="mt-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${recordTone(
                      location.status,
                    )}`}
                  >
                    {humanize(location.status)}
                  </span>
                </div>

                {location.actionTaken && (
                  <p className="mt-2 text-sm">{location.actionTaken}</p>
                )}

                <p className="mt-3 text-xs text-[var(--muted)]">
                  {formatDateTime(location.occurredAt)} ·{" "}
                  {location.authorName}
                </p>
              </article>
            ))}
          </div>
        )}

        <p className="text-xs text-[var(--muted)]">
          Equipment inventory is not tracked separately. This view lists the
          configured stations and the station or equipment locations captured in
          this shift&apos;s fault and outside-broadcast records.
        </p>
      </section>
    </div>
  );
}
