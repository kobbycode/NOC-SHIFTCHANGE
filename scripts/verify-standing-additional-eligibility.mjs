// Verifies the live Firestore emulator data through the application's own
// eligibility implementation (src/lib/operations/standing-additional-api.ts).
//
// Run with:
//   node --import tsx --conditions=react-server \
//     scripts/verify-standing-additional-eligibility.mjs
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const projectId = "demo-shiftchange-v2";
if (
  process.env.FIREBASE_PROJECT_ID !== projectId ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== projectId ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080"
) {
  throw new Error("Refusing to verify outside the isolated presentation emulators.");
}

const expectedUids = [
  "tech-additional-1",
  "tech-additional-2",
  "tech-additional-3",
  "tech-additional-4",
];

const app = initializeApp({ projectId });
const db = getFirestore(app);

const pairsSnapshot = await db
  .collection("technician_pairs")
  .where("status", "==", "active")
  .get();

const { getEligibleTechniciansForPair } = await import(
  "../src/lib/operations/standing-additional-api.ts"
);

const report = [];
let failure = null;

for (const pairDoc of pairsSnapshot.docs) {
  const pair = pairDoc.data();
  const result = await getEligibleTechniciansForPair(pairDoc.id);
  const eligibleUids = result.eligible.map((technician) => technician.uid);
  const missing = expectedUids.filter((uid) => !eligibleUids.includes(uid));

  report.push({
    pairId: pairDoc.id,
    pairTechnicianIds: pair.technicianIds,
    eligibleCount: result.eligible.length,
    eligible: result.eligible,
    missingSeededUids: missing,
  });

  if (missing.length > 0) {
    failure = `Pair ${pairDoc.id} is missing seeded technicians: ${missing.join(", ")}`;
  }
}

if (pairsSnapshot.size === 0) failure = "No active permanent pairs were found.";

console.log(JSON.stringify(report, null, 2));

await db.terminate();

if (failure) {
  console.error(failure);
  process.exit(1);
}
console.log("All four seeded technicians are eligible for every active permanent pair.");
