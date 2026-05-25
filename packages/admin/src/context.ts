import { generateId, type ShimConfig, type ShimLogger } from '@firestore-mongo-shim/core';
import { type Collection, type Db, MongoClient } from 'mongodb';

/**
 * Shape of every document the shim stores. We use a string `_id` because
 * Firestore document ids are always strings. Typing the collections with
 * this shape lets us write `{ _id: ref.id }` filters without `any`-casts.
 */
export interface ShimDocument {
  _id: string;
  [key: string]: unknown;
}

export type ShimCollection = Collection<ShimDocument>;

/**
 * Runtime context that holds the MongoDB connection, the user-supplied
 * configuration, and a per-database client cache. One context is created
 * by `initializeShim()` and reused by every `getFirestore()` call.
 *
 * Tests can construct alternative contexts and inject them into the
 * Firestore instance, but library users will rely on the global singleton.
 */
export interface ShimContext {
  client: MongoClient;
  config: Required<ResolvedShimConfig>;
  /** Cache of `db()` results keyed by database name. */
  dbCache: Map<string, Db>;
  logger: ShimLogger;
}

/**
 * `ShimConfig` with every consumer-facing default filled in. We split this
 * type from `ShimConfig` so the public API stays optional while internal
 * code can treat everything as defined.
 */
export interface ResolvedShimConfig {
  mongoUri: string;
  mongoOptions: Record<string, unknown>;
  databaseFor: (collection: string) => string | undefined;
  defaultDatabase: string;
  generateId: () => string;
  treatUndefinedAsDelete: boolean;
  allowDottedFieldNames: boolean;
}

let CURRENT: ShimContext | undefined;

const NOOP_LOGGER: ShimLogger = {
  debug: undefined,
  info: undefined,
  warn: undefined,
  error: undefined,
};

/**
 * Initialize the shim. Must be called once at app startup, before any
 * `getFirestore()` call. Idempotent: calling again with the same URI
 * is a no-op and re-uses the existing connection.
 */
export async function initializeShim(config: ShimConfig): Promise<void> {
  if (CURRENT && CURRENT.config.mongoUri === config.mongoUri) {
    return;
  }
  if (CURRENT) {
    await CURRENT.client.close();
  }

  const resolved: Required<ResolvedShimConfig> = {
    mongoUri: config.mongoUri,
    mongoOptions: config.mongoOptions ?? {},
    databaseFor: config.databaseFor ?? (() => undefined),
    defaultDatabase: config.defaultDatabase ?? 'firestore',
    generateId: config.generateId ?? (() => generateId()),
    treatUndefinedAsDelete: config.treatUndefinedAsDelete ?? true,
    allowDottedFieldNames: config.allowDottedFieldNames ?? false,
  };

  const client = new MongoClient(resolved.mongoUri, resolved.mongoOptions);
  await client.connect();

  CURRENT = {
    client,
    config: resolved,
    dbCache: new Map(),
    logger: config.logger ?? NOOP_LOGGER,
  };
}

/**
 * Returns the active context. Throws if `initializeShim` has not been
 * called yet, mirroring `firebase-admin`'s behavior on uninitialized apps.
 */
export function requireContext(): ShimContext {
  if (!CURRENT) {
    throw new Error(
      'firestore-mongo-shim has not been initialized. Call initializeShim({ mongoUri }) at app startup.',
    );
  }
  return CURRENT;
}

/**
 * Close the active connection and clear the context. Mostly useful for
 * tests and graceful shutdown hooks.
 */
export async function closeShim(): Promise<void> {
  if (!CURRENT) return;
  await CURRENT.client.close();
  CURRENT = undefined;
}

/**
 * Test helper: inject a pre-built context, bypassing initializeShim().
 * Not part of the public API surface.
 *
 * @internal
 */
export function _setContextForTests(ctx: ShimContext | undefined): void {
  CURRENT = ctx;
}

/**
 * Resolve a collection name to the MongoDB `Db` instance that hosts it,
 * with caching.
 */
export function dbForCollection(ctx: ShimContext, collection: string): Db {
  const dbName = ctx.config.databaseFor(collection) ?? ctx.config.defaultDatabase;
  let db = ctx.dbCache.get(dbName);
  if (!db) {
    db = ctx.client.db(dbName);
    ctx.dbCache.set(dbName, db);
  }
  return db;
}

/**
 * Typed accessor used by the rest of the package so that filter literals
 * like `{ _id: id }` typecheck against the MongoDB driver's strict types.
 */
export function shimCollection(ctx: ShimContext, name: string): ShimCollection {
  return dbForCollection(ctx, name).collection<ShimDocument>(name);
}
