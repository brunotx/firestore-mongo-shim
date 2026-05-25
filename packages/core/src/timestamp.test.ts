import { describe, expect, it } from 'vitest';
import { Timestamp } from './timestamp.js';

describe('Timestamp', () => {
  it('round-trips through fromDate/toDate', () => {
    const d = new Date(1_700_000_000_123);
    const ts = Timestamp.fromDate(d);
    expect(ts.toDate().getTime()).toBe(d.getTime());
  });

  it('round-trips through fromMillis/toMillis', () => {
    const ts = Timestamp.fromMillis(1_700_000_000_999);
    expect(ts.toMillis()).toBe(1_700_000_000_999);
  });

  it('isEqual compares structurally', () => {
    const a = Timestamp.fromMillis(1000);
    const b = Timestamp.fromMillis(1000);
    expect(a.isEqual(b)).toBe(true);
  });

  it('now() returns a Timestamp close to current Date.now()', () => {
    const before = Date.now();
    const ts = Timestamp.now();
    const after = Date.now();
    expect(ts.toMillis()).toBeGreaterThanOrEqual(before);
    expect(ts.toMillis()).toBeLessThanOrEqual(after);
  });

  it('isTimestamp recognises duck-typed objects', () => {
    const fake = {
      seconds: 1,
      nanoseconds: 0,
      toDate: () => new Date(1000),
    };
    expect(Timestamp.isTimestamp(fake)).toBe(true);
    expect(Timestamp.isTimestamp({ seconds: 1 })).toBe(false);
    expect(Timestamp.isTimestamp(null)).toBe(false);
  });
});
