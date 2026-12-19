import "server-only";

import { NextRequest, NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { getEligibleTechniciansForPair } from "@/lib/operations/standing-additional-api";

export const runtime = "nodejs";

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { success: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

// ---------------------------------------------------------------------------
// GET /api/operations/standing-additional/eligible?pairId=<id>
// Technicians eligible to be added to the pair's morning standing roster.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  try {
    const actor = await getCurrentUser();

    if (!actor) {
      return errorResponse("Authentication is required.", 401);
    }

    if (actor.role !== "admin" && actor.role !== "supervisor") {
      return errorResponse(
        "Only administrators and supervisors can view eligible technicians.",
        403,
      );
    }

    const pairId = new URL(request.url).searchParams.get("pairId");
    if (!pairId) {
      return errorResponse("Pair ID is required.", 400);
    }

    const { eligible } = await getEligibleTechniciansForPair(pairId);

    return NextResponse.json(
      { success: true, eligible },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Eligible technicians retrieval failed:", error);
    return errorResponse("Eligible technicians could not be retrieved.", 500);
  }
}
