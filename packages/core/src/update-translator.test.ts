import { describe, expect, it } from 'vitest';
import { FieldValue } from './field-value.js';
import { Timestamp } from './timestamp.js';
import { translateUpdate } from './update-translator.js';

describe('translateUpdate', () => {
  it('puts plain fields in $set', () => {
    expect(translateUpdate({ name: 'alice', age: 30 })).toEqual({
      $set: { name: 'alice', age: 30 },
    });
  });

  it('converts Timestamp to Date in $set', () => {
    const ts = Timestamp.fromMillis(1_700_000_000_000);
    const update = translateUpdate({ updated_at: ts });
    expect(update.$set?.updated_at).toBeInstanceOf(Date);
    expect((update.$set?.updated_at as Date).getTime()).toBe(1_700_000_000_000);
  });

  it('maps FieldValue.serverTimestamp() to a Date in $set', () => {
    const update = translateUpdate({ updated_at: FieldValue.serverTimestamp() });
    expect(update.$set?.updated_at).toBeInstanceOf(Date);
  });

  it('maps FieldValue.increment(n) to $inc', () => {
    expect(translateUpdate({ count: FieldValue.increment(5) })).toEqual({
      $inc: { count: 5 },
    });
  });

  it('maps FieldValue.arrayUnion(...) to $addToSet with $each', () => {
    expect(translateUpdate({ tags: FieldValue.arrayUnion('a', 'b') })).toEqual({
      $addToSet: { tags: { $each: ['a', 'b'] } },
    });
  });

  it('maps FieldValue.arrayRemove(...) to $pull with $in', () => {
    expect(translateUpdate({ tags: FieldValue.arrayRemove('a', 'b') })).toEqual({
      $pull: { tags: { $in: ['a', 'b'] } },
    });
  });

  it('maps FieldValue.delete() to $unset', () => {
    expect(translateUpdate({ obsolete: FieldValue.delete() })).toEqual({
      $unset: { obsolete: '' },
    });
  });

  it('combines multiple sentinels and plain values in one update', () => {
    const update = translateUpdate({
      name: 'alice',
      hits: FieldValue.increment(1),
      tags: FieldValue.arrayUnion('vip'),
      obsolete: FieldValue.delete(),
    });
    expect(update.$set).toEqual({ name: 'alice' });
    expect(update.$inc).toEqual({ hits: 1 });
    expect(update.$addToSet).toEqual({ tags: { $each: ['vip'] } });
    expect(update.$unset).toEqual({ obsolete: '' });
  });

  it('preserves dotted field paths for nested partial updates', () => {
    expect(translateUpdate({ 'profile.name': 'alice' })).toEqual({
      $set: { 'profile.name': 'alice' },
    });
  });

  it('rejects field names starting with $', () => {
    expect(() => translateUpdate({ $danger: 1 })).toThrow();
  });
});
