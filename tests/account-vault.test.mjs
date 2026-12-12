/**
 * Multiple accounts signed in on one device (the header account switcher).
 *
 * These cases exercise the cookie mechanics only: the active account always
 * lives in `__session`, every other account is parked in `__session_<slot>`,
 * and `__accounts` carries display metadata. Revocation and profile checks are
 * covered by the live emulator walkthrough in `tests/run-account-vault.ps1`.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  ACCOUNT_INDEX_COOKIE,
  MAX_VAULT_ACCOUNTS,
  VaultAccountMissingError,
  VaultLimitError,
  activateAccount,
  parkedSessionCookieName,
  parseVaultIndex,
  promotedAccountAfterSignOut,
  readVault,
  signOutAll,
  signOutCurrent,
  switchAccount,
} from "../src/lib/auth/account-vault.ts";

function jar(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get: (name) => values.get(name),
    set: (name, value) => void values.set(name, value),
    remove: (name) => void values.delete(name),
    value: (name) => values.get(name),
    has: (name) => values.has(name),
    names: () => [...values.keys()].sort(),
  };
}

function account(uid, fullName = uid, role = "technician") {
  return { uid, fullName, email: `${uid}@example.test`, role };
}

function signIn(cookies, state, who, session) {
  return activateAccount(cookies, state, {
    account: who,
    sessionCookie: session,
    currentSessionCookie: cookies.get("__session"),
  });
}

test("a missing, malformed or unknown-version index degrades to an empty vault", () => {
  assert.deepEqual(parseVaultIndex(undefined), { accounts: [], activeSlot: null });
  assert.deepEqual(parseVaultIndex("{"), { accounts: [], activeSlot: null });
  assert.deepEqual(parseVaultIndex(JSON.stringify({ v: 999, a: null, c: [] })), {
    accounts: [],
    activeSlot: null,
  });
});

test("index parsing drops duplicate slots, duplicate uids, bad roles and unknown active slots", () => {
  const parsed = parseVaultIndex(
    JSON.stringify({
      v: 1,
      a: "a9",
      c: [
        { s: "a1", u: "u1", n: "One", e: "one@example.test", r: "technician" },
        { s: "a1", u: "u2", n: "Two", e: "two@example.test", r: "technician" },
        { s: "a2", u: "u1", n: "One again", e: "one@example.test", r: "technician" },
        { s: "a3", u: "u3", n: "Three", e: "three@example.test", r: "wizard" },
        { s: "bad", u: "u4", n: "Four", e: "four@example.test", r: "admin" },
      ],
    }),
  );

  assert.deepEqual(parsed.accounts.map((entry) => entry.slot), ["a1"]);
  assert.equal(parsed.activeSlot, null);
});

test("index parsing never exposes more than the device ceiling", () => {
  const entries = Array.from({ length: MAX_VAULT_ACCOUNTS + 3 }, (_, index) => ({
    s: `a${index + 1}`,
    u: `u${index + 1}`,
    n: `User ${index + 1}`,
    e: `u${index + 1}@example.test`,
    r: "technician",
  }));

  assert.equal(parseVaultIndex(JSON.stringify({ v: 1, a: null, c: entries })).accounts.length, MAX_VAULT_ACCOUNTS);
});

test("the first sign-in takes slot a1 and needs no parked cookie", () => {
  const cookies = jar();
  const state = signIn(cookies, readVault(cookies.get), account("kwame", "Kwame Asante"), "session-kwame");

  assert.equal(cookies.get("__session"), "session-kwame");
  assert.equal(cookies.has(parkedSessionCookieName("a1")), false);
  assert.equal(state.activeSlot, "a1");
  assert.deepEqual(readVault(cookies.get), state);
});

test("a second sign-in parks the console holder instead of losing them", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame", "Kwame Asante"), "session-kwame");
  state = signIn(cookies, state, account("ama", "Ama Owusu"), "session-ama");

  assert.equal(cookies.get("__session"), "session-ama");
  assert.equal(cookies.get(parkedSessionCookieName("a1")), "session-kwame");
  assert.equal(state.activeSlot, "a2");
  assert.deepEqual(state.accounts.map((entry) => entry.uid), ["kwame", "ama"]);
});

test("re-authenticating the active account replaces its session without a parked copy", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame", "Kwame Asante"), "session-old");
  state = signIn(cookies, state, account("kwame", "Kwame Asante"), "session-new");

  assert.equal(cookies.get("__session"), "session-new");
  assert.equal(cookies.has(parkedSessionCookieName("a1")), false);
  assert.equal(state.accounts.length, 1);
  assert.equal(state.activeSlot, "a1");
});

test("re-authenticating a parked account moves it back to the console and retires its old parked session", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");
  state = signIn(cookies, state, account("ama"), "session-ama");
  state = signIn(cookies, state, account("kwame"), "session-kwame-new");

  assert.equal(cookies.get("__session"), "session-kwame-new");
  assert.equal(cookies.get(parkedSessionCookieName("a1")), undefined);
  assert.equal(cookies.get(parkedSessionCookieName("a2")), "session-ama");
  assert.equal(state.activeSlot, "a1");
});

test("the device ceiling refuses a fifth account and leaves the vault untouched", () => {
  const cookies = jar();
  let state = { accounts: [], activeSlot: null };

  for (let index = 1; index <= MAX_VAULT_ACCOUNTS; index += 1) {
    state = signIn(cookies, state, account(`u${index}`), `session-${index}`);
  }

  const before = cookies.get(ACCOUNT_INDEX_COOKIE);
  const activeBefore = cookies.get("__session");

  assert.throws(
    () => signIn(cookies, state, account("extra"), "session-extra"),
    VaultLimitError,
  );
  assert.equal(cookies.get("__session"), activeBefore);
  assert.equal(cookies.get(ACCOUNT_INDEX_COOKIE), before);
});

test("stale index entries without a session never occupy a slot", () => {
  const stale = {
    v: 1,
    a: null,
    c: Array.from({ length: MAX_VAULT_ACCOUNTS - 1 }, (_, index) => ({
      s: `a${index + 2}`,
      u: `ghost-${index}`,
      n: `Ghost ${index}`,
      e: `ghost${index}@example.test`,
      r: "technician",
    })),
  };

  const cookies = jar({ [ACCOUNT_INDEX_COOKIE]: JSON.stringify(stale) });
  const state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");

  assert.equal(state.accounts.length, 1);
  assert.equal(state.activeSlot, "a1");
  assert.equal(state.accounts[0].slot, "a1");
});

test("acceptance parks the console actor, activates the incoming technician and removes revoked accounts", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame", "Kwame Asante"), "session-kwame");
  state = signIn(cookies, state, account("ama", "Ama Owusu"), "session-ama");
  state = signIn(cookies, state, account("yaw", "Yaw Darko"), "session-yaw");

  const next = activateAccount(cookies, state, {
    account: account("abena", "Abena Sarpong"),
    sessionCookie: "session-abena",
    currentSessionCookie: cookies.get("__session"),
    revokedUids: ["kwame", "ama"],
  });

  assert.equal(cookies.get("__session"), "session-abena");
  assert.equal(cookies.get(parkedSessionCookieName("a1")), undefined);
  assert.equal(cookies.get(parkedSessionCookieName("a2")), undefined);
  assert.equal(cookies.get(parkedSessionCookieName("a3")), "session-yaw");
  assert.deepEqual(next.accounts.map((entry) => entry.uid), ["yaw", "abena"]);
  // The freed slots are reused, so the active account lands in a1 and the
  // surviving parked console keeps the slot it already had.
  assert.equal(next.activeSlot, "a1");
  assert.equal(next.accounts.find((entry) => entry.uid === "yaw").slot, "a3");
});

test("switching swaps the cookies without minting or re-entering a password", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");
  state = signIn(cookies, state, account("ama"), "session-ama");

  const next = switchAccount(cookies, state, {
    targetSlot: "a1",
    currentSessionCookie: cookies.get("__session"),
    targetSessionCookie: cookies.get(parkedSessionCookieName("a1")),
  });

  assert.equal(cookies.get("__session"), "session-kwame");
  assert.equal(cookies.get(parkedSessionCookieName("a1")), undefined);
  assert.equal(cookies.get(parkedSessionCookieName("a2")), "session-ama");
  assert.equal(next.activeSlot, "a1");
});

test("switching to an unknown slot fails closed", () => {
  const cookies = jar();
  const state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");

  assert.throws(
    () =>
      switchAccount(cookies, state, {
        targetSlot: "a4",
        currentSessionCookie: cookies.get("__session"),
        targetSessionCookie: "whatever",
      }),
    VaultAccountMissingError,
  );
});

test("signing out of one account promotes the next live account", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");
  state = signIn(cookies, state, account("ama"), "session-ama");

  assert.equal(promotedAccountAfterSignOut(state, cookies.get)?.uid, "kwame");

  const next = signOutCurrent(cookies, state);

  assert.equal(cookies.get("__session"), "session-kwame");
  assert.equal(cookies.has(parkedSessionCookieName("a1")), false);
  assert.equal(next.activeSlot, "a1");
  assert.deepEqual(next.accounts.map((entry) => entry.uid), ["kwame"]);
});

test("signing out the last account clears the index instead of leaving ghosts", () => {
  const cookies = jar();
  const state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");

  const next = signOutCurrent(cookies, state);

  assert.equal(cookies.has("__session"), false);
  assert.equal(cookies.has(ACCOUNT_INDEX_COOKIE), false);
  assert.deepEqual(next, { accounts: [], activeSlot: null });
  assert.deepEqual(readVault(cookies.get), { accounts: [], activeSlot: null });
});

test("signing out of all accounts removes every session on the device", () => {
  const cookies = jar();
  let state = signIn(cookies, readVault(cookies.get), account("kwame"), "session-kwame");
  state = signIn(cookies, state, account("ama"), "session-ama");

  const next = signOutAll(cookies, state);

  assert.deepEqual(cookies.names(), []);
  assert.deepEqual(next, { accounts: [], activeSlot: null });
});
