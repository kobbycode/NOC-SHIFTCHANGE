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
  CHAT_REACTIONS,
  type ChatChannel,
  type ChatMessage,
  type ChatReaction,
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
const READS_COLLECTION = "chat_reads";

export function chatMessages(channel: ChatChannel = "central") {
  return getAdminFirestore().collection(channel === "central" ? COLLECTION : "chat_messages_" + channel);
}

export function chatReads(channel: ChatChannel = "central") {
  return getAdminFirestore().collection(channel === "central" ? READS_COLLECTION : "chat_reads_" + channel);
}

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

export function toMessage(
  id: string,
  data: Record<string, unknown>,
  viewerUid?: string,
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
    ...(data.reply && typeof data.reply === "object" ? { reply: data.reply as ChatMessage["reply"] } : {}),
    ...(data.attachment && typeof data.attachment === "object" ? { attachment: data.attachment as ChatMessage["attachment"] } : {}),
    ...(Array.isArray(data.mentions) ? { mentions: data.mentions as ChatMessage["mentions"] } : {}),
    pinned: data.pinned === true,
    reactions: CHAT_REACTIONS.flatMap(emoji => {
      const values = data.reactions && typeof data.reactions === "object"
        ? (data.reactions as Record<string, unknown>)[emoji] : null;
      return Array.isArray(values) && values.length
        ? [{ emoji: emoji as ChatReaction, count: values.length, reacted: Boolean(viewerUid && values.includes(viewerUid)) }]
        : [];
    }),
    createdAt:
      createdAt instanceof Timestamp
        ? createdAt.toDate().toISOString()
        : null,
  };
}

/** Latest messages, oldest first, so the conversation reads top to bottom. */
export async function listChatMessages(
  limit = CHAT_MESSAGE_PAGE_SIZE,
  viewerUid?: string,
  channel: ChatChannel = "central",
): Promise<ChatMessage[]> {
  const pageSize = Math.min(Math.max(limit, 1), 200);

  const snapshot = await chatMessages(channel)
    .orderBy("createdAt", "desc")
    .limit(pageSize)
    .get();

  return snapshot.docs
    .map((doc) => toMessage(doc.id, doc.data(), viewerUid))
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

/**
 * How many recent messages the user has not seen yet.
 *
 * Each person has a read marker (`chat_reads/{uid}.lastReadAt`) rather than a
 * per-message read flag, so the check stays cheap: count messages newer than
 * their marker and ignore messages they wrote themselves. The latest page is
 * the ceiling, which is why the badge caps at "99+".
 */
export async function unreadChatCount(uid: string, channel: ChatChannel = "central"): Promise<number> {
  const db = getAdminFirestore();

  const markerSnapshot = await chatReads(channel).doc(uid)
    .get();

  const marker = markerSnapshot.data()?.lastReadAt;

  const messages = chatMessages(channel);

  const snapshot =
    marker instanceof Timestamp
      ? await messages
          .where("createdAt", ">", marker)
          .orderBy("createdAt", "desc")
          .limit(CHAT_MESSAGE_PAGE_SIZE)
          .get()
      : await messages
          .orderBy("createdAt", "desc")
          .limit(CHAT_MESSAGE_PAGE_SIZE)
          .get();

  return snapshot.docs.filter(
    (doc) => doc.data().authorUid !== uid,
  ).length;
}

/**
 * Move the user's read marker forward to the newest message they have seen.
 *
 * The marker only ever moves forward: a late request carrying an older
 * timestamp (for example from a tab that was asleep) cannot re-open messages
 * the person already read. A missing or invalid timestamp means "read up to
 * now", and a future timestamp is clamped to now.
 */
export async function markChatRead(
  uid: string,
  through: unknown,
  channel: ChatChannel = "central",
): Promise<void> {
  const parsed = typeof through === "string" ? Date.parse(through) : Number.NaN;

  const cutoff = new Date(
    Number.isFinite(parsed) ? Math.min(parsed, Date.now()) : Date.now(),
  );

  const db = getAdminFirestore();
  const reference = chatReads(channel).doc(uid);

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reference);
    const current = snapshot.data()?.lastReadAt;

    if (current instanceof Timestamp && current.toMillis() >= cutoff.getTime()) {
      return;
    }

    transaction.set(
      reference,
      {
        lastReadAt: Timestamp.fromDate(cutoff),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });
}
