import type { ShiftType } from "./shift";

export const STANDING_ADDITIONAL_TECHNICIAN_STATUSES = {
  ACTIVE: "active",
  REMOVED: "removed",
} as const;

export type StandingAdditionalTechnicianStatus =
  (typeof STANDING_ADDITIONAL_TECHNICIAN_STATUSES)[keyof typeof STANDING_ADDITIONAL_TECHNICIAN_STATUSES];

/**
 * A technician who is standing-assigned to the morning shifts of one permanent
 * pair. This roster is organizational configuration only: it never widens the
 * permanent pair (`technicianIds`), and removal only stops future morning shift
 * assignment — historical shifts and handovers keep their own snapshots.
 */
export interface StandingAdditionalTechnician {
  /** Deterministic document id `${pairId}_${technicianUid}`. */
  id: string;
  pairId: string;
  technicianUid: string;
  technicianName?: string;
  /** Standing additional assignment exists for morning shifts only. By default technicians are assigned Monday-Friday. Supervisors can optionally include Saturday and/or Sunday by selecting those days in the UI. */
  shiftType: Extract<ShiftType, "morning">;
  /** Days of the week this technician should be assigned. Default: weekdays. */
  daysOfWeek: readonly [
    "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun",
  ] | readonly ["mon" | "tue" | "wed" | "thu" | "fri"];
  status: StandingAdditionalTechnicianStatus;
  addedBy: string;
  addedAt: string;
  removedBy: string | null;
  removedAt: string | null;
  updatedAt: string;
  revision: number;
}

export interface StandingAdditionalTechnicianView extends StandingAdditionalTechnician {
  fullName: string;
}

export const SHIFT_MEMBER_ABSENCE_STATUSES = {
  ACTIVE: "active",
  CLEARED: "cleared",
} as const;

export type ShiftMemberAbsenceStatus =
  (typeof SHIFT_MEMBER_ABSENCE_STATUSES)[keyof typeof SHIFT_MEMBER_ABSENCE_STATUSES];

/**
 * Per-shift (per-date) absence declaration for an assigned morning technician.
 * It is deliberately separate from the standing additional roster: marking a
 * technician absent for one shift never removes their standing membership, and
 * clearing/expiring the declaration is per shift only.
 */
export interface ShiftMemberAbsence {
  /** Deterministic document id `${shiftId}_${technicianUid}`. */
  id: string;
  shiftId: string;
  technicianUid: string;
  technicianName?: string;
  pairId: string;
  status: ShiftMemberAbsenceStatus;
  reason: string;
  markedBy: string;
  markedAt: string;
  clearedBy: string | null;
  clearedAt: string | null;
  updatedAt: string;
  revision: number;
}
