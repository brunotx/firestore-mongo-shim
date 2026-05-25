import { describe, expect, it } from 'vitest';
import { applyCursors, translateFilter, translateSort } from './query-translator.js';
import type { OrderByClause, WhereClause } from './types.js';

describe('translateFilter', () => {
  it('translates equality to a bare value', () => {
    const clauses: WhereClause[] = [{ field: 'name', op: '==', value: 'alice' }];
    expect(translateFilter(clauses)).toEqual({ name: 'alice' });
  });

  it('translates each comparison operator', () => {
    expect(translateFilter([{ field: 'age', op: '!=', value: 30 }])).toEqual({
      age: { $ne: 30 },
    });
    expect(translateFilter([{ field: 'age', op: '<', value: 30 }])).toEqual({
      age: { $lt: 30 },
    });
    expect(translateFilter([{ field: 'age', op: '<=', value: 30 }])).toEqual({
      age: { $lte: 30 },
    });
    expect(translateFilter([{ field: 'age', op: '>', value: 30 }])).toEqual({
      age: { $gt: 30 },
    });
    expect(translateFilter([{ field: 'age', op: '>=', value: 30 }])).toEqual({
      age: { $gte: 30 },
    });
  });

  it('translates in and not-in', () => {
    expect(translateFilter([{ field: 'role', op: 'in', value: ['admin', 'user'] }])).toEqual({
      role: { $in: ['admin', 'user'] },
    });
    expect(translateFilter([{ field: 'role', op: 'not-in', value: ['admin'] }])).toEqual({
      role: { $nin: ['admin'] },
    });
  });

  it('translates array-contains as a scalar match against an array field', () => {
    expect(translateFilter([{ field: 'tags', op: 'array-contains', value: 'go' }])).toEqual({
      tags: 'go',
    });
  });

  it('translates array-contains-any as $in', () => {
    expect(
      translateFilter([{ field: 'tags', op: 'array-contains-any', value: ['go', 'rust'] }]),
    ).toEqual({ tags: { $in: ['go', 'rust'] } });
  });

  it('merges multiple operators on the same field', () => {
    const clauses: WhereClause[] = [
      { field: 'age', op: '>', value: 18 },
      { field: 'age', op: '<', value: 65 },
    ];
    expect(translateFilter(clauses)).toEqual({ age: { $gt: 18, $lt: 65 } });
  });

  it('translates documentId() to _id', () => {
    expect(translateFilter([{ field: '__name__', op: '==', value: 'abc' }])).toEqual({
      _id: 'abc',
    });
  });

  it('rejects in/not-in with non-array values', () => {
    expect(() => translateFilter([{ field: 'x', op: 'in', value: 'oops' as never }])).toThrow();
  });
});

describe('translateSort', () => {
  it('returns undefined for empty orderBy', () => {
    expect(translateSort([])).toBeUndefined();
  });

  it('maps asc/desc to 1/-1', () => {
    const orderBy: OrderByClause[] = [
      { field: 'created_at', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ];
    expect(translateSort(orderBy)).toEqual({ created_at: -1, name: 1 });
  });

  it('translates documentId() to _id in sort', () => {
    expect(translateSort([{ field: '__name__', direction: 'asc' }])).toEqual({ _id: 1 });
  });
});

describe('applyCursors', () => {
  it('returns the filter unchanged when no cursors are present', () => {
    const filter = { x: 1 };
    expect(applyCursors(filter, [{ field: 'a', direction: 'asc' }], {})).toEqual(filter);
  });

  it('produces a strict-after filter for startAfter with one orderBy', () => {
    const out = applyCursors({}, [{ field: 'created_at', direction: 'asc' }], {
      startAfter: { values: [100] },
    });
    expect(out).toEqual({ $and: [{}, { created_at: { $gt: 100 } }] });
  });

  it('flips the comparison for descending orderBy', () => {
    const out = applyCursors({}, [{ field: 'created_at', direction: 'desc' }], {
      startAfter: { values: [100] },
    });
    expect(out).toEqual({ $and: [{}, { created_at: { $lt: 100 } }] });
  });

  it('produces a multi-field lexicographic cursor for startAfter', () => {
    const out = applyCursors(
      {},
      [
        { field: 'a', direction: 'asc' },
        { field: 'b', direction: 'desc' },
      ],
      { startAfter: { values: [1, 5] } },
    );
    // Either { a > 1 } OR { a == 1 AND b < 5 } (b descending → after means lower)
    expect(out).toEqual({
      $and: [
        {},
        {
          $or: [{ a: { $gt: 1 } }, { a: 1, b: { $lt: 5 } }],
        },
      ],
    });
  });
});
