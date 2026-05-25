import {
  ArrayRemoveSentinel,
  ArrayUnionSentinel,
  DeleteSentinel,
  FieldValue,
  IncrementSentinel,
  ServerTimestampSentinel,
} from './field-value.js';
import { GeoPoint } from './geopoint.js';
import { Timestamp } from './timestamp.js';
import { InvalidArgumentError } from './errors.js';

/**
 * Bidirectional value converters between Firestore-shape and MongoDB-shape.
 *
 * Rules:
 * - `Timestamp` ↔ `Date` (MongoDB stores BSON Date natively; sub-ms precision is lost)
 * - `GeoPoint` ↔ GeoJSON `{ type: 'Point', coordinates: [lng, lat] }`
 *   so that `2dsphere` indexes and `$near`/`$geoWithin` work out of the box
 * - Plain objects/arrays recursed
 * - `undefined` either stripped or preserved, controlled by caller
 * - `FieldValue` sentinels are *never* converted; the update translator
 *   must consume them before values reach this layer
 *
 * Bring-your-own converters can override defaults at any leaf type.
 */

export interface ConverterOptions {
  /**
   * If true, `undefined` values are removed (mirrors Firestore behavior).
   * If false, they pass through (MongoDB will store as `null`).
   */
  stripUndefined: boolean;
  /**
   * Custom converter for `DocumentReference`-shaped objects, called on write.
   * Default: assume the value is already a string id and pass through.
   */
  serializeRef?: (ref: unknown) => unknown;
}

const DEFAULTS: ConverterOptions = {
  stripUndefined: true,
};

export function toMongo(value: unknown, opts: ConverterOptions = DEFAULTS): unknown {
  if (value === undefined) {
    return opts.stripUndefined ? undefined : null;
  }
  if (value === null) return null;

  if (FieldValue.isFieldValue(value)) {
    throw new Error(
      'Internal: FieldValue sentinels must be consumed by the update translator before reaching toMongo()',
    );
  }

  if (Timestamp.isTimestamp(value)) {
    return value.toDate();
  }

  if (GeoPoint.isGeoPoint(value)) {
    return {
      type: 'Point',
      coordinates: [value.longitude, value.latitude],
    };
  }

  if (value instanceof Date) return value;
  if (Buffer.isBuffer(value)) return value;

  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      const converted = toMongo(item, opts);
      if (converted !== undefined) out.push(converted);
    }
    return out;
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const converted = toMongo(v, opts);
      if (converted === undefined && opts.stripUndefined) continue;
      out[k] = converted;
    }
    return out;
  }

  return value;
}

export function fromMongo(value: unknown): unknown {
  if (value === null || value === undefined) return value;

  if (value instanceof Date) {
    return Timestamp.fromDate(value);
  }

  if (Buffer.isBuffer(value)) return value;

  if (Array.isArray(value)) {
    return value.map(fromMongo);
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (isGeoJsonPoint(obj)) {
      const [lng, lat] = obj.coordinates as [number, number];
      return new GeoPoint(lat, lng);
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = fromMongo(v);
    }
    return out;
  }

  return value;
}

function isGeoJsonPoint(obj: Record<string, unknown>): obj is { type: 'Point'; coordinates: number[] } {
  return (
    obj.type === 'Point' &&
    Array.isArray(obj.coordinates) &&
    obj.coordinates.length === 2 &&
    typeof obj.coordinates[0] === 'number' &&
    typeof obj.coordinates[1] === 'number'
  );
}

/**
 * Recursively resolve sentinels for a non-merge `set()` payload.
 *
 * Firestore's `set()` (without merge) supports `serverTimestamp()`
 * by substituting the server's time, but rejects mutators like
 * `increment`, `arrayUnion`, and `arrayRemove` because they need an
 * existing value to apply to. `delete()` is also nonsensical here.
 *
 * We surface the same error model so consumer code behaves the same.
 */
export function resolveSentinelsForSet<T>(value: T): T {
  if (FieldValue.isFieldValue(value)) {
    if (value instanceof ServerTimestampSentinel) {
      return new Date() as unknown as T;
    }
    if (
      value instanceof IncrementSentinel ||
      value instanceof ArrayUnionSentinel ||
      value instanceof ArrayRemoveSentinel ||
      value instanceof DeleteSentinel
    ) {
      throw new InvalidArgumentError(
        `${value.constructor.name.replace('Sentinel', '')} can only be used with set({merge:true}) or update()`,
      );
    }
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveSentinelsForSet(item)) as unknown as T;
  }

  if (
    value !== null &&
    typeof value === 'object' &&
    !(value instanceof Date) &&
    !Buffer.isBuffer(value) &&
    !Timestamp.isTimestamp(value) &&
    !GeoPoint.isGeoPoint(value)
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveSentinelsForSet(v);
    }
    return out as unknown as T;
  }

  return value;
}
