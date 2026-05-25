/**
 * Drop-in replacement for `firebase-admin/firestore` Timestamp.
 *
 * Stored internally as a `Date`. Public surface mimics Firestore exactly:
 * - `Timestamp.now()`, `Timestamp.fromDate(d)`, `Timestamp.fromMillis(ms)`
 * - instance methods `toDate()`, `toMillis()`, `isEqual(other)`
 * - properties `seconds`, `nanoseconds`
 *
 * We do not preserve sub-millisecond precision because MongoDB does not.
 * `nanoseconds` is always a multiple of 1_000_000 (1 millisecond).
 */
export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  private constructor(seconds: number, nanoseconds: number) {
    if (!Number.isFinite(seconds) || !Number.isFinite(nanoseconds)) {
      throw new Error('Timestamp seconds/nanoseconds must be finite numbers');
    }
    if (nanoseconds < 0 || nanoseconds >= 1_000_000_000) {
      throw new Error('Timestamp nanoseconds must be in [0, 1e9)');
    }
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now(): Timestamp {
    return Timestamp.fromMillis(Date.now());
  }

  static fromDate(date: Date): Timestamp {
    return Timestamp.fromMillis(date.getTime());
  }

  static fromMillis(ms: number): Timestamp {
    const seconds = Math.floor(ms / 1000);
    const nanoseconds = (ms - seconds * 1000) * 1_000_000;
    return new Timestamp(seconds, nanoseconds);
  }

  toDate(): Date {
    return new Date(this.toMillis());
  }

  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000);
  }

  isEqual(other: Timestamp): boolean {
    return this.seconds === other.seconds && this.nanoseconds === other.nanoseconds;
  }

  /** ISO string of the underlying date, useful for logging. */
  toString(): string {
    return `Timestamp(${this.toDate().toISOString()})`;
  }

  /**
   * Type guard for objects that look like a Timestamp without requiring
   * the class identity (helpful across package boundaries).
   */
  static isTimestamp(value: unknown): value is Timestamp {
    return (
      value instanceof Timestamp ||
      (typeof value === 'object' &&
        value !== null &&
        typeof (value as { seconds?: unknown }).seconds === 'number' &&
        typeof (value as { nanoseconds?: unknown }).nanoseconds === 'number' &&
        typeof (value as { toDate?: unknown }).toDate === 'function')
    );
  }
}
