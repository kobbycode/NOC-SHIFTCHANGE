import {
  ATTENDANCE_PARTICIPATION_AUTHORITIES,
  ATTENDANCE_STATUSES,
} from "@/types/attendance";

import {
  SHIFT_STATUSES,
  SHIFT_TYPES,
} from "@/types/shift";
import type {
  Shift,
} from "@/types/shift";
import type {
  CreateShiftInput,
  ShiftCompletionApiResponse,
  ShiftCompletionResult,
  ShiftCreateApiResponse,
  ShiftHandoverApiResponse,
  ShiftHandoverResult,
  ShiftListApiResponse,
  ShiftListResult,
  ShiftMemberListApiResponse,
  ShiftMemberListResult,
  ShiftJoinApiResponse,
  ShiftJoinResult,
  ShiftStartApiResponse,
  ShiftStartResult,
  TechnicianCurrentShiftApiResponse,
  TechnicianCurrentShiftResult,
  TechnicianCurrentShiftSnapshot,
} from "./shift-api-types";

import {
  READ_ONLY_DENIALS,
  WRITE_AUTHORITY_BASES,
} from "@/lib/operations/technician-write-authority";

import {
  captureCoarseLocationEvidence,
} from "./coarse-location";

/*
 * Shared Shift API error.
 *
 * Preserves the HTTP status so frontend
 * components can distinguish authentication,
 * authorization, and server failures.
 */
export class ShiftApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);

    this.name = "ShiftApiError";
  }
}

/*
 * Read a JSON response safely.
 *
 * Unexpected HTML or another response type
 * must not crash the frontend JSON parser.
 */
async function readApiResponse(
  response: Response
): Promise<unknown> {
  const contentType =
    response.headers.get("content-type");

  if (
    !contentType
      ?.toLowerCase()
      .includes("application/json")
  ) {
    throw new ShiftApiError(
      "The server returned an unexpected response.",
      response.status,
    );
  }

  try {
    return await response.json();
  } catch {
    throw new ShiftApiError(
      "The server returned invalid JSON.",
      response.status,
    );
  }
}

/*
 * Validate the standard Shift API response.
 */
function requireSuccessfulResponse<
  T extends { success: boolean }
>(
  response: Response,
  data: unknown,
): T {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    !("success" in data)
  ) {
    throw new ShiftApiError(
      "The server returned an invalid response.",
      response.status,
    );
  }

  const result =
    data as Record<string, unknown>;

  if (
    !response.ok ||
    result.success !== true
  ) {
    const message =
      typeof result.error === "string"
        ? result.error
        : "The requested operation failed.";

    throw new ShiftApiError(
      message,
      response.status
    );
  }

  return data as T;
}

/*
 * Retrieve shifts visible to the currently
 * authenticated user.
 *
 * Shift visibility and account authorization
 * are determined by the server.
 */
export async function getShifts():
Promise<ShiftListResult> {
  const response =
    await fetch(
      "/api/operations/shifts",
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      }
    );

  const data =
    await readApiResponse(response);

  const result =
    requireSuccessfulResponse<
      ShiftListApiResponse
    >(response, data);

  if (
    result.success !== true ||
    !Array.isArray(result.shifts) ||
    typeof result.total !== "number"
  ) {
    throw new ShiftApiError(
      "The shift retrieval response is invalid.",
      response.status,
    );
  }

  return {
    shifts: result.shifts,
    total: result.total,
  };
}


/*
 * Request authoritative creation of one
 * scheduled operational shift.
 *
 * The browser supplies only the shift window
 * and the selected permanent pair. Actor
 * identity, account state, pair validity,
 * technician eligibility, slot ownership,
 * authorization consumption and audit data
 * remain server-owned.
 */
