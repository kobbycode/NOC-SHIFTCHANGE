import assert from "node:assert/strict";
import test from "node:test";

import {
  consumeOperationalShiftSlot,
  createPendingOperationalShiftControl,
  transitionOperationalShiftControl,
} from "../src/lib/operations/operational-shift-control-state";

import {
  createNextShiftAuthorizationDocumentId,
} from "../src/lib/operations/next-shift-authorization-domain";

import {
  resolveTechnicianCurrentShift,
} from "../src/lib/operations/technician-current-shift-domain";

const slotToken =
  "f1000000-0000-4000-8000-000000000001";

const previousSlotToken =
  "f1000000-0000-4000-8000-000000000002";

const shiftId =
  "synthetic-current-shift";

const pairId =
  "synthetic-current-pair";

const technicianA =
  "synthetic-current-a";

const technicianB =
  "synthetic-current-b";

const technicianC =
  "synthetic-current-c";

const unrelatedTechnician =
  "synthetic-current-d";

const pairCreatedAt =
  "2026-10-03T04:00:00.000Z";

const slotCreatedAt =
  "2026-10-03T05:00:00.000Z";

const authorizationCreatedAt =
  "2026-10-03T05:01:00.000Z";

const consumedAt =
  "2026-10-03T05:05:00.000Z";

const scheduledStart =
  "2026-10-03T06:00:00.000Z";

const actualStart =
  "2026-10-03T06:05:00.000Z";

const attendanceTime =
  "2026-10-03T06:10:00.000Z";

const handoverTime =
  "2026-10-03T13:55:00.000Z";

const additionalJoinedAt =
  "2026-10-03T06:07:00.000Z";

const scheduledEnd =
  "2026-10-03T14:00:00.000Z";

const pair = {
  id: pairId,
  technicianIds: [
    technicianA,
    technicianB,
  ],
  status: "active",
  createdBy: "synthetic-manager",
  createdAt: pairCreatedAt,
  updatedAt: pairCreatedAt,
  deactivatedAt: null,
  deactivatedBy: null,
};

const pairMemberships:
  [unknown, unknown] = [
    {
      technicianUid:
        technicianA,
      pairId,
      createdAt:
        pairCreatedAt,
      updatedAt:
        pairCreatedAt,
    },
    {
      technicianUid:
        technicianB,
      pairId,
      createdAt:
        pairCreatedAt,
      updatedAt:
        pairCreatedAt,
    },
  ];

function pendingControl() {
  return createPendingOperationalShiftControl(
    slotToken,
    4,
    slotCreatedAt,
    previousSlotToken,
    slotCreatedAt,
  );
}

function controlFor(
  status:
    | "scheduled"
    | "active"
    | "handover_pending",
) {
  const scheduled =
    consumeOperationalShiftSlot(
      pendingControl(),
      shiftId,
      consumedAt,
    );

  if (
    status === "scheduled"
  ) {
    return scheduled;
  }

  const active =
    transitionOperationalShiftControl(
      scheduled,
      shiftId,
      "scheduled",
      "active",
      actualStart,
    );

  if (
    status === "active"
  ) {
    return active;
  }

  return transitionOperationalShiftControl(
    active,
    shiftId,
    "active",
    "handover_pending",
    handoverTime,
  );
}

function shiftFor(
  status:
    | "scheduled"
    | "active"
    | "handover_pending",
) {
  return {
    id: shiftId,
    operationalSlotToken:
      slotToken,
    permanentPairId:
      pairId,
    shiftType: "morning",
    status,
    scheduledStart,
    scheduledEnd,
    actualStart:
      status === "scheduled"
        ? null
        : actualStart,
    actualEnd: null,
    primaryTechnicianIds: [
      technicianA,
      technicianB,
    ],
    createdBy:
      "synthetic-manager",
    createdAt:
      slotCreatedAt,
    updatedAt:
      status ===
        "handover_pending"
        ? handoverTime
        : status === "active"
          ? actualStart
          : consumedAt,
  };
}

function authorization() {
  const id =
    createNextShiftAuthorizationDocumentId(
      pairId,
      4,
      slotToken,
    );

  return {
    id,
    slotToken,
    slotGeneration: 4,
    permanentPairId:
      pairId,
    authorizedTechnicianUid:
      technicianC,
    status: "consumed",
    shiftId,
    consumedAt,
    completedAt: null,
    expiredAt: null,
    createdAt:
      authorizationCreatedAt,
    createdBy:
      "synthetic-manager",
    updatedAt:
      consumedAt,
  };
}

