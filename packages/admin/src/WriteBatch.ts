import {
  resolveSentinelsForSet,
  type ShimDocumentData,
  type ShimUpdateData,
  toMongo,
  translateUpdate,
} from '@firestore-mongo-shim/core';
import type { AnyBulkWriteOperation } from 'mongodb';
import {
  type ShimContext,
  type ShimDocument,
  requireContext,
  shimCollection,
} from './context.js';
import type { DocumentReference } from './DocumentReference.js';
import type { SetOptions, WriteResult } from './DocumentReference.js';

interface PendingOp {
  collection: string;
  op: AnyBulkWriteOperation<ShimDocument>;
}

/**
 * Batched writes. Collected operations are dispatched as one
 * `bulkWrite` per collection on `.commit()`.
 *
 * Unlike Firestore, MongoDB cannot guarantee atomicity across collections
 * outside of a transaction. If your batch spans collections and atomicity
 * matters, use `runTransaction` instead.
 */
export class WriteBatch {
  private readonly ctx: ShimContext;
  private readonly pending: PendingOp[] = [];

  constructor(ctx?: ShimContext) {
    this.ctx = ctx ?? requireContext();
  }

  set<T>(ref: DocumentReference<T>, data: ShimDocumentData, options: SetOptions = {}): WriteBatch {
    if (options.merge) {
      this.pending.push({
        collection: ref.collectionName,
        op: {
          updateOne: {
            filter: { _id: ref.id },
            update: translateUpdate(data) as never,
            upsert: true,
          },
        },
      });
    } else {
      const replacement = toMongo(resolveSentinelsForSet(data)) as ShimDocument;
      replacement._id = ref.id;
      this.pending.push({
        collection: ref.collectionName,
        op: {
          replaceOne: {
            filter: { _id: ref.id },
            replacement,
            upsert: true,
          },
        },
      });
    }
    return this;
  }

  update<T>(ref: DocumentReference<T>, data: ShimUpdateData): WriteBatch {
    this.pending.push({
      collection: ref.collectionName,
      op: {
        updateOne: {
          filter: { _id: ref.id },
          update: translateUpdate(data) as never,
        },
      },
    });
    return this;
  }

  create<T>(ref: DocumentReference<T>, data: ShimDocumentData): WriteBatch {
    const doc = toMongo(resolveSentinelsForSet(data)) as ShimDocument;
    doc._id = ref.id;
    this.pending.push({
      collection: ref.collectionName,
      op: { insertOne: { document: doc } },
    });
    return this;
  }

  delete<T>(ref: DocumentReference<T>): WriteBatch {
    this.pending.push({
      collection: ref.collectionName,
      op: { deleteOne: { filter: { _id: ref.id } } },
    });
    return this;
  }

  async commit(): Promise<WriteResult[]> {
    // Group operations by collection so each becomes one bulkWrite call,
    // which is the wire-efficient way to dispatch many ops at once.
    const byCollection = new Map<string, AnyBulkWriteOperation<ShimDocument>[]>();
    for (const item of this.pending) {
      const list = byCollection.get(item.collection) ?? [];
      list.push(item.op);
      byCollection.set(item.collection, list);
    }

    const writeTime = new Date();
    for (const [collection, ops] of byCollection) {
      await shimCollection(this.ctx, collection).bulkWrite(ops, { ordered: false });
    }
    return this.pending.map(() => ({ writeTime }));
  }
}
