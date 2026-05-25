/**
 * Core type definitions for firestore-mongo-shim.
 *
 * These types intentionally mirror the shape of `firebase-admin/firestore`
 * so that consumer code can be a drop-in swap. We define them locally to
 * keep this package free of any runtime dependency on `firebase-admin`.
 */

export type WhereFilterOp =
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'in'
  | 'not-in'
  | 'array-contains'
  | 'array-contains-any';

export type OrderByDirection = 'asc' | 'desc';

/**
 * Any plain JSON value plus the special wrappers we support
 * (FieldValue sentinels, Timestamp, GeoPoint, DocumentReference).
 *
 * Note: `unknown` is preferred over `any` to force narrowing at call sites.
 */
export type ShimValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | Date
  | Buffer
  | ShimValue[]
  | { [k: string]: ShimValue };

export type ShimDocumentData = Record<string, ShimValue>;

export type ShimUpdateData = Record<string, ShimValue>;

/**
 * Internal representation of a parsed query, used by translators.
 * The admin package builds this from chained `.where().orderBy()...` calls.
 */
export interface ParsedQuery {
  collection: string;
  filters: WhereClause[];
  orderBy: OrderByClause[];
  limit?: number;
  limitToLast?: number;
  offset?: number;
  startAt?: Cursor;
  startAfter?: Cursor;
  endAt?: Cursor;
  endBefore?: Cursor;
  select?: string[];
}

export interface WhereClause {
  field: string;
  op: WhereFilterOp;
  value: ShimValue;
}

export interface OrderByClause {
  field: string;
  direction: OrderByDirection;
}

/**
 * A cursor is the ordered list of field values defining a query boundary,
 * mirroring how Firestore consumes snapshots or raw value lists.
 */
export interface Cursor {
  /**
   * Field values in the order specified by orderBy, used to construct
   * the equivalent Mongo range filter. If `id` is present and the query
   * has no explicit orderBy, it is used to break ties.
   *
   * We accept `unknown[]` here (not `ShimValue[]`) because cursor inputs
   * come from arbitrary `DocumentSnapshot.data()` payloads and from user
   * code; `toMongo()` will narrow each entry when it is actually written.
   */
  values: unknown[];
  /** Document id of the snapshot the cursor was built from, if any. */
  id?: string;
}

/**
 * Internal representation of a write operation, produced from set/update/delete/etc.
 * The admin package converts these to MongoDB operations.
 */
export type ShimWrite =
  | { type: 'set'; collection: string; id: string; data: ShimDocumentData; merge: boolean }
  | { type: 'update'; collection: string; id: string; data: ShimUpdateData }
  | { type: 'create'; collection: string; id: string; data: ShimDocumentData }
  | { type: 'delete'; collection: string; id: string };

/**
 * Configuration passed to the shim at initialization time.
 * Designed to be both ergonomic and fully overridable.
 */
export interface ShimConfig {
  /** MongoDB connection URI. */
  mongoUri: string;
  /** Extra options forwarded to the MongoDB driver. */
  mongoOptions?: Record<string, unknown>;
  /**
   * Optional mapping from Firestore collection name to MongoDB database name.
   * Returning `undefined` falls back to `defaultDatabase`.
   */
  databaseFor?: (collection: string) => string | undefined;
  /** Database used when `databaseFor` is not set or returns `undefined`. */
  defaultDatabase?: string;
  /** ID generator used by `.add()`. Defaults to a 20-char base62 random id. */
  generateId?: () => string;
  /**
   * If true (default), `undefined` fields are stripped on write to mirror
   * Firestore's "undefined fields are not stored" semantics.
   */
  treatUndefinedAsDelete?: boolean;
  /**
   * If false (default), keys containing `.` are rejected because MongoDB
   * cannot index or query them safely. Set true if you have data you cannot
   * rename and accept the limitation.
   */
  allowDottedFieldNames?: boolean;
  /** Optional logger. Defaults to no-op. */
  logger?: ShimLogger;
}

export interface ShimLogger {
  debug?: (msg: string, meta?: unknown) => void;
  info?: (msg: string, meta?: unknown) => void;
  warn?: (msg: string, meta?: unknown) => void;
  error?: (msg: string, meta?: unknown) => void;
}

/**
 * Internal shape of a translated Mongo operation. The admin package
 * forwards this to the MongoDB driver.
 */
export interface MongoFindOperation {
  database: string;
  collection: string;
  filter: Record<string, unknown>;
  sort?: Record<string, 1 | -1>;
  projection?: Record<string, 0 | 1>;
  limit?: number;
  skip?: number;
}

export interface MongoUpdateOperation {
  $set?: Record<string, unknown>;
  $unset?: Record<string, ''>;
  $inc?: Record<string, number>;
  $addToSet?: Record<string, { $each: unknown[] } | unknown>;
  $pull?: Record<string, { $in: unknown[] } | unknown>;
}
