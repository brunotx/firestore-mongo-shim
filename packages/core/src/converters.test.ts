import { describe, expect, it } from 'vitest';
import { fromMongo, toMongo } from './converters.js';
import { GeoPoint } from './geopoint.js';
import { Timestamp } from './timestamp.js';

describe('toMongo', () => {
  it('passes through primitives', () => {
    expect(toMongo('x')).toBe('x');
    expect(toMongo(42)).toBe(42);
    expect(toMongo(true)).toBe(true);
    expect(toMongo(null)).toBe(null);
  });

  it('strips undefined by default', () => {
    expect(toMongo({ a: 1, b: undefined })).toEqual({ a: 1 });
  });

  it('converts Timestamp to Date', () => {
    const ts = Timestamp.fromMillis(1_700_000_000_000);
    const result = toMongo(ts) as Date;
    expect(result).toBeInstanceOf(Date);
    expect(result.getTime()).toBe(1_700_000_000_000);
  });

  it('converts GeoPoint to GeoJSON Point', () => {
    const gp = new GeoPoint(-23.5505, -46.6333);
    expect(toMongo(gp)).toEqual({
      type: 'Point',
      coordinates: [-46.6333, -23.5505],
    });
  });

  it('recurses into objects and arrays', () => {
    const ts = Timestamp.fromMillis(1_700_000_000_000);
    const out = toMongo({ items: [{ at: ts }] });
    const items = (out as { items: { at: Date }[] }).items;
    expect(items[0]!.at).toBeInstanceOf(Date);
  });
});

describe('fromMongo', () => {
  it('converts Date back to Timestamp', () => {
    const d = new Date(1_700_000_000_000);
    const result = fromMongo(d) as Timestamp;
    expect(Timestamp.isTimestamp(result)).toBe(true);
    expect(result.toMillis()).toBe(1_700_000_000_000);
  });

  it('converts GeoJSON Point back to GeoPoint', () => {
    const point = { type: 'Point', coordinates: [-46.6333, -23.5505] };
    const result = fromMongo(point) as GeoPoint;
    expect(GeoPoint.isGeoPoint(result)).toBe(true);
    expect(result.latitude).toBe(-23.5505);
    expect(result.longitude).toBe(-46.6333);
  });

  it('does not corrupt arbitrary nested objects', () => {
    const input = { nested: { foo: 'bar', list: [1, 2, 3] } };
    expect(fromMongo(input)).toEqual(input);
  });
});
