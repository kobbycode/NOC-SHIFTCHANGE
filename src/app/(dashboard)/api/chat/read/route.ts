import "server-only";

import {
  NextRequest,
  NextResponse,
} from "next/server";

import { getCurrentUser } from "@/lib/auth/session";

import { isSameOrigin } from "@/lib/http/same-origin";

import { isChatChannel } from "@/types/chat";
import { markChatRead } from "@/lib/chat/chat-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * POST /api/chat/read
 *
 * Body: `{ "through": "<ISO timestamp>" }` — the timestamp of the newest
 * message currently on screen. Moves only the signed-in user's read marker.
 */
export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();

  if (!actor) {
    return respond({ success: false, error: "Sign in to continue." }, 401);
  }

  if (actor.mustChangePassword) {
    return respond(
      { success: false, error: "Change your initial password first." },
      403,
    );
  }

  if (!isSameOrigin(request)) {
    return respond(
      { success: false, error: "This request is not allowed." },
      403,
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return respond({ success: false, error: "Provide valid JSON." }, 400);
  }

  const through =
    typeof body === "object" && body !== null && "through" in body
      ? (body as { through: unknown }).through
      : undefined;

  try {
    const channel = typeof body === "object" && body !== null && "channel" in body ? body.channel : "central";
    if (!isChatChannel(channel)) return respond({ success: false }, 400);
    await markChatRead(actor.uid, through, channel);

    return respond({ success: true });
  } catch (error) {
    console.error("Chat read marker could not be updated", {
      actorUid: actor.uid,
      error,
    });

    return respond(
      { success: false, error: "The read marker could not be saved." },
      500,
    );
  }
}
