import type { Query } from './Query.js';
import type { QueryDocumentSnapshot } from './DocumentSnapshot.js';

export type DocumentChangeType = 'added' | 'modified' | 'removed';

export interface DocumentChange<T = Record<string, unknown>> {
  type: DocumentChangeType;
  doc: QueryDocumentSnapshot<T>;
  oldIndex: number;
  newIndex: number;
}

/**
 * Result of a query read or a snapshot listener tick.
 *
 * Mirrors `firebase-admin/firestore` `QuerySnapshot`:
 * - `.docs`, `.size`, `.empty` getters
 * - `.forEach(cb)` iterates documents in result order
 * - `.docChanges()` returns deltas relative to the previous snapshot,
 *   or all-as-`added` for a one-shot `.get()`
 */
export class QuerySnapshot<T = Record<string, unknown>> {
  readonly query: Query<T>;
  readonly docs: QueryDocumentSnapshot<T>[];
  private readonly changes: DocumentChange<T>[];

  constructor(query: Query<T>, docs: QueryDocumentSnapshot<T>[], changes?: DocumentChange<T>[]) {
    this.query = query;
    this.docs = docs;
    this.changes =
      changes ??
      docs.map((doc, i) => ({
        type: 'added' as const,
        doc,
        oldIndex: -1,
        newIndex: i,
      }));
  }

  get size(): number {
    return this.docs.length;
  }

  get empty(): boolean {
    return this.docs.length === 0;
  }

  forEach(callback: (doc: QueryDocumentSnapshot<T>) => void): void {
    for (const doc of this.docs) callback(doc);
  }

  docChanges(): DocumentChange<T>[] {
    return this.changes;
  }
}
