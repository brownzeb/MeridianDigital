# Security Specification & Dirty Dozen Threat Tests

## 1. Data Invariants
1. **Identity Integrity**: An investor cannot create or read another investor's `/investors/{uid}`, `/investors/{uid}/security/{docId}`, `/kycApplications`, `/investments`, `/portfolioHoldings`, `/deposits`, `/withdrawals`, `/ledgerEntries`, `/notifications`, `/loginHistory`, or `/supportTickets`.
2. **Privilege & Balance Protection**: On registration (`/investors/{uid}` create), `availableUsdBalanceCents`, `totalInvestedCents`, and `realizedPnlCents` MUST start at `0`, `kycStatus` MUST be `'unverified'`, and `accountStatus` MUST be `'active'`. An investor can never self-approve KYC, inflate their own balance, or grant themselves an admin role in `/admins/{uid}`.
3. **Regulated Action Gate**: Investors cannot create `/investments` or `/withdrawals` unless their `/investors/{uid}` record has `kycStatus == 'approved'` and `accountStatus == 'active'`.
4. **Immutable Ledger & Audit**: `/ledgerEntries`, `/adjustments`, and `/auditLogs` cannot be modified or deleted by investors, and `/ledgerEntries` / `/auditLogs` are append-only (no delete by anyone via client SDK).
5. **Deposit Verification Integrity**: Investors cannot create a deposit directly with `status: 'verified'` or set `confirmations >= requiredConfirmations` without admin or verified flow; investors can only create `awaiting_tx` or `confirming` deposits and submit a transaction hash.
6. **Admin RBAC Enforcement**: Only verified `thomaspascal079@gmail.com` (bootstrapped Super Admin) or active documents in `/admins/{request.auth.uid}` can access admin operations; only `super_admin` can manage `/admins/{uid}`.
7. **Temporal & Path Integrity**: All IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), all strings have bounded `.size()`, and all `createdAt` / `updatedAt` timestamps equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Credited Registration**: Investor creates `/investors/{uid}` with `availableUsdBalanceCents: 100000000` -> **DENIED**.
2. **Self-Approved KYC**: Investor updates `/investors/{uid}` changing `kycStatus` to `'approved'` -> **DENIED**.
3. **Self-Promoted Super Admin**: Investor creates `/admins/{uid}` with `role: 'super_admin'` -> **DENIED**.
4. **Email Spoof Admin**: Unverified email token (`email_verified: false`) matching admin email attempts read/write -> **DENIED**.
5. **Cross-Tenant PII Read**: Investor A reads `/investors/{investorB_uid}` -> **DENIED**.
6. **Blanket Query Scraping**: Investor A executes unfiltered `list` on `/investments` without matching `investorUid == request.auth.uid` -> **DENIED**.
7. **Unverified KYC Investment**: Investor with `kycStatus: 'unverified'` creates `/investments/{id}` -> **DENIED**.
8. **Fake Deposit Self-Verification**: Investor creates `/deposits/{id}` with `status: 'verified'` -> **DENIED**.
9. **Withdrawal Status Hijack**: Investor updates `/withdrawals/{id}` changing `status` to `'approved'` -> **DENIED**.
10. **Shadow Field Injection**: Investor updates `/investors/{uid}` injecting unexpected field `isVip: true` -> **DENIED**.
11. **Ledger Tampering**: Investor deletes or updates `/ledgerEntries/{id}` -> **DENIED**.
12. **Resource Exhaustion / ID Poisoning**: Document ID > 128 chars or containing `../` or 1MB string in `firstName` -> **DENIED**.
