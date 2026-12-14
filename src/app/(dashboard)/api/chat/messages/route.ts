import "server-only";

import {
  NextRequest,
  NextResponse,
} from "next/server";

import { getCurrentUser } from "@/lib/auth/session";

import { isSameOrigin } from "@/lib/http/same-origin";

import {
  ChatMessageError,
  listChatMessages,
  postChatMessage,
} from "@/lib/chat/chat-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * GET /api/chat/messages
 *
 * Any signed-in account may read the central conversation. Only releasing the
 * latest page keeps the payload predictable while polling.
 */
export async function GET() {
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

  try {
    const messages = await listChatMessages();

    return respond({ success: true, messages });
  } catch (error) {
    console.error("Chat message retrieval failed", error);

    return respond(
      { success: false, error: "The conversation could not be loaded." },
      500,
    );
  }
}

/**
 * POST /api/chat/messages
 *
 * Body: `{ "text": string }`. The author is always the session user; a client
 * can never claim another name or role.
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
    return respond({ success: false, error: "This request is not allowed." }, 403);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return respond({ success: false, error: "Provide valid JSON." }, 400);
  }

  const text =
    typeof body === "object" && body !== null && "text" in body
      ? (body as { text: unknown }).text
      : undefined;

  try {
    const message = await postChatMessage(actor, text);

    return respond({ success: true, message }, 201);
  } catch (error) {
    if (error instanceof ChatMessageError) {
      return respond({ success: false, error: error.message }, error.status);
    }

    console.error("Chat message could not be sent", {
      actorUid: actor.uid,
      error,
    });

    return respond(
      { success: false, error: "The message could not be sent." },
      500,
    );
  }
}
