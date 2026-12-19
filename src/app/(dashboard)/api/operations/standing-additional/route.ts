import "server-only";

import { NextRequest, NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  addStandingAdditionalTechnician,
  getEligibleTechniciansForPair,
  getStandingAdditionalTechnicians,
  removeStandingAdditionalTechnician,
} from "@/lib/operations/standing-additional-api";

export const runtime = "nodejs";

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { success: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function okResponse<T extends Record<string, unknown>>(
  payload: T,
  status = 200,
) {
  return NextResponse.json(
    { success: true, ...payload },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function readJsonBody(
  request: NextRequest,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Fall through to null; callers validate required fields.
  }
  return null;
}

function getQueryParam(
  request: NextRequest,
  names: string[],
): string | null {
  const url = new URL(request.url);
  for (const name of names) {
    const value = url.searchParams.get(name);
    if (value) return value;
  }
  const fromPath = url.pathname.split("/").filter(Boolean).pop();
  if (
    fromPath &&
    !["standing-additional", "eligible"].includes(fromPath) &&
    /^[A-Za-z0-9_-]+$/.test(fromPath)
  ) {
    return fromPath;
  }
  return null;
}

function requestedTechnicianUids(
  body: Record<string, unknown> | null,
  queryUid: string | null,
): string[] {
  if (Array.isArray(body?.technicianUids)) {
    return body.technicianUids.filter(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    );
  }
  if (typeof body?.technicianUid === "string" && body.technicianUid.trim()) {
    return [body.technicianUid];
  }
  if (queryUid) return [queryUid];
  return [];
}

// ---------------------------------------------------------------------------
// GET /api/operations/standing-additional?pairId=<id>
// Optional: &includeEligible=true to return the eligible selector list too.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse("Authentication is required.", 401);
    }

    if (actor.role !== "admin" && actor.role !== "supervisor") {
      return errorResponse(
        "Only administrators and supervisors can view standing additional technicians.",
        403,
      );
    }

    const pairId = getQueryParam(request, ["pairId"]);
    if (!pairId) {
      return errorResponse("Pair ID is required.", 400);
    }

    const [{ technicians }, includeEligible] = await Promise.all([
      getStandingAdditionalTechnicians(pairId),
      Promise.resolve(
        new URL(request.url).searchParams.get("includeEligible") === "true",
      ),
    ]);

    if (includeEligible) {
      const { eligible } = await getEligibleTechniciansForPair(pairId);
      return okResponse({ technicians, eligible });
    }

    return okResponse({ technicians });
  } catch (error) {
    console.error("Standing additional technicians retrieval failed:", error);
    return errorResponse(
      "Standing additional technicians could not be retrieved.",
      500,
    );
  }
}

// ---------------------------------------------------------------------------
// POST /api/operations/standing-additional
// Body: { pairId, technicianUid } or { pairId, technicianUids: string[] }
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse("Please sign in to continue.", 401);
    }

    if (actor.role !== "supervisor") {
      return errorResponse(
        "Only supervisors can add technicians to the standing roster.",
        403,
      );
    }

    if (actor.mustChangePassword) {
      return errorResponse(
        "You must change your initial password before adding technicians.",
        403,
      );
    }

    const body = await readJsonBody(request);
    const pairId =
      (typeof body?.pairId === "string" && body.pairId) ||
      getQueryParam(request, ["pairId"]);

    if (!pairId) {
      return errorResponse("Pair ID is required.", 400);
    }

    const technicianUids = requestedTechnicianUids(body, null);
    if (technicianUids.length === 0) {
      return errorResponse("Technician UID is required.", 400);
    }

    const db = getAdminFirestore();
    const added: string[] = [];

    for (const technicianUid of technicianUids) {
      const technicianSnapshot = await db
        .collection("users")
        .doc(technicianUid)
        .get();

      if (!technicianSnapshot.exists) {
        return errorResponse(`Technician ${technicianUid} not found.`, 404);
      }

      const technicianData = technicianSnapshot.data() as {
        fullName?: string;
        role?: string;
        status?: string;
      };

      if (
        technicianData.role !== "technician" ||
        technicianData.status !== "active"
      ) {
        return errorResponse(
          "The selected technician is not an active technician.",
          409,
        );
      }

      const result = await addStandingAdditionalTechnician(
        pairId,
        technicianUid,
        actor.uid,
        technicianData.fullName,
      );

      if (!result.success) {
        return errorResponse(
          result.error ?? "Technician could not be added.",
          409,
        );
      }

      added.push(technicianUid);
    }

    return okResponse(
      {
        message: "Technician added to standing additional roster.",
        added,
      },
      201,
    );
  } catch (error) {
    console.error("Add standing additional technician failed:", error);
    return errorResponse("Could not add technician to standing roster.", 500);
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/operations/standing-additional?pairId=<id>&technicianUid=<uid>
// ---------------------------------------------------------------------------
export async function DELETE(request: NextRequest) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse("Please sign in to continue.", 401);
    }

    if (actor.role !== "supervisor") {
      return errorResponse(
        "Only supervisors can remove technicians from the standing roster.",
        403,
      );
    }

    if (actor.mustChangePassword) {
      return errorResponse(
        "You must change your initial password before removing technicians.",
        403,
      );
    }

    const body = await readJsonBody(request);
    const pairId =
      (typeof body?.pairId === "string" && body.pairId) ||
      getQueryParam(request, ["pairId"]);
    const technicianUid =
      requestedTechnicianUids(body, null)[0] ??
      getQueryParam(request, ["technicianUid"]);

    if (!pairId) {
      return errorResponse("Pair ID is required.", 400);
    }

    if (!technicianUid) {
      return errorResponse("Technician UID is required.", 400);
    }

    const result = await removeStandingAdditionalTechnician(
      pairId,
      technicianUid,
      actor.uid,
    );

    if (!result.success) {
      return errorResponse(
        result.error ?? "Technician is not assigned to the standing roster.",
        404,
      );
    }

    return okResponse({
      message: "Technician removed from standing additional roster.",
    });
  } catch (error) {
    console.error("Remove standing additional technician failed:", error);
    return errorResponse("Could not remove technician from standing roster.", 500);
  }
}
