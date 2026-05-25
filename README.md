<div align="center">

# firestore-mongo-shim

**A drop-in replacement for the Firestore SDK, powered by MongoDB.**

Migrate off Firestore in a single import change. No code rewrites. No data lock-in.

[![npm version](https://img.shields.io/npm/v/firestore-mongo-shim.svg)](https://www.npmjs.com/package/firestore-mongo-shim)
[![CI](https://github.com/brunotx/firestore-mongo-shim/actions/workflows/ci.yml/badge.svg)](https://github.com/brunotx/firestore-mongo-shim/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)](tsconfig.base.json)

</div>

---

## Why?

Firestore is great until it isn't. Cost spikes, vendor lock-in, missing aggregations, or a strategic move away from Firebase. Migrating means rewriting **every query in every service**.

`firestore-mongo-shim` is a **compatibility layer** that lets you point your existing Firestore code at MongoDB without changing the code itself. You change **one import**, deploy, and you're off Firestore.

```diff
- import { getFirestore } from 'firebase-admin/firestore';
+ import { getFirestore } from 'firestore-mongo-shim';
```

That's it. The rest of your code keeps working.

## Features

- **Drop-in compatible** with the `firebase-admin/firestore` API surface used in real-world apps.
- **Zero `firebase-admin` runtime dependency** — pure MongoDB + TypeScript.
- **Type-safe** — strict TypeScript, no `any` leakage.
- **Real-time `onSnapshot`** via MongoDB Change Streams (requires replica set).
- **Transactions** mapped to `session.withTransaction`.
- **Batches** mapped to `bulkWrite`.
- **`FieldValue`** primitives: `serverTimestamp`, `increment`, `arrayUnion`, `arrayRemove`, `delete`.
- **Type wrappers**: `Timestamp`, `GeoPoint`, `DocumentReference`.
- **Pluggable** — bring your own collection-to-database mapping, ID strategy, and converters.

## What this is NOT

- Not a 1:1 port of the entire Firestore API. Covers what real apps use (~90% of methods). See [API Coverage](docs/api-coverage.md).
- Not a Firestore emulator. Reads/writes go to a real MongoDB cluster.
- Not a magic migration tool. You still need to backfill your data (see [Migration Guide](docs/migration-guide.md)).
- Not for the client-side Firestore SDK (yet). Admin SDK only in v1. Modular/browser SDK on the roadmap.

## Install

```bash
npm install firestore-mongo-shim mongodb
# or
pnpm add firestore-mongo-shim mongodb
# or
yarn add firestore-mongo-shim mongodb
```

## Quick Start

### 1. Configure once at startup

```typescript
import { initializeShim } from 'firestore-mongo-shim';

initializeShim({
  mongoUri: process.env.MONGODB_URI!,
  // Map Firestore collections to MongoDB databases (optional)
  // Defaults to one database per app
  databaseFor: (collection) => {
    if (['user', 'app', 'font'].includes(collection)) return 'core';
    if (collection === 'document') return 'documents';
    if (collection.startsWith('render-')) return 'render';
    return 'default';
  },
});
```

### 2. Use the Firestore API you already know

```typescript
import { getFirestore, FieldValue, Timestamp } from 'firestore-mongo-shim';

const db = getFirestore();

// Get a document
const userSnap = await db.collection('user').doc('abc123').get();
const user = userSnap.data();

// Query
const docs = await db
  .collection('document')
  .where('owner_id', '==', 'abc123')
  .where('is_template', '==', false)
  .orderBy('updated_at', 'desc')
  .limit(20)
  .get();

docs.forEach((doc) => {
  console.log(doc.id, doc.data());
});

// Write
await db.collection('document').doc('xyz').update({
  title: 'New title',
  updated_at: FieldValue.serverTimestamp(),
});

// Add
await db.collection('event_log').add({
  event: 'login',
  user_id: 'abc123',
  timestamp: Timestamp.now(),
});

// Transaction
await db.runTransaction(async (tx) => {
  const ref = db.collection('user').doc('abc123');
  const snap = await tx.get(ref);
  tx.update(ref, { credits: snap.data()!.credits - 1 });
});

// Real-time
const unsubscribe = db
  .collection('document')
  .where('owner_id', '==', 'abc123')
  .onSnapshot((snap) => {
    snap.docChanges().forEach((change) => {
      console.log(change.type, change.doc.id);
    });
  });
```

### 3. Backfill your data

See the [Migration Guide](docs/migration-guide.md) for binary export + transformation + `mongoimport`.

## Supported API

### CRUD

| Firestore API | Status | MongoDB equivalent |
|---|---|---|
| `db.collection(name)` | ✅ | Collection ref |
| `.doc(id)` | ✅ | Doc ref by `_id` |
| `.doc(id).get()` | ✅ | `findOne({ _id })` |
| `.doc(id).set(data)` | ✅ | `replaceOne` with upsert |
| `.doc(id).set(data, { merge: true })` | ✅ | `updateOne` with `$set` |
| `.doc(id).update(data)` | ✅ | `updateOne` with `$set` |
| `.doc(id).create(data)` | ✅ | `insertOne` (fails if exists) |
| `.doc(id).delete()` | ✅ | `deleteOne` |
| `.collection(name).add(data)` | ✅ | `insertOne` with generated id |

### Queries

| Firestore API | Status | Notes |
|---|---|---|
| `.where(field, '==', value)` | ✅ | `{ field: value }` |
| `.where(field, '!=', value)` | ✅ | `{ field: { $ne } }` |
| `.where(field, '<', value)` | ✅ | `{ $lt }` |
| `.where(field, '<=', value)` | ✅ | `{ $lte }` |
| `.where(field, '>', value)` | ✅ | `{ $gt }` |
| `.where(field, '>=', value)` | ✅ | `{ $gte }` |
| `.where(field, 'in', [a, b])` | ✅ | `{ $in }` |
| `.where(field, 'not-in', [a, b])` | ✅ | `{ $nin }` |
| `.where(field, 'array-contains', x)` | ✅ | `{ field: x }` (multikey) |
| `.where(field, 'array-contains-any', [a, b])` | ✅ | `{ $in }` |
| `.orderBy(field, direction)` | ✅ | `.sort()` |
| `.limit(n)` | ✅ | `.limit(n)` |
| `.limitToLast(n)` | ✅ | reverse sort + reverse client-side |
| `.offset(n)` | ✅ | `.skip(n)` |
| `.startAfter(snap)` / `.startAt(snap)` | ✅ | cursor-based |
| `.endBefore(snap)` / `.endAt(snap)` | ✅ | cursor-based |
| `.select(...fields)` | ✅ | `projection` |
| `.count().get()` | ✅ | `countDocuments` |
| `.get()` | ✅ | returns `QuerySnapshot` |
| `.onSnapshot(cb)` | ✅ | Change Streams (replica set required) |

### Type wrappers

| Firestore API | Status |
|---|---|
| `Timestamp.now()` / `.fromDate()` / `.fromMillis()` | ✅ |
| `GeoPoint(lat, lng)` | ✅ (stored as GeoJSON) |
| `DocumentReference` | ✅ (stored as string id) |
| `FieldPath.documentId()` | ✅ |
| `FieldValue.serverTimestamp()` | ✅ |
| `FieldValue.increment(n)` | ✅ |
| `FieldValue.arrayUnion(...)` | ✅ |
| `FieldValue.arrayRemove(...)` | ✅ |
| `FieldValue.delete()` | ✅ (`$unset`) |

### Transactions & Batches

| Firestore API | Status |
|---|---|
| `db.runTransaction(fn)` | ✅ (replica set required) |
| `db.batch()` + `.commit()` | ✅ (mapped to `bulkWrite`) |

### Not supported (yet)

| Firestore API | Workaround |
|---|---|
| `.collectionGroup(name)` | Use explicit collection or aggregation pipeline |
| `Filter.or(...)` / `Filter.and(...)` | Combine `.where()` calls |
| Security rules | Enforce in your application layer |
| Bundle loading | Not applicable |

See [docs/api-coverage.md](docs/api-coverage.md) for the full list.

## Configuration

```typescript
import { initializeShim } from 'firestore-mongo-shim';

initializeShim({
  // Connection
  mongoUri: 'mongodb://localhost:27017',
  mongoOptions: { maxPoolSize: 50 },

  // Database routing (optional)
  databaseFor: (collection) => 'mydb',
  defaultDatabase: 'app',

  // ID strategy (optional, defaults to keeping Firestore doc id as _id)
  generateId: () => crypto.randomUUID(),

  // Custom type converters (optional)
  converters: {
    // ...
  },

  // Logger
  logger: { level: 'info' },

  // Behavior flags
  treatUndefinedAsDelete: true, // mirrors Firestore behavior
  allowDottedFieldNames: false, // MongoDB restriction
});
```

## Production checklist

Before pointing prod traffic at the shim:

- [ ] MongoDB **replica set** provisioned (required for `onSnapshot` and transactions).
- [ ] Indexes created **before** backfill (`createIndex` on every `where + orderBy` combo).
- [ ] Connection pool sized for your service (`maxPoolSize` per service).
- [ ] PITR backup enabled.
- [ ] Dual-write canary deployed and observed for >24h.
- [ ] Hash sample validated (<0.1% divergence).
- [ ] Feature flag in place for instant rollback.

## Migration playbook

See the full [Migration Guide](docs/migration-guide.md) for:

1. Auditing your Firestore usage.
2. Designing the MongoDB schema (1:1 mapping, indexes).
3. Binary backfill with `gcloud firestore export` → BigQuery → `mongoimport`.
4. Dual-write rollout.
5. Cutover and validation.
6. Rollback strategy.

## Performance

The shim adds a thin layer of translation. Benchmarks against vanilla MongoDB driver:

| Operation | Overhead |
|---|---|
| `doc.get()` | < 5% |
| Simple `where + limit` | < 8% |
| Complex `where + orderBy + cursor` | < 15% |
| `onSnapshot` (Change Streams) | depends on Mongo cluster |

See [docs/benchmarks.md](docs/benchmarks.md).

## How it works

```mermaid
flowchart LR
    A[Your app code<br>using Firestore API] --> B[firestore-mongo-shim<br>translation layer]
    B --> C[mongodb driver]
    C --> D[(MongoDB)]
    B -.->|optional<br>tracing/logs| E[Observability]
```

The shim is **pure translation**. It does not cache, batch, or proxy. It maps Firestore API calls to native MongoDB driver calls one-to-one. This makes behavior predictable and debugging easy.

## Roadmap

- [x] v0.1 — Admin SDK shape (Node.js)
- [ ] v0.2 — Mongoose adapter for projects that prefer schemas
- [ ] v0.3 — Modular SDK shape (`firebase/firestore` v9+ for browser)
- [ ] v0.4 — AngularFire 7+ adapter
- [ ] v0.5 — `collectionGroup` support via aggregation pipeline
- [ ] v0.6 — `Filter.or` / `Filter.and`
- [ ] v1.0 — API freeze + production guarantees

## Contributing

Contributions welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT © Bruno
