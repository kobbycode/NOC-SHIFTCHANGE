// Seeds the four demonstration "standing additional morning technician"
// accounts used by the supervisor pair workspace.
//
// This script is emulator-only and rerun-safe. It mirrors the provisioning
// lifecycle implemented by POST /api/admin/users:
//   1. create the Firebase Auth user disabled,
//   2. attach the technician role claim,
//   3. enable the Auth user,
//   4. publish the active Firestore profile plus an audit record.
//
// It never touches the permanent pairs or any existing demo persona.
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const projectId = "demo-shiftchange-v2";
const ADMIN_UID = "zFKyq1bFvvdYXL36KD34bfsNI08q";

if (
  process.env.FIREBASE_PROJECT_ID !== projectId ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== projectId ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080"
) {
  throw new Error("Refusing to seed outside the isolated presentation emulators.");
}

const ACCOUNTS = [
  { uid: "tech-additional-1", fullName: "Tech One", email: "tech1@shiftchange.example" },
  { uid: "tech-additional-2", fullName: "Tech Two", email: "tech2@shiftchange.example" },
  { uid: "tech-additional-3", fullName: "Tech Three", email: "tech3@shiftchange.example" },
  { uid: "tech-additional-4", fullName: "Tech Four", email: "tech4@shiftchange.example" },
];

// Presentation-only credential for the demo emulator. These identities exist
// solely in demo-shiftchange-v2 and are never created in production.
const DEMO_PASSWORD = "TechShift#2026";

const app = initializeApp({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);

async function ensureAuthUser(account) {
  let user;
  try {
    user = await auth.getUser(account.uid);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
    user = await auth.createUser({
      uid: account.uid,
      email: account.email,
      password: DEMO_PASSWORD,
      displayName: account.fullName,
      emailVerified: false,
      disabled: true,
    });
  }

  if (user.email !== account.email || user.displayName !== account.fullName) {
    throw new Error(
      `${account.uid} already exists with different identity fields; refusing to overwrite.`,
    );
  }

  if (user.customClaims?.role !== "technician") {
    await auth.setCustomUserClaims(account.uid, {
      ...(user.customClaims ?? {}),
      role: "technician",
    });
  }

  if (user.disabled) {
    await auth.updateUser(account.uid, { disabled: false });
  }

  return auth.getUser(account.uid);
}

async function ensureProfile(account) {
  const ref = db.collection("users").doc(account.uid);
  const existing = await ref.get();
  const now = new Date().toISOString();

  if (existing.exists) {
    const data = existing.data();
    if (data.role !== "technician" || data.email !== account.email) {
      throw new Error(
        `${account.uid} already has a conflicting profile; refusing to overwrite.`,
      );
    }
    await ref.set(
      {
        uid: account.uid,
        fullName: account.fullName,
        email: account.email,
        role: "technician",
        status: "active",
        statusOperation: null,
        mustChangePassword: false,
        passwordChangedAt: data.passwordChangedAt ?? now,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return "updated";
  }

  await ref.create({
    uid: account.uid,
    fullName: account.fullName,
    email: account.email,
    role: "technician",
    status: "active",
    statusOperation: null,
    mustChangePassword: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    createdBy: ADMIN_UID,
    passwordChangedAt: now,
  });
  return "created";
}

async function writeAudit(account) {
  // Deterministic id keeps the audit trail idempotent across reruns.
  await db
    .collection("audit_logs")
    .doc(`demo_seed_${account.uid}`)
    .set(
      {
        actorUid: ADMIN_UID,
        action: "USER_CREATED",
        targetUid: account.uid,
        targetEmail: account.email,
        targetRole: "technician",
        details: "Seeded standing additional morning technician for the demo roster.",
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
}

const results = [];
for (const account of ACCOUNTS) {
  const authUser = await ensureAuthUser(account);
  const profileState = await ensureProfile(account);
  await writeAudit(account);

  results.push({
    uid: authUser.uid,
    email: authUser.email,
    displayName: authUser.displayName,
    disabled: authUser.disabled,
    roleClaim: authUser.customClaims?.role ?? null,
    profile: profileState,
  });
}

const verified = [];
for (const account of ACCOUNTS) {
  const snapshot = await db.collection("users").doc(account.uid).get();
  const data = snapshot.data() ?? {};
  verified.push({
    id: snapshot.id,
    exists: snapshot.exists,
    uid: data.uid,
    fullName: data.fullName,
    email: data.email,
    role: data.role,
    status: data.status,
    statusOperation: data.statusOperation,
    mustChangePassword: data.mustChangePassword,
  });
}

const memberships = await db.collection("technician_pair_memberships").get();
const pairMemberUids = new Set();
memberships.forEach((doc) => {
  const data = doc.data();
  if (data.technicianId1) pairMemberUids.add(data.technicianId1);
  if (data.technicianId2) pairMemberUids.add(data.technicianId2);
});

console.log(JSON.stringify({ seeded: results, firestore: verified }, null, 2));
for (const account of ACCOUNTS) {
  if (pairMemberUids.has(account.uid)) {
    throw new Error(`${account.uid} unexpectedly belongs to a permanent pair.`);
  }
}
console.log("Permanent pair memberships untouched; none of the seeded UIDs are members.");

await db.terminate();
