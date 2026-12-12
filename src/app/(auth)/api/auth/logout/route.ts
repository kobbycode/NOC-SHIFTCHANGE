import { NextRequest, NextResponse } from "next/server";

import {
  promotedAccountAfterSignOut,
  readVault,
  requestCookieGetter,
  responseVaultCookies,
  signOutAll,
  signOutCurrent,
} from "@/lib/auth/account-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Body: `{ scope: "current" | "all" }`, defaulting to "current" so an existing
// caller that posts no body still ends exactly one session.
export async function POST(request: NextRequest) {
  let scope: "current" | "all" = "current";

  try {
    const body: unknown = await request.json();

    if (
      body &&
      typeof body === "object" &&
      "scope" in body &&
      (body as { scope?: unknown }).scope === "all"
    ) {
      scope = "all";
    }
  } catch {
    // No body: end only the active account.
  }

  const getCookie = requestCookieGetter(request);
  const state = readVault(getCookie);

  // Signing out of one account on a device that holds others means the browser
  // becomes one of them; name it so the UI can land there instead of a login
  // form the user is not actually signed out of.
  const promoted =
    scope === "current" ? promotedAccountAfterSignOut(state, getCookie) : null;

  const response = NextResponse.json({
    success: true,
    user: promoted
      ? {
          uid: promoted.uid,
          fullName: promoted.fullName,
          email: promoted.email,
          role: promoted.role,
        }
      : null,
  });

  const jar = responseVaultCookies(response, getCookie);

  if (scope === "all") {
    signOutAll(jar, state);
  } else {
    signOutCurrent(jar, state);
  }

  return response;
}
