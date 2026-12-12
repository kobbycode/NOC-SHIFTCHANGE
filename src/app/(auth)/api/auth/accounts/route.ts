
import { NextRequest, NextResponse } from "next/server";

import {
  MAX_VAULT_ACCOUNTS,
  parkedSessionCookieName,
  readVault,
  requestCookieGetter,
} from "@/lib/auth/account-vault";

import { getCurrentUser } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Feeds the account switcher. Only display metadata leaves the server; the
// parked session cookies themselves are httpOnly and never exposed.
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }

  const getCookie = requestCookieGetter(request);

  const state = readVault(getCookie);

  // A session that predates the vault has no index yet; it is still a valid
  // single account, so present it as one.
  const visible = state.accounts.filter(
    (account) =>
      account.slot === state.activeSlot ||
      Boolean(getCookie(parkedSessionCookieName(account.slot)))
  );

  const accounts =
    visible.length > 0
      ? visible.map((account) => ({
          slot: account.slot,
          uid: account.uid,
          fullName: account.fullName,
          email: account.email,
          role: account.role,
        }))
      : [
          {
            slot: "",
            uid: user.uid,
            fullName: user.fullName,
            email: user.email,
            role: user.role,
          },
        ];

  return NextResponse.json({
    activeUid: user.uid,
    max: MAX_VAULT_ACCOUNTS,
    accounts,
  });
}
