
import { NextRequest, NextResponse } from "next/server";

import {
  isSameOrigin,
} from "@/lib/http/same-origin";

import {
  VaultAccountMissingError,
  parkedSessionCookieName,
  readVault,
  requestCookieGetter,
  resolveVaultAccount,
  responseVaultCookies,
  switchAccount,
  verifySessionUid,
} from "@/lib/auth/account-vault";

import { SESSION_COOKIE } from "@/lib/auth/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Switching changes the authorization context, so it carries the same origin
// rule every other mutating route applies.
function sameOrigin(request: NextRequest): boolean {
  return isSameOrigin(request);
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let slot: unknown;
  try {
    const body: unknown = await request.json();
    slot =
      body && typeof body === "object"
        ? (body as { slot?: unknown }).slot
        : undefined;
  } catch {
    return NextResponse.json({ error: "Invalid switch request." }, { status: 400 });
  }

  if (typeof slot !== "string" || !/^a[1-9]$/.test(slot)) {
    return NextResponse.json({ error: "Invalid switch request." }, { status: 400 });
  }

  const getCookie = requestCookieGetter(request);

  const state = readVault(getCookie);
  const account = state.accounts.find((entry) => entry.slot === slot);

  if (!account) {
    return NextResponse.json(
      { error: new VaultAccountMissingError().message },
      { status: 409 }
    );
  }

  // Already the active account: nothing to swap, but the UI still gets a user.
  if (state.activeSlot === slot) {
    return NextResponse.json({
      success: true,
      user: {
        uid: account.uid,
        fullName: account.fullName,
        email: account.email,
        role: account.role,
      },
    });
  }

  const parked = getCookie(parkedSessionCookieName(slot));

  if (!parked) {
    return NextResponse.json(
      { error: "That account's session has expired. Sign in to it again." },
      { status: 409 }
    );
  }

  // Revocation-checked: a session revoked at handover cannot be switched back in.
  const uid = await verifySessionUid(parked);

  if (uid === null || uid !== account.uid) {
    return NextResponse.json(
      { error: "That account's session has expired. Sign in to it again." },
      { status: 409 }
    );
  }

  // Re-authorize against a fresh profile: a disabled, blocked or role-changed
  // account can never be reached by switching.
  const resolved = await resolveVaultAccount(uid);

  if (!resolved) {
    return NextResponse.json(
      { error: "That account is no longer available." },
      { status: 403 }
    );
  }

  const response = NextResponse.json({
    success: true,
    user: {
      uid: resolved.uid,
      fullName: resolved.fullName,
      email: resolved.email,
      role: resolved.role,
    },
  });

  switchAccount(responseVaultCookies(response, getCookie), state, {
    targetSlot: slot,
    currentSessionCookie: getCookie(SESSION_COOKIE),
    targetSessionCookie: parked,
  });

  return response;
}
