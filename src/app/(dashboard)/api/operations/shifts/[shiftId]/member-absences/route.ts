import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import type { ShiftMember } from "@/types/shift";
import { AssignmentOperationError } from "@/lib/operations/assignment-transaction";

import { getOperationalCollections } from "@/lib/operations/collections";

export const runtime = "nodejs";

function errorResponse(
  message: string,
  status: number
) {
  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

// ---------------------------------------------------------------------------
// GET /api/operations/shifts/[shiftId]/member-absences
// List all shift-member absences for a shift (supervisor/admin only)
// ---------------------------------------------------------------------------
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> }
) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse(
        "Authentication is required.",
        401
      );
    }

    if (actor.role !== "admin" && actor.role !== "supervisor") {
      return errorResponse(
        "Only administrators and supervisors can view shift member absences.",
        403
      );
    }

    const { shiftId } = await context.params;

    const { shiftMemberAbsences, shiftMembers } = getOperationalCollections();

    const snapshot = await shiftMemberAbsences.where("shiftId", "==", shiftId).get();

    const absences = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json(
      {
        success: true,
        absences,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof AssignmentOperationError) {
      return errorResponse(
        error.message,
        error.status
      );
    }

    console.error(
      "Shift member absences retrieval failed:",
      error
    );

    return errorResponse(
      "Shift member absences could not be retrieved.",
      500
    );
  }
}

// ---------------------------------------------------------------------------
// POST /api/operations/shifts/[shiftId]/member-absences
// Mark an additional technician absent for a shift (supervisor only)
// ---------------------------------------------------------------------------
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> }
) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse(
        "Please sign in to continue.",
        401
      );
    }

    if (actor.role !== "supervisor") {
      return errorResponse(
        "Only supervisors can mark technicians absent for shifts.",
        403
      );
    }

    if (actor.mustChangePassword) {
      return errorResponse(
        "You must change your initial password before marking absences.",
        403
      );
    }

    const { shiftId } = await context.params;

    const { shiftMemberAbsences, shiftMembers } = getOperationalCollections();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse(
        "Please provide valid absence data.",
        400
      );
    }

    const { technicianUid, reason } = body as Record<string, unknown>;

    if (!technicianUid || typeof technicianUid !== "string") {
      return errorResponse(
        "Technician UID is required.",
        400
      );
    }

    if (!reason || typeof reason !== "string") {
      return errorResponse(
        "Absence reason is required.",
        400
      );
    }

    // Verify the technician is assigned to this shift as additional
    const memberRef = shiftMembers.doc(`${shiftId}_${technicianUid}`);
    const memberSnapshot = await memberRef.get();

    if (!memberSnapshot.exists) {
      return errorResponse(
        "The technician is not assigned to this shift.",
        409
      );
    }

    const memberData = memberSnapshot.data() as ShiftMember;
    if (memberData.role !== "additional") {
      return errorResponse(
        "Only additional morning technicians can be marked absent for a shift.",
        409
      );
    }

    // Check if already absent for this shift
    const absenceRef = shiftMemberAbsences.doc(`${shiftId}_${technicianUid}`);
    const existingAbsence = await absenceRef.get();

    if (existingAbsence.exists) {
      return errorResponse(
        "This technician is already marked absent for this shift.",
        409
      );
    }

    // Record the absence
    const now = new Date().toISOString();
    await absenceRef.set({
      shiftId,
      technicianUid,
      technicianName: memberData.technicianName,
      pairId: memberData.pairId,
      status: "active",
      reason,
      markedBy: actor.uid,
      markedAt: now,
      clearedBy: null,
      clearedAt: null,
      updatedAt: now,
      revision: 1,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Technician marked absent for this shift.",
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof AssignmentOperationError) {
      return errorResponse(
        error.message,
        error.status
      );
    }

    console.error(
      "Mark shift member absent failed:",
      error
    );

    return errorResponse(
      "Could not mark technician absent for this shift.",
      500
    );
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/operations/shifts/[shiftId]/member-absences?technicianUid=<uid>
// Clear an absence for a technician on a shift (supervisor only)
// ---------------------------------------------------------------------------
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> }
) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse(
        "Please sign in to continue.",
        401
      );
    }

    if (actor.role !== "supervisor") {
      return errorResponse(
        "Only supervisors can clear technician absences for shifts.",
        403
      );
    }

    if (actor.mustChangePassword) {
      return errorResponse(
        "You must change your initial password before clearing absences.",
        403
      );
    }

    const { shiftId } = await context.params;

    let body: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await request.json();
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      // No body supplied; fall back to the query parameter.
    }

    const technicianUid =
      (typeof body?.technicianUid === "string" && body.technicianUid) ||
      new URL(request.url).searchParams.get("technicianUid") ||
      "";

    if (!technicianUid) {
      return errorResponse(
        "Technician UID is required.",
        400
      );
    }

    const { shiftMemberAbsences } = getOperationalCollections();
    const absenceRef = shiftMemberAbsences.doc(`${shiftId}_${technicianUid}`);
    const absenceSnapshot = await absenceRef.get();

    if (!absenceSnapshot.exists) {
      return errorResponse(
        "No active absence record found for this technician on this shift.",
        404
      );
    }

    // Clear the absence
    const now = new Date().toISOString();
    await absenceRef.update({
      status: "cleared",
      clearedBy: actor.uid,
      clearedAt: now,
      updatedAt: now,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Absence cleared for this technician on this shift.",
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof AssignmentOperationError) {
      return errorResponse(
        error.message,
        error.status
      );
    }

    console.error(
      "Clear shift member absence failed:",
      error
    );

    return errorResponse(
      "Could not clear technician absence for this shift.",
      500
    );
  }
}