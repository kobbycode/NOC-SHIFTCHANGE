import "server-only";

import type { AppUser } from "@/types/auth";

import type { ShiftOperationEvent } from "@/types/shift-operations";

import { getShiftOperations } from "./shift-operations";

type IncidentEvent = Extract<ShiftOperationEvent, { kind: "incident" }>;
type OutsideBroadcastEvent = Extract<ShiftOperationEvent, { kind: "outside_broadcast" }>;
type NoObEvent = Extract<ShiftOperationEvent, { kind: "no_ob" }>;

export interface StationRecordRow {
  name: string;
  status: string | null;
  occurredAt: string | null;
  authorName: string | null;
  remarks: string;
}

export interface EquipmentLocationRow {
  name: string;
  section: "Fault / activity" | "Outside broadcast";
  title: string;
  eventName: string;
  status: string;
  actionTaken: string;
  occurredAt: string;
  authorName: string;
}

export interface TechnicianSectionsRecordView {
  stations: StationRecordRow[];
  incidents: {
    title: string;
    severity: string;
    status: string;
    location: string;
    actionTaken: string;
    occurredAt: string;
    authorName: string;
  }[];
  outsideBroadcasts: {
    title: string;
    eventName: string;
    location: string;
    runningStatus: string;
    technicalIssues: string;
    remarks: string;
    occurredAt: string;
    authorName: string;
  }[];
  noOb: {
    occurredAt: string;
    remarks: string;
    authorName: string;
  } | null;
  equipment: EquipmentLocationRow[];
  counts: {
    broadcastVerified: number;
    broadcastTotal: number;
    incidents: number;
    outsideBroadcasts: number;
    noOb: number;
    equipment: number;
  };
  missingStations: string[];
  outsideBroadcastCompleteness: string;
  recordsRecorded: number;
  updatedAt: string | null;
}

export interface TechnicianEquipmentView {
  stations: {
    name: string;
    status: string | null;
    occurredAt: string | null;
    authorName: string | null;
  }[];
  locations: EquipmentLocationRow[];
  counts: {
    verifiedStations: number;
    totalStations: number;
    locations: number;
    outsideBroadcasts: number;
  };
}

