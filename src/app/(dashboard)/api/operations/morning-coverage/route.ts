import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getMorningCoverage, updateMorningCoverage } from "@/lib/operations/morning-coverage-store";

export const runtime = "nodejs";
const respond = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "no-store" },
});

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor || !["admin", "supervisor"].includes(actor.role)) return respond({ error: "Access denied." }, 403);
  return respond({ success: true, ...await getMorningCoverage() });
}

async function change(request: NextRequest, remove: boolean) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== "supervisor" || actor.mustChangePassword) {
    return respond({ error: "Access denied." }, 403);
  }
  const body = await request.json().catch(() => null);
  if (!body || !["weekday", "weekend"].includes(body.scope) || typeof body.technicianUid !== "string" ||
      (body.scope === "weekend" && typeof body.date !== "string")) {
    return respond({ error: "Choose a valid coverage entry." }, 400);
  }
  try {
    await updateMorningCoverage({ scope: body.scope, date: body.scope === "weekend" ? body.date : null,
      technicianUid: body.technicianUid, actorUid: actor.uid, remove });
    return respond({ success: true });
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : "Unable to update coverage." }, 409);
  }
}
export const POST = (request: NextRequest) => change(request, false);
export const DELETE = (request: NextRequest) => change(request, true);
