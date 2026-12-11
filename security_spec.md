# Security Specification — INFINITE REELS

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections is strictly owned by `request.auth.uid == userId` and requires `request.auth.token.email_verified == true` for writes.
2. Document IDs (`userId`, `channelId`, `videoId`, `commentId`, `prefId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. Immutable ownership & creation timestamps: `uid` / `userId` and `createdAt` / `addedAt` cannot be modified on update; `createdAt`, `addedAt`, `updatedAt`, and `lastWatchedAt` must equal `request.time` on write.
4. No arbitrary extra ("shadow") keys are permitted on create or update (`keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`).
5. Numeric bounds are enforced on `maxStorageMb` (`500..102400`), `maxSimultaneousDownloads` (`1..6`), `selectedQuantity` (`>= 0`), and `watchProgressSec` (`>= 0`).
6. Quality and source enums are strictly restricted to allowlisted values (`144p`, `240p`, `360p`, `480p`, `original`; `studio`, `peertube`, `archive`, `rss`, `direct`).

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/u1/channels/ch1` -> `PERMISSION_DENIED`
2. Cross-user read/write (`auth.uid == 'u2'` reading `/users/u1/channels/ch1`) -> `PERMISSION_DENIED`
3. Unverified email write (`email_verified: false`) -> `PERMISSION_DENIED`
4. Identity spoofing (`userId: 'victim'` in body under `/users/attacker/channels/ch1`) -> `PERMISSION_DENIED`
5. Shadow field injection (`isAdmin: true` or `extraField: 1`) on channel create -> `PERMISSION_DENIED`
6. Path ID poisoning (1,500-char `channelId` or invalid symbols `$bad`) -> `PERMISSION_DENIED`
7. Client-forged timestamp (`addedAt: Timestamp(2020-01-01)` != `request.time`) -> `PERMISSION_DENIED`
8. Immutable field mutation (changing `addedAt` or `channelId` on update) -> `PERMISSION_DENIED`
9. Invalid enum value (`selectedQuality: '8k-pirated'`) -> `PERMISSION_DENIED`
10. Out-of-bounds integer (`maxSimultaneousDownloads: 999`) -> `PERMISSION_DENIED`
11. Oversized string DoW payload (`description` > 500 chars) -> `PERMISSION_DENIED`
12. Cross-user list query on `/users/u1/channels` when authenticated as `u2` -> `PERMISSION_DENIED`
