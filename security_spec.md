# SafeTrace AI Security Specification

## 1. Data Invariants
- An IDP record must have a vulnerability score between 0 and 100.
- An IDP record's priority tier must match the score logic (e.g., Critical if score > 80).
- Users cannot change their own roles from 'field_worker' to 'admin'.
- Aid allocations must reference existing IDP and Aid documents.

## 2. The "Dirty Dozen" Payloads (Red Team Test Cases)
1. **Self-Promotion**: User attempts to update their own `role` to 'admin'. (DENIED)
2. **Orphaned IDP**: Creating an IDP record without a valid author ID. (DENIED)
3. **Score Poisoning**: Setting `vulnerabilityScore` to 1000 or -5. (DENIED)
4. **Status Hijacking**: Field worker attempts to set an IDP status to 'validated'. (DENIED)
5. **Inventory Theft**: Non-admin attempting to reduce `aid_inventory` quantity. (DENIED)
6. **False Allocation**: Non-admin creating an allocation record. (DENIED)
7. **PII Leak**: Unauthenticated user attempting to list `idps`. (DENIED)
8. **ID Poisoning**: Creating a record with an ID that is 1MB of junk characters. (DENIED)
9. **Mutation of Immutables**: Attempting to change `createdAt` on an existing IDP record. (DENIED)
10. **Shadow Field Injection**: Adding `is_verified: true` to an IDP record during creation when not in schema. (DENIED)
11. **Timestamp Spoofing**: Sending a future `updatedAt` instead of server timestamp. (DENIED)
12. **Blind List**: Authenticated user trying to read all `users` profiles without being an admin. (DENIED)
