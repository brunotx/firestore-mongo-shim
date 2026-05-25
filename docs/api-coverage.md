# API Coverage

A detailed map of what `firestore-mongo-shim` v0.1 implements from the
`firebase-admin/firestore` surface. Methods not listed are not supported
in this release.

Symbols:
- ✅ implemented and tested
- 🚧 partial / has known limitations
- ❌ not implemented (see Roadmap in README)

## `Firestore`

| Method | Status | Notes |
|---|---|---|
| `collection(name)` | ✅ | Returns a `CollectionReference` |
| `doc(path)` | ❌ | Use `collection(name).doc(id)` |
| `collectionGroup(name)` | ❌ | Roadmap v0.5 |
| `runTransaction(fn, opts)` | ✅ | Requires replica set |
| `batch()` | ✅ | |
| `recursiveDelete(ref)` | ❌ | Not planned |
| `getAll(...refs)` | ❌ | Use `Promise.all(refs.map(r => r.get()))` |
| `bulkWriter()` | ❌ | Use `batch()` |

## `CollectionReference`

| Method | Status | Notes |
|---|---|---|
| `.id` / `.path` | ✅ | |
| `.doc(id?)` | ✅ | Auto-generates id if omitted |
| `.add(data)` | ✅ | Calls `.create()` under the hood |
| Inherits all `Query` methods | ✅ | |
| `.parent` | ❌ | Subcollections not supported in v0.1 |
| `.listDocuments()` | ❌ | |

## `DocumentReference`

| Method | Status | Notes |
|---|---|---|
| `.id` / `.path` | ✅ | |
| `.get()` | ✅ | |
| `.set(data, options?)` | ✅ | Supports `{ merge: true }` |
| `.update(data)` | ✅ | Throws `DocumentNotFoundError` if missing |
| `.create(data)` | ✅ | Throws `DocumentAlreadyExistsError` if present |
| `.delete()` | ✅ | |
| `.isEqual(other)` | ✅ | |
| `.collection(name)` | ❌ | Subcollections not supported |
| `.listCollections()` | ❌ | |
| `.onSnapshot(cb)` | 🚧 | Roadmap; use Query.onSnapshot wrapper |

## `Query`

| Method | Status | Notes |
|---|---|---|
| `.where(field, op, value)` | ✅ | All operators supported |
| `.orderBy(field, direction?)` | ✅ | |
| `.limit(n)` | ✅ | |
| `.limitToLast(n)` | ✅ | Emulated client-side |
| `.offset(n)` | ✅ | |
| `.select(...fields)` | ✅ | Projection |
| `.startAt(...)` / `.startAfter(...)` | ✅ | Values or DocumentSnapshot |
| `.endAt(...)` / `.endBefore(...)` | ✅ | Values or DocumentSnapshot |
| `.get()` | ✅ | |
| `.count().get()` | ✅ | |
| `.onSnapshot(cb)` | 🚧 | Roadmap v0.2 via Change Streams |
| `.stream()` | ❌ | Use `.get()` + iterate |

## `WriteBatch`

| Method | Status | Notes |
|---|---|---|
| `.set(ref, data, opts?)` | ✅ | |
| `.update(ref, data)` | ✅ | |
| `.create(ref, data)` | ✅ | |
| `.delete(ref)` | ✅ | |
| `.commit()` | ✅ | Maps to one bulkWrite per collection |

> ⚠️ Unlike Firestore, MongoDB bulkWrite is **not atomic** across collections
> outside of a transaction. If atomicity matters, use `runTransaction`.

## `Transaction`

| Method | Status | Notes |
|---|---|---|
| `.get(ref)` | ✅ | |
| `.get(query)` | 🚧 | Single-doc only in v0.1 |
| `.set(ref, data, opts?)` | ✅ | Deferred until commit |
| `.update(ref, data)` | ✅ | |
| `.create(ref, data)` | ✅ | |
| `.delete(ref)` | ✅ | |

## `FieldValue`

| Method | Status |
|---|---|
| `FieldValue.serverTimestamp()` | ✅ |
| `FieldValue.increment(n)` | ✅ |
| `FieldValue.arrayUnion(...)` | ✅ |
| `FieldValue.arrayRemove(...)` | ✅ |
| `FieldValue.delete()` | ✅ |

## Type wrappers

| Type | Status | Storage |
|---|---|---|
| `Timestamp` | ✅ | BSON `Date` (ms precision) |
| `GeoPoint` | ✅ | GeoJSON `{ type: 'Point', coordinates: [lng, lat] }` |
| `DocumentReference` | 🚧 | Stored as string id by default; pluggable |
| `Bytes` | ❌ | Use `Buffer` directly |

## `FieldPath`

| Method | Status |
|---|---|
| `FieldPath.documentId()` | ✅ — maps to `_id` |
| Custom multi-segment paths | ❌ — use dotted strings |

## Filters

| API | Status | Notes |
|---|---|---|
| `Filter.where(field, op, value)` | ❌ | Use `.where()` chained |
| `Filter.or(...)` | ❌ | Roadmap v0.6 |
| `Filter.and(...)` | ❌ | Same |

## Real-time listeners

| API | Status | Notes |
|---|---|---|
| `Query.onSnapshot(cb)` | 🚧 | Roadmap v0.2 via Change Streams |
| `DocumentReference.onSnapshot(cb)` | 🚧 | Same |
| `metadata.fromCache` / `hasPendingWrites` | ❌ | Not applicable (no client cache) |

## Notable behavioral differences

| Behavior | Firestore | Shim |
|---|---|---|
| Sub-second precision of Timestamp | nanoseconds | milliseconds (BSON Date limit) |
| Security rules | enforced in Firestore | enforce in your app/API layer |
| Pricing model | per read/write | per Mongo cluster (flat) |
| Document max size | 1 MB | 16 MB (Mongo) |
| Field name with `.` | allowed (must escape) | rejected by default |
| Subcollections | first-class | model as separate collections |
| Composite index requirement | auto-suggested by errors | must be created manually |