function newestFirst<T extends { occurredAt: string; createdAt: string; id: string }>(
  events: T[],
): T[] {
  return [...events].sort(
    (a, b) =>
      b.occurredAt.localeCompare(a.occurredAt) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
}

function isVerified(status: string | null): boolean {
  return status === "on_air" || status === "off_air" || status === "degraded";
}

// One row per distinct equipment/location captured in a fault or OB record.
// The newest event for a location wins, so a later update refreshes its status
// and issues rather than surfacing the original report again.
function deriveEquipmentLocations(
  events: readonly ShiftOperationEvent[],
): EquipmentLocationRow[] {
  const byLocation = new Map<
    string,
    EquipmentLocationRow & { createdAt: string }
  >();

  for (const event of events) {
    if (event.kind !== "incident" && event.kind !== "outside_broadcast") continue;

    const name = event.location.trim();

    if (!name) continue;

    const key = name.toLowerCase();
    const existing = byLocation.get(key);

    if (
      existing &&
      (existing.occurredAt.localeCompare(event.occurredAt) > 0 ||
        (existing.occurredAt === event.occurredAt &&
          existing.createdAt.localeCompare(event.createdAt) > 0))
    ) {
      continue;
    }

    byLocation.set(key, {
      name,
      section: event.kind === "incident" ? "Fault / activity" : "Outside broadcast",
      title: event.title,
      eventName: event.kind === "outside_broadcast" ? event.eventName ?? "" : "",
      status: event.kind === "incident" ? event.status : event.runningStatus,
      actionTaken: event.kind === "incident" ? event.actionTaken : event.technicalIssues,
      occurredAt: event.occurredAt,
      authorName: event.authorName,
      createdAt: event.createdAt,
    });
  }

  return [...byLocation.values()]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .map((row) => ({
      name: row.name,
      section: row.section,
      title: row.title,
      eventName: row.eventName,
      status: row.status,
      actionTaken: row.actionTaken,
      occurredAt: row.occurredAt,
      authorName: row.authorName,
    }));
}

export async function getTechnicianSectionsRecord(
  actor: AppUser,
  shiftId: string,
): Promise<TechnicianSectionsRecordView> {
  const view = await getShiftOperations(actor, shiftId);

  const stations: StationRecordRow[] = view.broadcast.map((row) => {
    const observation = row.observation;

    return {
      name: row.stationName,
      status: observation?.kind === "broadcast" ? observation.status : null,
      occurredAt: observation?.occurredAt ?? null,
      authorName: observation?.authorName ?? null,
      remarks: observation?.kind === "broadcast" ? observation.remarks : "",
    };
  });

  const incidents = newestFirst(
    view.latest.filter((event): event is IncidentEvent => event.kind === "incident"),
  );
  const outsideBroadcasts = newestFirst(
    view.latest.filter(
      (event): event is OutsideBroadcastEvent => event.kind === "outside_broadcast",
    ),
  );
  const noOb = newestFirst(
    view.latest.filter((event): event is NoObEvent => event.kind === "no_ob"),
  )[0];

  const updatedAt =
    view.events.length === 0
      ? null
      : view.events
          .map((event) => event.createdAt)
          .reduce((latest, value) => (value.localeCompare(latest) > 0 ? value : latest));

  const equipment = deriveEquipmentLocations(view.latest);

  return {
    stations,
    incidents: incidents.map((event) => ({
      title: event.title,
      severity: event.severity,
      status: event.status,
      location: event.location,
      actionTaken: event.actionTaken,
      occurredAt: event.occurredAt,
      authorName: event.authorName,
    })),
    outsideBroadcasts: outsideBroadcasts.map((event) => ({
      title: event.title,
      eventName: event.eventName ?? "",
      location: event.location,
      runningStatus: event.runningStatus,
      technicalIssues: event.technicalIssues,
      remarks: event.remarks,
      occurredAt: event.occurredAt,
      authorName: event.authorName,
    })),
    noOb: noOb
      ? {
          occurredAt: noOb.occurredAt,
          remarks: noOb.remarks,
          authorName: noOb.authorName,
        }
      : null,
    equipment,
    counts: {
      broadcastVerified: view.broadcast.filter((row) =>
        row.observation?.kind === "broadcast"
          ? isVerified(row.observation.status)
          : false,
      ).length,
      broadcastTotal: view.broadcast.length,
      incidents: incidents.length,
      outsideBroadcasts: outsideBroadcasts.length,
      noOb: noOb ? 1 : 0,
      equipment: equipment.length,
    },
    missingStations: view.completeness.broadcastMissing,
    outsideBroadcastCompleteness: view.completeness.outsideBroadcast,
    recordsRecorded: view.latest.length,
    updatedAt,
  };
}

export async function getTechnicianEquipmentView(
  actor: AppUser,
  shiftId: string,
): Promise<TechnicianEquipmentView> {
  const view = await getShiftOperations(actor, shiftId);

  const stations = view.broadcast.map((row) => ({
    name: row.stationName,
    status: row.observation?.kind === "broadcast" ? row.observation.status : null,
    occurredAt: row.observation?.occurredAt ?? null,
    authorName: row.observation?.authorName ?? null,
  }));

  const locations = deriveEquipmentLocations(view.latest);
  const outsideBroadcasts = view.latest.filter(
    (event) => event.kind === "outside_broadcast",
  ).length;

  return {
    stations,
    locations,
    counts: {
      verifiedStations: stations.filter((station) => isVerified(station.status)).length,
      totalStations: stations.length,
      locations: locations.length,
      outsideBroadcasts,
    },
  };
}
