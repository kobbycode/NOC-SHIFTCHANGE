process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
process.env.FIREBASE_FIRESTORE_EMULATOR_HOST = 'localhost:8080';
process.env.FIREBASE_PROJECT_ID = 'demo-shiftchange-v2';

const fa = require('/Users/Jonah/Desktop/KobbyProject/NOC-SHIFTCHANGE/node_modules/firebase-admin');
const app = fa.initializeApp({ projectId: 'demo-shiftchange-v2' });

const { getFirestore } = require('/Users/Jonah/Desktop/KobbyProject/NOC-SHIFTCHANGE/node_modules/firebase-admin/lib/firestore');
const db = getFirestore(app);

// Set emulator host
db._settings.host = 'localhost:8080';
db._settings.databaseId = '(default)';

console.log('Settings updated');

 // Create the four technician documents
const accounts = [
  { uid: 'tech-additional-1', name: 'Tech One' },
  { uid: 'tech-additional-2', name: 'Tech Two' },
  { uid: 'tech-additional-3', name: 'Tech Three' },
  { uid: 'tech-additional-4', name: 'Tech Four' }
};

async function createDocs() {
  for (const acc of accounts) {
    await db.collection('users').doc(acc.uid).set({
      uid: acc.uid,
      fullName: acc.name,
      email: acc.uid.replace('tech-', 'tech') + '@shiftchange.example',
      role: 'technician',
      status: 'active',
      statusOperation: null
    });
    console.log('Created doc for', acc.name);
  }
  console.log('\nAll docs created');
}

createDocs().catch(e => console.error('Error:', e.message));