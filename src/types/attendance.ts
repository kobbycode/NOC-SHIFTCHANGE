
import type {
  AttendanceLocationEvidence,
} from "./attendance-location";

export const ATTENDANCE_STATUSES = {
  PRESENT: "present",
  ABSENT: "absent",
  LATE: "late",
  EXCUSED: "excused",
  ON_LEAVE: "on_leave",
  NOT_YET_ARRIVED: "not_yet_arrived",
} as const;

export type AttendanceStatus =
  (typeof ATTENDANCE_STATUSES)[keyof typeof ATTENDANCE_STATUSES];

export const ATTENDANCE_PARTICIPATION_AUTHORITIES = {
  PRIMARY: "primary",
  TEMPORARY_AUTHORIZED: "temporary_authorized",
  /** A standing additional morning technician assigned through the pair roster. */
  STANDING_ADDITIONAL: "standing_additional",
} as const;

export type AttendanceParticipationAuthority =
  (typeof ATTENDANCE_PARTICIPATION_AUTHORITIES)[keyof typeof ATTENDANCE_PARTICIPATION_AUTHORITIES];

export interface Attendance {
  id: string;

  shiftId: string;
  technicianId: string;

  status: AttendanceStatus;

  participationAuthority:
    AttendanceParticipationAuthority;

  authorizationId: string | null;

  clockIn: string | null;
  clockOut: string | null;

  isProvisional: boolean;

  recordedAt: string;
  updatedAt: string;

  /**
   * Coarse browser presence evidence captured at the personal attendance act.
   * Absent on records written before this evidence existed, and on records
   * created by a supervisor transfer that had no personal browser act.
   */
  locationEvidence?:
    | AttendanceLocationEvidence
    | null;
}