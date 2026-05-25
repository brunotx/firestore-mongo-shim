import type { ShimDocumentData, ShimUpdateData } from '@firestore-mongo-shim/core';
import type { ClientSession } from 'mongodb';
import type { DocumentReference, SetOptions } from './DocumentReference.js';
import type { DocumentSnapshot } from './DocumentSnapshot.js';

/**
 * Transaction handle passed to user callbacks. Reads execute immediately
 * against the underlying MongoDB session; writes are deferred until the
 * callback returns successfully, mirroring Firestore's "reads-then-writes"
 * contract.
 *
 * Requires a MongoDB replica set; standalone deployments will fail with
 * a clear error from the driver.
 */
export class Transaction {
  private readonly session: ClientSession;
  private readonly deferred: Array<() => Promise<void>> = [];

  constructor(session: ClientSession) {
    this.session = session;
  }

  async get<T>(ref: DocumentReference<T>): Promise<DocumentSnapshot<T>> {
    return ref.get(this.session);
  }

  set<T>(ref: DocumentReference<T>, data: ShimDocumentData, options: SetOptions = {}): Transaction {
    this.deferred.push(async () => {
      await ref.set(data, options, this.session);
    });
    return this;
  }

  update<T>(ref: DocumentReference<T>, data: ShimUpdateData): Transaction {
    this.deferred.push(async () => {
      await ref.update(data, this.session);
    });
    return this;
  }

  create<T>(ref: DocumentReference<T>, data: ShimDocumentData): Transaction {
    this.deferred.push(async () => {
      await ref.create(data, this.session);
    });
    return this;
  }

  delete<T>(ref: DocumentReference<T>): Transaction {
    this.deferred.push(async () => {
      await ref.delete(this.session);
    });
    return this;
  }

  /** @internal */
  async _flush(): Promise<void> {
    for (const op of this.deferred) {
      await op();
    }
    this.deferred.length = 0;
  }

}
