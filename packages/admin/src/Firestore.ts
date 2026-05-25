import { type ShimContext, requireContext } from './context.js';
import { CollectionReference } from './CollectionReference.js';
import { Transaction } from './Transaction.js';
import { WriteBatch } from './WriteBatch.js';

export interface RunTransactionOptions {
  /**
   * Maximum number of retries on transient transaction errors
   * (write conflicts, election storms). Defaults to 5.
   */
  maxAttempts?: number;
}

/**
 * The root Firestore handle. Constructed via `getFirestore()`.
 *
 * Methods mirror the Firestore admin SDK exactly:
 * - `collection(name)` to start a query or get a doc ref
 * - `batch()` to accumulate writes
 * - `runTransaction(fn)` to perform reads-then-writes atomically
 *
 * The shim does not currently implement `collectionGroup`; see the
 * roadmap in the README.
 */
export class Firestore {
  private readonly ctx: ShimContext;

  constructor(ctx?: ShimContext) {
    this.ctx = ctx ?? requireContext();
  }

  collection<T = Record<string, unknown>>(name: string): CollectionReference<T> {
    return new CollectionReference<T>(name, this.ctx);
  }

  batch(): WriteBatch {
    return new WriteBatch(this.ctx);
  }

  async runTransaction<R>(
    fn: (tx: Transaction) => Promise<R>,
    options: RunTransactionOptions = {},
  ): Promise<R> {
    const maxAttempts = options.maxAttempts ?? 5;
    const session = this.ctx.client.startSession();

    try {
      let result!: R;
      let attempt = 0;

      // We drive retries explicitly instead of leaning on
      // `session.withTransaction`'s loop because we need to also rerun
      // the user callback (it may produce different writes per attempt).
      while (true) {
        attempt++;
        session.startTransaction();
        try {
          const tx = new Transaction(session);
          result = await fn(tx);
          await tx._flush();
          await session.commitTransaction();
          return result;
        } catch (err) {
          await session.abortTransaction().catch(() => undefined);
          if (attempt >= maxAttempts || !isRetryableTransactionError(err)) {
            throw err;
          }
        }
      }
    } finally {
      await session.endSession();
    }
  }
}

function isRetryableTransactionError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const labels = (err as { errorLabels?: string[] }).errorLabels;
  if (!Array.isArray(labels)) return false;
  return labels.includes('TransientTransactionError') || labels.includes('UnknownTransactionCommitResult');
}
