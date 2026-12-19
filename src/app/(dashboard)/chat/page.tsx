import { getCurrentUser } from "@/lib/auth/session";
import { listChatMessages } from "@/lib/chat/chat-service";
import { ChatChannels } from "@/components/chat/chat-channels";
import { Callout } from "@/components/ui/primitives";
import type { ChatMessage } from "@/types/chat";

export const dynamic = "force-dynamic";

export default async function CentralChatPage() {
  const viewer = await getCurrentUser();
  if (!viewer) return null;

  let messages: ChatMessage[] = [];
  let loadError = false;
  try {
    messages = await listChatMessages(undefined, viewer.uid);
  } catch (error) {
    console.error("Central chat could not load its first page", error);
    loadError = true;
  }

  return (
    <div className="space-y-3">
      {loadError && (
        <Callout tone="danger" title="Conversation temporarily unavailable">
          The saved conversation could not be loaded. Refresh the chat to try again.
        </Callout>
      )}
      <ChatChannels
        viewer={{ uid: viewer.uid, fullName: viewer.fullName, role: viewer.role }}
        initialMessages={messages}
      />
    </div>
  );
}
