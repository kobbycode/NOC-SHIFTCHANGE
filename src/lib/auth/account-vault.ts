import "server-only";

import type { NextResponse } from "next/server";

import { getAdminAuth, getAdminFirestore } from "@/lib/firebase/admin";
import { isUserRole, type UserRole } from "@/types/auth";

import { SESSION_COOKIE, SESSION_DURATION_MS, applySessionCookie } from "./session-cookie";

// Multiple accounts signed in on one device, the way a mail client keeps several
// accounts and switches between them.
//
// Invariant: the ACTIVE account's Firebase session cookie lives in `__session`
// exactly as it always has, so `getCurrentUser()` and all 88 of its call sites
// are unchanged. Every PARKED account keeps its own session cookie in
// `__session_<slot>`, and `__accounts` holds only display metadata — never a
// credential. Switching is therefore pure cookie shuffling: no token is minted,
// no Firebase state changes, and the interactive-login freshness rule in
// `api/auth/login` is never weakened.
export const ACCOUNT_INDEX_COOKIE = "__accounts";

// Four accounts is the ceiling: each Firebase session cookie is ~1.3-2.2 KB and
// every request carries all of them in the Cookie header.
export const MAX_VAULT_ACCOUNTS = 4;

const INDEX_VERSION = 1;
const SLOT_PATTERN = /^a[1-9]$/;
const MAX_NAME_LENGTH = 80;
const MAX_EMAIL_LENGTH = 120;

export interface VaultAccount {
  slot: string;
  uid: string;
  fullName: string;
  email: string;
  role: UserRole;
}

export interface VaultState {
  accounts: VaultAccount[];
  activeSlot: string | null;
}

export type CookieGetter = (name: string) => string | undefined;

export interface VaultCookies {
  get: CookieGetter;
  set: (name: string, value: string) => void;
  remove: (name: string) => void;
}

/** The account cannot be added because the device already holds the maximum. */
export class VaultLimitError extends Error {
  constructor() {
    super(`A maximum of ${MAX_VAULT_ACCOUNTS} accounts can be signed in on one device. Sign out of one first.`);
    this.name = "VaultLimitError";
  }
}

/** The requested slot is not in the vault any more. */
export class VaultAccountMissingError extends Error {
  constructor() {
    super("That account is no longer signed in on this device.");
    this.name = "VaultAccountMissingError";
  }
}

export function parkedSessionCookieName(slot: string): string {
  return `__session_${slot}`;
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_MS / 1000,
  };
}

export function responseVaultCookies(response: NextResponse, get: CookieGetter): VaultCookies {
  return {
    get,
    set(name, value) {
      response.cookies.set({ name, value, ...sessionCookieOptions() });
    },
    remove(name) {
      response.cookies.set({ name, value: "", ...sessionCookieOptions(), maxAge: 0 });
    },
  };
}

interface CookieStoreLike {
  get?: (name: string) => { value: string } | undefined;
  set: (name: string, value: string, options?: Record<string, unknown>) => void;
}

/** For handlers that mutate `cookies()` in place instead of a response. */
export function storeVaultCookies(store: CookieStoreLike): VaultCookies {
  return {
    get: (name) => store.get?.(name)?.value,
    set: (name, value) => store.set(name, value, sessionCookieOptions()),
    remove: (name) => store.set(name, "", { ...sessionCookieOptions(), maxAge: 0 }),
  };
}

/**
 * Cookie reader for a route handler. Uses `request.cookies`, so routes never
 * depend on `next/headers` and stay loadable in the unit harnesses.
 */
export function requestCookieGetter(request: unknown): CookieGetter {
  const requestCookies = (
    request as { cookies?: { get?: (name: string) => { value: string } | undefined } }
  ).cookies;

  return (name) => requestCookies?.get?.(name)?.value;
}

interface StoredAccount {
  s: string;
  u: string;
  n: string;
  e: string;
  r: string;
}

interface StoredIndex {
  v: number;
  a: string | null;
  c: StoredAccount[];
}

function clip(value: string, limit: number): string {
  return value.length <= limit ? value : value.slice(0, limit);
}

function serialize(state: VaultState): string {
  const index: StoredIndex = {
    v: INDEX_VERSION,
    a: state.activeSlot,
    c: state.accounts.map((account) => ({
      s: account.slot,
      u: account.uid,
      n: clip(account.fullName, MAX_NAME_LENGTH),
      e: clip(account.email, MAX_EMAIL_LENGTH),
      r: account.role,
    })),
  };
  return JSON.stringify(index);
}