export async function createShift(
  input: CreateShiftInput,
): Promise<Shift> {
  const permanentPairId =
    typeof input.permanentPairId ===
      "string"
      ? input.permanentPairId.trim()
      : "";

  if (
    !permanentPairId ||
    permanentPairId === "." ||
    permanentPairId === ".." ||
    permanentPairId.includes("/") ||
    permanentPairId.length > 512
  ) {
    throw new ShiftApiError(
      "Please select a valid permanent technician pair.",
      400,
    );
  }

  if (
    input.shiftType !== SHIFT_TYPES.MORNING &&
    input.shiftType !== SHIFT_TYPES.NIGHT
  ) {
    throw new ShiftApiError(
      "Please select a valid shift type.",
      400,
    );
  }

  if (
    !isCanonicalShiftApiTimestamp(
      input.scheduledStart,
    ) ||
    !isCanonicalShiftApiTimestamp(
      input.scheduledEnd,
    ) ||
    Date.parse(input.scheduledEnd) <=
      Date.parse(input.scheduledStart)
  ) {
    throw new ShiftApiError(
      "Please provide a valid shift window.",
      400,
    );
  }

  const response = await fetch(
    "/api/operations/shifts",
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        shiftType: input.shiftType,
        scheduledStart:
          input.scheduledStart,
        scheduledEnd:
          input.scheduledEnd,
        permanentPairId,
      }),
    }
  );

  const data =
    await readApiResponse(response);

  const result =
    requireSuccessfulResponse<
      ShiftCreateApiResponse
    >(response, data);

  if (
    result.success !== true ||
    !isShiftApiRecord(result.shift)
  ) {
    throw new ShiftApiError(
      "The shift-creation response is invalid.",
      response.status,
    );
  }

  const shift = result.shift;

  const {
    id,
    shiftType,
    status,
    scheduledStart,
    scheduledEnd,
    permanentPairId:
      responsePairId,
    primaryTechnicianIds,
    operationalSlotToken,
    createdAt,
    updatedAt,
  } = shift;

  if (
    typeof id !== "string" ||
    !id.trim() ||
    id === "." ||
    id === ".." ||
    id.includes("/") ||
    id.length > 512 ||
    shiftType !== input.shiftType ||
    status !== SHIFT_STATUSES.SCHEDULED ||
    scheduledStart !==
      input.scheduledStart ||
    scheduledEnd !==
      input.scheduledEnd ||
    responsePairId !==
      permanentPairId ||
    !Array.isArray(
      primaryTechnicianIds,
    ) ||
    primaryTechnicianIds.length !== 2 ||
    primaryTechnicianIds.some(
      (technicianId) =>
        typeof technicianId !==
          "string" ||
        !technicianId.trim(),
    ) ||
    primaryTechnicianIds[0] ===
      primaryTechnicianIds[1] ||
    !(
      operationalSlotToken === null ||
      typeof operationalSlotToken ===
        "string"
    ) ||
    !isCanonicalShiftApiTimestamp(
      createdAt,
    ) ||
    !isCanonicalShiftApiTimestamp(
      updatedAt,
    )
  ) {
    throw new ShiftApiError(
      "The shift-creation response is invalid.",
      response.status,
    );
  }

  return shift as unknown as Shift;
}

/*
 * Retrieve authoritative membership records
 * for one operational shift.
 *
 * Membership visibility and account
 * authorization are determined by the server.
 */
export async function getShiftMembers(
  shiftId: string,
): Promise<ShiftMemberListResult> {
  const normalizedShiftId = shiftId.trim();

  if (
    !normalizedShiftId ||
    normalizedShiftId.includes("/") ||
    normalizedShiftId.length > 512
  ) {
    throw new ShiftApiError(
      "Please provide a valid shift identifier.",
      400,
    );
  }

  const response = await fetch(
    `/api/operations/shifts/${encodeURIComponent(
      normalizedShiftId
    )}/members`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    }
  );

  const data =
    await readApiResponse(response);

  const result =
    requireSuccessfulResponse<
      ShiftMemberListApiResponse
    >(response, data);

  if (
    result.success !== true ||
    !Array.isArray(result.members) ||
    typeof result.total !== "number"
  ) {
    throw new ShiftApiError(
      "The shift membership response is invalid.",
      response.status,
    );
  }

  return {
    members: result.members,
    total: result.total,
  };
}

/*
 * Begin handover for one active operational
 * shift.
 *
 * Lifecycle validation and authorization
 * remain authoritative on the server.
 */
