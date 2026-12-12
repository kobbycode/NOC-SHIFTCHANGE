import { NextRequest, NextResponse } from "next/server";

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

import { isSameOrigin } from "@/lib/http/same-origin";

import { getAdminAuth } from "@/lib/firebase/admin";
import { SESSION_COOKIE, SESSION_DURATION_MS } from "@/lib/auth/session-cookie";
import {
  PasswordReauthenticationError,
  authenticatePasswordForSession,
} from "@/lib/auth/password-reauthentication";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  // Read body once and keep it in scope.
  const body: unknown = await request.json();

  let slot: unknown;
  try {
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

  // The account we are switching TO must exist in the vault.
  const account = state.accounts.find((entry) => entry.slot === slot);
  if (!account) {
    return NextResponse.json(
      { error: new VaultAccountMissingError().message },
      { status: 409 }
    );
  }

  // If this is the currently active account, nothing to swap, but the UI still
  // gets a user payload.
  if (state.activeSlot === slot) {
    return NextResponse.json({
      success: true,
      user: { uid: account.uid, fullName: account.fullName, email: account.email, role: account.role },
    });
  }

  // ----- Password-required step -----
  // The user must provide the target account's password to switch.
  // If no password is supplied, the switch is rejected so that a malicious or
  // careless click on another account's slot cannot immediately hijack the
  // session.
  const password =
    body && typeof body === "object" && "password" in body
      ? (body as { password?: string }).password
      : undefined;

  if (!password || typeof password !== "string") {
    return NextResponse.json(
      { error: "Password is required to switch accounts." },
      { status: 401 }
    );
  }

  // Resolve the authoritative account email before verifying. The vault entry
  // can be stale (a renamed address), and the verifier rejects a mismatched
  // identity, so we deliberately read the current Auth record.
  let targetEmail: string;
  try {
    const targetUser = await getAdminAuth().getUser(account.uid);
    if (!targetUser.email) {
      return NextResponse.json(
        { error: "That account is no longer available." },
        { status: 403 }
      );
    }
    targetEmail = targetUser.email;
  } catch {
    return NextResponse.json(
      { error: "That account is no longer available." },
      { status: 403 }
    );
  }

  // Verify the supplied password against the target identity and retain the
  // one-shot id token. The token is only exchanged for a session cookie if the
  // parked session can no longer be reused (see below); it is never stored.
  let verifiedIdToken: string;
  try {
    const verified = await authenticatePasswordForSession({
      expectedUid: account.uid,
      email: targetEmail,
      password,
    });
    verifiedIdToken = verified.idToken;
  } catch (error) {
    if (error instanceof PasswordReauthenticationError) {
      if (
        error.code === "CONFIGURATION_UNAVAILABLE" ||
        error.code === "SERVICE_UNAVAILABLE"
      ) {
        return NextResponse.json(
          { error: "Unable to verify the password right now. Try again." },
          { status: 503 }
        );
      }
    }
    return NextResponse.json(
      { error: "Invalid password. Switch aborted." },
      { status: 401 }
    );
  }

  // Re-authorize against a fresh profile before issuing anything: a disabled,
  // blocked or role-changed account can never be reached by switching.
  const resolved = await resolveVaultAccount(account.uid);

  if (!resolved) {
    return NextResponse.json(
      { error: "That account is no longer available." },
      { status: 403 }
    );
  }

  // Prefer the parked session: the normal path remains a pure cookie shuffle
  // with no token minted. The parked cookie can still be gone or stale after an
  // emulator restart, an expiry, or a revocation. Because the caller has just
  // proven the target account's password, re-establishing that session is
  // equivalent to the sign-in the old error message asked for, so we mint one
  // fresh session from the verified credential instead of dead-ending.
  const parked = getCookie(parkedSessionCookieName(slot));
  const parkedUid = parked ? await verifySessionUid(parked) : null;

  let targetSessionCookie: string;
  if (parked && parkedUid === account.uid) {
    targetSessionCookie = parked;
  } else {
    try {
      targetSessionCookie = await getAdminAuth().createSessionCookie(
        verifiedIdToken,
        { expiresIn: SESSION_DURATION_MS }
      );
    } catch {
      return NextResponse.json(
        { error: "Unable to re-establish that session. Try again." },
        { status: 503 }
      );
    }
  }

  const response = NextResponse.json({
    success: true,
    user: { uid: resolved.uid, fullName: resolved.fullName, email: resolved.email, role: resolved.role },
  });

  switchAccount(responseVaultCookies(response, getCookie), state, {
    targetSlot: slot,
    currentSessionCookie: getCookie(SESSION_COOKIE),
    targetSessionCookie,
  });

  return response;
}
