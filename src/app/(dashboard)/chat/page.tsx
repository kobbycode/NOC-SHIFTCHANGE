import { getCurrentUser } from "@/lib/auth/session";

import { listChatMessages } from "@/lib/chat/chat-service";

import { ChatRoom } from "@/components/chat/chat-room";

import { Callout, PageHeader } from "@/components/ui/primitives";

import type { ChatMessage } from "@/types/chat";

export const dynamic = "force-dynamic";

export default async function CentralChatPage() {
  const viewer = await getCurrentUser();

  // The layout redirects unauthenticated visitors; this guard only satisfies
  // the type narrowing for the server-rendered viewer details.
  if (!viewer) return null;

  let messages: ChatMessage[] = [];
  let loadError: string | null = null;

  try {
    messages = await listChatMessages();
  } catch (error) {
    console.error("Central chat could not load its first page", error);
    loadError =
      "The saved conversation could not be loaded. Send a message or refresh once the connection recovers.";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Team communication"
        title="Central Chat"
        description="One shared conversation for everyone signed in to ShiftChange — administrators, supervisors and technicians. Messages are stored with the sender's name and role so the record stays accountable."
      />

      {loadError && (
        <Callout tone="danger" title="The conversation is temporarily unavailable">
          {loadError}
        </Callout>
      )}

      <ChatRoom
        viewer={{
          uid: viewer.uid,
          fullName: viewer.fullName,
          role: viewer.role,
        }}
        initialMessages={messages}
      />
    </div>
  );
}
