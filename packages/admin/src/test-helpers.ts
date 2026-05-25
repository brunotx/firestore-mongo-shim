import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { closeShim, initializeShim } from './context.js';
import { Firestore } from './Firestore.js';

/**
 * Spin up an isolated MongoDB **replica set** for the duration of a test
 * suite. Replica set (not standalone) is required so that transactions
 * and Change Streams work, matching how the shim is meant to be used
 * in production.
 *
 * Designed for vitest's `beforeAll`/`afterAll`.
 */
export interface TestEnv {
  db: Firestore;
  uri: string;
  stop: () => Promise<void>;
}

export async function startTestEnv(): Promise<TestEnv> {
  const replset = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = replset.getUri();
  await initializeShim({ mongoUri: uri, defaultDatabase: 'test' });
  return {
    db: new Firestore(),
    uri,
    stop: async () => {
      await closeShim();
      await replset.stop();
    },
  };
}
