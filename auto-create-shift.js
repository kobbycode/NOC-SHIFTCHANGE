// Auto-create a new shift in the emulator
const { getAdminApp, getAdminFirestore } = require('firebase-admin');

const projectId = 'demo-shiftchange-v2';

try {
  // Initialize app - will use application default credentials
  // or emulators if configured
  const app = getAdminApp();
  const db = getAdminFirestore(app);
  
  const now = new Date();
  // Schedule for 15 minutes from now, so it's within the activation window
  const scheduledStart = new Date(now.getTime() + 5 * 60 * 1000).toISOString(); // 5 min from now
  const scheduledEnd = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(); // 2 hours from now
  
  const shiftData = {
    status: 'scheduled',
    shiftType: 'MORNING',
    scheduledStart: scheduledStart,
    scheduledEnd: scheduledEnd,
    primaryTechnicianIds: [], // Will be populated when technicians join
    permanentPairId: '9Y3MZezzR5XExXMuCreU', // Default pair: Tech One + Tech Two
    operationalSlotToken: 'slot-auto-' + Math.random().toString(36).substr(2, 9),
    createdAt: now,
    updatedAt: now,
    createdBy: 'auto-create'
  };
  
  db.collection('shifts').add(shiftData)
    .then(docRef => {
      console.log('✅ Shift created successfully!');
      console.log('Shift ID:', docRef.id);
      console.log('\nShift details:');
      console.log('  Status:', shiftData.status);
      console.log('  Shift Type:', shiftData.shiftType);
      console.log('  Scheduled Start:', scheduledStart);
      console.log('  Scheduled End:', scheduledEnd);
      console.log('  Permanent Pair:', shiftData.permanentPairId);
      console.log('  Operational Slot Token:', shiftData.operationalSlotToken);
      console.log('\n=== ACTIVATION WINDOW ===');
      console.log('Current time:', now.toISOString());
      const earliestStart = new Date(scheduledStart.getTime() - 15 * 60 * 1000);
      const latestStart = new Date(Math.min(scheduledStart.getTime() + 60 * 60 * 1000, new Date(scheduledEnd).getTime()));
      console.log('Earliest can start:', earliestStart.toISOString());
      console.log('Latest can start:', latestStart.toISOString());
      console.log('Current time is within window:', now >= earliestStart && now <= latestStart);
      console.log('\n✅ You can now start this shift from the technician page!');
      console.log('📍 Go to: http://127.0.0.1:3100/technician');
    })
    .catch(err => {
      console.error('❌ Error creating shift:', err);
      console.log('\nFalling back to direct API...');
    });
    
} catch (err) {
  console.error('❌ Firebase admin error:', err);
  console.log('\nTrying alternative method...');
}