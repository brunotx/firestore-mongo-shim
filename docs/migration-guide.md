# Migration Guide: Firestore → MongoDB with `firestore-mongo-shim`

A practical playbook for cutting over a production service from Firestore
to MongoDB with minimal downtime, based on a real migration of 22
collections across 20 services.

## TL;DR

1. Provision a MongoDB replica set with PITR backups.
2. Run an audit to size the work.
3. Backfill data (binary export for large collections, SDK for small ones).
4. Create every index **before** the backfill finishes.
5. Swap the import (`firebase-admin/firestore` → `firestore-mongo-shim`).
6. Roll out behind a feature flag with dual-write for 24h.
7. Validate counts and hashes.
8. Flip writes to Mongo-only.

## 1. Audit your Firestore usage

Before anything else, find every Firestore call in your codebase. This
tells you how much surface the shim needs to cover.

```bash
# What methods does your code touch?
rg "collectionGroup|FieldPath|FieldValue\.|Filter\.(or|and)" --type ts --type js

# Real-time listeners
rg "onSnapshot|valueChanges|snapshotChanges" --type ts --type js

# Transactions
rg "runTransaction" --type ts --type js

# Every (where + orderBy) combo - needed to build the index plan
rg "\.where\(['\"]([^'\"]+)['\"]" -o --no-filename --type ts --type js | sort | uniq -c
rg "\.orderBy\(['\"]([^'\"]+)['\"]" -o --no-filename --type ts --type js | sort | uniq -c

# Cloud Functions with Firestore triggers — these stop firing after cutover
rg "functions\.firestore" --type ts --type js
```

If any of `collectionGroup`, `Filter.or`, or `Filter.and` show up, plan
for refactors before cutover (or wait for a future shim release).

## 2. Design the MongoDB schema

The shim works best with a **1:1 collection mapping** and the **Firestore
document id preserved as `_id`**. This keeps all foreign-key references
that point at document ids valid without rewrites.

- Map each Firestore collection to a MongoDB collection of the same name.
- Use the `databaseFor` config to route collections to logical databases:

```typescript
initializeShim({
  mongoUri,
  databaseFor: (collection) => {
    if (['user', 'app'].includes(collection)) return 'core';
    if (collection === 'document') return 'documents';
    return 'default';
  },
});
```

## 3. Create indexes — before the backfill

This is the most common cause of post-cutover incidents.

For every `(where + orderBy)` combination, create a compound index:

```javascript
// e.g. .collection('document').where('owner_id', '==', ...).orderBy('updated_at', 'desc')
db.document.createIndex({ owner_id: 1, updated_at: -1 });
```

For TTL-style ephemeral collections (`recovery_password`, etc.):

```javascript
db.recovery_password.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
```

For arrays queried with `array-contains`:

```javascript
db.document.createIndex({ tags: 1 }); // multikey
```

For GeoPoint queries:

```javascript
db.places.createIndex({ location: '2dsphere' });
```

## 4. Backfill the data

### Binary export — recommended for collections > 100k docs

```bash
# 4.1 Server-side export (no read costs)
gcloud firestore export gs://my-migration/$(date +%Y%m%d) \
  --collection-ids=document,user,event_log \
  --project=my-firebase-project

# 4.2 Load into BigQuery
bq load --source_format=DATASTORE_BACKUP \
  migration.document_raw \
  gs://my-migration/<ts>/all_namespaces/kind_document/all_namespaces_kind_document.export_metadata

# 4.3 Normalize with SQL (Timestamps → Date, refs → string, etc.)
bq query --use_legacy_sql=false '
  CREATE OR REPLACE TABLE migration.document_clean AS
  SELECT
    __key__.name AS _id,
    title,
    owner_id,
    TIMESTAMP_MILLIS(CAST(created_at AS INT64)) AS created_at
  FROM migration.document_raw
'

# 4.4 Export to JSONL
bq extract --destination_format=NEWLINE_DELIMITED_JSON \
  migration.document_clean \
  gs://my-migration/jsonl/document/*.json

# 4.5 Import into Mongo
gsutil cat gs://my-migration/jsonl/document/*.json | \
  mongoimport --uri "$MONGODB_URI" --db documents --collection document \
    --type json --mode upsert --upsertFields _id
```

### SDK backfill — for collections under 100k docs

Iterate via the Firestore SDK, transform, and write to Mongo with
`bulkWrite` and `{ upsert: true }`. The shim's own translators
(`@firestore-mongo-shim/core`) can normalize values for you.

## 5. Validate the backfill

Count match alone is not enough — data drift hides in field-level details.

```javascript
// Sample 10% of docs and compare hashes
const sample = await db.collection('document').aggregate([
  { $sample: { size: 10000 } },
  { $project: { _id: 1, hash: { $function: { /* MD5 of stringified doc */ } } } },
]).toArray();
```

If divergence > 0.1%, do not cut over.

## 6. Swap the import

Across every service, replace:

```diff
- import { getFirestore } from 'firebase-admin/firestore';
+ import { getFirestore, initializeShim } from 'firestore-mongo-shim';
```

Add the initialization at app bootstrap:

```typescript
await initializeShim({ mongoUri: process.env.MONGODB_URI! });
```

The rest of the code keeps working.

## 7. Roll out with dual-write

Use a feature flag to switch reads/writes between Firestore and Mongo
per service:

```typescript
const useShim = process.env.USE_SHIM === 'true';
const db = useShim ? getMongoFirestore() : getFirebaseFirestore();
```

Deploy in canary order: 10% → 50% → 100%. Watch:

- `Firestore reads/writes per second` (should fall)
- `Mongo reads/writes per second` (should rise)
- p99 latency
- error rate (especially `ShimError` instances)

Hold for at least 24h with no incidents before going Mongo-only.

## 8. Cut over

Flip the flag fully and stop writing to Firestore. Keep Firestore in
**read-only** mode for at least 30 days as a rollback safety net.

```javascript
// firestore.rules
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read: if false;
      allow write: if false;
    }
  }
}
```

## Rollback

The shim runs alongside `firebase-admin/firestore` cleanly. If you keep
both packages installed and your feature flag is in place, rollback is
**a runtime config change** — no redeploy needed.

## After cutover

- Drop the dual-write code paths.
- Delete `firebase-admin` dependencies where Firestore was the only user.
- File a backlog item to refactor toward native MongoDB idioms
  (aggregation pipeline, `$lookup`, etc.) — but feel free to take months.
  The shim is stable enough to live in production indefinitely.
