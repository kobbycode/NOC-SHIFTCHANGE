import type { NextRequest } from "next/server";

/*
 * Server-side same-origin check for state-changing browser requests.
 *
 * A local run answers on localhost, 127.0.0.1 and [::1], but Next.js reports
 * the request origin under a single spelling regardless of which one the
 * browser used. The loopback spellings are therefore compared as one host so
 * the demo works whichever loopback URL a technician opened. Every other
 * host, as well as the protocol and port everywhere, must still match exactly.
 */
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function canonicalOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    const hostname = LOOPBACK_HOSTNAMES.has(url.hostname) ? "loopback" : url.hostname;
    return `${url.protocol}//${hostname}:${url.port}`;
  } catch {
    return null;
  }
}

export function isSameOrigin(
  request: NextRequest,
  origin: string | null = request.headers.get("origin"),
): boolean {
  if (!origin) {
    return false;
  }

  const expectedOrigin = process.env.APP_ORIGIN?.trim() || request.nextUrl.origin;
  const actual = canonicalOrigin(origin);
  const expected = canonicalOrigin(expectedOrigin);

  return actual !== null && actual === expected;
}
