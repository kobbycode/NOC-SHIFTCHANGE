import "server-only";
import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { recordOutgoingLateReason } from "@/lib/operations/handover-form-v2-firestore";
import {
  handoverV2Enabled,
  mapHandoverV2ReportError,
  respond,
  sameOrigin,
} from "@/lib/operations/handover-v2-report-http";
import { requireTechnicianWriteAuthority } from "@/lib/operations/technician-write-authority-firestore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ shiftId: string }> };

// Section B's one entered value: the acting technician's own reason for
// reporting late. The actor is the verified session technician, the body names
// no technician and carries no timestamps, and the writer re-derives the
// lateness from the actor's attendance record before anything is stored.
export async function POST(request: NextRequest, context: Context) {
  if (!handoverV2Enabled()) return respond({ success: false, error: "Not found." }, 404);
  const actor = await getCurrentUser();
  if (!actor) return respond({ success: false, error: "Please sign in to continue." }, 401);
  if (actor.role !== "technician" || actor.mustChangePassword) {
    return respond({ success: false, error: "Your account is not authorized to record this handover form." }, 403);
  }
  if (!sameOrigin(request)) return respond({ success: false, error: "Invalid request origin." }, 403);

  let body: unknown;
  try { body = await request.json(); }
  catch { return respond({ success: false, error: "Invalid Section B request." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return respond({ success: false, error: "Invalid Section B request." }, 400);
  }
  const data = body as Record<string, unknown>;
  if (Object.keys(data).some((key) => key !== "lateReason") || !Object.hasOwn(data, "lateReason")) {
    return respond({ success: false, error: "Invalid Section B request." }, 400);
  }

  try {
    await requireTechnicianWriteAuthority({ uid: actor.uid, role: actor.role });
  } catch (error) {
    return mapHandoverV2ReportError(error, "Equal handover v2 Section B authority check failed:");
  }

  const { shiftId } = await context.params;
  try {
    const recorded = await recordOutgoingLateReason({
      outgoingShiftId: shiftId,
      actorUid: actor.uid,
      lateReason: data.lateReason,
    });
    return respond({ success: true, sectionB: recorded }, 200);
  } catch (error) {
    return mapHandoverV2ReportError(error, "Equal handover v2 Section B write failed:");
  }
}
