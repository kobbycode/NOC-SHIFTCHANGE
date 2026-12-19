const { getFirestore } = require('firebase-admin');
const db = getFirestore();
db.collection('shifts').get().then(snapshot => {
  console.log('=== SHIFTS ===');
  snapshot.forEach(doc => {
    const d = doc.data();
    const id = doc.id;
    const status = d.status;
    const scheduledStart = d.scheduledStart;
    const scheduledEnd = d.scheduledEnd;
    console.log('Shift ' + id + ': status=' + status + ', scheduledStart=' + scheduledStart + ', scheduledEnd=' + scheduledEnd);
  });
}).catch(err => console.error('Error:', err));