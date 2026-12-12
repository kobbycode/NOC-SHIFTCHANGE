import { evaluateIncomingAttendanceLateness } from "./equal-technician-handover-domain";
import { DEFAULT_BROADCAST_STATIONS, type BroadcastStatus } from "@/types/shift-operations";

// ---------------------------------------------------------------------------
// Section B of the paper handover form: attendance and reporting for the
// outgoing technicians.
//
// Every time value is derived from authoritative records — the shift's
// activation and each technician's attendance record — and is never typed by
// the technician. The only entered value is the reason for late reporting,
// which the late technician records personally and which is stored as form
// data, never as attendance evidence.
// ---------------------------------------------------------------------------

export const HANDOVER_FORM_V2_SCHEMA = "handover-form-v2";
export const LATE_REASON_MAX_LENGTH = 1_000;

export class HandoverFormV2Error extends Error {
  public readonly status: number;

  constructor(message: string, status = 409) {
    super(message);
    this.name = "HandoverFormV2Error";
    this.status = status;
  }
}

export function createHandoverFormDocumentId(outgoingShiftId: string): string {
  return `form_v2_${outgoingShiftId}`;
}

export interface EqualHandoverLateReasonRecord {
  reason: string;
  recordedAt: string;
  recordedBy: string;
}

export interface EqualHandoverAttendanceRow {
  uid: string;
  name: string;
  reportedForDuty: string | null;
  reportedForDutySource: "clock_in" | "shift_join" | null;
  shiftStartedAt: string | null;
  leavingDuty: string | null;
  hoursWorked: number | null;
  lateReporting: "on_time" | "late" | "unknown";
  latenessMinutes: number | null;
  lateReason: EqualHandoverLateReasonRecord | null;
  mayRecordLateReason: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function canonical(value: unknown): string | null {
  return typeof value === "string" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
    ? value
    : null;
}

export function normalizeLateReason(value: unknown): string {
  if (typeof value !== "string") {
    throw new HandoverFormV2Error("Provide your reason for reporting late.", 400);
  }
  const reason = value.trim();
  if (!reason) {
    throw new HandoverFormV2Error("Provide your reason for reporting late.", 400);
  }
  if (reason.length > LATE_REASON_MAX_LENGTH) {
    throw new HandoverFormV2Error(
      `Your late reason must be at most ${LATE_REASON_MAX_LENGTH} characters.`,
      400,
    );
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(reason)) {
    throw new HandoverFormV2Error("Your late reason contains unsupported characters.", 400);
  }
  return reason;
}

// A stored reason is trusted only when it is shape-valid and records the same
// technician the map key names. Anything else is treated as not recorded.
function readLateReasonEntry(value: unknown, uid: string): EqualHandoverLateReasonRecord | null {
  const entry = asRecord(value);
  if (!entry || entry.recordedBy !== uid) return null;
  if (typeof entry.reason !== "string") return null;
  const reason = entry.reason.trim();
  const recordedAt = canonical(entry.recordedAt);
  if (!reason || reason.length > LATE_REASON_MAX_LENGTH || !recordedAt) return null;
  return { reason, recordedAt, recordedBy: uid };
}

export function readHandoverFormLateReasons(value: unknown): Record<string, EqualHandoverLateReasonRecord> {
  const form = asRecord(value);
  if (!form || form.schema !== HANDOVER_FORM_V2_SCHEMA) return {};
  const sectionB = asRecord(form.sectionB);
  const lateReasons = sectionB ? asRecord(sectionB.lateReasons) : null;
  if (!lateReasons) return {};
  const reasons: Record<string, EqualHandoverLateReasonRecord> = {};
  for (const [uid, entry] of Object.entries(lateReasons)) {
    const record = readLateReasonEntry(entry, uid);
    if (record) reasons[uid] = record;
  }
  return reasons;
}

// Writers fail closed on malformed stored form evidence instead of silently
// rewriting around it.
export function assertStoredHandoverForm(input: {
  value: unknown;
  outgoingShiftId: string;
}): { reasons: Record<string, EqualHandoverLateReasonRecord>; documentId: string } {
  const form = asRecord(input.value);
  if (!form || form.schema !== HANDOVER_FORM_V2_SCHEMA) {
    throw new HandoverFormV2Error(
      "The stored handover form is malformed; administrator review is required.",
    );
  }
  if (form.outgoingShiftId !== input.outgoingShiftId) {
    throw new HandoverFormV2Error(
      "The stored handover form belongs to a different shift; administrator review is required.",
    );
  }
  const sectionB = form.sectionB === undefined ? {} : asRecord(form.sectionB);
  if (!sectionB) {
    throw new HandoverFormV2Error(
      "The stored handover form is malformed; administrator review is required.",
    );
  }
  const lateReasons = sectionB.lateReasons === undefined ? {} : asRecord(sectionB.lateReasons);
  if (!lateReasons) {
    throw new HandoverFormV2Error(
      "The stored handover form is malformed; administrator review is required.",
    );
  }
  const reasons: Record<string, EqualHandoverLateReasonRecord> = {};
  for (const [uid, entry] of Object.entries(lateReasons)) {
    const record = readLateReasonEntry(entry, uid);
    if (!record) {
      throw new HandoverFormV2Error(
        "The stored handover form is malformed; administrator review is required.",
      );
    }
    reasons[uid] = record;
  }
  return { reasons, documentId: createHandoverFormDocumentId(input.outgoingShiftId) };
}

// Reported for duty is the technician's own personal record: an explicit
// clock-in when one exists, otherwise the moment they joined the shift. A
// provisional or non-present attendance record establishes nothing.
export function deriveOutgoingAttendanceRow(input: {
  uid: string;
  name: string;
  actorUid: string;
  attendance: unknown;
  shift: { scheduledStart: string | null; actualStart: string | null };
  lateReason: EqualHandoverLateReasonRecord | null;
}): EqualHandoverAttendanceRow {
  const attendance = asRecord(input.attendance);
  const personal = attendance && attendance.status === "present" && attendance.isProvisional !== true
    ? attendance
    : null;
  const clockIn = personal ? canonical(personal.clockIn) : null;
  const joinedAt = personal ? canonical(personal.recordedAt) : null;
  const reportedForDuty = clockIn ?? joinedAt;
  const leavingDuty = personal ? canonical(personal.clockOut) : null;
  const workedMs = reportedForDuty !== null && leavingDuty !== null
    ? Date.parse(leavingDuty) - Date.parse(reportedForDuty)
    : null;
  const hoursWorked = workedMs !== null && workedMs >= 0
    ? Number((workedMs / 3_600_000).toFixed(2))
    : null;

  const scheduledStart = canonical(input.shift.scheduledStart);

  let lateReporting: EqualHandoverAttendanceRow["lateReporting"] = "unknown";
  let latenessMinutes: number | null = null;
  if (reportedForDuty !== null && scheduledStart !== null) {
    const evaluation = evaluateIncomingAttendanceLateness(scheduledStart, reportedForDuty);
    lateReporting = evaluation.isLate ? "late" : "on_time";
    latenessMinutes = evaluation.isLate ? Math.max(1, Math.round(evaluation.latenessMinutes)) : 0;
  }

  return {
    uid: input.uid,
    name: input.name,
    reportedForDuty,
    reportedForDutySource: clockIn !== null ? "clock_in" : joinedAt !== null ? "shift_join" : null,
    shiftStartedAt: canonical(input.shift.actualStart),
    leavingDuty,
    hoursWorked,
    lateReporting,
    latenessMinutes,
    lateReason: input.lateReason,
    mayRecordLateReason: input.uid === input.actorUid && lateReporting === "late",
  };
}

// ---------------------------------------------------------------------------
// Section C: the broadcast status page. Every value is the latest verified
// broadcast observation already required before the handover can begin, so the
// page is read-only and always agrees with the frozen report's evidence.
// ---------------------------------------------------------------------------

export interface EqualHandoverBroadcastRow {
  stationId: string;
  stationName: string;
  status: BroadcastStatus | null;
  remark: string | null;
}

const BROADCAST_STATUSES: readonly BroadcastStatus[] = [
  "on_air",
  "off_air",
  "degraded",
  "not_verified",
];

// The paper form fixes the four brands in this order. A configured station list
// supplies the authoritative names and any extra enabled stations, which are
// listed after the fixed brands.
export function resolveBroadcastStations(
  documents: readonly unknown[],
): { id: string; name: string }[] {
  const configured = new Map<string, string>();
  for (const value of documents) {
    const data = asRecord(value);
    if (!data || typeof data.id !== "string" || typeof data.name !== "string") continue;
    const name = data.name.trim();
    if (data.enabled !== true || !name || name.length > 100) continue;
    if (!data.id || data.id.length > 512 || data.id.includes("/")) continue;
    configured.set(data.id, name);
  }
  const rows = DEFAULT_BROADCAST_STATIONS.map(({ id, name }) => ({
    id,
    name: configured.get(id) ?? name,
  }));
  const fixed = new Set<string>(DEFAULT_BROADCAST_STATIONS.map(({ id }) => id));
  const extra = [...configured.entries()]
    .filter(([id]) => !fixed.has(id))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, name]) => ({ id, name }));
  return [...rows, ...extra];
}

