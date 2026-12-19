import "server-only";
import { getOperationalCollections, GLOBAL_OPERATIONAL_SHIFT_CONTROL_ID } from "./collections";
import { prepareTechnicianSchedule } from "./prepare-technician-schedule";
import { joinShift } from "./join-shift";
import { markAssignmentActivity } from "./assignment-transaction";
import { coverageScope, morningCoverageState } from "@/lib/scheduling/morning-coverage";
import { getMorningCoverage } from "./morning-coverage-store";

export async function getCurrentMorningCoverage() {
  const { operationalShiftControl } = getOperationalCollections();
  const control = (await operationalShiftControl.doc(GLOBAL_OPERATIONAL_SHIFT_CONTROL_ID).get()).data();
  if (control?.slotStatus !== "consumed" || typeof control.shiftId !== "string") return null;
  return getMorningCoverageForShift(control.shiftId);
}

export async function getMorningCoverageForShift(shiftId: string) {
  if (!shiftId || shiftId.includes("/") || shiftId.length > 512) return null;
  const { shifts, shiftAttendance, shiftMemberAbsences } = getOperationalCollections();
  const shift = (await shifts.doc(shiftId).get()).data();
  if (!shift || !["scheduled", "active", "handover_pending"].includes(shift.status) ||
      typeof shift.scheduledStart !== "string" || typeof shift.scheduledEnd !== "string") return null;
  if (shift.status === "active" && Date.now() >= Date.parse(shift.scheduledEnd)) return null;
  const scope = coverageScope(shift.shiftType, shift.scheduledStart);
  if (!scope) return null;
  const roster = await getMorningCoverage();
  const ids = new Set((scope.kind === "weekday" ? roster.weekdays :
    roster.weekends.filter(entry => entry.date === scope.date)).map(entry => entry.technicianUid));
  const people = roster.eligible.filter(person => ids.has(person.uid));
  const entries = await Promise.all(people.map(async person => {
    const id = `${shiftId}_${person.uid}`;
    const [attendance, absence] = await Promise.all([shiftAttendance.doc(id).get(), shiftMemberAbsences.doc(id).get()]);
    return { ...person, state: attendance.exists ? "present" : absence.data()?.status === "active" ? "absent" : "expected" };
  }));
  return { shiftId, date: scope.date, entries };
}

/** Materialize a configured morning assignment when it is first needed.
 * Attendance is recorded separately by the normal shift-join workflow.
 */
