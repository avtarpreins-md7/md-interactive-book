# Security Specification (Phase 0)

## Data Invariants
1. **PII Isolation**: `/users/{userId}` stores email and account metadata; only the profile owner (`request.auth.uid == userId`) or admin can read or write it.
2. **Author Showcase & Ownership**: `/authors/{authorId}` stores non-PII author profile fields (`uid`, `name`, `photoUrl`, `bio`, `hasPreviousBooks`) and restricts creates/updates/deletes strictly to `request.auth.uid == authorId`.
3. **Author Role Integrity**: Only authenticated users with `/authors/{uid}` or `role == 'author'` in `/users/{uid}` can create books or chapters, and `authorId` must equal `request.auth.uid`.
4. **Privacy Enforcement**: Books marked `visibility == 'private'` and their chapters/comments can only be read or listed by their `authorId` (or admin), enforced directly in Firestore rules.
5. **Comment Integrity**: Every comment must reference an existing readable book, copy its `authorId` and `bookTitle`, set `readerUid == request.auth.uid`, and use `request.time` for `createdAt`.
6. **Strict Schema & Boundaries**: All document IDs, strings, arrays, numbers, and timestamps are strictly bounded and checked for unknown keys.

## Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/{userId}`.
2. Authenticated user reading another user's `/users/{otherUid}` document.
3. User attempting to inject a shadow field (`isAdmin: true`) into `/users/{uid}`.
4. Reader (`role: 'reader'`) attempting to create a `/books/{bookId}` document.
5. Author creating a book with forged `authorId != request.auth.uid`.
6. Unauthenticated or non-owner user reading or listing a `private` book or its chapters.
7. Attacker injecting a >128 char invalid `bookId` or `chapterId`.
8. Author modifying immutable `authorId` or `createdAt` during book update.
9. User updating a book with unverified email (`email_verified == false`).
10. Reader posting a comment with `readerUid != request.auth.uid`.
11. Reader posting a comment referencing a non-existent `bookId` or private book owned by someone else.
12. Client spoofing `createdAt` with a backdated timestamp instead of `request.time`.