/** Parses the index defensively: anything malformed degrades to "no vault". */
export function parseVaultIndex(raw: string | undefined): VaultState {
  const empty: VaultState = { accounts: [], activeSlot: null };
  if (!raw) return empty;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== "object") return empty;

  const index = parsed as Partial<StoredIndex>;
  if (index.v !== INDEX_VERSION || !Array.isArray(index.c)) return empty;

  const accounts: VaultAccount[] = [];
  const seenSlots = new Set<string>();
  const seenUids = new Set<string>();

  for (const entry of index.c) {
    if (!entry || typeof entry !== "object") continue;
    const stored = entry as Partial<StoredAccount>;

    const slotValue = stored.s;
    const uidValue = stored.u;
    const nameValue = stored.n;
    const emailValue = stored.e;
    const roleValue = stored.r;

    if (typeof slotValue !== "string" || !SLOT_PATTERN.test(slotValue)) continue;
    if (typeof uidValue !== "string" || uidValue.length === 0) continue;
    if (typeof nameValue !== "string" || nameValue.length === 0) continue;
    if (typeof emailValue !== "string") continue;
    if (!isUserRole(roleValue)) continue;
    if (seenSlots.has(slotValue) || seenUids.has(uidValue)) continue;

    seenSlots.add(slotValue);
    seenUids.add(uidValue);
    accounts.push({
      slot: slotValue,
      uid: uidValue,
      fullName: nameValue,
      email: emailValue,
      role: roleValue,
    });

    if (accounts.length === MAX_VAULT_ACCOUNTS) break;
  }

  const activeCandidate = index.a;
  const activeSlot =
    typeof activeCandidate === "string" &&
    accounts.some((account) => account.slot === activeCandidate)
      ? activeCandidate
      : null;

  return { accounts, activeSlot };
}

export function readVault(get: CookieGetter): VaultState {
  return parseVaultIndex(get(ACCOUNT_INDEX_COOKIE));
}

function writeIndex(cookies: VaultCookies, state: VaultState): void {
  if (state.accounts.length === 0) {
    // Only clear the cookie when it is actually there: a redundant Set-Cookie
    // is noise, and callers that record cookie writes would see it twice.
    if (cookies.get(ACCOUNT_INDEX_COOKIE) !== undefined) {
      cookies.remove(ACCOUNT_INDEX_COOKIE);
    }
    return;
  }
  cookies.set(ACCOUNT_INDEX_COOKIE, serialize(state));
}

function allocateSlot(state: VaultState): string {
  for (let position = 1; position <= MAX_VAULT_ACCOUNTS; position += 1) {
    const slot = `a${position}`;
    if (!state.accounts.some((account) => account.slot === slot)) return slot;
  }
  throw new VaultLimitError();
}

export interface ActivateAccountInput {
  account: Omit<VaultAccount, "slot">;
  sessionCookie: string;
  currentSessionCookie: string | undefined;
  /** Accounts whose sessions were just revoked; they must leave the vault. */
  revokedUids?: readonly string[];
}

/**
 * Makes `account` the active account, parking whoever currently holds the
 * console. Applies in one pass so a sign-in that also revokes the outgoing pair
 * (incoming acceptance) never leaves a half-updated index behind.
 */
export function activateAccount(
  cookies: VaultCookies,
  state: VaultState,
  input: ActivateAccountInput,
): VaultState {
  let accounts = [...state.accounts];

  // Park the console holder before `__session` is overwritten.
  if (state.activeSlot && input.currentSessionCookie) {
    cookies.set(parkedSessionCookieName(state.activeSlot), input.currentSessionCookie);
  }

  // Drop entries whose session is already gone (expired, revoked elsewhere or
  // cleared by another tab) so they can never occupy a slot or block the
  // account ceiling. The account signing in is always kept.
  accounts = accounts.filter((account) => {
    if (account.uid === input.account.uid) return true;
    if (account.slot === state.activeSlot) return Boolean(input.currentSessionCookie);
    return Boolean(cookies.get(parkedSessionCookieName(account.slot)));
  });

  const revoked = new Set(input.revokedUids ?? []);
  if (revoked.size > 0) {
    for (const account of accounts) {
      if (revoked.has(account.uid) && account.uid !== input.account.uid) {
        cookies.remove(parkedSessionCookieName(account.slot));
      }
    }
    accounts = accounts.filter(
      (account) => !revoked.has(account.uid) || account.uid === input.account.uid,
    );
  }

  const existing = accounts.find((account) => account.uid === input.account.uid);
  let slot: string;

  if (existing) {
    slot = existing.slot;
    cookies.remove(parkedSessionCookieName(slot));
    accounts = accounts.map((account) =>
      account.uid === input.account.uid ? { ...input.account, slot } : account,
    );
  } else {
    if (accounts.length >= MAX_VAULT_ACCOUNTS) throw new VaultLimitError();
    slot = allocateSlot({ accounts, activeSlot: state.activeSlot });
    accounts = [...accounts, { ...input.account, slot }];
  }

  cookies.set(SESSION_COOKIE, input.sessionCookie);

  const next: VaultState = { accounts, activeSlot: slot };
  writeIndex(cookies, next);
  return next;
}

export interface SwitchAccountInput {
  targetSlot: string;
  currentSessionCookie: string | undefined;
  targetSessionCookie: string;
}

