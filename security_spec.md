# Security Specification — FEYA BUSINESS CRM

## 1. Data Invariants
1. No unauthenticated user may read, list, create, update, or delete any CRM collection.
2. Only verified emails (`request.auth.token.email_verified == true`) may perform mutations or claim Super Admin bootstrap privileges (`aexperbook@gmail.com`).
3. Passport PII under `/customers/{customerId}/private_passport/{docId}` is strictly isolated from general customer records and restricted to `isAdmin()` or authorized `avia_cashier` staff with `ownerUid` or admin verification.
4. Staff RBAC roles (`role`, `assignedModule`, `active`) in `/staff/{staffId}` cannot be self-escalated by non-admin users.
5. Audit logs (`/audit_logs/{logId}`) are append-only (`allow update, delete: if false`) and must bind `actorUid == request.auth.uid`.
6. Every document ID must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and all string fields must enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Customer Read**: `get /customers/cust_1` with `auth == null` -> DENIED.
2. **Self-Role Escalation**: Non-admin user updates `/staff/{uid}` changing `role` to `'super_admin'` -> DENIED (`affectedKeys` + `isAdmin()` check).
3. **Ghost Shadow Field on Customer**: Creating `/customers/cust_99` with extra field `isVipAdmin: true` -> DENIED (`keys().hasOnly(...)`).
4. **Email Spoofing Without Verification**: Auth token with `email: 'aexperbook@gmail.com'` and `email_verified: false` -> DENIED (`email_verified == true` required).
5. **Blanket List Scraping**: Listing `/customers` as non-owner / non-staff -> DENIED (`allow list` checks `resource.data.ownerUid == request.auth.uid || isStaffOrAdmin()`).
6. **ID Poisoning**: Creating `/customers/../../admin` or 1.5KB ID -> DENIED (`isValidId()`).
7. **Passport PII Leak**: Cosmetologist or store seller reading `/customers/cust_1/private_passport/info` -> DENIED (restricted to `isAdmin()` or `isTravelAuthorized()`).
8. **Audit Log Tampering**: Deleting or updating `/audit_logs/log_1` -> DENIED (`allow update, delete: if false`).
9. **Identity Spoofing on Ticket**: Creating `/tickets/t_1` with `ownerUid: 'other_uid'` -> DENIED (`incoming().ownerUid == request.auth.uid`).
10. **Terminal State Bypass**: Non-admin updating `/tickets/t_1` after `status == 'refunded'` -> DENIED.
11. **Oversized Note Injection**: Creating `/customers/cust_2` with `notes` > 1000 chars -> DENIED (`.size() <= 1000`).
12. **Client-Spoofed Timestamp**: Creating `/audit_logs/log_2` with backdated `createdAt` not matching `request.time` -> DENIED.
