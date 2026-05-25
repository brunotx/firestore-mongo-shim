/**
 * Error hierarchy used across firestore-mongo-shim packages.
 *
 * We mirror Firestore's error codes where applicable so that consumer
 * `try/catch` blocks that switch on `err.code` keep working.
 */

export type ShimErrorCode =
  | 'invalid-argument'
  | 'failed-precondition'
  | 'not-found'
  | 'already-exists'
  | 'permission-denied'
  | 'unimplemented'
  | 'aborted'
  | 'internal'
  | 'unavailable';

export class ShimError extends Error {
  readonly code: ShimErrorCode;

  constructor(code: ShimErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ShimError';
    this.code = code;
  }
}

export class NotImplementedError extends ShimError {
  constructor(feature: string) {
    super(
      'unimplemented',
      `${feature} is not implemented in firestore-mongo-shim. See docs/api-coverage.md.`,
    );
    this.name = 'NotImplementedError';
  }
}

export class InvalidArgumentError extends ShimError {
  constructor(message: string) {
    super('invalid-argument', message);
    this.name = 'InvalidArgumentError';
  }
}

export class DocumentNotFoundError extends ShimError {
  constructor(path: string) {
    super('not-found', `No document to update at ${path}`);
    this.name = 'DocumentNotFoundError';
  }
}

export class DocumentAlreadyExistsError extends ShimError {
  constructor(path: string) {
    super('already-exists', `Document already exists at ${path}`);
    this.name = 'DocumentAlreadyExistsError';
  }
}