export async function beginShiftHandover(
  shiftId: string,
): Promise<ShiftHandoverResult> {
  const normalizedShiftId = shiftId.trim();

  if (
    !normalizedShiftId ||
    normalizedShiftId.includes("/") ||
    normalizedShiftId.length > 512
  ) {
    throw new ShiftApiError(
      "Please provide a valid shift identifier.",
      400,
    );
  }

  const response = await fetch(
    `/api/operations/shifts/${encodeURIComponent(
      normalizedShiftId
    )}/handover`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    }
  );

  const data =
    await readApiResponse(response);

  const result =
    requireSuccessfulResponse<
      ShiftHandoverApiResponse
    >(response, data);

  if (
    result.success !== true ||
    !result.shift ||
    result.shift.id !== normalizedShiftId ||
    result.shift.status !==
      "handover_pending" ||
    typeof result.shift.handoverStartedAt !==
      "string" ||
    !Number.isFinite(
      Date.parse(
        result.shift.handoverStartedAt
      )
    )
  ) {
    throw new ShiftApiError(
      "The shift handover response is invalid.",
      response.status,
    );
  }

  return {
    shiftId: result.shift.id,
    status: result.shift.status,
    handoverStartedAt:
      result.shift.handoverStartedAt,
  };
}

/*
 * Complete one handover-pending operational
 * shift.
 *
 * Lifecycle validation and authorization
 * remain authoritative on the server.
 */
export async function completeShift(
  shiftId: string,
): Promise<ShiftCompletionResult> {
  const normalizedShiftId = shiftId.trim();

  if (
    !normalizedShiftId ||
    normalizedShiftId.includes("/") ||
    normalizedShiftId.length > 512
  ) {
    throw new ShiftApiError(
      "Please provide a valid shift identifier.",
      400,
    );
  }

  const response = await fetch(
    `/api/operations/shifts/${encodeURIComponent(
      normalizedShiftId
    )}/complete`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    }
  );

  const data =
    await readApiResponse(response);

  const result =
    requireSuccessfulResponse<
      ShiftCompletionApiResponse
    >(response, data);

  if (
    result.success !== true ||
    !result.shift ||
    result.shift.id !== normalizedShiftId ||
    result.shift.status !== "completed" ||
    typeof result.shift.actualEnd !==
      "string" ||
    !Number.isFinite(
      Date.parse(result.shift.actualEnd)
    )
  ) {
    throw new ShiftApiError(
      "The shift completion response is invalid.",
      response.status,
    );
  }

  return {
    shiftId: result.shift.id,
    status: result.shift.status,
    actualEnd: result.shift.actualEnd,
  };
}
function isShiftApiRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isCanonicalShiftApiTimestamp(
  value: unknown,
): value is string {
  if (typeof value !== "string") {
    return false;
  }

  const timestamp =
    Date.parse(value);

  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString() ===
      value
  );
}

function isNullableShiftApiTimestamp(
  value: unknown,
): value is string | null {
  return (
    value === null ||
    isCanonicalShiftApiTimestamp(value)
  );
}

function normalizeOperationalShiftId(
  shiftId: string,
): string {
  const normalizedShiftId =
    shiftId.trim();

  if (
    !normalizedShiftId ||
    normalizedShiftId === "." ||
    normalizedShiftId === ".." ||
    normalizedShiftId.includes("/") ||
    normalizedShiftId.length > 512
  ) {
    throw new ShiftApiError(
      "Please provide a valid shift identifier.",
      400,
    );
  }

  return normalizedShiftId;
}

function isAllowedParticipationAuthority(
  value: unknown,
): value is
  | "primary"
  | "temporary_authorized"
  | "standing_additional" {
  return Object.values(
    ATTENDANCE_PARTICIPATION_AUTHORITIES,
  ).some(
    (authority) =>
      authority === value,
  );
}

function isPresentShiftAttendanceStatus(
  value: unknown,
): value is "present" {
  return (
    value ===
    ATTENDANCE_STATUSES.PRESENT
  );
}

