/**
 * firestore-mongo-shim
 *
 * Drop-in replacement for the Firestore admin SDK, backed by MongoDB.
 *
 * Replace:
 *   import { getFirestore } from 'firebase-admin/firestore';
 * with:
 *   import { getFirestore, initializeShim } from 'firestore-mongo-shim';
 *
 * Then call `initializeShim({ mongoUri })` once at app startup.
 */

export { closeShim, initializeShim, type ShimContext } from './context.js';
export { CollectionReference } from './CollectionReference.js';
export { DocumentReference, type SetOptions, type WriteResult } from './DocumentReference.js';
export { DocumentSnapshot, QueryDocumentSnapshot } from './DocumentSnapshot.js';
export { Firestore, type RunTransactionOptions } from './Firestore.js';
export { Query } from './Query.js';
export { type DocumentChange, type DocumentChangeType, QuerySnapshot } from './QuerySnapshot.js';
export { Transaction } from './Transaction.js';
export { WriteBatch } from './WriteBatch.js';

// Re-export the value types so consumers do not need to import from core.
export {
  DocumentAlreadyExistsError,
  DocumentNotFoundError,
  FieldValue,
  GeoPoint,
  InvalidArgumentError,
  NotImplementedError,
  type ShimConfig,
  ShimError,
  Timestamp,
} from '@firestore-mongo-shim/core';

import { Firestore } from './Firestore.js';

/**
 * Returns the singleton Firestore instance for the active shim context.
 * Equivalent to `firebase-admin/firestore`'s `getFirestore()`.
 */
export function getFirestore(): Firestore {
  return new Firestore();
}
