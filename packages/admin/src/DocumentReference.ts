import {
  DocumentAlreadyExistsError,
  DocumentNotFoundError,
  resolveSentinelsForSet,
  type ShimDocumentData,
  type ShimUpdateData,
  toMongo,
  translateUpdate,
  validateDocumentId,
} from '@firestore-mongo-shim/core';
import type { ClientSession } from 'mongodb';
import { type ShimContext, requireContext, shimCollection } from './context.js';
import { DocumentSnapshot } from './DocumentSnapshot.js';

export interface SetOptions {
  /**
   * When true, performs a merge instead of a full replacement. Matches
   * Firestore's `{ merge: true }` semantics: unspecified fields keep
   * their previous value.
   */
  merge?: boolean;
}

export interface WriteResult {
  /** The Mongo write occurred at this wall-clock time, ms precision. */
  writeTime: Date;
}

/**
 * Reference to a single document. Roughly equivalent to a typed
 * `{ collection, _id }` pair: cheap to construct and serialisable.
 *
 * All write methods accept an optional `ClientSession` so they can
 * participate in transactions opened by `Firestore.runTransaction`.
 */
export class DocumentReference<T = Record<string, unknown>> {
  readonly id: string;
  readonly collectionName: string;
  protected readonly ctx: ShimContext;

  constructor(collectionName: string, id: string, ctx?: ShimContext) {
    validateDocumentId(id);
    this.id = id;
    this.collectionName = collectionName;
    this.ctx = ctx ?? requireContext();
  }

  get path(): string {
    return `${this.collectionName}/${this.id}`;
  }

  async get(session?: ClientSession): Promise<DocumentSnapshot<T>> {
    const raw = await shimCollection(this.ctx, this.collectionName).findOne(
      { _id: this.id },
      { session },
    );
    return new DocumentSnapshot<T>(this, raw as Record<string, unknown> | null);
  }

  async set(
    data: ShimDocumentData,
    options: SetOptions = {},
    session?: ClientSession,
  ): Promise<WriteResult> {
    const collection = shimCollection(this.ctx, this.collectionName);

    if (options.merge) {
      const update = translateUpdate(data);
      await collection.updateOne({ _id: this.id }, update as never, { upsert: true, session });
    } else {
      // set() without merge supports serverTimestamp() but rejects mutators
      // like increment/arrayUnion/arrayRemove/delete, mirroring Firestore.
      const resolved = resolveSentinelsForSet(data);
      const replacement = toMongo(resolved) as Record<string, unknown>;
      replacement._id = this.id;
      await collection.replaceOne(
        { _id: this.id },
        replacement as never,
        { upsert: true, session },
      );
    }
    return { writeTime: new Date() };
  }

  async update(data: ShimUpdateData, session?: ClientSession): Promise<WriteResult> {
    const update = translateUpdate(data);
    const result = await shimCollection(this.ctx, this.collectionName).updateOne(
      { _id: this.id },
      update as never,
      { session },
    );
    if (result.matchedCount === 0) {
      throw new DocumentNotFoundError(this.path);
    }
    return { writeTime: new Date() };
  }

  async create(data: ShimDocumentData, session?: ClientSession): Promise<WriteResult> {
    const doc = toMongo(resolveSentinelsForSet(data)) as Record<string, unknown>;
    doc._id = this.id;
    try {
      await shimCollection(this.ctx, this.collectionName).insertOne(doc as never, { session });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new DocumentAlreadyExistsError(this.path);
      }
      throw err;
    }
    return { writeTime: new Date() };
  }

  async delete(session?: ClientSession): Promise<WriteResult> {
    await shimCollection(this.ctx, this.collectionName).deleteOne(
      { _id: this.id },
      { session },
    );
    return { writeTime: new Date() };
  }

  isEqual(other: DocumentReference<T>): boolean {
    return other.collectionName === this.collectionName && other.id === this.id;
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}