function latestObservation(
  value: unknown,
): {
  stationId: string;
  occurredAt: string;
  createdAt: string;
  id: string;
  status: BroadcastStatus;
  remark: string | null;
} | null {
  const event = asRecord(value);
  if (!event || event.kind !== "broadcast" || typeof event.stationId !== "string" ||
      typeof event.id !== "string" || typeof event.status !== "string" ||
      !BROADCAST_STATUSES.includes(event.status as BroadcastStatus)) {
    return null;
  }
  const occurredAt = canonical(event.occurredAt);
  const createdAt = canonical(event.createdAt);
  if (occurredAt === null || createdAt === null) return null;
  const remarks = event.remarks;
  return {
    stationId: event.stationId,
    occurredAt,
    createdAt,
    id: event.id,
    status: event.status as BroadcastStatus,
    remark: typeof remarks === "string" && remarks.trim() ? remarks.trim() : null,
  };
}

// Latest per brand by observation time, then record time, then event identity —
// the same ordering the operational record uses for a station's latest check.
export function deriveBroadcastStatusRows(input: {
  stations: readonly { id: string; name: string }[];
  events: readonly unknown[];
}): EqualHandoverBroadcastRow[] {
  const rows = new Map<string, EqualHandoverBroadcastRow>(
    input.stations.map((station) => [station.id, {
      stationId: station.id,
      stationName: station.name,
      status: null,
      remark: null,
    }]),
  );
  const latest = new Map<string, NonNullable<ReturnType<typeof latestObservation>>>();
  for (const value of input.events) {
    const observation = latestObservation(value);
    if (observation === null || !rows.has(observation.stationId)) continue;
    const previous = latest.get(observation.stationId);
    if (previous && (
      observation.occurredAt < previous.occurredAt ||
      (observation.occurredAt === previous.occurredAt && (
        observation.createdAt < previous.createdAt ||
        (observation.createdAt === previous.createdAt && observation.id <= previous.id)
      ))
    )) continue;
    latest.set(observation.stationId, observation);
  }
  for (const observation of latest.values()) {
    const row = rows.get(observation.stationId);
    if (!row) continue;
    row.status = observation.status;
    row.remark = observation.remark;
  }
  return [...rows.values()];
}

