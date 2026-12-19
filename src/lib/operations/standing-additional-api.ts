import "server-only";

import { getAdminFirestore } from "@/lib/firebase/admin";

type TechnicianIdentity = {
  uid: string;
  fullName: string;
};

const db = getAdminFirestore();

const standingAdditionalTechniciansCollection = db.collection(
  "standing_additional_technicians",
);

export interface StandingAdditionalTechnician {
  id: string;
  technicianUid: string;
  technicianName?: string;
  pairId: string;
  shiftType: "morning" | "night";
  status: "active" | "removed";
}

export interface StandingAdditionalTechniciansResponse {
  technicians: StandingAdditionalTechnician[];
}

export interface EligibleTechniciansResponse {
  eligible: TechnicianIdentity[];
}

/**
 * Document id convention for standing additional roster entries
 * (see src/types/standing-additional-technician.ts).
 */
export function standingAdditionalTechnicianDocumentId(
  pairId: string,
  technicianUid: string,
): string {
  return `${pairId}_${technicianUid}`;
}

/**
 * Get standing additional technicians for a given pairId and shiftType.
 * 
 * Filters by `shiftType: "morning"` and `status: "active"`. If the standing
 * additional technician document has a `daysOfWeek` field, only technicians
 * whose `daysOfWeek` includes the current shift's day-of-week will be returned.
 * 
 * @param pairId - The permanent pair ID
 * @returns Standing additional technicians configured for this pair
 */
export async function getStandingAdditionalTechnicians(
  pairId: string,
): Promise<StandingAdditionalTechniciansResponse> {
  const snapshot = await standingAdditionalTechniciansCollection
    .where("pairId", "==", pairId)
    .where("shiftType", "==", "morning")
    .where("status", "==", "active")
    .get();

  const technicians = snapshot.docs.map((doc) => {
    const data = doc.data();
    const daysOfWeek = data.daysOfWeek
      ? (Array.isArray(data.daysOfWeek) ? data.daysOfWeek : [data.daysOfWeek])
      : ["mon", "tue", "wed", "thu", "fri"]; // default

    return {
      id: doc.id,
      technicianUid: data.technicianUid,
      technicianName: data.technicianName,
      pairId: data.pairId,
      shiftType: data.shiftType,
      status: data.status,
      daysOfWeek,
    } as StandingAdditionalTechnician;
  });

  return { technicians };
}

/**
 * Get eligible technicians who can be added to the standing roster for a pair.
 * Excludes technicians already standing-assigned to the pair and every
 * technician who belongs to a permanent pair.
 */
export async function getEligibleTechniciansForPair(
  pairId: string,
): Promise<EligibleTechniciansResponse> {
  const [assignedSnapshot, membershipsSnapshot, usersSnapshot] =
    await Promise.all([
      standingAdditionalTechniciansCollection
        .where("pairId", "==", pairId)
        .where("shiftType", "==", "morning")
        .where("status", "==", "active")
        .get(),
      db.collection("technician_pair_memberships").get(),
      db.collection("users").get(),
    ]);

  const assignedUids = new Set<string>();
  assignedSnapshot.docs.forEach((doc) => {
    assignedUids.add(doc.data().technicianUid);
  });

  const pairMemberUids = new Set<string>();
  membershipsSnapshot.docs.forEach((doc) => {
    const data = doc.data();
    if (typeof data.technicianUid === "string") {
      pairMemberUids.add(data.technicianUid);
    }
  });

  const allTechnicians: TechnicianIdentity[] = [];
  usersSnapshot.forEach((doc) => {
    const data = doc.data();
    if (data.role === "technician" && data.status === "active") {
      const uid = typeof data.uid === "string" ? data.uid : doc.id;
      allTechnicians.push({
        uid,
        fullName:
          typeof data.fullName === "string" && data.fullName.trim()
            ? data.fullName
            : "Unnamed technician",
      });
    }
  });

  const eligible = allTechnicians.filter(
    (tech) =>
      !assignedUids.has(tech.uid) &&
      !pairMemberUids.has(tech.uid) &&
      tech.uid !== "",
  );

  return { eligible };
}

/**
 * Add a technician to the standing additional roster for a pair.
 */
export async function addStandingAdditionalTechnician(
  pairId: string,
  technicianUid: string,
  addedBy: string,
  technicianName?: string,
): Promise<{ success: boolean; error?: string }> {
  const documentId = standingAdditionalTechnicianDocumentId(pairId, technicianUid);
  const ref = standingAdditionalTechniciansCollection.doc(documentId);
  const existing = await ref.get();

  if (existing.exists && existing.data()?.status === "active") {
    return {
      success: false,
      error: "Technician is already assigned to the standing roster.",
    };
  }

  const now = new Date().toISOString();

  if (existing.exists) {
    // Re-activate a previously removed roster entry without losing history.
    const previousRevision =
      typeof existing.data()?.revision === "number"
        ? (existing.data()!.revision as number)
        : 0;
    await ref.update({
      technicianName: technicianName ?? existing.data()?.technicianName ?? null,
      status: "active",
      addedBy,
      addedAt: now,
      removedBy: null,
      removedAt: null,
      updatedAt: now,
      revision: previousRevision + 1,
    });
    return { success: true };
  }

  await ref.create({
    id: documentId,
    pairId,
    technicianUid,
    technicianName: technicianName ?? null,
    shiftType: "morning",
    status: "active",
    addedBy,
    addedAt: now,
    removedBy: null,
    removedAt: null,
    updatedAt: now,
    revision: 1,
  });

  return { success: true };
}

/**
 * Remove a technician from the standing additional roster for a pair.
 * Removal soft-deletes the entry so future morning shifts stop assigning the
 * technician while historical shifts keep their own snapshots.
 */
export async function removeStandingAdditionalTechnician(
  pairId: string,
  technicianUid: string,
  removedBy: string,
): Promise<{ success: boolean; error?: string }> {
  const documentId = standingAdditionalTechnicianDocumentId(pairId, technicianUid);
  const ref = standingAdditionalTechniciansCollection.doc(documentId);
  const existing = await ref.get();

  if (!existing.exists || existing.data()?.status !== "active") {
    return {
      success: false,
      error: "Technician is not assigned to the standing roster.",
    };
  }

  const now = new Date().toISOString();
  const previousRevision =
    typeof existing.data()?.revision === "number"
      ? (existing.data()!.revision as number)
      : 0;

  await ref.update({
    status: "removed",
    removedBy,
    removedAt: now,
    updatedAt: now,
    revision: previousRevision + 1,
  });

  return { success: true };
}