function attendance(
  technicianUid: string,
  authority:
    | "primary"
    | "temporary_authorized"
    | "standing_additional",
) {
  const auth =
    authorization();

  return {
    id:
      `${shiftId}_${technicianUid}`,
    shiftId,
    technicianId:
      technicianUid,
    status: "present",
    participationAuthority:
      authority,
    authorizationId:
      authority === "temporary_authorized"
        ? auth.id
        : null,
    clockIn: null,
    clockOut: null,
    isProvisional: false,
    recordedAt:
      attendanceTime,
    updatedAt:
      attendanceTime,
  };
}

function additionalMembership(
  technicianUid: string,
  overrides:
    Record<string, unknown> = {},
) {
  return {
    id:
      `${shiftId}_${technicianUid}`,
    shiftId,
    technicianId:
      technicianUid,
    role: "additional",
    joinedAt:
      additionalJoinedAt,
    leftAt: null,
    ...overrides,
  };
}

function activeSchedule(
  technicianUid: string,
  status:
    | "scheduled"
    | "active"
    | "handover_pending" = "active",
) {
  return {
    technicianUid,
    entries: [
      {
        shiftId,
        scheduledStart,
        scheduledEnd,
        status,
      },
    ],
  };
}

function memberAbsence(
  technicianUid: string,
  status: "active" | "cleared",
) {
  return {
    id:
      `${shiftId}_${technicianUid}`,
    shiftId,
    technicianUid,
    status,
  };
}

function resolve(
  technicianUid: string,
  status:
    | "scheduled"
    | "active"
    | "handover_pending",
  options?: {
    includeAuthorization?: boolean;
    attendanceValue?: unknown | null;
    attendanceDocumentId?:
      string | null;
    shiftOverride?:
      Record<string, unknown>;
    pairMembershipsOverride?:
      [unknown, unknown];
    authorizationOverride?:
      unknown;
    firstShiftBootstrapAvailable?:
      boolean;
    shiftMember?:
      unknown | null;
    shiftMemberDocumentId?:
      string | null;
    shiftMemberAbsence?:
      unknown | null;
    shiftMemberAbsenceDocumentId?:
      string | null;
    technicianSchedule?:
      unknown | null;
    technicianScheduleDocumentId?:
      string | null;
  },
) {
  const includeAuthorization =
    options?.includeAuthorization ??
    true;

  const auth =
    authorization();

  const attendanceValue =
    options?.attendanceValue ??
    null;

  const attendanceDocumentId =
    options?.attendanceDocumentId ??
    (
      attendanceValue
        ? `${shiftId}_${technicianUid}`
        : null
    );

  return resolveTechnicianCurrentShift({
    technicianUid,

    control:
      controlFor(status),

    shift: {
      ...shiftFor(status),
      ...options?.shiftOverride,
    },

    permanentPair: pair,

    pairMemberships:
      options
        ?.pairMembershipsOverride ??
      pairMemberships,

    authorizationDocumentId:
      includeAuthorization
        ? auth.id
        : null,

    authorization:
      includeAuthorization
        ? (
            options
              ?.authorizationOverride ??
            auth
          )
        : null,

    attendanceDocumentId,

    attendance:
      attendanceValue,

    shiftMember:
      options?.shiftMember ?? null,

    shiftMemberDocumentId:
      options?.shiftMemberDocumentId !==
      undefined
        ? options.shiftMemberDocumentId
        : options?.shiftMember
          ? `${shiftId}_${technicianUid}`
          : null,

    shiftMemberAbsence:
      options?.shiftMemberAbsence ?? null,

    shiftMemberAbsenceDocumentId:
      options?.shiftMemberAbsenceDocumentId !==
      undefined
        ? options.shiftMemberAbsenceDocumentId
        : options?.shiftMemberAbsence
          ? `${shiftId}_${technicianUid}`
          : null,

    technicianSchedule:
      options?.technicianSchedule ?? null,

    technicianScheduleDocumentId:
      options?.technicianScheduleDocumentId !==
      undefined
        ? options.technicianScheduleDocumentId
        : options?.technicianSchedule
          ? technicianUid
          : null,

    firstShiftBootstrapAvailable:
      options
        ?.firstShiftBootstrapAvailable ??
      false,
  });
}

test(
  "pending global slot exposes no technician shift",
  () => {
    const result =
      resolveTechnicianCurrentShift({
        technicianUid:
          technicianA,
        control:
          pendingControl(),
        shift: null,
        permanentPair: null,
        pairMemberships: null,
        authorizationDocumentId:
          null,
        authorization: null,
        attendanceDocumentId:
          null,
        attendance: null,
        firstShiftBootstrapAvailable:
          true,
      });

    assert.equal(
      result,
      null,
    );
  },
);

test(
  "scheduled primary technician sees assignment without start or join authority after the first shift",
  () => {
    const result =
      resolve(
        technicianA,
        "scheduled",
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "primary",
    );

    assert.equal(
      result.authorizationId,
      null,
    );

    assert.equal(
      result.firstShiftBootstrapAvailable,
      false,
    );

    assert.equal(
      result.canStart,
      false,
    );

    assert.equal(
      result.canJoin,
      false,
    );

    assert.equal(
      result.joinedAt,
      null,
    );
  },
);