// ---------------------------------------------------------------------------
// Section D: the fault/activity page. Each recorded fault or technical activity
// is shown at its latest revision, so the incoming pair reads the current
// action and status rather than the original report.
// ---------------------------------------------------------------------------

export type EqualHandoverIncidentStatus = "open" | "investigating" | "monitoring" | "resolved";

export interface EqualHandoverFaultActivityRow {
  recordId: string;
  title: string;
  description: string;
  occurredAt: string;
  actionTaken: string;
  status: EqualHandoverIncidentStatus;
}

const INCIDENT_STATUSES: readonly EqualHandoverIncidentStatus[] = [
  "open",
  "investigating",
  "monitoring",
  "resolved",
];

function readIncident(value: unknown): { row: EqualHandoverFaultActivityRow; revision: number } | null {
  const event = asRecord(value);
  if (!event || event.kind !== "incident" || typeof event.recordId !== "string" || !event.recordId ||
      typeof event.title !== "string" || !event.title.trim() ||
      typeof event.description !== "string" || !event.description.trim() ||
      typeof event.actionTaken !== "string" || typeof event.status !== "string" ||
      !INCIDENT_STATUSES.includes(event.status as EqualHandoverIncidentStatus) ||
      !Number.isSafeInteger(event.revision) || (event.revision as number) < 1) {
    return null;
  }
  const occurredAt = canonical(event.occurredAt);
  if (occurredAt === null) return null;
  return {
    revision: event.revision as number,
    row: {
      recordId: event.recordId,
      title: event.title.trim(),
      description: event.description.trim(),
      occurredAt,
      actionTaken: event.actionTaken.trim(),
      status: event.status as EqualHandoverIncidentStatus,
    },
  };
}

