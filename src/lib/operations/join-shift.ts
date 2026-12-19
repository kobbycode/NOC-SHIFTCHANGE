import "server-only";

import {
  FieldValue,
} from "firebase-admin/firestore";

import {
  SHIFT_MEMBER_ROLES,
} from "@/types/shift";

import {
  ATTENDANCE_PARTICIPATION_AUTHORITIES,
  type Attendance,
} from "@/types/attendance";

import type {
  NextShiftAuthorization,
} from "@/types/next-shift-authorization";

import type {
  AttendanceLocationEvidence,
} from "@/types/attendance-location";

import {
  getOperationalCollections,
  GLOBAL_OPERATIONAL_SHIFT_CONTROL_ID,
} from "./collections";

import {
  AssignmentOperationError,
  markAssignmentActivity,
} from "./assignment-transaction";

import {
  evaluateAssignmentEligibility,
} from "./assignment-eligibility";

import {
  createNextShiftAuthorizationDocumentId,
  NextShiftAuthorizationDomainError,
  readActivePermanentPairTechnicianIds,
} from "./next-shift-authorization-domain";

import {
  assertPrimaryTechnicianCanJoinShift,
  assertStandingAdditionalTechnicianCanJoinShift,
  assertTemporaryTechnicianCanJoinShift,
  createShiftAttendanceRecord,
  ShiftJoinDomainError,
  validateActiveShiftJoinContext,
} from "./shift-join-domain";

import {
  prepareTechnicianSchedule,
} from "./prepare-technician-schedule";

import {
  notificationsEnabled,
  writeOutboxEntries,
} from "@/lib/notifications/notification-outbox";

import {
  shiftStartedIntents,
} from "@/lib/notifications/notification-hooks";

export interface JoinShiftInput {
  shiftId: string;
  actorUid: string;
  locationEvidence?: AttendanceLocationEvidence | null;
}

function mapDomainError(error: unknown): never {
  if (
    error instanceof ShiftJoinDomainError ||
    error instanceof NextShiftAuthorizationDomainError
  ) {
    throw new AssignmentOperationError(
      error.message,
      error.status
    );
  }

  throw error;
}

