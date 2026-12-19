import "server-only";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getAdminApp, getAdminFirestore } from "@/lib/firebase/admin";
import type { AppUser } from "@/types/auth";
import { CHAT_MESSAGE_MAX_LENGTH, CHAT_REACTIONS, CHAT_CHANNELS, isChatChannel, type ChatChannel, type ChatReadReceipt, type ChatAttachment, type ChatMessage, type ChatPerson, type ChatReply } from "@/types/chat";
import { chatMessages, chatReads, ChatMessageError, toMessage } from "./chat-service";

const messages = chatMessages;
const typing = (channel: ChatChannel) => getAdminFirestore().collection(channel === "central" ? "chat_typing" : "chat_typing_" + channel);
const stars = (uid: string) => getAdminFirestore().collection("chat_stars").doc(uid).collection("items");
const mentionInbox = (uid: string) => getAdminFirestore().collection("chat_mention_inbox").doc(uid).collection("items");
const maxFileSize = 5 * 1024 * 1024;
const allowedTypes = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf",
  "text/plain", "text/csv", "audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function bucket() {
  const name = process.env.FIREBASE_STORAGE_BUCKET ?? process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!name) throw new ChatMessageError("Attachment storage is not configured.", 503);
  return getStorage(getAdminApp()).bucket(name);
}

export async function findChatPeople(query: string): Promise<ChatPerson[]> {
  const snapshot = await getAdminFirestore().collection("users").where("status", "==", "active").get();
  const term = query.trim().toLowerCase();
  return snapshot.docs.flatMap(doc => {
    const data = doc.data();
    const name = typeof data.fullName === "string" ? data.fullName.trim() : "";
    return name && name.toLowerCase().includes(term) ? [{ uid: doc.id, name }] : [];
  }).slice(0, 12);
}

export async function sendRichChatMessage(
  actor: AppUser,
  input: { text?: unknown; replyId?: unknown; mentionUids?: unknown; voice?: unknown },
  file?: File | null,
  channel: ChatChannel = "central",
): Promise<ChatMessage> {
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if ((!text && !file) || text.length > CHAT_MESSAGE_MAX_LENGTH) {
    throw new ChatMessageError("Enter a message or attach a file within the message limit.");
  }
  const contentType = file?.type.split(";")[0] ?? "";
  if (file && (file.size < 1 || file.size > maxFileSize || !allowedTypes.has(contentType) || (contentType.startsWith("audio/") && input.voice !== true))) {
    throw new ChatMessageError("Choose a supported image, PDF, document, spreadsheet, or text file up to 5 MB.");
  }

  let reply: ChatReply | undefined;
  if (typeof input.replyId === "string" && input.replyId) {
    if (input.replyId.includes("/")) throw new ChatMessageError("Invalid reply.");
    const original = await messages(channel).doc(input.replyId).get();
    if (!original.exists) throw new ChatMessageError("The message being replied to was not found.");
    const data = original.data()!;
    reply = { id: original.id, authorName: String(data.authorName ?? "Unknown"), text: String(data.text || data.attachment?.name || "Attachment").slice(0, 160) };
  }

  const ids = Array.isArray(input.mentionUids)
    ? [...new Set(input.mentionUids.filter((uid): uid is string => typeof uid === "string" && !uid.includes("/") && uid !== actor.uid))].slice(0, 10)
    : [];
  const mentions: ChatPerson[] = [];
  if (ids.length) {
    const profiles = await getAdminFirestore().getAll(...ids.map(uid => getAdminFirestore().collection("users").doc(uid)));
    for (const profile of profiles) {
      const data = profile.data();
      if (data?.status === "active" && typeof data.fullName === "string" && text.includes("@" + data.fullName)) {
        mentions.push({ uid: profile.id, name: data.fullName });
      }
    }
  }

  const reference = messages(channel).doc();
  let attachment: ChatAttachment | undefined;
  if (file) {
    attachment = { name: file.name.replace(/[\\/\r\n]/g, "_").slice(0, 160), contentType, size: file.size, ...(input.voice === true && contentType.startsWith("audio/") ? { voice: true } : {}) };
    await bucket().file("central-chat/" + reference.id).save(Buffer.from(await file.arrayBuffer()), {
      contentType,
      metadata: { cacheControl: "private, no-store" },
    });
  }
  const batch = getAdminFirestore().batch();
  batch.set(reference, {
    authorUid: actor.uid, authorName: actor.fullName, authorRole: actor.role, text,
    createdAt: FieldValue.serverTimestamp(), pinned: false,
    ...(reply ? { reply } : {}), ...(attachment ? { attachment } : {}),
    ...(mentions.length ? { mentions } : {}),
  });
  for (const person of mentions) {
    batch.set(mentionInbox(person.uid).doc(reference.id), {
      messageId: reference.id, channel, createdAt: FieldValue.serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    if (attachment) await bucket().file("central-chat/" + reference.id).delete().catch(() => {});
    throw error;
  }
  const saved = await reference.get();
  return toMessage(saved.id, saved.data() ?? {}, actor.uid);
}

export async function chatAction(actor: AppUser, input: Record<string, unknown>, channel: ChatChannel = "central") {
  if (input.action === "typing") {
    const ref = typing(channel).doc(actor.uid);
    if (input.active === true) {
      await ref.set({ uid: actor.uid, name: actor.fullName, expiresAt: Date.now() + 10000 });
    } else {
      await ref.delete();
    }
    return null;
  }
  if (typeof input.id !== "string" || !input.id || input.id.includes("/")) throw new ChatMessageError("Invalid message.");
  const ref = messages(channel).doc(input.id);
  if (input.action === "star") {
    const star = stars(actor.uid).doc(channel + "_" + input.id);
    await getAdminFirestore().runTransaction(async transaction => {
      const [message, existing] = await Promise.all([transaction.get(ref), transaction.get(star)]);
      if (!message.exists) throw new ChatMessageError("Message not found.", 404);
      if (existing.exists) transaction.delete(star);
      else transaction.set(star, { channel, messageId: input.id, starredAt: FieldValue.serverTimestamp() });
    });
    return null;
  }
  await getAdminFirestore().runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new ChatMessageError("Message not found.", 404);
    const data = snapshot.data()!;
    if (input.action === "pin") {
      transaction.update(ref, { pinned: data.pinned !== true });
    } else if (input.action === "react" && CHAT_REACTIONS.some(emoji => emoji === input.emoji)) {
      const emoji = String(input.emoji);
      const reactions: Record<string, string[]> = { ...(data.reactions ?? {}) };
      const users = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
      reactions[emoji] = users.includes(actor.uid) ? users.filter(uid => uid !== actor.uid) : [...users, actor.uid];
      transaction.update(ref, { reactions });
    } else {
      throw new ChatMessageError("Unknown chat action.");
    }
  });
  const updated = await ref.get();
  return toMessage(updated.id, updated.data() ?? {}, actor.uid);
}