// Latest revision per record, in chronological detection order.
export function deriveFaultActivityRows(events: readonly unknown[]): EqualHandoverFaultActivityRow[] {
  const latest = new Map<string, { row: EqualHandoverFaultActivityRow; revision: number }>();
  for (const value of events) {
    const incident = readIncident(value);
    if (incident === null) continue;
    const previous = latest.get(incident.row.recordId);
    if (previous && previous.revision >= incident.revision) continue;
    latest.set(incident.row.recordId, incident);
  }
  return [...latest.values()]
    .map(({ row }) => row)
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.recordId.localeCompare(b.recordId));
}

// ---------------------------------------------------------------------------
// Section E: the outside-broadcast page. Each declaration or update is shown at
// its latest revision, so the incoming pair reads the current running state,
// location and technical issues rather than the original report.
// ---------------------------------------------------------------------------

export type EqualHandoverOutsideBroadcastStatus = "planned" | "running" | "ended" | "cancelled";

export interface EqualHandoverOutsideBroadcastRow {
  recordId: string;
  title: string;
  eventName: string;
  location: string;
  runningStatus: EqualHandoverOutsideBroadcastStatus;
  technicalIssues: string;
  remarks: string;
  occurredAt: string;
}

const OUTSIDE_BROADCAST_STATUSES: readonly EqualHandoverOutsideBroadcastStatus[] = [
  "planned",
  "running",
  "ended",
  "cancelled",
];

function readOutsideBroadcast(
  value: unknown,
): { row: EqualHandoverOutsideBroadcastRow; revision: number; occurredAt: string } | null {
  const event = asRecord(value);
  if (!event || event.kind !== "outside_broadcast" ||
      typeof event.recordId !== "string" || !event.recordId ||
      typeof event.title !== "string" || !event.title.trim() ||
      typeof event.location !== "string" || !event.location.trim() ||
      typeof event.technicalIssues !== "string" || typeof event.runningStatus !== "string" ||
      !OUTSIDE_BROADCAST_STATUSES.includes(event.runningStatus as EqualHandoverOutsideBroadcastStatus) ||
      !Number.isSafeInteger(event.revision) || (event.revision as number) < 1) {
    return null;
  }
  const occurredAt = canonical(event.occurredAt);
  if (occurredAt === null) return null;
  return {
    revision: event.revision as number,
    occurredAt,
    row: {
      recordId: event.recordId,
      title: event.title.trim(),
      eventName: typeof event.eventName === "string" ? event.eventName.trim() : "",
      location: event.location.trim(),
      runningStatus: event.runningStatus as EqualHandoverOutsideBroadcastStatus,
      technicalIssues: event.technicalIssues.trim(),
      remarks: typeof event.remarks === "string" ? event.remarks.trim() : "",
      occurredAt,
    },
  };
}

