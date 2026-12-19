
"use client";

import { useEffect, useState, type FormEvent } from "react";

import { useRouter } from "next/navigation";
import Image from "next/image";
import appIcon from "@/app/icon.svg";

import {
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import { auth } from "@/lib/firebase/client";

import { PasswordInput } from "@/components/ui/password-input";

import {
  ROLE_HOME,
  isUserRole,
} from "@/types/auth";
import { getFirebaseErrorMessage } from "@/lib/errors/messages";
import { StationLogo } from "@/components/stations/station-logo";

// The broadcast brands flank the sign-in card on wide screens and sit beneath
// it on phones, so the login page reads like the rest of the group's tools.
const BRAND_COLUMNS: Array<Array<{ id: string; name: string }>> = [
  [
    { id: "joy-fm", name: "Joy FM" },
    { id: "adom-fm", name: "Adom FM" },
  ],
  [
    { id: "asempa-fm", name: "Asempa FM" },
    { id: "hitz-fm", name: "Hitz FM" },
  ],
];

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [addingAccount, setAddingAccount] = useState(false);

  // `?add=1` comes from the account menu when other accounts are already
  // signed in on this device. Read after mount so hydration stays deterministic.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mode = new URLSearchParams(window.location.search).get("add");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAddingAccount(mode === "1");
  }, []);

  async function handleLogin(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const credential =
        await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );

      const idToken =
        await credential.user.getIdToken();

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ idToken }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error ?? "Unable to sign in."
        );
      }

      // Validate the role before using it
      // to select the dashboard route.
      const userRole: unknown = result.user?.role;

      if (!isUserRole(userRole)) {
        throw new Error("Invalid account role.");
      }

      
const dashboardPath = ROLE_HOME[userRole];

      const mustChangePassword =
        result.user.mustChangePassword === true;

      await signOut(auth);

      if (addingAccount) {
        // This device already holds server-rendered pages for the account that
        // was active a moment ago. A full load is the only way to discard every
        // cached payload and render under the account just added.
        window.location.assign(
          mustChangePassword ? "/change-password" : dashboardPath
        );
      } else if (mustChangePassword) {
        router.replace("/change-password");
      } else {
        router.replace(dashboardPath);
      }

      router.refresh();

    } catch (err) {
  await signOut(auth).catch(() => {});

  console.error("Login failed:", err);

  setError(
    getFirebaseErrorMessage(err)
  );

} finally {
  setLoading(false);
}
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[var(--background)] px-4 pb-10 pt-24 dark:bg-slate-950">
      <header className="absolute left-4 top-5 flex items-center gap-3 sm:left-8 sm:top-6">
        <Image src={appIcon} alt="" width={40} height={40} priority />
        <span className="text-xl font-bold tracking-tight text-[var(--foreground)]">Shift Change</span>
      </header>
      <div className="grid w-full max-w-5xl grid-cols-1 items-center gap-6 lg:grid-cols-[1fr_minmax(0,28rem)_1fr] lg:gap-10">
        <div className="order-2 mx-auto grid w-full max-w-[13rem] grid-cols-2 justify-items-center gap-3 lg:order-1 lg:grid-cols-1 lg:max-w-none lg:gap-5">
          {BRAND_COLUMNS[0].map((station) => (
            <StationLogo
              key={station.id}
              stationId={station.id}
              stationName={station.name}
              showName={false}
              large
            />
          ))}
        </div>

        <div className="order-1 mx-auto w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900 lg:order-2 lg:max-w-none">

          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold text-[var(--foreground)]">
              {addingAccount ? "Add another account" : "Sign in to your account"}
            </h1>
          </div>

          <form
            onSubmit={handleLogin}
            className="space-y-5"
          >
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium"
              >
                Email address
              </label>

              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 bg-transparent px-4 py-3 outline-none focus:border-[var(--accent)] dark:border-slate-700"
                placeholder="Enter your email"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium"
              >
                Password
              </label>

              <PasswordInput
                id="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 bg-transparent px-4 py-3 outline-none focus:border-[var(--accent)] dark:border-slate-700"
                placeholder="Enter your password"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-accent w-full rounded-lg px-4 py-3 font-semibold disabled:opacity-50"
            >
              {loading
                ? addingAccount
                  ? "Adding account..."
                  : "Signing in..."
                : addingAccount
                  ? "Add account"
                  : "Sign in"}
            </button>
          </form>

          {addingAccount && (
            <p className="mt-4 text-center text-xs text-[var(--muted)]">
              Your other accounts stay signed in. Switch between them from the
              account menu.
            </p>
          )}

          <p className="mt-6 text-center text-xs text-[var(--muted)]">
            Accounts are created by your administrator.
          </p>

        </div>

        <div className="order-3 mx-auto grid w-full max-w-[13rem] grid-cols-2 justify-items-center gap-3 lg:grid-cols-1 lg:max-w-none lg:gap-5">
          {BRAND_COLUMNS[1].map((station) => (
            <StationLogo
              key={station.id}
              stationId={station.id}
              stationName={station.name}
              showName={false}
              large
            />
          ))}
        </div>
      </div>
    </main>
  );
}
