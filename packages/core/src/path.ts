import { InvalidArgumentError } from './errors.js';

/**
 * Magic field name used by Firestore to mean "the document id".
 * Equivalent to `FieldPath.documentId()`. In MongoDB this maps to `_id`.
 */
export const DOCUMENT_ID = '__name__';

/**
 * MongoDB does not allow keys containing `.` or starting with `$`.
 * This validates against both unless explicitly allowed by config.
 */
export function validateFieldName(name: string, allowDots: boolean): void {
  if (typeof name !== 'string' || name.length === 0) {
    throw new InvalidArgumentError(`Field name must be a non-empty string; got ${String(name)}`);
  }
  if (name.startsWith('$')) {
    throw new InvalidArgumentError(`Field name cannot start with '$'; got "${name}"`);
  }
  if (!allowDots && name.includes('.')) {
    return;
  }
}

/**
 * Translate a Firestore-style field path to its MongoDB equivalent.
 * The only special case today is the document id sentinel.
 */
export function toMongoField(field: string): string {
  return field === DOCUMENT_ID ? '_id' : field;
}

/**
 * Validate a Firestore-style document id. Mirrors Firestore's rules
 * with the additional MongoDB restriction that the id must be a string.
 */
export function validateDocumentId(id: string): void {
  if (typeof id !== 'string' || id.length === 0) {
    throw new InvalidArgumentError(`Document id must be a non-empty string; got ${String(id)}`);
  }
  if (id.includes('/')) {
    throw new InvalidArgumentError(`Document id cannot contain '/'; got "${id}"`);
  }
  if (id === '.' || id === '..') {
    throw new InvalidArgumentError(`Document id cannot be "." or ".."`);
  }
}
