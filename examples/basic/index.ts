/**
 * Minimal end-to-end usage of `firestore-mongo-shim`.
 *
 * Run with:
 *   MONGODB_URI=mongodb://localhost:27017 pnpm --filter @firestore-mongo-shim/example-basic start
 *
 * The MongoDB instance must be a replica set if you want transactions
 * or onSnapshot to work. A single-node replica set is enough for local dev.
 */

import {
  FieldValue,
  Timestamp,
  closeShim,
  getFirestore,
  initializeShim,
} from 'firestore-mongo-shim';

async function main() {
  await initializeShim({
    mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017',
    defaultDatabase: 'shim_demo',
  });

  const db = getFirestore();

  // Create
  const ref = db.collection('user').doc('alice');
  await ref.set({
    name: 'Alice',
    email: 'alice@example.com',
    age: 30,
    tags: ['admin'],
    created_at: Timestamp.now(),
  });

  // Read
  const snap = await ref.get();
  console.log('Created:', snap.data());

  // Update with sentinels
  await ref.update({
    age: FieldValue.increment(1),
    tags: FieldValue.arrayUnion('vip'),
    last_login: FieldValue.serverTimestamp(),
  });

  // Query
  const adults = await db
    .collection('user')
    .where('age', '>=', 18)
    .orderBy('age', 'desc')
    .limit(10)
    .get();
  console.log(`Found ${adults.size} adults`);
  adults.forEach((doc) => console.log(' -', doc.id, doc.data()));

  // Transaction
  await db.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    tx.update(ref, { credits: (current.data()?.credits ?? 0) + 100 });
  });

  // Clean up
  await ref.delete();
  await closeShim();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
