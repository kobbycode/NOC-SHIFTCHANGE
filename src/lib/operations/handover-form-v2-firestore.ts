import "server-only";

import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getOperationalCollections } from "./collections";
import { evaluateIncomingAttendanceLateness } from "./equal-technician-handover-domain";
import { readActivePermanentPairTechnicianIds } from "./next-shift-authorization-domain";
import {
  HANDOVER_FORM_V2_SCHEMA,
  HandoverFormV2Error,
  assertStoredHandoverForm,
  createHandoverFormDocumentId,
  normalizeLateReason,
  type EqualHandoverLateReasonRecord,
} from "./handover-form-v2-domain";

// ---------------------------------------------------------------------------
// The only entered Section B value: an outgoing technician's own reason for
// reporting late. The actor is always the verified session technician, the
// lateness itself is re-derived from that technician's attendance record, and
// only form data is written — never attendance evidence, never the shift.
// ---------------------------------------------------------------------------

export interface RecordedLateReason {
  lateReason: EqualHandoverLateReasonRecord;
  reportedForDuty: string;
  latenessMinutes: number;
}

function identifier(value: unknown, label: string, max = 128): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > max ||
      value.trim() !== value || value.includes("/") || value === "." || value === "..") {
    throw new HandoverFormV2Error(`Invalid ${label}.`, 400);
  }
}

function canonical(value: unknown): string | null {
  return typeof value === "string" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
    ? value
    : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export async function recordOutgoingLateReason(input: {
  outgoingShiftId: string;
  actorUid: string;
  lateReason: unknown;
}): Promise<RecordedLateReason> {
  identifier(input.outgoingShiftId, "outgoing shift identifier", 512);
  identifier(input.actorUid, "account identifier");

  const { db, shifts, shiftAttendance, technicianPairs, handoverFormsV2 } = getOperationalCollections();
  const users = db.collection("users");
  const shiftId = input.outgoingShiftId;
  const actorRef = users.doc(input.actorUid);
  const shiftRef = shifts.doc(shiftId);
  const attendanceRef = shiftAttendance.doc(`${shiftId}_${input.actorUid}`);
  const formRef = handoverFormsV2.doc(createHandoverFormDocumentId(shiftId));

  return db.runTransaction(async (transaction) => {
    const [actorSnapshot, shiftSnapshot, attendanceSnapshot, formSnapshot] = await Promise.all([
      transaction.get(actorRef),
      transaction.get(shiftRef),
      transaction.get(attendanceRef),
      transaction.get(formRef),
    ]);

    const actor = actorSnapshot.data();
    if (!actor || actor.status !== "active" || actor.statusOperation != null ||
        actor.mustChangePassword === true || actor.role !== "technician") {
      throw new HandoverFormV2Error("Your account is not authorized to record this handover form.", 403);
    }

    const shift = shiftSnapshot.data();
    if (!shift) throw new HandoverFormV2Error("The outgoing shift was not found.", 404);
    const scheduledStart = canonical(shift.scheduledStart);
    const permanentPairId = shift.permanentPairId;
    identifier(permanentPairId, "permanent pair identifier");
    const primaryIds = Array.isArray(shift.primaryTechnicianIds) ? shift.primaryTechnicianIds : [];
    if (shift.status !== "handover_pending" || scheduledStart === null ||
        primaryIds.length !== 2 || primaryIds[0] === primaryIds[1]) {
      throw new HandoverFormV2Error(
        "This shift is not in a handover where you can record Section B.",
        409,
      );
    }
    if (!primaryIds.includes(input.actorUid)) {
      throw new HandoverFormV2Error(
        "Only an outgoing permanent-pair technician may record Section B.",
        403,
      );
    }

    const pairSnapshot = await transaction.get(technicianPairs.doc(permanentPairId));
    let pairIds: readonly string[];
    try {
      pairIds = readActivePermanentPairTechnicianIds(pairSnapshot.data(), permanentPairId);
    } catch {
      throw new HandoverFormV2Error(
        "The shift's permanent technician pair is unavailable; administrator review is required.",
        409,
      );
    }
    if (!pairIds.includes(input.actorUid) || !primaryIds.every((uid: unknown) => pairIds.includes(uid as string))) {
      throw new HandoverFormV2Error(
        "Only an outgoing permanent-pair technician may record Section B.",
        403,
      );
    }

    const attendance = attendanceSnapshot.data();
    if (!attendance || attendance.id !== `${shiftId}_${input.actorUid}` ||
        attendance.shiftId !== shiftId || attendance.technicianId !== input.actorUid ||
        attendance.status !== "present" || attendance.isProvisional !== false) {
      throw new HandoverFormV2Error(
        "A confirmed personal attendance record is required before Section B can be recorded.",
        409,
      );
    }
    const reportedForDuty = canonical(attendance.clockIn) ?? canonical(attendance.recordedAt);
    if (reportedForDuty === null) {
      throw new HandoverFormV2Error(
        "Your attendance record has no usable reporting time; administrator review is required.",
        409,
      );
    }
    const lateness = evaluateIncomingAttendanceLateness(scheduledStart, reportedForDuty);
    if (!lateness.isLate) {
      throw new HandoverFormV2Error(
        "Your recorded reporting time is not late, so no late reason can be recorded.",
        409,
      );
    }

    const reason = normalizeLateReason(input.lateReason);
    const now = new Date().toISOString();
    const existing = formSnapshot.exists ? formSnapshot.data() ?? null : null;
    const stored = existing === null
      ? { reasons: {} as Record<string, EqualHandoverLateReasonRecord> }
      : assertStoredHandoverForm({ value: existing, outgoingShiftId: shiftId });
    const entry: EqualHandoverLateReasonRecord = {
      reason,
      recordedAt: now,
      recordedBy: input.actorUid,
    };
    const createdAt = existing !== null && canonical(existing.createdAt) !== null
      ? existing.createdAt as string
      : now;
    const formRecord = {
      schema: HANDOVER_FORM_V2_SCHEMA,
      id: formRef.id,
      outgoingShiftId: shiftId,
      sectionB: {
        ...(asRecord(existing?.sectionB) ?? {}),
        lateReasons: { ...stored.reasons, [input.actorUid]: entry },
      },
      createdAt,
      updatedAt: now,
    };

    if (existing === null) transaction.create(formRef, formRecord);
    else transaction.set(formRef, formRecord);

    const auditId = `audit_${createHash("sha256")
      .update(JSON.stringify({ formId: formRef.id, actorUid: input.actorUid, reason, recordedAt: now }))
      .digest("hex").slice(0, 40)}`;
    transaction.create(db.collection("audit_logs").doc(auditId), {
      id: auditId,
      action: "EQUAL_SHIFT_HANDOVER_FORM_LATE_REASON_RECORDED_V2",
      protocol: "equal-handover-v2",
      actorUid: input.actorUid,
      outgoingShiftId: shiftId,
      formId: formRef.id,
      scheduledStart,
      reportedForDuty,
      latenessMinutes: Math.max(1, Math.round(lateness.latenessMinutes)),
      lateReason: reason,
      recordedAt: now,
      createdAt: FieldValue.serverTimestamp(),
    });
    transaction.update(actorRef, { lastOperationalActivityAt: FieldValue.serverTimestamp() });

    return {
      lateReason: entry,
      reportedForDuty,
      latenessMinutes: Math.max(1, Math.round(lateness.latenessMinutes)),
    };
  });
}
