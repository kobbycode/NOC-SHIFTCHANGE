import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/http/same-origin";
import { isChatChannel } from "@/types/chat";
import { ChatMessageError } from "@/lib/chat/chat-service";
import { chatAction, chatActivity, chatReadReceipts, findChatPeople, getChatMessage } from "@/lib/chat/chat-features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || actor.mustChangePassword) return respond({ success: false }, 401);
  const channel = request.nextUrl.searchParams.get("channel") ?? "central";
  if (!isChatChannel(channel)) return respond({ success: false }, 400);
  try {
    const receiptId = request.nextUrl.searchParams.get("receipts");
    if (receiptId !== null) return respond({ success: true, readers: await chatReadReceipts(receiptId, actor, channel) });
    const messageId = request.nextUrl.searchParams.get("messageId");
    if (messageId !== null) return respond({ success: true, message: await getChatMessage(messageId, actor.uid, channel) });
    const query = request.nextUrl.searchParams.get("people");
    return query !== null
      ? respond({ success: true, people: await findChatPeople(query) })
      : respond({ success: true, ...await chatActivity(actor.uid, channel) });
  } catch (error) {
    console.error("Chat activity could not be loaded", error);
    return respond({ success: false, error: "Chat activity could not be loaded." }, 500);
  }
}

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || actor.mustChangePassword) return respond({ success: false }, 401);
  if (!isSameOrigin(request)) return respond({ success: false }, 403);
  try {
    const input = await request.json();
    const channel = input.channel ?? "central";
    if (!isChatChannel(channel)) return respond({ success: false }, 400);
    const message = await chatAction(actor, input, channel);
    return respond({ success: true, message });
  } catch (error) {
    if (error instanceof ChatMessageError) return respond({ success: false, error: error.message }, error.status);
    console.error("Chat action failed", error);
    return respond({ success: false, error: "The chat action could not be completed." }, 500);
  }
}
