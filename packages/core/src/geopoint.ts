import { InvalidArgumentError } from './errors.js';

/**
 * Drop-in replacement for `firebase-admin/firestore` GeoPoint.
 *
 * Internally stored as `{ latitude, longitude }` to match Firestore exactly.
 * When written to MongoDB, the converter layer translates this into GeoJSON
 * `{ type: 'Point', coordinates: [lng, lat] }` so that `2dsphere` indexes
 * and `$near`/`$geoWithin` queries work natively.
 */
export class GeoPoint {
  readonly latitude: number;
  readonly longitude: number;

  constructor(latitude: number, longitude: number) {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new InvalidArgumentError(`Latitude must be in [-90, 90]; got ${latitude}`);
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new InvalidArgumentError(`Longitude must be in [-180, 180]; got ${longitude}`);
    }
    this.latitude = latitude;
    this.longitude = longitude;
  }

  isEqual(other: GeoPoint): boolean {
    return this.latitude === other.latitude && this.longitude === other.longitude;
  }

  toString(): string {
    return `GeoPoint(${this.latitude}, ${this.longitude})`;
  }

  static isGeoPoint(value: unknown): value is GeoPoint {
    return (
      value instanceof GeoPoint ||
      (typeof value === 'object' &&
        value !== null &&
        typeof (value as { latitude?: unknown }).latitude === 'number' &&
        typeof (value as { longitude?: unknown }).longitude === 'number')
    );
  }
}