export async function chatActivity(uid: string, channel: ChatChannel = "central") {
  const [pins, active, mentionDocs, starDocs] = await Promise.all([
    messages(channel).where("pinned", "==", true).limit(20).get(),
    typing(channel).where("expiresAt", ">", Date.now()).limit(30).get(),
    mentionInbox(uid).orderBy("createdAt", "desc").limit(30).get(),
    stars(uid).where("channel", "==", channel).limit(100).get(),
  ]);
  const channelMentions = mentionDocs.docs.filter(doc => (doc.data().channel ?? "central") === channel);
  const mentioned = channelMentions.length ? await getAdminFirestore().getAll(...channelMentions.map(doc => messages(channel).doc(String(doc.data().messageId)))) : [];
  const starred = starDocs.empty ? [] : await getAdminFirestore().getAll(...starDocs.docs.map(doc => messages(channel).doc(String(doc.data().messageId))));
  return {
    starred: starred.filter(doc => doc.exists).map(doc => ({ ...toMessage(doc.id, doc.data() ?? {}, uid), starred: true })),
    pinned: pins.docs.map(doc => toMessage(doc.id, doc.data(), uid)).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")),
    typing: active.docs.filter(doc => doc.id !== uid).map(doc => ({ uid: doc.id, name: String(doc.data().name ?? "Teammate") })),
    mentions: mentioned.filter(doc => doc.exists).map(doc => toMessage(doc.id, doc.data() ?? {}, uid)),
  };
}

export async function unreadMentions(uid: string) {
  const [items, ...markers] = await Promise.all([
    mentionInbox(uid).orderBy("createdAt", "desc").limit(100).get(),
    ...CHAT_CHANNELS.map(channel => chatReads(channel).doc(uid).get()),
  ]);
  return items.docs.filter(doc => {
    const channel = isChatChannel(doc.data().channel) ? doc.data().channel as ChatChannel : "central";
    const marker = markers[CHAT_CHANNELS.indexOf(channel)]?.data()?.lastReadAt;
    const created = doc.data().createdAt;
    return !(marker instanceof Timestamp) || !(created instanceof Timestamp) || created.toMillis() > marker.toMillis();
  }).length;
}

export async function getChatAttachment(id: string, channel: ChatChannel = "central") {
  if (!id || id.includes("/")) throw new ChatMessageError("Attachment not found.", 404);
  const data = (await messages(channel).doc(id).get()).data();
  if (!data?.attachment) throw new ChatMessageError("Attachment not found.", 404);
  const metadata = data.attachment as ChatAttachment;
  const [bytes] = await bucket().file("central-chat/" + id).download();
  return { bytes, metadata };
}

export async function getChatMessage(id: string, uid: string, channel: ChatChannel = "central") {
  if (!id || id.includes("/")) throw new ChatMessageError("Message not found.", 404);
  const snapshot = await messages(channel).doc(id).get();
  if (!snapshot.exists) throw new ChatMessageError("Message not found.", 404);
  return toMessage(snapshot.id, snapshot.data() ?? {}, uid);
}

export async function chatReadReceipts(id: string, actor: AppUser, channel: ChatChannel) {
  const message = await getChatMessage(id, actor.uid, channel);
  if (message.authorUid !== actor.uid || !message.createdAt) throw new ChatMessageError("Message information is unavailable.", 404);
  const snapshot = await chatReads(channel).where("lastReadAt", ">=", Timestamp.fromDate(new Date(message.createdAt))).limit(200).get();
  const readers = snapshot.docs.filter(doc => doc.id !== actor.uid);
  if (!readers.length) return [];
  const profiles = await getAdminFirestore().getAll(...readers.map(doc => getAdminFirestore().collection("users").doc(doc.id)));
  const result: ChatReadReceipt[] = [];
  readers.forEach((doc, index) => {
    const stamp = doc.data().updatedAt;
    result.push({ uid: doc.id, name: String(profiles[index]?.data()?.fullName ?? "Teammate"), readAt: stamp instanceof Timestamp ? stamp.toDate().toISOString() : null });
  });
  return result;
}
