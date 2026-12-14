/**
 * Browser event fired when the conversation has been read.
 *
 * The chat panel dispatches it after it records a read marker, so the header
 * badge clears immediately instead of waiting for its next poll. Shared here
 * rather than duplicated so both sides always agree on the event name.
 */
export const CHAT_READ_EVENT = "shiftchange:chat-read";
