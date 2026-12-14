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
