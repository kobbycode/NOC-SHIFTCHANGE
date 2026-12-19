import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/http/same-origin";
import { ChatMessageError, listChatMessages } from "@/lib/chat/chat-service";
import { isChatChannel } from "@/types/chat";
import { sendRichChatMessage } from "@/lib/chat/chat-features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || actor.mustChangePassword) return respond({ success: false, error: "Sign in to continue." }, 401);
  const channel = request.nextUrl.searchParams.get("channel") ?? "central";
  if (!isChatChannel(channel)) return respond({ success: false }, 400);
  try {
    return respond({ success: true, messages: await listChatMessages(undefined, actor.uid, channel) });
  } catch (error) {
    console.error("Chat message retrieval failed", error);
    return respond({ success: false, error: "The conversation could not be loaded." }, 500);
  }
}

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || actor.mustChangePassword) return respond({ success: false, error: "Sign in to continue." }, 401);
  if (!isSameOrigin(request)) return respond({ success: false, error: "Request not allowed." }, 403);
  let channel = request.nextUrl.searchParams.get("channel") ?? "central";
  if (!isChatChannel(channel)) return respond({ success: false, error: "Unknown chat." }, 400);
  try {
    let input: { text?: unknown; replyId?: unknown; mentionUids?: unknown; voice?: unknown };
    let file: File | null = null;
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      const candidate = form.get("file");
      file = candidate instanceof File ? candidate : null;
      input = { text: form.get("text"), voice: form.get("voice") === "true", replyId: form.get("replyId"), mentionUids: JSON.parse(String(form.get("mentionUids") ?? "[]")) };
    } else {
      input = await request.json();
      if (!input || typeof input !== "object") throw new ChatMessageError("Invalid message.");
    }
    return respond({ success: true, message: await sendRichChatMessage(actor, input, file, channel) }, 201);
  } catch (error) {
    if (error instanceof ChatMessageError) return respond({ success: false, error: error.message }, error.status);
    console.error("Chat message could not be sent", error);
    return respond({ success: false, error: "The message could not be sent." }, 500);
  }
}