test(
  "either permanent-pair technician may start the first-ever shift",
  () => {
    for (const technicianUid of [
      technicianA,
      technicianB,
    ]) {
      const result =
        resolve(
          technicianUid,
          "scheduled",
          {
            firstShiftBootstrapAvailable:
              true,
          },
        );

      assert.ok(result);

      assert.equal(
        result.participationAuthority,
        "primary",
      );

      assert.equal(
        result.firstShiftBootstrapAvailable,
        true,
      );

      assert.equal(
        result.canStart,
        true,
      );

      assert.equal(
        result.canJoin,
        false,
      );
    }
  },
);

test(
  "scheduled temporary technician sees exact consumed authorization without start authority",
  () => {
    const result =
      resolve(
        technicianC,
        "scheduled",
        {
          firstShiftBootstrapAvailable:
            true,
        },
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "temporary_authorized",
    );

    assert.equal(
      result.authorizationId,
      authorization().id,
    );

    assert.equal(
      result.canStart,
      false,
    );

    assert.equal(
      result.canJoin,
      false,
    );
  },
);

test(
  "a consumed authorization cannot start a later shift manually",
  () => {
    const result =
      resolve(
        technicianC,
        "scheduled",
      );

    assert.ok(result);

    assert.equal(
      result.firstShiftBootstrapAvailable,
      false,
    );

    assert.equal(
      result.canStart,
      false,
    );
  },
);

test(
  "unrelated technician cannot discover the current shift",
  () => {
    const result =
      resolve(
        unrelatedTechnician,
        "active",
      );

    assert.equal(
      result,
      null,
    );
  },
);

test(
  "an already activated shift cannot claim first-shift bootstrap",
  () => {
    for (const status of [
      "active",
      "handover_pending",
    ] as const) {
      assert.throws(
        () =>
          resolve(
            technicianA,
            status,
            {
              firstShiftBootstrapAvailable:
                true,
            },
          ),
        /activation ledger is inconsistent/i,
      );
    }
  },
);

test(
  "active primary technician without attendance may join",
  () => {
    const result =
      resolve(
        technicianA,
        "active",
      );

    assert.ok(result);

    assert.equal(
      result.canStart,
      false,
    );

    assert.equal(
      result.canJoin,
      true,
    );

    assert.equal(
      result.attendance,
      null,
    );
  },
);

test(
  "active primary attendance disables duplicate join and exposes authoritative joined time",
  () => {
    const record =
      attendance(
        technicianA,
        "primary",
      );

    const result =
      resolve(
        technicianA,
        "active",
        {
          attendanceValue:
            record,
        },
      );

    assert.ok(result);

    assert.equal(
      result.canJoin,
      false,
    );

    assert.equal(
      result.joinedAt,
      attendanceTime,
    );

    assert.equal(
      result.attendance?.id,
      `${shiftId}_${technicianA}`,
    );
  },
);

test(
  "active temporary technician cannot join the active pair",
  () => {
    const result =
      resolve(
        technicianC,
        "active",
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "temporary_authorized",
    );

    assert.equal(
      result.canJoin,
      false,
    );

    assert.equal(
      result.joinedAt,
      null,
    );
  },
);

test(
  "active temporary attendance preserves authorization provenance and joined time",
  () => {
    const record =
      attendance(
        technicianC,
        "temporary_authorized",
      );

    const result =
      resolve(
        technicianC,
        "active",
        {
          attendanceValue:
            record,
        },
      );

    assert.ok(result);

    assert.equal(
      result.authorizationId,
      authorization().id,
    );

    assert.equal(
      result.attendance
        ?.authorizationId,
      authorization().id,
    );

    assert.equal(
      result.joinedAt,
      attendanceTime,
    );

    assert.equal(
      result.canJoin,
      false,
    );
  },
);

test(
  "handover-pending participant remains visible but cannot start or newly join",
  () => {
    const result =
      resolve(
        technicianA,
        "handover_pending",
        {
          attendanceValue:
            attendance(
              technicianA,
              "primary",
            ),
        },
      );

    assert.ok(result);

    assert.equal(
      result.status,
      "handover_pending",
    );

    assert.equal(
      result.canStart,
      false,
    );

    assert.equal(
      result.canJoin,
      false,
    );

    assert.equal(
      result.joinedAt,
      attendanceTime,
    );
  },
);

test(
  "slot identity mismatch fails closed",
  () => {
    assert.throws(
      () =>
        resolve(
          technicianA,
          "active",
          {
            shiftOverride: {
              operationalSlotToken:
                "f2000000-0000-4000-8000-000000000002",
            },
          },
        ),
      /does not match the global operational slot/i,
    );
  },
);