function isTechnicianCurrentShiftAttendance(
  value: unknown,
  expectedShiftId: string,
  expectedAuthority:
    | "primary"
    | "temporary_authorized"
    | "standing_additional",
  expectedAuthorizationId:
    string | null,
): boolean {
  if (!isShiftApiRecord(value)) {
    return false;
  }

  const {
    id,
    shiftId,
    technicianId,
    status,
    participationAuthority,
    authorizationId,
    clockIn,
    clockOut,
    isProvisional,
    recordedAt,
    updatedAt,
  } = value;

  if (
    typeof id !== "string" ||
    shiftId !== expectedShiftId ||
    typeof technicianId !== "string" ||
    !technicianId.trim() ||
    id !==
      `${expectedShiftId}_${technicianId}` ||
    !isPresentShiftAttendanceStatus(
      status,
    ) ||
    participationAuthority !==
      expectedAuthority ||
    authorizationId !==
      expectedAuthorizationId ||
    typeof isProvisional !==
      "boolean" ||
    !isNullableShiftApiTimestamp(
      clockIn,
    ) ||
    !isNullableShiftApiTimestamp(
      clockOut,
    ) ||
    !isCanonicalShiftApiTimestamp(
      recordedAt,
    ) ||
    !isCanonicalShiftApiTimestamp(
      updatedAt,
    )
  ) {
    return false;
  }

  if (
    Date.parse(updatedAt) <
    Date.parse(recordedAt)
  ) {
    return false;
  }

  if (
    clockIn !== null &&
    clockOut !== null &&
    Date.parse(clockOut) <
      Date.parse(clockIn)
  ) {
    return false;
  }

  return true;
}

function isTechnicianCurrentShift(
  value: unknown,
): value is TechnicianCurrentShiftResult {
  if (!isShiftApiRecord(value)) {
    return false;
  }

  const {
    id,
    shiftType,
    status,
    scheduledStart,
    scheduledEnd,
    actualStart,
    actualEnd,
    participationAuthority,
    authorizationId,
    attendance,
    joinedAt,
    firstShiftBootstrapAvailable,
    canStart,
    canJoin,
  } = value;

  if (
    typeof id !== "string" ||
    !id.trim() ||
    id === "." ||
    id === ".." ||
    id.includes("/") ||
    id.length > 512 ||
    !Object.values(
      SHIFT_TYPES,
    ).some(
      (allowedType) =>
        allowedType === shiftType,
    ) ||
    (
      status !==
        SHIFT_STATUSES.SCHEDULED &&
      status !==
        SHIFT_STATUSES.ACTIVE &&
      status !==
        SHIFT_STATUSES.HANDOVER_PENDING
    ) ||
    !isCanonicalShiftApiTimestamp(
      scheduledStart,
    ) ||
    !isCanonicalShiftApiTimestamp(
      scheduledEnd,
    ) ||
    Date.parse(scheduledEnd) <=
      Date.parse(scheduledStart) ||
    !isNullableShiftApiTimestamp(
      actualStart,
    ) ||
    actualEnd !== null ||
    !isAllowedParticipationAuthority(
      participationAuthority,
    ) ||
    typeof firstShiftBootstrapAvailable !==
      "boolean" ||
    typeof canStart !== "boolean" ||
    typeof canJoin !== "boolean"
  ) {
    return false;
  }

  if (
    participationAuthority ===
      ATTENDANCE_PARTICIPATION_AUTHORITIES.PRIMARY ||
    participationAuthority ===
      ATTENDANCE_PARTICIPATION_AUTHORITIES.STANDING_ADDITIONAL
  ) {
    if (authorizationId !== null) {
      return false;
    }
  } else if (
    typeof authorizationId !== "string" ||
    !authorizationId.trim()
  ) {
    return false;
  }

  if (
    status ===
      SHIFT_STATUSES.SCHEDULED
  ) {
    if (
      actualStart !== null ||
      attendance !== null ||
      joinedAt !== null ||
      canJoin
    ) {
      return false;
    }

    if (
      participationAuthority ===
        ATTENDANCE_PARTICIPATION_AUTHORITIES.STANDING_ADDITIONAL
    ) {
      if (canStart) {
        return false;
      }
    } else if (
      canStart !==
        firstShiftBootstrapAvailable
    ) {
      return false;
    }

    return true;
  }

  if (
    !isCanonicalShiftApiTimestamp(
      actualStart,
    )
  ) {
    return false;
  }

  if (attendance === null) {
    if (joinedAt !== null) {
      return false;
    }
  } else {
    if (
      !isTechnicianCurrentShiftAttendance(
        attendance,
        id,
        participationAuthority,
        authorizationId,
      )
    ) {
      return false;
    }

    if (
      !isShiftApiRecord(
        attendance,
      ) ||
      joinedAt !==
        attendance.recordedAt
    ) {
      return false;
    }
  }

  /*
   * A shift that is already active or handing over is itself activation
   * evidence, so manual start is closed for it by definition.
   */

  if (
    firstShiftBootstrapAvailable !== false
  ) {
    return false;
  }

  if (
    status ===
      SHIFT_STATUSES.ACTIVE
  ) {
    if (canStart !== false) {
      return false;
    }

    if (
      participationAuthority ===
        ATTENDANCE_PARTICIPATION_AUTHORITIES.STANDING_ADDITIONAL
    ) {
      // A standing additional member may be unable to join yet (absence or
      // inactive schedule), but can never join after attendance exists.
      return (
        canJoin === false ||
        attendance === null
      );
    }

    return (
      canJoin === (attendance === null)
    );
  }

  return (
    canStart === false &&
    canJoin === false
  );
}

