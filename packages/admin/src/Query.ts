import {
  applyCursors,
  type Cursor,
  type OrderByClause,
  type OrderByDirection,
  type ParsedQuery,
  translateFilter,
  translateSort,
  type WhereClause,
  type WhereFilterOp,
} from '@firestore-mongo-shim/core';
import type { ClientSession } from 'mongodb';
import { type ShimContext, requireContext, shimCollection } from './context.js';
import { DocumentReference } from './DocumentReference.js';
import { QueryDocumentSnapshot } from './DocumentSnapshot.js';
import { QuerySnapshot } from './QuerySnapshot.js';

/**
 * Chainable query builder. Every `where`/`orderBy`/`limit`/cursor call
 * returns a **new** `Query` to preserve Firestore's immutability contract.
 *
 * The actual MongoDB call happens lazily inside `.get()`.
 */
export class Query<T = Record<string, unknown>> {
  protected readonly ctx: ShimContext;
  readonly collectionName: string;
  protected readonly state: ParsedQuery;

  constructor(collectionName: string, state?: Partial<ParsedQuery>, ctx?: ShimContext) {
    this.ctx = ctx ?? requireContext();
    this.collectionName = collectionName;
    this.state = {
      collection: collectionName,
      filters: state?.filters ?? [],
      orderBy: state?.orderBy ?? [],
      limit: state?.limit,
      limitToLast: state?.limitToLast,
      offset: state?.offset,
      startAt: state?.startAt,
      startAfter: state?.startAfter,
      endAt: state?.endAt,
      endBefore: state?.endBefore,
      select: state?.select,
    };
  }

  where(field: string, op: WhereFilterOp, value: unknown): Query<T> {
    const next: WhereClause = { field, op, value: value as never };
    return this.clone({ filters: [...this.state.filters, next] });
  }

  orderBy(field: string, direction: OrderByDirection = 'asc'): Query<T> {
    const next: OrderByClause = { field, direction };
    return this.clone({ orderBy: [...this.state.orderBy, next] });
  }

  limit(n: number): Query<T> {
    return this.clone({ limit: n });
  }

  limitToLast(n: number): Query<T> {
    return this.clone({ limitToLast: n });
  }

  offset(n: number): Query<T> {
    return this.clone({ offset: n });
  }

  select(...fields: string[]): Query<T> {
    return this.clone({ select: fields });
  }

  startAt(...valuesOrSnapshot: unknown[]): Query<T> {
    return this.clone({ startAt: this.cursorFrom(valuesOrSnapshot) });
  }

  startAfter(...valuesOrSnapshot: unknown[]): Query<T> {
    return this.clone({ startAfter: this.cursorFrom(valuesOrSnapshot) });
  }

  endAt(...valuesOrSnapshot: unknown[]): Query<T> {
    return this.clone({ endAt: this.cursorFrom(valuesOrSnapshot) });
  }

  endBefore(...valuesOrSnapshot: unknown[]): Query<T> {
    return this.clone({ endBefore: this.cursorFrom(valuesOrSnapshot) });
  }

  /**
   * Execute the query. Returns a one-shot snapshot; for live updates use
   * `onSnapshot` (provided by subclasses or wrappers).
   */
  async get(session?: ClientSession): Promise<QuerySnapshot<T>> {
    const filter = applyCursors(translateFilter(this.state.filters), this.state.orderBy, this.state);
    const sort = translateSort(this.state.orderBy);
    const projection = this.state.select ? buildProjection(this.state.select) : undefined;

    const cursor = shimCollection(this.ctx, this.collectionName).find(filter, { session });

    if (sort) cursor.sort(sort);
    if (projection) cursor.project(projection);
    if (this.state.offset) cursor.skip(this.state.offset);
    if (this.state.limit !== undefined) cursor.limit(this.state.limit);

    let docs = await cursor.toArray();

    // limitToLast is emulated client-side: sort descending then reverse,
    // matching Firestore's "last N in original order" semantics.
    if (this.state.limitToLast !== undefined) {
      docs = docs.slice(-this.state.limitToLast);
    }

    const snapshots = docs.map((raw: Record<string, unknown>) => {
      const id = String(raw._id);
      const ref = new DocumentReference<T>(this.collectionName, id, this.ctx);
      return new QueryDocumentSnapshot<T>(ref, raw);
    });

    return new QuerySnapshot<T>(this, snapshots);
  }

  /**
   * `db.collection('x').count().get()` from Firestore v9+. Returns an
   * object exposing a `.data()` method whose result has `count`.
   */
  count(): { get(): Promise<{ data(): { count: number } }> } {
    return {
      get: async () => {
        const filter = applyCursors(
          translateFilter(this.state.filters),
          this.state.orderBy,
          this.state,
        );
        const count = await shimCollection(this.ctx, this.collectionName).countDocuments(filter);
        return { data: () => ({ count }) };
      },
    };
  }

  protected clone(patch: Partial<ParsedQuery>): Query<T> {
    return new Query<T>(this.collectionName, { ...this.state, ...patch }, this.ctx);
  }

  private cursorFrom(args: unknown[]): Cursor {
    // Accept either a list of raw values or a single DocumentSnapshot.
    if (args.length === 1 && isDocumentSnapshotLike(args[0])) {
      const snap = args[0] as { id: string; data: () => Record<string, unknown> | undefined };
      const data = snap.data() ?? {};
      const values = this.state.orderBy.map(
        (o: { field: string }) => (data as Record<string, unknown>)[o.field],
      );
      return { values: values as unknown[], id: snap.id };
    }
    return { values: args };
  }
}

function buildProjection(fields: string[]): Record<string, 0 | 1> {
  const out: Record<string, 0 | 1> = { _id: 1 };
  for (const f of fields) out[f] = 1;
  return out;
}

function isDocumentSnapshotLike(value: unknown): value is { id: string; data: () => unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { id?: unknown }).id === 'string' &&
    typeof (value as { data?: unknown }).data === 'function'
  );
}
