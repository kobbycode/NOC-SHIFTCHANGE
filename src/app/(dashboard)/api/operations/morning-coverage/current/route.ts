import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getCurrentMorningCoverage, getMorningCoverageForShift, prepareMorningCoverage } from "@/lib/operations/morning-coverage-check-in";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || !["admin", "supervisor"].includes(actor.role)) return NextResponse.json({ success: false, error: "Access denied." }, { status: 403 });
  const shiftId = request.nextUrl.searchParams.get("shiftId");
  const current = shiftId ? await getMorningCoverageForShift(shiftId) : await getCurrentMorningCoverage();
  return NextResponse.json({ success: true, current }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== "supervisor" || actor.mustChangePassword) {
    return NextResponse.json({ success: false, error: "Access denied." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.shiftId !== "string" || typeof body?.technicianUid !== "string" || typeof body?.reason !== "string" || !body.reason.trim() || body.reason.length > 500) {
    return NextResponse.json({ success: false, error: "A technician and absence reason are required." }, { status: 400 });
  }
  try {
    const result = await prepareMorningCoverage({ technicianUid: body.technicianUid,
      absence: { markedBy: actor.uid, reason: body.reason.trim(), shiftId: body.shiftId } });
    if (result.state !== "absent") throw new Error("This technician is not expected on the current morning shift.");
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Could not mark absence." }, { status: 409 });
  }
}
