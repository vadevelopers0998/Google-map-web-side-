# Security Specification & TDD Invariants — Lead Hunter AI

## 1. Data Invariants
1. **Strict Single-Owner Isolation**: Every document across `settings`, `businesses`, `contacts`, `analyses`, `emailDrafts`, `emailApprovals`, `emailLogs`, `suppressionList`, `interestedClients`, and `activities` resides under `/users/{userId}/...` and MUST satisfy `ownerId == request.auth.uid && request.auth.uid == userId && request.auth.token.email_verified == true`.
2. **Temporal Integrity**: All `createdAt` fields MUST equal `request.time` on creation and remain immutable on updates. All `updatedAt` fields MUST equal `request.time` on creation and update.
3. **Strict Key & Size Enforcement**: Every entity write validates required keys (`hasAll`), prohibits shadow/ghost keys (`hasOnly`), validates types (`is string`, `is number`, `is list`), and enforces explicit max `.size()` bounds on every string and array.
4. **Relational Integrity**: Child records (`contacts`, `analyses`, `emailDrafts`, `emailApprovals`, `emailLogs`, `interestedClients`) MUST reference an existing parent document in `/users/{userId}/businesses/{businessId}` (and `emailApprovals` / `emailLogs` verify `draftId` exists).
5. **Terminal State Locking**: Once an `emailDraft` reaches `status == 'sent'`, client updates cannot revert or mutate its content/status. Once an `emailApproval` is created, it is immutable. Once an `emailLog` has `sendResult == 'sent'`, only `replyStatus`, `followUpStatus`, and `updatedAt` may be updated.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Yield PERMISSION_DENIED)
1. **Cross-Tenant Read/Write**: Authenticated User B reads or writes `/users/userA/businesses/biz1` -> `PERMISSION_DENIED`.
2. **Unverified Email Token**: Authenticated user with `email_verified: false` writes `/users/{uid}/businesses/biz1` -> `PERMISSION_DENIED`.
3. **OwnerId Spoofing**: Authenticated User A writes `/users/userA/businesses/biz1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A creates a business with an extra ghost key `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
5. **ID Poisoning**: Document ID `{businessId}` contains slashes/spaces or exceeds 128 chars -> `PERMISSION_DENIED`.
6. **Oversized String DoS**: `body` exceeds 8000 chars or `name` exceeds 160 chars -> `PERMISSION_DENIED`.
7. **Unbounded Array Attack**: `services` array in `UserSettings` has > 20 items -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: `createdAt` or `updatedAt` set to a client-chosen past/future timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Owner Mutation**: Update `businesses/biz1` attempting to alter `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
10. **Orphaned Draft Creation**: Creating an `emailDraft` referencing a non-existent `businessId` -> `PERMISSION_DENIED`.
11. **Terminal Draft Tampering**: Updating an `emailDraft` whose existing `status == 'sent'` -> `PERMISSION_DENIED`.
12. **Blanket Collection Listing**: Attempting to list `/users/userA/businesses` without matching `ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
