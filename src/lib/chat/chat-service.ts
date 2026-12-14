import "server-only";

import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { getAdminFirestore } from "@/lib/firebase/admin";

import type { AppUser, UserRole } from "@/types/auth";

import {
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_MESSAGE_PAGE_SIZE,
  type ChatMessage,
} from "@/types/chat";

/**
 * Central chat persistence.
 *
 * The browser never talks to Firestore directly: `firestore.rules` denies all
 * client database access and every read and write here runs through the
 * Admin SDK, exactly like the rest of the console. That keeps the security
 * posture unchanged while still giving the team a shared conversation.
 */

const COLLECTION = "chat_messages";

export class ChatMessageError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ChatMessageError";
    this.status = status;
  }
}

function toRole(value: unknown): UserRole {
  return value === "admin" || value === "supervisor" ? value : "technician";
}

function toMessage(
  id: string,
  data: Record<string, unknown>,
): ChatMessage {
  const createdAt = data.createdAt;

  return {
    id,
    authorUid: typeof data.authorUid === "string" ? data.authorUid : "",
    authorName:
      typeof data.authorName === "string" && data.authorName.trim()
        ? data.authorName
        : "Unknown",
    authorRole: toRole(data.authorRole),
    text: typeof data.text === "string" ? data.text : "",
    createdAt:
      createdAt instanceof Timestamp
        ? createdAt.toDate().toISOString()
        : null,
  };
}

/** Latest messages, oldest first, so the conversation reads top to bottom. */
export async function listChatMessages(
  limit = CHAT_MESSAGE_PAGE_SIZE,
): Promise<ChatMessage[]> {
  const pageSize = Math.min(Math.max(limit, 1), 200);

  const snapshot = await getAdminFirestore()
    .collection(COLLECTION)
    .orderBy("createdAt", "desc")
    .limit(pageSize)
    .get();

  return snapshot.docs
    .map((doc) => toMessage(doc.id, doc.data()))
    .reverse();
}

/** Store one message from the signed-in user and return the saved record. */
export async function postChatMessage(
  actor: AppUser,
  rawText: unknown,
): Promise<ChatMessage> {
  const text = typeof rawText === "string" ? rawText.trim() : "";

  if (!text) {
    throw new ChatMessageError("Type a message before sending.", 400);
  }

  if (text.length > CHAT_MESSAGE_MAX_LENGTH) {
    throw new ChatMessageError(
      `Messages are limited to ${CHAT_MESSAGE_MAX_LENGTH} characters.`,
      400,
    );
  }

  const reference = getAdminFirestore().collection(COLLECTION).doc();

  await reference.set({
    authorUid: actor.uid,
    authorName: actor.fullName,
    authorRole: actor.role,
    text,
    createdAt: FieldValue.serverTimestamp(),
  });

  // Read the new document back so the displayed timestamp is the authoritative
  // server stamp rather than the clock on the machine that sent it.
  const saved = await reference.get();

  return toMessage(reference.id, saved.data() ?? {});
}
