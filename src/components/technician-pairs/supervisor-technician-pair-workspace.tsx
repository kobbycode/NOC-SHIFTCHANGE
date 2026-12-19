"use client";

import { useConfirmAction } from "@/components/layout/action-dialog-provider";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import Link from "next/link";

import type {
  TechnicianPair,
} from "@/types/technician-pair";

import type {
  TechnicianPairWithTechnicians,
} from "@/lib/technician-pairs/technician-pair-display";

import {
  TECHNICIAN_PAIR_STATUSES,
} from "@/types/technician-pair";

import { SupervisorStandingAdditionalTechnicians } from "@/components/operations/supervisor-standing-additional-technicians";

import {
  createTechnicianPair,
  deactivateTechnicianPair,
  getTechnicianPairs,
  TechnicianPairApiError,
} from "@/lib/technician-pairs/technician-pair-api";

import {
  getEligibleTechnicians,
} from "@/lib/tasks/task-api";

interface TechnicianIdentity {
  uid: string;
  fullName: string;
}

interface ManagedTechnicianAccount {
  uid: string;
  fullName: string;
  status: string;
  mustChangePassword: boolean;
  statusOperationPending: boolean;
}

interface ManagedAccountsResponse {
  users?: Array<{
    uid?: unknown;
    fullName?: unknown;
    role?: unknown;
    status?: unknown;
    mustChangePassword?: unknown;
    statusOperationPending?: unknown;
  }>;
}

/**
 * Reads the technician accounts the acting supervisor is allowed to see so
 * the page can explain why a technician is missing from the pairing
 * dropdown. A failure here must never break the pairing workspace itself.
 */
async function getManagedTechnicianAccounts(): Promise<
  ManagedTechnicianAccount[]
