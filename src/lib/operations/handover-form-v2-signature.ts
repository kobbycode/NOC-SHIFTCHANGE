// Section G is derived on the client from the selected pairs, so it stays in
// its own module: the form domain imports node:crypto and cannot be bundled for
// the browser.

export interface EqualHandoverSignatureParticipant {
  side: "outgoing" | "incoming";
  name: string;
}

function participantName(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

// One record line per participant on each side. The signatures themselves are
// the personal password confirmations in the report workflow, so the outgoing
// form only names who will sign.
export function deriveSignatureParticipants(input: {
  outgoingNames: readonly unknown[];
  incomingNames: readonly unknown[];
}): EqualHandoverSignatureParticipant[] {
  return [
    ...input.outgoingNames.map((name) => ({
      side: "outgoing" as const,
      name: participantName(name, "Unnamed technician"),
    })),
    ...input.incomingNames.map((name) => ({
      side: "incoming" as const,
      name: participantName(name, "Not yet selected"),
    })),
  ];
}
