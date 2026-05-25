import type { ShimDocumentData } from '@firestore-mongo-shim/core';
import type { ShimContext } from './context.js';
import { DocumentReference } from './DocumentReference.js';
import { Query } from './Query.js';

/**
 * A `CollectionReference` is a `Query` against a single collection,
 * plus the ability to mint document references and append new documents.
 *
 * Inheriting from `Query` lets users chain `.where().orderBy()` directly
 * off a collection ref, matching Firestore's API exactly.
 */
export class CollectionReference<T = Record<string, unknown>> extends Query<T> {
  constructor(collectionName: string, ctx?: ShimContext) {
    super(collectionName, undefined, ctx);
  }

  get id(): string {
    return this.collectionName;
  }

  get path(): string {
    return this.collectionName;
  }

  doc(id?: string): DocumentReference<T> {
    const docId = id ?? this.ctx.config.generateId();
    return new DocumentReference<T>(this.collectionName, docId, this.ctx);
  }

  /**
   * Convenience for `doc().create(data)` with an auto-generated id.
   * Returns the `DocumentReference` so callers can chain further reads.
   */
  async add(data: ShimDocumentData): Promise<DocumentReference<T>> {
    const ref = this.doc();
    await ref.create(data);
    return ref;
  }
}