export function switchAccount(
  cookies: VaultCookies,
  state: VaultState,
  input: SwitchAccountInput,
): VaultState {
  const target = state.accounts.find((account) => account.slot === input.targetSlot);
  if (!target) throw new VaultAccountMissingError();
  if (state.activeSlot === target.slot) return state;

  if (state.activeSlot && input.currentSessionCookie) {
    cookies.set(parkedSessionCookieName(state.activeSlot), input.currentSessionCookie);
  }

  cookies.set(SESSION_COOKIE, input.targetSessionCookie);
  cookies.remove(parkedSessionCookieName(target.slot));

  const next: VaultState = { accounts: state.accounts, activeSlot: target.slot };
  writeIndex(cookies, next);
  return next;
}

/**
 * The account that would take the console if the active account signed out.
 * Order matches `signOutCurrent`, so a response body can name the account the
 * browser is about to become before any cookie is written.
 */
export function promotedAccountAfterSignOut(
  state: VaultState,
  get: CookieGetter,
): VaultAccount | null {
  return (
    state.accounts.find(
      (account) =>
        account.slot !== state.activeSlot &&
        Boolean(get(parkedSessionCookieName(account.slot))),
    ) ?? null
  );
}

/**
 * Ends only the active account's session. A parked account that still holds a
 * live session is promoted so the device stays usable, matching a mail client
 * that falls back to another signed-in account.
 */
export function signOutCurrent(cookies: VaultCookies, state: VaultState): VaultState {
  cookies.remove(SESSION_COOKIE);

  const remaining = state.accounts.filter((account) => account.slot !== state.activeSlot);
  const promoted = promotedAccountAfterSignOut(state, cookies.get);
  const parked = promoted ? cookies.get(parkedSessionCookieName(promoted.slot)) : undefined;

  if (promoted && parked) {
    cookies.set(SESSION_COOKIE, parked);
    cookies.remove(parkedSessionCookieName(promoted.slot));
    const next: VaultState = { accounts: remaining, activeSlot: promoted.slot };
    writeIndex(cookies, next);
    return next;
  }

  // Nothing was promoted, so no remaining entry can have a live session: the
  // index must not leave ghost accounts behind to occupy slots later.
  const next: VaultState = { accounts: promoted ? remaining : [], activeSlot: null };
  writeIndex(cookies, next);
  return next;
}

export function signOutAll(cookies: VaultCookies, state: VaultState): VaultState {
  for (const account of state.accounts) {
    cookies.remove(parkedSessionCookieName(account.slot));
  }
  cookies.remove(SESSION_COOKIE);
  cookies.remove(ACCOUNT_INDEX_COOKIE);
  return { accounts: [], activeSlot: null };
}

/** Revocation-checked: a parked session revoked at handover can never return. */
export async function verifySessionUid(sessionCookie: string): Promise<string | null> {
  try {
    const decoded = await getAdminAuth().verifySessionCookie(sessionCookie, true);
    return typeof decoded.uid === "string" && decoded.uid.length > 0 ? decoded.uid : null;
  } catch {
    return null;
  }
}

export async function resolveVaultAccount(
  uid: string,
): Promise<Omit<VaultAccount, "slot"> | null> {
  try {
    const auth = getAdminAuth();
    const account = await auth.getUser(uid);
    if (account.disabled === true) return null;

    const snapshot = await getAdminFirestore().collection("users").doc(uid).get();
    if (!snapshot.exists) return null;

    const profile = snapshot.data();
    if (!profile || !isUserRole(profile.role)) return null;
    if (profile.status !== "active" || profile.statusOperation != null) return null;

    const fullName =
      typeof profile.fullName === "string" && profile.fullName.length > 0
        ? profile.fullName
        : (account.email ?? "Account");
    const email =
      account.email ?? (typeof profile.email === "string" ? profile.email : "");

    return { uid, fullName, email, role: profile.role };
  } catch {
    return null;
  }
}

/**
 * Post-acceptance session handover on a shared console: the accepting incoming
 * technician becomes active, the console actor is parked, and the outgoing pair
 * whose sessions were just revoked is removed. Best-effort by contract — the
 * acceptance has already committed, so failure falls back to a plain cookie.
 */
export async function activateAcceptedSession(
  response: NextResponse,
  get: CookieGetter,
  input: { uid: string; sessionCookie: string; revokedUids: readonly string[] },
): Promise<void> {
  // Response stubs in the unit harnesses carry no cookie jar; nothing to do.
  if (
    typeof (response as { cookies?: { set?: unknown } }).cookies?.set !== "function"
  ) {
    return;
  }

  const account = await resolveVaultAccount(input.uid);
  if (!account) {
    applySessionCookie(response, input.sessionCookie);
    return;
  }

  activateAccount(responseVaultCookies(response, get), readVault(get), {
    account,
    sessionCookie: input.sessionCookie,
    currentSessionCookie: get(SESSION_COOKIE),
    revokedUids: input.revokedUids,
  });
}