export async function prepareMorningCoverage(input: {
  technicianUid: string; absence?: { markedBy: string; reason: string; shiftId: string };
}): Promise<{ shiftId: string | null; state: "not_eligible" | "absent" | "present" | "ready" }> {
  const { db, shifts, shiftMembers, shiftAttendance, shiftMemberAbsences, technicianSchedules,
    operationalShiftControl, technicianPairs } = getOperationalCollections();
  const uid = input.technicianUid;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Error("Invalid technician.");
  return db.runTransaction(async transaction => {
    const control = await transaction.get(operationalShiftControl.doc(GLOBAL_OPERATIONAL_SHIFT_CONTROL_ID));
    const shiftId = control.data()?.shiftId;
    if (control.data()?.slotStatus !== "consumed" || typeof shiftId !== "string") return { shiftId: null, state: "not_eligible" };
    if (input.absence && input.absence.shiftId !== shiftId) throw new Error("The current shift has changed. Refresh and try again.");
    const shift = (await transaction.get(shifts.doc(shiftId))).data();
    if (!shift || shift.status !== "active" || typeof shift.scheduledStart !== "string" ||
        typeof shift.scheduledEnd !== "string") return { shiftId: null, state: "not_eligible" };
    const scope = coverageScope(shift.shiftType, shift.scheduledStart);
    const now = new Date();
    const activeStart = typeof shift.actualStart === "string" ? shift.actualStart : shift.scheduledStart;
    if (!scope || !Number.isFinite(Date.parse(activeStart)) || !Number.isFinite(Date.parse(shift.scheduledEnd)) ||
        now.getTime() < Date.parse(activeStart) || now.getTime() >= Date.parse(shift.scheduledEnd)) {
      return { shiftId: null, state: "not_eligible" };
    }
    const coverageRef = scope.kind === "weekday"
      ? db.collection("morning_coverage_roster").doc(uid)
      : db.collection("weekend_morning_coverage").doc(`${scope.date}_${uid}`);
    const memberRef = shiftMembers.doc(`${shiftId}_${uid}`);
    const attendanceRef = shiftAttendance.doc(`${shiftId}_${uid}`);
    const absenceRef = shiftMemberAbsences.doc(`${shiftId}_${uid}`);
    const scheduleRef = technicianSchedules.doc(uid);
    const [coverage, user, pairs, member, attendance, absence, schedule] = await Promise.all([
      transaction.get(coverageRef), transaction.get(db.collection("users").doc(uid)),
      transaction.get(technicianPairs.where("status", "==", "active")),
      transaction.get(memberRef), transaction.get(attendanceRef),
      transaction.get(absenceRef), transaction.get(scheduleRef),
    ]);
    const state = morningCoverageState({
      listed: coverage.data()?.status === "active",
      activeTechnician: user.data()?.role === "technician" && user.data()?.status === "active",
      paired: pairs.docs.some(pair => Array.isArray(pair.data().technicianIds) && pair.data().technicianIds.includes(uid)),
      hasAttendance: attendance.exists, markedAbsent: absence.data()?.status === "active",
    });
    if (state === "not_eligible") return { shiftId: null, state };
    if (state === "present") {
      if (input.absence) throw new Error("Attendance is already recorded. Use the attendance review process for corrections.");
      return { shiftId, state };
    }
    if (state === "absent") return { shiftId, state };
    if (member.exists && (member.data()?.role !== "additional" || member.data()?.leftAt !== null)) {
      throw new Error("The shift membership needs review.");
    }
    if (!member.exists) {
      const timestamp = now.toISOString();
      const prepared = prepareTechnicianSchedule({ shiftId, technicianUid: uid,
        scheduledStart: shift.scheduledStart, scheduledEnd: shift.scheduledEnd,
        updatedAt: timestamp, entryStatus: "active", scheduleExists: schedule.exists, scheduleData: schedule.data() });
      transaction.create(memberRef, { id: memberRef.id, shiftId, technicianId: uid, role: "additional",
        technicianName: user.data()?.fullName ?? uid, pairId: shift.permanentPairId,
        joinedAt: timestamp, leftAt: null });
      transaction.set(scheduleRef, prepared);
      markAssignmentActivity(transaction, uid);
    }
    if (input.absence) {
      const timestamp = now.toISOString();
      transaction.set(absenceRef, { shiftId, technicianUid: uid, technicianName: user.data()?.fullName ?? uid,
        pairId: shift.permanentPairId, status: "active", reason: input.absence.reason,
        markedBy: input.absence.markedBy, markedAt: timestamp, clearedBy: null, clearedAt: null,
        updatedAt: timestamp, revision: (absence.data()?.revision ?? 0) + 1 });
      return { shiftId, state: "absent" };
    }
    return { shiftId, state: "ready" };
  });
}

export async function checkInMorningCoverage(technicianUid: string) {
  const result = await prepareMorningCoverage({ technicianUid });
  if (result.state !== "ready" || !result.shiftId) return result;
  try {
    await joinShift({ shiftId: result.shiftId, actorUid: technicianUid });
  } catch (error) {
    const { shiftAttendance } = getOperationalCollections();
    if (!(await shiftAttendance.doc(`${result.shiftId}_${technicianUid}`).get()).exists) throw error;
  }
  return { shiftId: result.shiftId, state: "present" as const, recorded: true };
}
