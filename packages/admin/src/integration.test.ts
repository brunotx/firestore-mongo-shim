import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from '@firestore-mongo-shim/core';
import type { Firestore } from './Firestore.js';
import { startTestEnv, type TestEnv } from './test-helpers.js';

/**
 * End-to-end checks against a real MongoDB replica set.
 *
 * These exercise the full chain: shim API → translator → MongoDB driver
 * → real collection. They are the most valuable tests because they
 * catch any drift between the in-memory translators and what MongoDB
 * actually accepts.
 */
describe('admin integration', () => {
  let env: TestEnv;
  let db: Firestore;

  beforeAll(async () => {
    env = await startTestEnv();
    db = env.db;
  }, 300_000);

  afterAll(async () => {
    await env.stop();
  });

  describe('CRUD', () => {
    it('set + get round-trips a document', async () => {
      const ref = db.collection('user').doc('alice');
      await ref.set({ name: 'Alice', age: 30 });
      const snap = await ref.get();
      expect(snap.exists).toBe(true);
      expect(snap.data()).toMatchObject({ name: 'Alice', age: 30 });
      expect(snap.id).toBe('alice');
    });

    it('get on a missing document returns exists=false and data()=undefined', async () => {
      const snap = await db.collection('user').doc('nobody').get();
      expect(snap.exists).toBe(false);
      expect(snap.data()).toBeUndefined();
    });

    it('add() generates an id and creates the document', async () => {
      const ref = await db.collection('event').add({ type: 'login' });
      expect(ref.id).toMatch(/^[A-Za-z0-9]{20}$/);
      const snap = await ref.get();
      expect(snap.data()).toMatchObject({ type: 'login' });
    });

    it('update() throws if the document does not exist', async () => {
      await expect(db.collection('user').doc('ghost').update({ name: 'x' })).rejects.toThrow(
        /No document to update/,
      );
    });

    it('create() fails if the document already exists', async () => {
      const ref = db.collection('user').doc('dup');
      await ref.create({ name: 'first' });
      await expect(ref.create({ name: 'second' })).rejects.toThrow(/already exists/);
    });

    it('set with merge preserves existing fields', async () => {
      const ref = db.collection('user').doc('bob');
      await ref.set({ name: 'Bob', age: 40 });
      await ref.set({ age: 41 }, { merge: true });
      const snap = await ref.get();
      expect(snap.data()).toMatchObject({ name: 'Bob', age: 41 });
    });

    it('delete() removes the document', async () => {
      const ref = db.collection('user').doc('temp');
      await ref.set({ x: 1 });
      await ref.delete();
      expect((await ref.get()).exists).toBe(false);
    });
  });

  describe('queries', () => {
    beforeAll(async () => {
      const batch = db.batch();
      for (let i = 0; i < 10; i++) {
        batch.set(db.collection('doc').doc(`d${i}`), {
          owner: i % 2 === 0 ? 'alice' : 'bob',
          score: i,
          tags: i % 3 === 0 ? ['vip', 'pro'] : ['basic'],
        });
      }
      await batch.commit();
    });

    it('where == filters by equality', async () => {
      const snap = await db.collection('doc').where('owner', '==', 'alice').get();
      expect(snap.size).toBe(5);
    });

    it('combines multiple where clauses (AND)', async () => {
      const snap = await db
        .collection('doc')
        .where('owner', '==', 'alice')
        .where('score', '>=', 4)
        .get();
      expect(snap.size).toBe(3); // alice's docs with score >= 4 are 4, 6, 8
    });

    it('orderBy + limit returns the right slice', async () => {
      const snap = await db.collection('doc').orderBy('score', 'desc').limit(3).get();
      expect(snap.docs.map((d) => d.id)).toEqual(['d9', 'd8', 'd7']);
    });

    it('array-contains matches array fields', async () => {
      const snap = await db.collection('doc').where('tags', 'array-contains', 'vip').get();
      expect(snap.size).toBeGreaterThan(0);
      for (const d of snap.docs) {
        expect(d.data().tags).toContain('vip');
      }
    });

    it('count() returns the right number', async () => {
      const result = await db.collection('doc').where('owner', '==', 'bob').count().get();
      expect(result.data().count).toBe(5);
    });

    it('startAfter implements pagination', async () => {
      const first = await db.collection('doc').orderBy('score').limit(3).get();
      const last = first.docs[first.docs.length - 1]!;
      const next = await db.collection('doc').orderBy('score').startAfter(last).limit(3).get();
      expect(next.docs.map((d) => d.data().score)).toEqual([3, 4, 5]);
    });
  });

  describe('FieldValue sentinels', () => {
    it('increment increases a numeric field', async () => {
      const ref = db.collection('counter').doc('c1');
      await ref.set({ hits: 10 });
      await ref.update({ hits: FieldValue.increment(5) });
      const snap = await ref.get();
      expect(snap.data()).toMatchObject({ hits: 15 });
    });

    it('arrayUnion adds new elements without duplicates', async () => {
      const ref = db.collection('tagged').doc('t1');
      await ref.set({ tags: ['a', 'b'] });
      await ref.update({ tags: FieldValue.arrayUnion('b', 'c') });
      const snap = await ref.get();
      expect(snap.data()!.tags).toEqual(expect.arrayContaining(['a', 'b', 'c']));
      expect((snap.data()!.tags as string[]).length).toBe(3);
    });

    it('arrayRemove removes specified elements', async () => {
      const ref = db.collection('tagged').doc('t2');
      await ref.set({ tags: ['a', 'b', 'c'] });
      await ref.update({ tags: FieldValue.arrayRemove('b') });
      const snap = await ref.get();
      expect(snap.data()!.tags).toEqual(['a', 'c']);
    });

    it('delete() removes the field from the document', async () => {
      const ref = db.collection('tagged').doc('t3');
      await ref.set({ keep: 1, drop: 2 });
      await ref.update({ drop: FieldValue.delete() });
      const snap = await ref.get();
      expect(snap.data()).toEqual({ keep: 1 });
    });

    it('serverTimestamp writes a current Date', async () => {
      const ref = db.collection('event').doc('e1');
      const before = Date.now();
      await ref.set({ at: FieldValue.serverTimestamp() });
      const after = Date.now();
      const at = (await ref.get()).get('at') as { toMillis(): number };
      expect(at.toMillis()).toBeGreaterThanOrEqual(before);
      expect(at.toMillis()).toBeLessThanOrEqual(after + 1000);
    });
  });

  describe('transactions', () => {
    it('runTransaction commits all writes atomically', async () => {
      const a = db.collection('wallet').doc('a');
      const b = db.collection('wallet').doc('b');
      await a.set({ balance: 100 });
      await b.set({ balance: 0 });

      await db.runTransaction(async (tx) => {
        const snapA = await tx.get(a);
        tx.update(a, { balance: snapA.data()!.balance - 30 });
        tx.update(b, { balance: 30 });
      });

      expect((await a.get()).data()!.balance).toBe(70);
      expect((await b.get()).data()!.balance).toBe(30);
    });
  });

  describe('batches', () => {
    it('batch.commit applies all writes', async () => {
      const batch = db.batch();
      batch.set(db.collection('bulk').doc('1'), { v: 1 });
      batch.set(db.collection('bulk').doc('2'), { v: 2 });
      batch.update(db.collection('bulk').doc('1'), { v: FieldValue.increment(10) });
      batch.delete(db.collection('bulk').doc('2'));
      await batch.commit();

      expect((await db.collection('bulk').doc('1').get()).data()).toEqual({ v: 11 });
      expect((await db.collection('bulk').doc('2').get()).exists).toBe(false);
    });
  });
});
