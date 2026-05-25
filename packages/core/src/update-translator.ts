import { toMongo } from './converters.js';
import { InvalidArgumentError } from './errors.js';
import {
  ArrayRemoveSentinel,
  ArrayUnionSentinel,
  DeleteSentinel,
  FieldValue,
  IncrementSentinel,
  ServerTimestampSentinel,
} from './field-value.js';
import type { MongoUpdateOperation, ShimUpdateData } from './types.js';

/**
 * Translate a Firestore-style update payload (which may contain
 * `FieldValue` sentinels and dotted field paths for nested updates)
 * into a single MongoDB update document.
 *
 * Notable behavior:
 * - `FieldValue.delete()` → `$unset`
 * - `FieldValue.serverTimestamp()` → `$set` with `new Date()` evaluated now
 * - `FieldValue.increment(n)` → `$inc`
 * - `FieldValue.arrayUnion(...)` → `$addToSet` with `$each`
 * - `FieldValue.arrayRemove(...)` → `$pull` with `$in`
 * - Plain values → `$set`
 * - Dotted field paths (`'profile.name'`) pass through as-is, matching
 *   MongoDB's dot-path syntax for nested updates.
 */
export function translateUpdate(data: ShimUpdateData): MongoUpdateOperation {
  const update: MongoUpdateOperation = {};
  walk('', data, update);
  return update;
}

function walk(prefix: string, data: ShimUpdateData, update: MongoUpdateOperation): void {
  for (const [key, value] of Object.entries(data)) {
    if (key === '') {
      throw new InvalidArgumentError('Field name cannot be empty');
    }
    if (key.startsWith('$')) {
      throw new InvalidArgumentError(`Field name cannot start with '$'; got "${key}"`);
    }
    const path = prefix ? `${prefix}.${key}` : key;

    if (FieldValue.isFieldValue(value)) {
      applySentinel(path, value, update);
      continue;
    }

    // Plain $set for primitives, dates, buffers, arrays, GeoPoints, Timestamps.
    // We intentionally do NOT recurse into objects here, because Firestore
    // update() with a plain nested object means "replace this nested object".
    // Use dotted keys explicitly if partial nested updates are desired.
    update.$set ??= {};
    update.$set[path] = toMongo(value);
  }
}

function applySentinel(path: string, value: FieldValue, update: MongoUpdateOperation): void {
  if (value instanceof DeleteSentinel) {
    update.$unset ??= {};
    update.$unset[path] = '';
    return;
  }

  if (value instanceof ServerTimestampSentinel) {
    update.$set ??= {};
    update.$set[path] = new Date();
    return;
  }

  if (value instanceof IncrementSentinel) {
    update.$inc ??= {};
    update.$inc[path] = value.amount;
    return;
  }

  if (value instanceof ArrayUnionSentinel) {
    update.$addToSet ??= {};
    update.$addToSet[path] = { $each: value.elements.map((el) => toMongo(el)) };
    return;
  }

  if (value instanceof ArrayRemoveSentinel) {
    update.$pull ??= {};
    update.$pull[path] = { $in: value.elements.map((el) => toMongo(el)) };
    return;
  }

  throw new InvalidArgumentError(
    `Unknown FieldValue sentinel: ${(value as unknown as { type: string }).type}`,
  );
}