// Latest revision per record, in chronological report order.
export function deriveOutsideBroadcastRows(
  events: readonly unknown[],
): EqualHandoverOutsideBroadcastRow[] {
  const latest = new Map<
    string,
    { row: EqualHandoverOutsideBroadcastRow; revision: number; occurredAt: string }
  >();
  for (const value of events) {
    const declaration = readOutsideBroadcast(value);
    if (declaration === null) continue;
    const previous = latest.get(declaration.row.recordId);
    if (previous && previous.revision >= declaration.revision) continue;
    latest.set(declaration.row.recordId, declaration);
  }
  return [...latest.values()]
    .sort((a, b) =>
      a.occurredAt.localeCompare(b.occurredAt) || a.row.recordId.localeCompare(b.row.recordId))
    .map(({ row }) => row);
}

// ---------------------------------------------------------------------------
// Section F: pending tasks. The outgoing technicians' unfinished tasks, each
// shown under its own title with the task description and the technicians
// currently responsible.
// ---------------------------------------------------------------------------

export interface EqualHandoverPendingTaskRow {
  taskId: string;
  item: string;
  task: string;
  assignedTo: string[];
}

const PENDING_TASK_STATUSES: readonly string[] = ["open", "in_progress", "pending_verification"];

function readPendingTask(
  value: unknown,
): { row: EqualHandoverPendingTaskRow; createdAt: string } | null {
  const task = asRecord(value);
  if (!task || typeof task.id !== "string" || !task.id ||
      typeof task.title !== "string" || !task.title.trim() ||
      typeof task.description !== "string" ||
      typeof task.status !== "string" || !PENDING_TASK_STATUSES.includes(task.status)) {
    return null;
  }
  const createdAt = canonical(task.createdAt);
  return {
    createdAt: createdAt ?? "",
    row: {
      taskId: task.id,
      item: task.title.trim(),
      task: task.description.trim(),
      assignedTo: [],
    },
  };
}

export function derivePendingTaskRows(input: {
  tasks: readonly unknown[];
  assignments: readonly unknown[];
  technicianNames: Readonly<Record<string, string>>;
}): EqualHandoverPendingTaskRow[] {
  const rows = new Map<string, { row: EqualHandoverPendingTaskRow; createdAt: string }>();
  for (const value of input.tasks) {
    const task = readPendingTask(value);
    if (task === null || rows.has(task.row.taskId)) continue;
    rows.set(task.row.taskId, task);
  }
  const assigned = new Map<string, Set<string>>();
  for (const value of input.assignments) {
    const assignment = asRecord(value);
    if (!assignment || typeof assignment.taskId !== "string" ||
        typeof assignment.technicianId !== "string" || !assignment.technicianId ||
        assignment.responsibilityStatus === "released" || !rows.has(assignment.taskId)) continue;
    const technicians = assigned.get(assignment.taskId) ?? new Set<string>();
    technicians.add(assignment.technicianId);
    assigned.set(assignment.taskId, technicians);
  }
  for (const [taskId, technicians] of assigned) {
    const row = rows.get(taskId)?.row;
    if (!row) continue;
    row.assignedTo = [...technicians]
      .map((uid) => {
        const name = input.technicianNames[uid];
        return typeof name === "string" && name.trim() ? name.trim() : "Unnamed technician";
      })
      .sort((a, b) => a.localeCompare(b));
  }
  return [...rows.values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.row.taskId.localeCompare(b.row.taskId))
    .map(({ row }) => row);
}