test(
  "permanent-pair reservation mismatch fails closed",
  () => {
    assert.throws(
      () =>
        resolve(
          technicianA,
          "active",
          {
            pairMembershipsOverride: [
              pairMemberships[0],
              {
                technicianUid:
                  technicianB,
                pairId:
                  "wrong-pair",
                createdAt:
                  pairCreatedAt,
                updatedAt:
                  pairCreatedAt,
              },
            ],
          },
        ),
      /reservations are missing or inconsistent/i,
    );
  },
);

test(
  "malformed or stale temporary authorization fails closed",
  () => {
    const auth =
      authorization();

    assert.throws(
      () =>
        resolve(
          technicianC,
          "active",
          {
            authorizationOverride: {
              ...auth,
              status:
                "pending",
            },
          },
        ),
      /authorization requires administrator review/i,
    );
  },
);

test(
  "scheduled shift rejects fabricated attendance",
  () => {
    assert.throws(
      () =>
        resolve(
          technicianA,
          "scheduled",
          {
            attendanceValue:
              attendance(
                technicianA,
                "primary",
              ),
          },
        ),
      /scheduled shift cannot already contain technician attendance/i,
    );
  },
);

test(
  "attendance authority must match current shift authority",
  () => {
    assert.throws(
      () =>
        resolve(
          technicianA,
          "active",
          {
            attendanceValue:
              attendance(
                technicianA,
                "temporary_authorized",
              ),
          },
        ),
      /does not match current shift authority/i,
    );
  },
);

test(
  "scheduled standing additional technician sees assignment without start or join authority",
  () => {
    const result =
      resolve(
        unrelatedTechnician,
        "scheduled",
        {
          shiftMember:
            additionalMembership(
              unrelatedTechnician,
            ),
          technicianSchedule:
            activeSchedule(
              unrelatedTechnician,
              "scheduled",
            ),
        },
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "standing_additional",
    );

    assert.equal(
      result.authorizationId,
      null,
    );

    assert.equal(
      result.canStart,
      false,
    );

    assert.equal(
      result.canJoin,
      false,
    );

    assert.equal(
      result.joinedAt,
      null,
    );
  },
);

test(
  "active standing additional technician with an active schedule can join",
  () => {
    const result =
      resolve(
        unrelatedTechnician,
        "active",
        {
          shiftMember:
            additionalMembership(
              unrelatedTechnician,
            ),
          technicianSchedule:
            activeSchedule(
              unrelatedTechnician,
            ),
        },
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "standing_additional",
    );

    assert.equal(
      result.authorizationId,
      null,
    );

    assert.equal(
      result.canStart,
      false,
    );

    assert.equal(
      result.canJoin,
      true,
    );

    assert.equal(
      result.attendance,
      null,
    );
  },
);

test(
  "active standing additional technician with an active absence cannot join",
  () => {
    const result =
      resolve(
        unrelatedTechnician,
        "active",
        {
          shiftMember:
            additionalMembership(
              unrelatedTechnician,
            ),
          shiftMemberAbsence:
            memberAbsence(
              unrelatedTechnician,
              "active",
            ),
          technicianSchedule:
            activeSchedule(
              unrelatedTechnician,
            ),
        },
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "standing_additional",
    );

    assert.equal(
      result.canJoin,
      false,
    );
  },
);

test(
  "active standing additional technician without an active schedule entry cannot join",
  () => {
    const result =
      resolve(
        unrelatedTechnician,
        "active",
        {
          shiftMember:
            additionalMembership(
              unrelatedTechnician,
            ),
          technicianSchedule:
            activeSchedule(
              unrelatedTechnician,
              "scheduled",
            ),
        },
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "standing_additional",
    );

    assert.equal(
      result.canJoin,
      false,
    );
  },
);

test(
  "standing additional attendance is exposed with null authorization identity",
  () => {
    const result =
      resolve(
        unrelatedTechnician,
        "active",
        {
          shiftMember:
            additionalMembership(
              unrelatedTechnician,
            ),
          attendanceValue:
            attendance(
              unrelatedTechnician,
              "standing_additional",
            ),
          technicianSchedule:
            activeSchedule(
              unrelatedTechnician,
            ),
        },
      );

    assert.ok(result);

    assert.equal(
      result.participationAuthority,
      "standing_additional",
    );

    assert.equal(
      result.authorizationId,
      null,
    );

    assert.ok(result.attendance);
    assert.equal(
      result.attendance.participationAuthority,
      "standing_additional",
    );
    assert.equal(
      result.attendance.authorizationId,
      null,
    );
    assert.equal(
      result.joinedAt,
      attendanceTime,
    );
    assert.equal(
      result.canJoin,
      false,
    );
  },
);