function isShiftApiIdentifier(
  value: unknown,
  maxLength: number,
): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    value.trim() === value &&
    value !== "." &&
    value !== ".." &&
    !value.includes("/")
  );
}

const WRITE_AUTHORITY_BASIS_VALUES:
readonly unknown[] =
  Object.values(
    WRITE_AUTHORITY_BASES,
  );

const READ_ONLY_DENIAL_VALUES:
readonly unknown[] =
  Object.values(
    READ_ONLY_DENIALS,
  );

/*
 * Validate the server's write-authority projection.
 *
 * The decision itself is made on the server; this only rejects a response
 * that cannot be internally consistent, so the browser never renders a
 * stronger (writable) view than the server granted.
 */
function isTechnicianWriteAuthority(
  value: unknown,
): boolean {
  if (!isShiftApiRecord(value)) {
    return false;
  }

  const {
    mayWrite,
    governed,
    basis,
    denial,
    message,
    activeShiftId,
    personallyAcceptedShiftId,
  } = value;

  if (
    typeof mayWrite !== "boolean" ||
    governed !== true ||
    typeof message !== "string" ||
    !message.trim() ||
    !(
      activeShiftId === null ||
      isShiftApiIdentifier(
        activeShiftId,
        512,
      )
    ) ||
    !(
      personallyAcceptedShiftId ===
        null ||
      isShiftApiIdentifier(
        personallyAcceptedShiftId,
        512,
      )
    ) ||
    !(
      basis === null ||
      WRITE_AUTHORITY_BASIS_VALUES.some(
        (allowedBasis) =>
          allowedBasis === basis,
      )
    ) ||
    !(
      denial === null ||
      READ_ONLY_DENIAL_VALUES.some(
        (allowedDenial) =>
          allowedDenial === denial,
      )
    )
  ) {
    return false;
  }

  if (
    personallyAcceptedShiftId !== null &&
    personallyAcceptedShiftId !==
      activeShiftId
  ) {
    return false;
  }

  if (mayWrite) {
    if (
      denial !== null ||
      activeShiftId === null ||
      (
        basis !==
          WRITE_AUTHORITY_BASES
            .FOUNDING_SHIFT_PARTICIPANT &&
        basis !==
          WRITE_AUTHORITY_BASES
            .PERSONAL_HANDOVER_ACCEPTANCE &&
        basis !==
          WRITE_AUTHORITY_BASES
            .STANDING_ADDITIONAL_MORNING_PARTICIPANT
      )
    ) {
      return false;
    }

    // Neither the founding shift nor a standing additional assignment has
    // personal handover acceptance evidence.
    return (
      (
        basis !==
          WRITE_AUTHORITY_BASES
            .FOUNDING_SHIFT_PARTICIPANT &&
        basis !==
          WRITE_AUTHORITY_BASES
            .STANDING_ADDITIONAL_MORNING_PARTICIPANT
      ) ||
      personallyAcceptedShiftId ===
        null
    );
  }

  if (
    basis !== null ||
    denial === null
  ) {
    return false;
  }

  if (
    denial ===
      READ_ONLY_DENIALS
        .NO_ACTIVE_SHIFT
  ) {
    return (
      activeShiftId === null &&
      personallyAcceptedShiftId ===
        null
    );
  }

  return activeShiftId !== null;
}

/*
 * Retrieve only the operational shift that
 * is authoritative and relevant to the
 * currently authenticated technician.
 *
 * This deliberately does not use getShifts(),
 * because the general shift-list endpoint
 * remains restricted to supervisors/admins.
 */
