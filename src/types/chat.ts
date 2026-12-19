import type { UserRole } from "./auth";

/**
 * Shared chat vocabulary.
 *
 * This module is imported by both server code (which reads and writes the
 * conversation through the Admin SDK) and the client component that renders
 * it, so it must never import `server-only` or a browser-only SDK.
 */

/** Longest message the compose box will accept. */
export const CHAT_MESSAGE_MAX_LENGTH = 500;

/** How many recent messages the conversation shows. */
export const CHAT_MESSAGE_PAGE_SIZE = 100;

export interface ChatMessage {
  id: string;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  reply?: ChatReply;
  attachment?: ChatAttachment;
  mentions?: ChatPerson[];
  reactions?: ChatReactionEntry[];
  pinned?: boolean;
  starred?: boolean;
  /** ISO-8601 timestamp, or null when the server has not stamped the message yet. */
  createdAt: string | null;
}

/** The signed-in person viewing the conversation. */
export interface ChatViewer {
  uid: string;
  fullName: string;
  role: UserRole;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrator",
  supervisor: "Supervisor",
  technician: "Technician",
};

export function chatRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role];
}

export const CHAT_REACTIONS = ["👍", "✅", "❤️", "👀", "🙏"] as const;
export type ChatReaction = (typeof CHAT_REACTIONS)[number];

export interface ChatPerson {
  uid: string;
  name: string;
}

export interface ChatReply {
  id: string;
  authorName: string;
  text: string;
}

export interface ChatAttachment {
  voice?: boolean;
  name: string;
  contentType: string;
  size: number;
}

export interface ChatReactionEntry {
  emoji: ChatReaction;
  count: number;
  reacted: boolean;
}

export interface ChatActivity {
  starred: ChatMessage[];
  pinned: ChatMessage[];
  typing: ChatPerson[];
  mentions: ChatMessage[];
}

export const CHAT_CHANNELS = ["central", "morning", "night"] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export function isChatChannel(value: unknown): value is ChatChannel {
  return typeof value === "string" && CHAT_CHANNELS.some(channel => channel === value);
}

export interface ChatReadReceipt {
  uid: string;
  name: string;
  readAt: string | null;
}