> {
  try {
    const response = await fetch("/api/admin/users", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    const data =
      (await response.json()) as ManagedAccountsResponse;

    if (!Array.isArray(data.users)) {
      return [];
    }

    const accounts: ManagedTechnicianAccount[] = [];

    for (const user of data.users) {
      if (user.role !== "technician") continue;
      if (typeof user.uid !== "string" || !user.uid) continue;

      accounts.push({
        uid: user.uid,

        fullName:
          typeof user.fullName === "string" &&
          user.fullName.trim().length > 0
            ? user.fullName.trim()
            : "Unnamed technician",

        status:
          typeof user.status === "string"
            ? user.status
            : "unknown",

        mustChangePassword:
          user.mustChangePassword === true,

        statusOperationPending:
          user.statusOperationPending === true,
      });
    }

    return accounts;
  } catch {
    return [];
  }
}

function formatTimestamp(
  value: string
): string {
  const date =
    new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function statusLabel(
  pair: TechnicianPair
): string {
  return pair.status ===
    TECHNICIAN_PAIR_STATUSES.ACTIVE
    ? "Active"
    : "Inactive";
}

export function SupervisorTechnicianPairWorkspace() {
  const confirmAction = useConfirmAction();
  const [
    pairs,
    setPairs,
  ] = useState<TechnicianPairWithTechnicians[]>([]);

  const [
    technicians,
    setTechnicians,
  ] = useState<TechnicianIdentity[]>([]);

  const [
    accounts,
    setAccounts,
  ] = useState<ManagedTechnicianAccount[]>([]);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    refreshing,
    setRefreshing,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState<string | null>(null);

  const [
    firstTechnicianUid,
    setFirstTechnicianUid,
  ] = useState("");

  const [
    secondTechnicianUid,
    setSecondTechnicianUid,
  ] = useState("");

  const [
    creating,
    setCreating,
  ] = useState(false);

  const [
    creationError,
    setCreationError,
  ] = useState<string | null>(null);

  const [
    creationMessage,
    setCreationMessage,
  ] = useState<string | null>(null);

  const [
    deactivatingPairId,
    setDeactivatingPairId,
  ] = useState<string | null>(null);

  const [
    deactivationError,
    setDeactivationError,
  ] = useState<string | null>(null);

  const [
    deactivationMessage,
    setDeactivationMessage,
  ] = useState<string | null>(null);

  const workspaceRequestId = useRef(0);

  const loadWorkspace =
    useCallback(
      () => {
        const requestId = ++workspaceRequestId.current;
        return Promise.all([
              getTechnicianPairs(),
              getEligibleTechnicians(),
              getManagedTechnicianAccounts(),
            ]).then(([pairResult, technicianResult, accountResult]) => {

          if (requestId !== workspaceRequestId.current) return;

          setPairs(
            pairResult.pairs
          );

          setTechnicians(
            technicianResult.technicians
          );

          setAccounts(accountResult);

          setFirstTechnicianUid(
            (current) =>
              technicianResult.technicians.some(
                (technician) =>
                  technician.uid === current
              )
                ? current
                : ""
          );

          setSecondTechnicianUid(
            (current) =>
              technicianResult.technicians.some(
                (technician) =>
                  technician.uid === current
              )
                ? current
                : ""
          );
        }).catch((loadError) => {
          if (requestId !== workspaceRequestId.current) return;
          if (
            loadError instanceof
            TechnicianPairApiError
          ) {
            setError(
              loadError.message
            );
          } else if (
            loadError instanceof Error
          ) {
            setError(
              loadError.message
            );
          } else {
            setError(
              "Unable to load technician pairs."
            );
          }
        }).finally(() => {
          if (requestId === workspaceRequestId.current) {
            setLoading(false);
            setRefreshing(false);
          }
        });
      },
      []
    );

  useEffect(() => {
    void loadWorkspace();
    return () => { workspaceRequestId.current += 1; };
  }, [loadWorkspace]);

  async function refreshWorkspace() {
    setRefreshing(true);
    setError(null);
    await loadWorkspace();
  }

  const availableFirstTechnicians =
    useMemo(
      () =>
        technicians.filter(
          (technician) =>
            technician.uid !==
            secondTechnicianUid
        ),
      [
        technicians,
        secondTechnicianUid,
      ]
    );

  const availableSecondTechnicians =
    useMemo(
      () =>
        technicians.filter(
          (technician) =>
            technician.uid !==
            firstTechnicianUid
        ),
      [
        technicians,
        firstTechnicianUid,
      ]
    );

  const hasTwoEligibleTechnicians =
    technicians.length >= 2;

  const technicianReadiness = useMemo(() => {
    const activePairMembers = pairs.filter(
      (pair) => pair.status === TECHNICIAN_PAIR_STATUSES.ACTIVE
    );

    const pairedUids = new Set<string>();
    const pairedNames: string[] = [];

    for (const pair of activePairMembers) {
      pair.technicians.forEach((member, index) => {
        pairedUids.add(
          pair.technicianIds[index] ?? member.uid
        );
        pairedNames.push(member.fullName);
      });
    }

    const eligibleUids = new Set(
      technicians.map((technician) => technician.uid)
    );

    const pendingPassword: string[] = [];
    const inactive: string[] = [];
    const busy: string[] = [];

    for (const account of accounts) {
      if (eligibleUids.has(account.uid)) continue;
      if (pairedUids.has(account.uid)) continue;

      if (account.status !== "active") {
        inactive.push(account.fullName);
        continue;
      }

      if (account.statusOperationPending) {
        busy.push(account.fullName);
        continue;
      }

      if (account.mustChangePassword) {
        pendingPassword.push(account.fullName);
        continue;
      }
    }

    const sortNames = (values: string[]) =>
      Array.from(new Set(values)).sort((a, b) =>
        a.localeCompare(b)
      );

    return {
      ready: sortNames(
        technicians.map((technician) => technician.fullName)
      ),
      pendingPassword: sortNames(pendingPassword),
      paired: sortNames(pairedNames),
      inactive: sortNames(inactive),
      busy: sortNames(busy),
    };
  }, [accounts, pairs, technicians]);

  const selectionIsValid =
    firstTechnicianUid.length > 0 &&
    secondTechnicianUid.length > 0 &&
    firstTechnicianUid !==
      secondTechnicianUid;

  const creationDisabled =
    creating ||
    refreshing ||
    deactivatingPairId !== null ||
    !hasTwoEligibleTechnicians ||
    !selectionIsValid;

  function technicianLabel(
    pair: TechnicianPairWithTechnicians,
    index: 0 | 1
  ): string {
    return (
      pair.technicians[index]?.fullName || "Unnamed technician"
    );
  }

  async function handleCreatePair(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setCreationError(null);
    setCreationMessage(null);
    setDeactivationError(null);
    setDeactivationMessage(null);

    if (!selectionIsValid) {
      setCreationError(
        "Choose two different eligible technicians."
      );
      return;
    }

    setCreating(true);

    try {
      const result =
        await createTechnicianPair({
          technicianIds: [
            firstTechnicianUid,
            secondTechnicianUid,
          ],
        });

      setFirstTechnicianUid("");
      setSecondTechnicianUid("");

      await refreshWorkspace();

      setCreationMessage(
        result.message
      );
    } catch (createError) {
      if (
        createError instanceof
        TechnicianPairApiError
      ) {
        setCreationError(
          createError.message
        );
      } else if (
        createError instanceof Error
      ) {
        setCreationError(
          createError.message
        );
      } else {
        setCreationError(
          "Unable to create the technician pair."
        );
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleDeactivatePair(
    pair: TechnicianPairWithTechnicians
  ) {
    if (
      pair.status !==
      TECHNICIAN_PAIR_STATUSES.ACTIVE
    ) {
      setDeactivationMessage(null);
      setDeactivationError(
        "Only an active technician pair can be deactivated."
      );
      return;
    }

    const confirmed =
      await confirmAction(
        `Deactivate the permanent pair for ${technicianLabel(pair, 0)} and ${technicianLabel(pair, 1)}? This releases both pair reservations. It does not block either technician, delete the historical pair record, or mark shift attendance.`
      );

    if (!confirmed) {
      return;
    }

    setCreationError(null);
    setCreationMessage(null);
    setDeactivationError(null);
    setDeactivationMessage(null);
    setDeactivatingPairId(
      pair.id
    );

    try {
      const result =
        await deactivateTechnicianPair(
          pair.id
        );

      if (result.success !== true) {
        throw new Error(
          result.error
        );
      }

      await refreshWorkspace();

      setDeactivationMessage(
        result.message
      );
    } catch (deactivateError) {
      if (
        deactivateError instanceof
        TechnicianPairApiError
      ) {
        setDeactivationError(
          deactivateError.message
        );
      } else if (
        deactivateError instanceof Error
      ) {
        setDeactivationError(
          deactivateError.message
        );
      } else {
        setDeactivationError(
          "Unable to deactivate the technician pair."
        );
      }
    } finally {
      setDeactivatingPairId(null);
    }
  }

  if (loading) {
    return (
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm">
        <p className="text-sm text-slate-600">
          Loading technician pairs...
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">
            Permanent Technician Pairs
          </h2>

          <p className="mt-1 text-sm text-slate-600">
            {pairs.length} pair
            {pairs.length === 1
              ? ""
              : "s"}{" "}
            recorded.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreationError(null);
            setCreationMessage(null);
            setDeactivationError(null);
            setDeactivationMessage(null);
            void refreshWorkspace();
          }}
          disabled={
            refreshing ||
            creating ||
            deactivatingPairId !== null
          }
          className="rounded-lg border border-slate-300 bg-[var(--surface)] px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-[var(--elevated)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {refreshing
            ? "Refreshing..."
            : "Refresh"}
        </button>
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <div>
          <h3 className="font-semibold text-slate-950">
            Create Permanent Pair
          </h3>

          <p className="mt-1 text-sm text-slate-600">
            Select two eligible technicians. Pair membership
            records their permanent working relationship; it
            does not mark either technician present or create
            shift attendance.
          </p>
        </div>

        {!hasTwoEligibleTechnicians ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              At least two eligible technicians are required to
              create a permanent pair. Add technicians first in{" "}
              <Link
                href="/supervisor/technicians"
                className="font-medium underline"
              >
                Technician Management
              </Link>
              . Newly created technicians must sign in and change
              their initial password before they become eligible.
            </div>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--elevated)] p-4">
              <h4 className="text-sm font-semibold text-slate-900">
                Technician readiness
              </h4>

              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-medium text-slate-700">
                    Ready to pair (
                    {technicianReadiness.ready.length}):
                  </dt>

                  <dd className="text-slate-600">
                    {technicianReadiness.ready.length > 0
                      ? technicianReadiness.ready.join(", ")
                      : "None yet"}
                  </dd>
                </div>

                {technicianReadiness.pendingPassword
                  .length > 0 ? (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="font-medium text-slate-700">
                      Waiting for first password change (
                      {
                        technicianReadiness.pendingPassword
                          .length
                      }
                      ):
                    </dt>

                    <dd className="text-slate-600">
                      {technicianReadiness.pendingPassword.join(
                        ", "
                      )}
                    </dd>
                  </div>
                ) : null}

                {technicianReadiness.paired.length > 0 ? (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="font-medium text-slate-700">
                      Already in a permanent pair (
                      {technicianReadiness.paired.length}):
                    </dt>

                    <dd className="text-slate-600">
                      {technicianReadiness.paired.join(", ")}
                    </dd>
                  </div>
                ) : null}

                {technicianReadiness.inactive.length > 0 ? (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="font-medium text-slate-700">
                      Blocked or revoked (
                      {technicianReadiness.inactive.length}):
                    </dt>

                    <dd className="text-slate-600">
                      {technicianReadiness.inactive.join(", ")}
                    </dd>
                  </div>
                ) : null}

                {technicianReadiness.busy.length > 0 ? (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="font-medium text-slate-700">
                      Account operation in progress (
                      {technicianReadiness.busy.length}):
                    </dt>

                    <dd className="text-slate-600">
                      {technicianReadiness.busy.join(", ")}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </div>
        ) : (
          <form
            className="mt-5 space-y-4"
            onSubmit={handleCreatePair}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">
                  Technician A
                </span>

                <select
                  value={firstTechnicianUid}
                  onChange={(event) => {
                    setFirstTechnicianUid(
                      event.target.value
                    );
                    setCreationError(null);
                    setCreationMessage(null);
                  }}
                  disabled={
                    creating ||
                    refreshing ||
                    deactivatingPairId !== null
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-[var(--surface)] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-500 disabled:cursor-not-allowed disabled:bg-[var(--elevated)] disabled:text-[var(--muted)]"
                >
                  <option value="">
                    Select technician A
                  </option>

                  {availableFirstTechnicians.map(
                    (technician) => (
                      <option
                        key={technician.uid}
                        value={technician.uid}
                      >
                        {technician.fullName}
                      </option>
                    )
                  )}
                </select>
              </label>

              <label className="block">
                <span className="text-sm font-medium text-slate-700">
                  Technician B
                </span>

                <select
                  value={secondTechnicianUid}
                  onChange={(event) => {
                    setSecondTechnicianUid(
                      event.target.value
                    );
                    setCreationError(null);
                    setCreationMessage(null);
                  }}
                  disabled={
                    creating ||
                    refreshing ||
                    deactivatingPairId !== null
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-[var(--surface)] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-500 disabled:cursor-not-allowed disabled:bg-[var(--elevated)] disabled:text-[var(--muted)]"
                >
                  <option value="">
                    Select technician B
                  </option>

                  {availableSecondTechnicians.map(
                    (technician) => (
                      <option
                        key={technician.uid}
                        value={technician.uid}
                      >
                        {technician.fullName}
                      </option>
                    )
                  )}
                </select>
              </label>
            </div>

            {creationError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                {creationError}
              </div>
            ) : null}

            {creationMessage ? (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
              >
                {creationMessage}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={creationDisabled}
                className="btn-accent rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                {creating
                  ? "Creating pair..."
                  : "Create pair"}
              </button>

              <p className="text-xs text-[var(--muted)]">
                The server revalidates both technicians before
                reserving the permanent pair.
              </p>
            </div>
          </form>
        )}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}

      {deactivationError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {deactivationError}
        </div>
      ) : null}

      {deactivationMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          {deactivationMessage}
        </div>
      ) : null}

      {!error &&
      pairs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-[var(--surface)] p-8 text-center">
          <h3 className="font-medium text-slate-900">
            No technician pairs yet
          </h3>

          <p className="mt-2 text-sm text-slate-600">
            Permanent technician pairs will appear
            here after they are configured.
          </p>
        </div>
      ) : null}

      {!error &&
      pairs.length > 0 ? (
        <div className="grid gap-4">
          {pairs.map((pair) => (
            <article
              key={pair.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-950">
                    {technicianLabel(
                      pair,
                      0
                    )}
                    {" + "}
                    {technicianLabel(
                      pair,
                      1
                    )}
                  </h3>

                </div>

                <span className="rounded-full border border-[var(--border)] bg-[var(--elevated)] px-3 py-1 text-xs font-medium text-slate-700">
                  {statusLabel(pair)}
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg bg-[var(--elevated)] p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                    Technician A
                  </p>

                  <p className="mt-1 font-medium text-slate-900">
                    {technicianLabel(
                      pair,
                      0
                    )}
                  </p>

                </div>

                <div className="rounded-lg bg-[var(--elevated)] p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                    Technician B
                  </p>

                  <p className="mt-1 font-medium text-slate-900">
                    {technicianLabel(
                      pair,
                      1
                    )}
                  </p>

                </div>
              </div>

              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--muted)]">
                    Created
                  </dt>
                  <dd className="mt-1 text-slate-900">
                    {formatTimestamp(
                      pair.createdAt
                    )}
                  </dd>
                </div>

                <div>
                  <dt className="text-[var(--muted)]">
                    Updated
                  </dt>
                  <dd className="mt-1 text-slate-900">
                    {formatTimestamp(
                      pair.updatedAt
                    )}
                  </dd>
                </div>

                {pair.deactivatedAt ? (
                  <div>
                    <dt className="text-[var(--muted)]">
                      Deactivated
                    </dt>
                    <dd className="mt-1 text-slate-900">
                      {formatTimestamp(
                        pair.deactivatedAt
                      )}
                    </dd>
                  </div>
                ) : null}

                {pair.deactivatedBy ? (
                  <div>
                    <dt className="text-[var(--muted)]">
                      Deactivated by
                    </dt>
                    <dd className="mt-1 break-all text-slate-900">
                      {pair.deactivatedBy}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {pair.status ===
              TECHNICIAN_PAIR_STATUSES.ACTIVE ? (
                <div className="mt-5 border-t border-[var(--border)] pt-4">
                  <p className="text-xs leading-5 text-[var(--muted)]">
                    Deactivation preserves this historical pair
                    record and does not mark either technician
                    absent, present, blocked, or revoked.
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      void handleDeactivatePair(
                        pair
                      );
                    }}
                    disabled={
                      refreshing ||
                      creating ||
                      deactivatingPairId !== null
                    }
                    className="mt-3 rounded-lg border border-red-300 bg-[var(--surface)] px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deactivatingPairId ===
                    pair.id
                      ? "Deactivating pair..."
                      : "Deactivate pair"}
                  </button>
                </div>
              ) : null}

              {/* Standing Additional Morning Technicians Management */}
              {pair.status === TECHNICIAN_PAIR_STATUSES.ACTIVE ? (
                <SupervisorStandingAdditionalTechnicians
                  pairId={pair.id}
                  pairTechnicians={pair.technicians}
                />
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
