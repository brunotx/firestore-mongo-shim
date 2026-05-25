import { describe, expect, it } from 'vitest';
import {
  ArrayRemoveSentinel,
  ArrayUnionSentinel,
  DeleteSentinel,
  FieldValue,
  IncrementSentinel,
  ServerTimestampSentinel,
} from './field-value.js';

describe('FieldValue', () => {
  it('detects sentinels via isFieldValue', () => {
    expect(FieldValue.isFieldValue(FieldValue.serverTimestamp())).toBe(true);
    expect(FieldValue.isFieldValue(FieldValue.increment(1))).toBe(true);
    expect(FieldValue.isFieldValue(FieldValue.arrayUnion('a'))).toBe(true);
    expect(FieldValue.isFieldValue(FieldValue.arrayRemove('a'))).toBe(true);
    expect(FieldValue.isFieldValue(FieldValue.delete())).toBe(true);
    expect(FieldValue.isFieldValue({})).toBe(false);
    expect(FieldValue.isFieldValue(null)).toBe(false);
  });

  it('produces the right sentinel subclass', () => {
    expect(FieldValue.serverTimestamp()).toBeInstanceOf(ServerTimestampSentinel);
    expect(FieldValue.increment(5)).toBeInstanceOf(IncrementSentinel);
    expect(FieldValue.arrayUnion('a')).toBeInstanceOf(ArrayUnionSentinel);
    expect(FieldValue.arrayRemove('a')).toBeInstanceOf(ArrayRemoveSentinel);
    expect(FieldValue.delete()).toBeInstanceOf(DeleteSentinel);
  });

  it('rejects non-finite increment values', () => {
    expect(() => FieldValue.increment(Number.NaN)).toThrow();
    expect(() => FieldValue.increment(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('isEqual compares structurally', () => {
    expect(FieldValue.increment(1).isEqual(FieldValue.increment(1))).toBe(true);
    expect(FieldValue.increment(1).isEqual(FieldValue.increment(2))).toBe(false);
    expect(FieldValue.arrayUnion('a', 'b').isEqual(FieldValue.arrayUnion('a', 'b'))).toBe(true);
  });
});
