// Resolve account UIDs to display names for read-only surfaces that must not
// expose raw identifiers. Missing or unnamed profiles are simply absent from
// the map so callers can choose an honest non-identifier fallback.

import "server-only";

import { getAdminFirestore } from "@/lib/firebase/admin";

export async function readUserDisplayNames(
  uids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [
    ...new Set(
      uids.filter(
        (uid): uid is string =>
          typeof uid === "string" && uid.trim().length > 0,
      ),
    ),
  ];
  const names = new Map<string, string>();
  if (unique.length === 0) return names;

  const db = getAdminFirestore();

  for (let index = 0; index < unique.length; index += 100) {
    const references = unique
      .slice(index, index + 100)
      .map((uid) => db.collection("users").doc(uid));
    const snapshots = await db.getAll(...references);

    for (const snapshot of snapshots) {
      if (!snapshot.exists) continue;

      const name = snapshot.data()?.fullName;

      if (typeof name === "string" && name.trim()) {
        names.set(snapshot.id, name.trim());
      }
    }
  }

  return names;
}
