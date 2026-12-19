import "server-only";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { isWeekendCoverageDate, morningCoverageDate } from "@/lib/scheduling/morning-coverage";

type Scope = "weekday" | "weekend";
export type CoverageEntry = { technicianUid: string; technicianName: string; date: string | null };
export type CoveragePerson = { uid: string; fullName: string };
const db = getAdminFirestore();
const weekday = db.collection("morning_coverage_roster");
const weekend = db.collection("weekend_morning_coverage");

/** Technicians reserved for upcoming morning coverage are omitted from general pickers. */
export async function getReservedMorningCoverageUids(): Promise<Set<string>> {
  const [weekdays, weekends] = await Promise.all([
    weekday.where("status", "==", "active").get(),
    weekend.where("status", "==", "active").get(),
  ]);
  const today = morningCoverageDate(new Date().toISOString());
  return new Set([
    ...weekdays.docs.map(doc => doc.data().technicianUid as string),
    ...weekends.docs.filter(doc => typeof doc.data().date === "string" && doc.data().date >= today)
      .map(doc => doc.data().technicianUid as string),
  ]);
}

export async function getMorningCoverage() {
  const [users, pairs, weekdays, weekends, legacy] = await Promise.all([
    db.collection("users").get(),
    db.collection("technician_pairs").where("status", "==", "active").get(),
    weekday.where("status", "==", "active").get(),
    weekend.where("status", "==", "active").get(),
    db.collection("standing_additional_technicians").where("status", "==", "active").get(),
  ]);
  const paired = new Set<string>();
  pairs.forEach(doc => {
    const ids: unknown = doc.data().technicianIds;
    if (Array.isArray(ids)) ids.forEach(id => { if (typeof id === "string") paired.add(id); });
  });
  const people: CoveragePerson[] = [];
  users.forEach(doc => {
    const user = doc.data();
    if (user.role === "technician" && user.status === "active" && !paired.has(doc.id)) {
      people.push({ uid: doc.id, fullName: typeof user.fullName === "string" ? user.fullName : "Unnamed technician" });
    }
  });
  const entries = (snapshot: typeof weekdays): CoverageEntry[] => snapshot.docs.map(doc => {
    const data = doc.data();
    return { technicianUid: data.technicianUid, technicianName: data.technicianName ?? data.technicianUid, date: data.date ?? null };
  });
  const legacyUids = [...new Set(legacy.docs.map(doc => doc.data().technicianUid).filter((uid): uid is string => typeof uid === "string"))];
  const weekdayUids = new Set(weekdays.docs.map(doc => doc.data().technicianUid));
  return {
    eligible: people.sort((a, b) => a.fullName.localeCompare(b.fullName)),
    weekdays: entries(weekdays), weekends: entries(weekends),
    legacy: people.filter(person => legacyUids.includes(person.uid) && !weekdayUids.has(person.uid)),
  };
}

export async function updateMorningCoverage(input: {
  scope: Scope; date: string | null; technicianUid: string; actorUid: string; remove: boolean;
}) {
  const { scope, date, technicianUid, actorUid, remove } = input;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(technicianUid) || (scope === "weekend" && (!date || !isWeekendCoverageDate(date)))) {
    throw new Error("Choose a valid technician and weekend date.");
  }
  const ref = scope === "weekday" ? weekday.doc(technicianUid) : weekend.doc(`${date}_${technicianUid}`);
  await db.runTransaction(async transaction => {
    const [user, pairs, existing] = await Promise.all([
      transaction.get(db.collection("users").doc(technicianUid)),
      transaction.get(db.collection("technician_pairs").where("status", "==", "active")),
      transaction.get(ref),
    ]);
    if (remove) {
      if (!existing.exists || existing.data()?.status !== "active") throw new Error("Coverage entry was not found.");
      transaction.update(ref, { status: "removed", updatedBy: actorUid, updatedAt: new Date().toISOString() });
      return;
    }
    const profile = user.data();
    if (!profile || profile.role !== "technician" || profile.status !== "active" ||
      pairs.docs.some(doc => Array.isArray(doc.data().technicianIds) && doc.data().technicianIds.includes(technicianUid))) {
      throw new Error("Choose an active technician who is not in a permanent pair.");
    }
    if (existing.data()?.status === "active") throw new Error("This technician is already on this roster.");
    transaction.set(ref, {
      technicianUid, technicianName: profile.fullName ?? technicianUid, date: scope === "weekend" ? date : null,
      status: "active", updatedBy: actorUid, updatedAt: new Date().toISOString(),
      revision: (typeof existing.data()?.revision === "number" ? existing.data()!.revision : 0) + 1,
    });
  });
}

export async function hasMorningCoverage(technicianUid: string, date: string, weekendDate: boolean) {
  const ref = weekendDate ? weekend.doc(`${date}_${technicianUid}`) : weekday.doc(technicianUid);
  const snapshot = await ref.get();
  return snapshot.data()?.status === "active";
}
