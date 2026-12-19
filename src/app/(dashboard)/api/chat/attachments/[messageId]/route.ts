import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isChatChannel } from "@/types/chat";
import { getChatAttachment } from "@/lib/chat/chat-features";
import { ChatMessageError } from "@/lib/chat/chat-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor || actor.mustChangePassword) return new NextResponse(null, { status: 401 });
  try {
    const { messageId } = await params;
    const channel = new URL(_request.url).searchParams.get("channel") ?? "central";
    if (!isChatChannel(channel)) return new NextResponse(null, { status: 400 });
    const { bytes, metadata } = await getChatAttachment(messageId, channel);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": metadata.contentType,
        "Content-Disposition": (metadata.voice ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(metadata.name),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return new NextResponse(null, { status: error instanceof ChatMessageError ? error.status : 500 });
  }
}