export async function joinShift(
  input: JoinShiftInput
): Promise<Attendance> {
  const { shiftId, actorUid } = input;

  if (
    typeof shiftId !== "string" ||
    !shiftId.trim() ||
    shiftId !== shiftId.trim() ||
    shiftId.length > 512 ||
    shiftId.includes("/") ||
    typeof actorUid !== "string" ||
    !actorUid.trim() ||
    actorUid !== actorUid.trim() ||
    actorUid.length > 128 ||
    actorUid.includes("/")
  ) {
    throw new AssignmentOperationError(
      "Please provide valid shift join details.",
      400
    );
  }

  const {
    db,
    shifts,
    shiftMembers,
    shiftAttendance,
    shiftMemberAbsences,
    technicianSchedules,
    operationalShiftControl,
    technicianPairs,
    technicianPairMemberships,
    nextShiftAuthorizations,
  } = getOperationalCollections();

  const actorRef = db
    .collection("users")
    .doc(actorUid);
  const shiftRef = shifts.doc(shiftId);
  const controlRef = operationalShiftControl.doc(
    GLOBAL_OPERATIONAL_SHIFT_CONTROL_ID
  );
  const attendanceRef = shiftAttendance.doc(
    `${shiftId}_${actorUid}`
  );
  const auditRef = db
    .collection("audit_logs")
    .doc();

  return db.runTransaction(
    async (transaction): Promise<Attendance> => {
      const [
        actorSnapshot,
        shiftSnapshot,
        controlSnapshot,
        attendanceSnapshot,
      ] = await Promise.all([
        transaction.get(actorRef),
        transaction.get(shiftRef),
        transaction.get(controlRef),
        transaction.get(attendanceRef),
      ]);

      if (!actorSnapshot.exists) {
        throw new AssignmentOperationError(
          "The technician account was not found.",
          403
        );
      }

      const actorProfile = actorSnapshot.data();
      const eligibility =
        evaluateAssignmentEligibility(actorProfile);

      if (!eligibility.eligible) {
        throw new AssignmentOperationError(
          eligibility.message ??
            "The technician is not eligible to join this shift.",
          403
        );
      }

      if (actorProfile?.role !== "technician") {
        throw new AssignmentOperationError(
          "Only technicians can join shifts.",
          403
        );
      }

      if (!shiftSnapshot.exists) {
        throw new AssignmentOperationError(
          "The selected shift was not found.",
          404
        );
      }

      if (attendanceSnapshot.exists) {
        throw new AssignmentOperationError(
          "You have already joined this shift.",
          409
        );
      }

      const shift = shiftSnapshot.data();
      const shiftPairId = shift?.permanentPairId;

      if (
        typeof shiftPairId !== "string" ||
        !shiftPairId.trim() ||
        shiftPairId.includes("/")
      ) {
        throw new AssignmentOperationError(
          "The active shift has invalid permanent-pair information.",
          409
        );
      }

      const existingShift = shift as NonNullable<typeof shift>;

      const pairRef = technicianPairs.doc(shiftPairId);
      const pairSnapshot =
        await transaction.get(pairRef);

      if (!pairSnapshot.exists) {
        throw new AssignmentOperationError(
          "The active shift's permanent pair was not found.",
          409
        );
      }

      const pair = pairSnapshot.data();
      let pairTechnicianIds: [string, string];

      try {
        pairTechnicianIds =
          readActivePermanentPairTechnicianIds(
            pair,
            shiftPairId
          );
      } catch (error) {
        mapDomainError(error);
      }

      const firstPairReservationRef =
        technicianPairMemberships.doc(
          pairTechnicianIds[0]
        );
      const secondPairReservationRef =
        technicianPairMemberships.doc(
          pairTechnicianIds[1]
        );

      const [
        firstPairReservationSnapshot,
        secondPairReservationSnapshot,
      ] = await Promise.all([
        transaction.get(firstPairReservationRef),
        transaction.get(secondPairReservationRef),
      ]);

      const pairMemberships = [
        firstPairReservationSnapshot.exists
          ? firstPairReservationSnapshot.data()
          : null,
        secondPairReservationSnapshot.exists
          ? secondPairReservationSnapshot.data()
          : null,
      ];

      let identity;

      try {
        identity = validateActiveShiftJoinContext({
          actorUid,
          actorProfile,
          actorEligibility: eligibility,
          shift,
          control: controlSnapshot.exists
            ? controlSnapshot.data()
            : undefined,
          permanentPair: pair,
          pairMemberships: [
            pairMemberships[0],
            pairMemberships[1],
          ],
        });
      } catch (error) {
        mapDomainError(error);
      }

      const isPrimary =
        identity.primaryTechnicianIds.includes(actorUid);
      const memberRef = shiftMembers.doc(
        `${shiftId}_${actorUid}`
      );
      const scheduleRef = technicianSchedules.doc(actorUid);

      let attendanceAuthority:
        typeof ATTENDANCE_PARTICIPATION_AUTHORITIES.PRIMARY |
        typeof ATTENDANCE_PARTICIPATION_AUTHORITIES.STANDING_ADDITIONAL |
        typeof ATTENDANCE_PARTICIPATION_AUTHORITIES.TEMPORARY_AUTHORIZED;
      let authorizationId: string | null = null;
      let scheduleToWrite:
        ReturnType<typeof prepareTechnicianSchedule> | null = null;
      let temporaryJoinTimestamp: string | null = null;
      let additionalMemberToWrite:
        | {
            id: string;
            shiftId: string;
            technicianId: string;
            role: typeof SHIFT_MEMBER_ROLES.ADDITIONAL;
            joinedAt: string;
            leftAt: null;
          }
        | null = null;

      if (isPrimary) {
        const [memberSnapshot, scheduleSnapshot] =
          await Promise.all([
            transaction.get(memberRef),
            transaction.get(scheduleRef),
          ]);

        try {
          assertPrimaryTechnicianCanJoinShift({
            identity,
            actorUid,
            memberDocumentId: memberSnapshot.id,
            member: memberSnapshot.exists
              ? memberSnapshot.data()
              : null,
            schedule: scheduleSnapshot.exists
              ? scheduleSnapshot.data()
              : null,
          });
        } catch (error) {
          mapDomainError(error);
        }

        attendanceAuthority =
          ATTENDANCE_PARTICIPATION_AUTHORITIES.PRIMARY;
      } else {
        // A pre-existing `additional` membership (created when a standing
        // additional technician was assigned to this morning shift) joins
        // under standing-additional authority. Otherwise the technician must
        // present a consumed temporary authorization for this exact shift.
        const absenceRef = shiftMemberAbsences.doc(
          `${shiftId}_${actorUid}`
        );
        const memberSnapshot = await transaction.get(memberRef);

        if (memberSnapshot.exists) {
          let authorizationDocumentId: string;

          try {
            authorizationDocumentId =
              createNextShiftAuthorizationDocumentId(
                identity.permanentPairId,
                identity.slotGeneration,
                identity.operationalSlotToken
              );
          } catch (error) {
            mapDomainError(error);
          }

          const [
            scheduleSnapshot,
            absenceSnapshot,
            authorizationSnapshot,
          ] = await Promise.all([
            transaction.get(scheduleRef),
            transaction.get(absenceRef),
            transaction.get(
              nextShiftAuthorizations.doc(authorizationDocumentId)
            ),
          ]);

          // A consumed deterministic temporary authorization naming this
          // technician supersedes any pre-existing `additional` membership:
          // the technician's authority is temporary-authorized, not standing
          // additional, so the membership cannot be used to join.
          const membershipAuthorization = authorizationSnapshot.exists
            ? authorizationSnapshot.data()
            : null;
          if (
            membershipAuthorization &&
            membershipAuthorization.shiftId === shiftId &&
            membershipAuthorization.authorizedTechnicianUid === actorUid
          ) {
            throw new AssignmentOperationError(
              "This technician holds a temporary authorization for this shift and cannot join as a standing additional technician.",
              409
            );
          }

          try {
            assertStandingAdditionalTechnicianCanJoinShift({
              identity,
              actorUid,
              memberDocumentId: memberSnapshot.id,
              member: memberSnapshot.data(),
              schedule: scheduleSnapshot.exists
                ? scheduleSnapshot.data()
                : null,
              absence: absenceSnapshot.exists
                ? absenceSnapshot.data()
                : null,
            });
          } catch (error) {
            mapDomainError(error);
          }

          attendanceAuthority =
            ATTENDANCE_PARTICIPATION_AUTHORITIES.STANDING_ADDITIONAL;
        } else {
          let authorizationDocumentId: string;

          try {
            authorizationDocumentId =
              createNextShiftAuthorizationDocumentId(
                identity.permanentPairId,
                identity.slotGeneration,
                identity.operationalSlotToken
              );
          } catch (error) {
            mapDomainError(error);
          }

          const authorizationRef =
            nextShiftAuthorizations.doc(
              authorizationDocumentId
            );
          const [
            scheduleSnapshot,
            absenceSnapshot,
            authorizationSnapshot,
          ] = await Promise.all([
            transaction.get(scheduleRef),
            transaction.get(absenceRef),
            transaction.get(authorizationRef),
          ]);

          if (absenceSnapshot.exists && absenceSnapshot.data()?.status === "active") {
            throw new AssignmentOperationError(
              "This technician is marked absent for this shift.",
              403
            );
          }

          if (!authorizationSnapshot.exists) {
            throw new AssignmentOperationError(
              "A consumed temporary authorization for this exact shift is required.",
              403
            );
          }

          let authorization: NextShiftAuthorization;

          try {
            authorization =
              assertTemporaryTechnicianCanJoinShift({
                identity,
                actorUid,
                actorProfile,
                actorEligibility: eligibility,
                permanentPair: pair,
                pairMemberships: [
                  pairMemberships[0],
                  pairMemberships[1],
                ],
                authorizationDocumentId,
                authorization: authorizationSnapshot.data(),
                memberAlreadyExists: false,
              });

            temporaryJoinTimestamp =
              new Date().toISOString();

            scheduleToWrite =
              prepareTechnicianSchedule({
                shiftId,
                technicianUid: actorUid,
                scheduledStart: existingShift.scheduledStart,
                scheduledEnd: existingShift.scheduledEnd,
                updatedAt: temporaryJoinTimestamp,
                entryStatus: "active",
                scheduleExists: scheduleSnapshot.exists,
                scheduleData: scheduleSnapshot.exists
                  ? scheduleSnapshot.data()
                  : undefined,
              });
          } catch (error) {
            if (
              error instanceof AssignmentOperationError
            ) {
              throw error;
            }

            mapDomainError(error);
          }

          authorizationId = authorization.id;
          attendanceAuthority =
            ATTENDANCE_PARTICIPATION_AUTHORITIES.TEMPORARY_AUTHORIZED;
        }
      }

      const now =
        temporaryJoinTimestamp ??
        new Date().toISOString();
      const attendance = createShiftAttendanceRecord({
        shiftId,
        technicianUid: actorUid,
        participationAuthority: attendanceAuthority,
        authorizationId,
        recordedAt: now,
        locationEvidence: input.locationEvidence ?? null,
      });

      if (
        attendanceAuthority ===
        ATTENDANCE_PARTICIPATION_AUTHORITIES.TEMPORARY_AUTHORIZED
      ) {
        additionalMemberToWrite = {
          id: memberRef.id,
          shiftId,
          technicianId: actorUid,
          role: SHIFT_MEMBER_ROLES.ADDITIONAL,
          joinedAt: now,
          leftAt: null,
        };
      }

      transaction.create(
        attendanceRef,
        attendance
      );

      if (additionalMemberToWrite && scheduleToWrite) {
        transaction.create(
          memberRef,
          additionalMemberToWrite
        );

        transaction.set(
          scheduleRef,
          scheduleToWrite
        );

        markAssignmentActivity(
          transaction,
          actorUid
        );
      }

      transaction.create(
        auditRef,
        {
          id: auditRef.id,
          action: "SHIFT_TECHNICIAN_JOINED",
          actorUid,
          technicianUid: actorUid,
          shiftId,
          participationAuthority:
            attendanceAuthority,
          authorizationId,
          createdAt:
            FieldValue.serverTimestamp(),
        }
      );

      // Owner-approved shift-start notice: the partner of the joining
      // technician is told their shift is live. A temporary technician has no
      // roster partner, so no intent is written for that branch.
      if (notificationsEnabled()) {
        const partnerUid = isPrimary
          ? identity.primaryTechnicianIds.find((uid) => uid !== actorUid) ?? null
          : null;

        writeOutboxEntries(
          transaction,
          db,
          shiftStartedIntents({ shiftId, partnerUid, createdAt: now })
        );
      }

      return attendance;
    }
  );
}