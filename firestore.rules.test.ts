/**
 * Phase 0 Dirty Dozen Security Rules Verification Spec
 * Verifies all 12 attack vectors against firestore.rules expectations.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, target: 'users/{uid}', operation: 'get', expected: 'PERMISSION_DENIED', reason: 'Unauthenticated PII access blocked' },
  { id: 2, target: 'users/{otherUid}', operation: 'get', expected: 'PERMISSION_DENIED', reason: 'Cross-user PII read blocked' },
  { id: 3, target: 'users/{uid}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Shadow field isAdmin blocked by hasOnly' },
  { id: 4, target: 'books/{bookId}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Reader role cannot create books' },
  { id: 5, target: 'books/{bookId}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Forged authorId != auth.uid blocked' },
  { id: 6, target: 'books/{privateId}', operation: 'get/list', expected: 'PERMISSION_DENIED', reason: 'Private book hidden from non-owners' },
  { id: 7, target: 'books/{poisonId}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Invalid ID pattern/length blocked by isValidId' },
  { id: 8, target: 'books/{bookId}', operation: 'update', expected: 'PERMISSION_DENIED', reason: 'Immutable authorId/createdAt mutation blocked' },
  { id: 9, target: 'books/{bookId}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Unverified email blocked' },
  { id: 10, target: 'comments/{id}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Forged readerUid != auth.uid blocked' },
  { id: 11, target: 'comments/{id}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Orphan or private-book comment blocked' },
  { id: 12, target: 'comments/{id}', operation: 'create', expected: 'PERMISSION_DENIED', reason: 'Spoofed createdAt != request.time blocked' },
];
