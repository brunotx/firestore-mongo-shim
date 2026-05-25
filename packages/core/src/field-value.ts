/**
 * Drop-in replacement for `firebase-admin/firestore` FieldValue.
 *
 * FieldValues are *sentinels* — opaque marker objects placed inside the
 * document data passed to set/update. The update translator detects them
 * and turns them into the corresponding MongoDB update operator
 * (`$inc`, `$addToSet`, `$pull`, `$unset`, or a literal `Date`).
 *
 * Using a private brand on each subclass keeps `instanceof` checks reliable
 * across module duplications and prevents user objects from being mistaken
 * for sentinels.
 */

const BRAND = Symbol.for('firestore-mongo-shim.FieldValue');

export abstract class FieldValue {
  readonly [BRAND] = true;

  abstract isEqual(other: FieldValue): boolean;

  static isFieldValue(value: unknown): value is FieldValue {
    return (
      typeof value === 'object' &&
      value !== null &&
      (value as Record<symbol, unknown>)[BRAND] === true
    );
  }

  static serverTimestamp(): FieldValue {
    return new ServerTimestampSentinel();
  }

  static increment(n: number): FieldValue {
    if (!Number.isFinite(n)) {
      throw new TypeError(`FieldValue.increment requires a finite number; got ${n}`);
    }
    return new IncrementSentinel(n);
  }

  static arrayUnion(...elements: unknown[]): FieldValue {
    return new ArrayUnionSentinel(elements);
  }

  static arrayRemove(...elements: unknown[]): FieldValue {
    return new ArrayRemoveSentinel(elements);
  }

  static delete(): FieldValue {
    return new DeleteSentinel();
  }
}

export class ServerTimestampSentinel extends FieldValue {
  readonly type = 'serverTimestamp' as const;
  isEqual(other: FieldValue): boolean {
    return other instanceof ServerTimestampSentinel;
  }
}

export class IncrementSentinel extends FieldValue {
  readonly type = 'increment' as const;
  constructor(readonly amount: number) {
    super();
  }
  isEqual(other: FieldValue): boolean {
    return other instanceof IncrementSentinel && other.amount === this.amount;
  }
}

export class ArrayUnionSentinel extends FieldValue {
  readonly type = 'arrayUnion' as const;
  constructor(readonly elements: unknown[]) {
    super();
  }
  isEqual(other: FieldValue): boolean {
    return (
      other instanceof ArrayUnionSentinel &&
      other.elements.length === this.elements.length &&
      other.elements.every((e, i) => e === this.elements[i])
    );
  }
}

export class ArrayRemoveSentinel extends FieldValue {
  readonly type = 'arrayRemove' as const;
  constructor(readonly elements: unknown[]) {
    super();
  }
  isEqual(other: FieldValue): boolean {
    return (
      other instanceof ArrayRemoveSentinel &&
      other.elements.length === this.elements.length &&
      other.elements.every((e, i) => e === this.elements[i])
    );
  }
}

export class DeleteSentinel extends FieldValue {
  readonly type = 'delete' as const;
  isEqual(other: FieldValue): boolean {
    return other instanceof DeleteSentinel;
  }
}
