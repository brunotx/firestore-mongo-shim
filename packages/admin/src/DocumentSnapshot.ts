import { fromMongo } from '@firestore-mongo-shim/core';
import type { DocumentReference } from './DocumentReference.js';

/**
 * Read-side wrapper around a single MongoDB document.
 *
 * Mirrors `firebase-admin/firestore` `DocumentSnapshot` shape:
 * - `id`, `ref`, `exists` are stable getters
 * - `data()` returns `undefined` when the document does not exist,
 *   matching Firestore's behavior on missing reads
 * - `get(field)` resolves nested paths using dot notation
 *
 * Values are converted back from Mongo storage shape into Firestore-shape
 * (Dates → Timestamps, GeoJSON Points → GeoPoints, etc.) on access.
 */
export class DocumentSnapshot<T = Record<string, unknown>> {
  readonly ref: DocumentReference<T>;
  readonly id: string;
  private readonly raw: Record<string, unknown> | null;

  constructor(ref: DocumentReference<T>, raw: Record<string, unknown> | null) {
    this.ref = ref;
    this.id = ref.id;
    this.raw = raw;
  }

  get exists(): boolean {
    return this.raw !== null;
  }

  data(): T | undefined {
    if (!this.raw) return undefined;
    const { _id, ...rest } = this.raw;
    void _id;
    return fromMongo(rest) as T;
  }

  /**
   * Resolve a nested field via dot path. Returns `undefined` for missing
   * intermediate keys, never throws.
   */
  get(fieldPath: string): unknown {
    if (!this.raw) return undefined;
    const parts = fieldPath.split('.');
    let cursor: unknown = this.raw;
    for (const part of parts) {
      if (cursor === null || cursor === undefined) return undefined;
      if (typeof cursor !== 'object') return undefined;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return fromMongo(cursor);
  }
}

/**
 * Specialised snapshot returned by query reads. Adds change-tracking
 * metadata when used with `onSnapshot`. For `.get()` reads, change type
 * is reported as `'added'` per Firestore's convention.
 */
export class QueryDocumentSnapshot<T = Record<string, unknown>> extends DocumentSnapshot<T> {
  override data(): T {
    const value = super.data();
    if (value === undefined) {
      throw new Error(
        'Internal: QueryDocumentSnapshot must wrap an existing document. This is a bug.',
      );
    }
    return value;
  }
}