export async function getTechnicianCurrentShift():
Promise<TechnicianCurrentShiftSnapshot> {
  const response =
    await fetch(
      "/api/operations/technician/current-shift",
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      },
    );

  const data =
    await readApiResponse(
      response,
    );

  const result =
    requireSuccessfulResponse<
      TechnicianCurrentShiftApiResponse
    >(
      response,
      data,
    );

  if (
    result.success !== true ||
    !(
      result.currentShift === null ||
      isTechnicianCurrentShift(
        result.currentShift,
      )
    ) ||
    !isTechnicianWriteAuthority(
      result.writeAuthority,
    )
  ) {
    throw new ShiftApiError(
      "The technician current-shift response is invalid.",
      response.status,
    );
  }

  return {
    currentShift:
      result.currentShift,
    writeAuthority:
      result.writeAuthority,
  };
}

/*
 * Request authoritative shift activation.
 *
 * Only an assigned technician may activate a
 * shift, and only for the first shift ever:
 * the server independently re-derives the
 * activation ledger, permanent-pair
 * membership or exact temporary authorization,
 * slot ownership, eligibility, and the
 * activation window.
 *
 * Starting a shift is not attendance.
 */
export async function startShift(
  shiftId: string,
): Promise<ShiftStartResult> {
  const normalizedShiftId =
    normalizeOperationalShiftId(
      shiftId,
    );

  const response =
    await fetch(
      `/api/operations/shifts/${encodeURIComponent(
        normalizedShiftId,
      )}/start`,
      {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      },
    );

  const data =
    await readApiResponse(
      response,
    );

  const result =
    requireSuccessfulResponse<
      ShiftStartApiResponse
    >(
      response,
      data,
    );

  if (
    result.success !== true ||
    !isShiftApiRecord(
      result.shift,
    ) ||
    result.shift.id !==
      normalizedShiftId ||
    result.shift.status !==
      SHIFT_STATUSES.ACTIVE ||
    !isCanonicalShiftApiTimestamp(
      result.shift.actualStart,
    )
  ) {
    throw new ShiftApiError(
      "The shift-start response is invalid.",
      response.status,
    );
  }

  return {
    shiftId:
      result.shift.id,
    status:
      result.shift.status,
    actualStart:
      result.shift.actualStart,
  };
}

/*
 * Explicitly join an active shift.
 *
 * This is the participation boundary that
 * creates authoritative attendance.
 *
 * The caller should reload
 * getTechnicianCurrentShift() after success
 * instead of constructing optimistic
 * attendance state locally.
 */
export async function joinShift(
  shiftId: string,
): Promise<ShiftJoinResult> {
  const normalizedShiftId =
    normalizeOperationalShiftId(
      shiftId,
    );

  const locationEvidence =
    await captureCoarseLocationEvidence();

  const response =
    await fetch(
      `/api/operations/shifts/${encodeURIComponent(
        normalizedShiftId,
      )}/join`,
      {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify({
          locationEvidence,
        }),
      },
    );

  const data =
    await readApiResponse(
      response,
    );

  const result =
    requireSuccessfulResponse<
      ShiftJoinApiResponse
    >(
      response,
      data,
    );

  if (
    result.success !== true ||
    !isShiftApiRecord(
      result.attendance,
    )
  ) {
    throw new ShiftApiError(
      "The shift-join response is invalid.",
      response.status,
    );
  }

  const attendance =
    result.attendance;

  const {
    id,
    shiftId:
      attendanceShiftId,
    technicianId,
    status,
    participationAuthority,
    recordedAt,
  } = attendance;

  if (
    typeof technicianId !== "string" ||
    !technicianId.trim() ||
    attendanceShiftId !==
      normalizedShiftId ||
    id !==
      `${normalizedShiftId}_${technicianId}` ||
    status !==
      ATTENDANCE_STATUSES.PRESENT ||
    !isAllowedParticipationAuthority(
      participationAuthority,
    ) ||
    !isCanonicalShiftApiTimestamp(
      recordedAt,
    )
  ) {
    throw new ShiftApiError(
      "The shift-join response is invalid.",
      response.status,
    );
  }

  return {
    id,
    shiftId:
      attendanceShiftId,
    technicianId,
    status,
    participationAuthority,
    recordedAt,
  };
}
