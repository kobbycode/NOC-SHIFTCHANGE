import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { checkInMorningCoverage } from "@/lib/operations/morning-coverage-check-in";

export const runtime = "nodejs";
export async function POST() {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== "technician" || actor.mustChangePassword) {
    return NextResponse.json({ success: false, error: "Access denied." }, { status: 403 });
  }
  try {
    return NextResponse.json({ success: true, ...await checkInMorningCoverage(actor.uid) });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Morning attendance could not be recorded." }, { status: 409 });
  }
}
