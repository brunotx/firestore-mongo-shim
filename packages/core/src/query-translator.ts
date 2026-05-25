import { toMongo } from './converters.js';
import { InvalidArgumentError, NotImplementedError } from './errors.js';
import { toMongoField } from './path.js';
import type { OrderByClause, ParsedQuery, WhereClause } from './types.js';

/**
 * Translate a chain of Firestore `.where()` clauses into a MongoDB filter.
 *
 * Multiple clauses are ANDed. When the same field appears with multiple
 * comparison operators (e.g. `where('x', '>', 1).where('x', '<', 10)`),
 * they are merged into a single operator object (`{ x: { $gt: 1, $lt: 10 } }`)
 * to match MongoDB's expected shape.
 */
export function translateFilter(clauses: WhereClause[]): Record<string, unknown> {
  const filter: Record<string, unknown> = {};

  for (const clause of clauses) {
    const field = toMongoField(clause.field);
    const value = toMongo(clause.value);

    const expr = clauseToMongo(clause.op, value);

    const existing = filter[field];
    if (existing === undefined) {
      filter[field] = expr;
      continue;
    }

    // Merge operator objects when possible. Otherwise wrap in $and to be safe.
    if (isOperatorObject(existing) && isOperatorObject(expr)) {
      filter[field] = { ...existing, ...expr };
      continue;
    }

    filter.$and = (filter.$and as unknown[] | undefined) ?? [];
    (filter.$and as unknown[]).push({ [field]: filter[field] }, { [field]: expr });
    delete filter[field];
  }

  return filter;
}

function clauseToMongo(op: WhereClause['op'], value: unknown): unknown {
  switch (op) {
    case '==':
      return value;
    case '!=':
      return { $ne: value };
    case '<':
      return { $lt: value };
    case '<=':
      return { $lte: value };
    case '>':
      return { $gt: value };
    case '>=':
      return { $gte: value };
    case 'in':
      assertArray(value, 'in');
      return { $in: value };
    case 'not-in':
      assertArray(value, 'not-in');
      return { $nin: value };
    case 'array-contains':
      // MongoDB matches a scalar against an array natively.
      return value;
    case 'array-contains-any':
      assertArray(value, 'array-contains-any');
      return { $in: value };
    default:
      throw new NotImplementedError(`where operator "${op}"`);
  }
}

function assertArray(value: unknown, op: string): asserts value is unknown[] {
  if (!Array.isArray(value)) {
    throw new InvalidArgumentError(`Operator "${op}" requires an array value`);
  }
}

function isOperatorObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.keys(value).every((k) => k.startsWith('$'));
}

/**
 * Translate the orderBy chain into a MongoDB `sort` object.
 *
 * The order of insertion matters: MongoDB respects insertion order when
 * iterating over the sort spec, which mirrors how Firestore composes
 * multi-field ordering.
 */
export function translateSort(orderBy: OrderByClause[]): Record<string, 1 | -1> | undefined {
  if (orderBy.length === 0) return undefined;
  const sort: Record<string, 1 | -1> = {};
  for (const o of orderBy) {
    sort[toMongoField(o.field)] = o.direction === 'desc' ? -1 : 1;
  }
  return sort;
}

/**
 * Apply cursor bounds (startAt, startAfter, endAt, endBefore) to an
 * existing filter. Cursors are evaluated against the orderBy clauses;
 * the multi-field case is the classic lexicographic boundary, expressed
 * as a chain of `$or` branches.
 *
 * Example: orderBy=[(a, asc), (b, desc)], startAfter([1, 5]) becomes
 *   $or: [
 *     { a: { $gt: 1 } },
 *     { a: 1, b: { $lt: 5 } },
 *   ]
 */
export function applyCursors(
  filter: Record<string, unknown>,
  orderBy: OrderByClause[],
  bounds: Pick<ParsedQuery, 'startAt' | 'startAfter' | 'endAt' | 'endBefore'>,
): Record<string, unknown> {
  if (orderBy.length === 0) return filter;

  const conditions: Record<string, unknown>[] = [];

  if (bounds.startAfter) {
    conditions.push(buildCursorBoundary(orderBy, bounds.startAfter.values, 'after'));
  }
  if (bounds.startAt) {
    conditions.push(buildCursorBoundary(orderBy, bounds.startAt.values, 'at-start'));
  }
  if (bounds.endBefore) {
    conditions.push(buildCursorBoundary(orderBy, bounds.endBefore.values, 'before'));
  }
  if (bounds.endAt) {
    conditions.push(buildCursorBoundary(orderBy, bounds.endAt.values, 'at-end'));
  }

  if (conditions.length === 0) return filter;
  return { $and: [filter, ...conditions] };
}

type Boundary = 'after' | 'at-start' | 'before' | 'at-end';

function buildCursorBoundary(
  orderBy: OrderByClause[],
  values: unknown[],
  boundary: Boundary,
): Record<string, unknown> {
  if (values.length > orderBy.length) {
    throw new InvalidArgumentError(
      `Cursor has ${values.length} values but query has ${orderBy.length} orderBy clauses`,
    );
  }

  const strictOp = pickStrictOp(boundary);
  const inclusive = boundary === 'at-start' || boundary === 'at-end';
  const upper = boundary === 'before' || boundary === 'at-end';

  const branches: Record<string, unknown>[] = [];

  for (let i = 0; i < values.length; i++) {
    const branch: Record<string, unknown> = {};
    for (let j = 0; j < i; j++) {
      const clause = orderBy[j];
      if (!clause) continue;
      branch[toMongoField(clause.field)] = toMongo(values[j]);
    }
    const last = orderBy[i];
    if (!last) continue;
    const lastField = toMongoField(last.field);
    const isLast = i === values.length - 1;

    const op = invertedIfDesc(last.direction === 'desc', strictOp, upper);
    const cmp: Record<string, unknown> = { [op]: toMongo(values[i]) };

    if (isLast && inclusive) {
      cmp[`${op}e`] = toMongo(values[i]);
      delete cmp[op];
    }

    branch[lastField] = cmp;
    branches.push(branch);
  }

  if (branches.length === 1) return branches[0]!;
  return { $or: branches };
}

function pickStrictOp(boundary: Boundary): '$gt' | '$lt' {
  switch (boundary) {
    case 'after':
    case 'at-start':
      return '$gt';
    case 'before':
    case 'at-end':
      return '$lt';
  }
}

function invertedIfDesc(desc: boolean, op: '$gt' | '$lt', upperBound: boolean): '$gt' | '$lt' {
  // For descending sorts, the semantic "after" actually means lower values
  // in storage order, so we flip the strict operator. Upper-bound flags
  // (`before`, `at-end`) are already encoded via pickStrictOp.
  if (!desc) return op;
  if (upperBound) return op === '$lt' ? '$gt' : '$lt';
  return op === '$gt' ? '$lt' : '$gt';
}
