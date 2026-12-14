import "server-only";

import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";

import { unreadChatCount } from "@/lib/chat/chat-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/chat/unread
 *
 * Returns how many messages the signed-in user has not read yet, for the
 * header badge. Always scoped to the session user; the client cannot ask
 * about anyone else.
 */
export async function GET() {
  const actor = await getCurrentUser();

  if (!actor) {
    return NextResponse.json(
      { success: false, error: "Sign in to continue." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (actor.mustChangePassword) {
    return NextResponse.json(
      { success: false, error: "Change your initial password first." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const unread = await unreadChatCount(actor.uid);

    return NextResponse.json(
      { success: true, unread },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Unread chat count failed", {
      actorUid: actor.uid,
      error,
    });

    return NextResponse.json(
      { success: false, error: "Unread messages could not be counted." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
