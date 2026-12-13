import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Landmark,
  Lock,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { downloadCsv, formatMoneyCents, formatTimestamp, formatUsd } from '../lib/formatters';
import type {
  AccountAdjustment,
  AdminRole,
  AdminUser,
  AuditLog,
  DepositRecord,
  Investment,
  InvestmentProduct,
  Investor,
  KycApplication,
  LedgerEntry,
  PlatformNotification,
  SupportTicket,
  WithdrawalRecord,
} from '../types/platform';

type AdminTab =
  | 'dashboard'
  | 'investors'
  | 'investments'
  | 'assets'
  | 'deposits'
  | 'withdrawals'
  | 'kyc'
  | 'financials'
  | 'adjustments'
  | 'administrators'
  | 'reports'
  | 'settings'
  | 'audit';

interface AdminDashboardProps {
  onExitToPublic: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onExitToPublic }) => {
  const {
    user,
    authReady,
    adminUser,
    isAdmin,
    adminRole,
    markets,
    supportedAssets,
    investmentProducts,
    platformSettings,
    signInWithGoogle,
    signOutUser,
    seedInitialCatalogIfAdmin,
    refreshCatalog,
  } = useAuth();

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Admin Collections
  const [investors, setInvestors] = useState<Investor[]>([]);
  const [kycApps, setKycApps] = useState<KycApplication[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [adjustments, setAdjustments] = useState<AccountAdjustment[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Search & Inspector States
  const [investorSearch, setInvestorSearch] = useState('');
  const [selectedInvestor, setSelectedInvestor] = useState<Investor | null>(null);
  const [adminNotesInput, setAdminNotesInput] = useState('');
  const [editBalanceUsd, setEditBalanceUsd] = useState('0');
  const [editInvestedUsd, setEditInvestedUsd] = useState('0');
  const [editRealizedPnlUsd, setEditRealizedPnlUsd] = useState('0');
  const [editKycStatus, setEditKycStatus] = useState<Investor['kycStatus']>('unverified');
  const [editAccountStatus, setEditAccountStatus] = useState<Investor['accountStatus']>('active');
  const [editInvestorReason, setEditInvestorReason] = useState('Administrative account reconciliation');
  const [investorSaveBusy, setInvestorSaveBusy] = useState(false);

  // Adjustment Form
  const [adjInvestorUid, setAdjInvestorUid] = useState('');
  const [adjCategory, setAdjCategory] = useState<AccountAdjustment['category']>('balance_reconciliation');
  const [adjDeltaUsd, setAdjDeltaUsd] = useState('1000');
  const [adjReason, setAdjReason] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjBusy, setAdjBusy] = useState(false);

  // Product Editor
  const [editingProduct, setEditingProduct] = useState<InvestmentProduct | null>(null);

  // Investor Product Allocation Editor / Creator
  const [allocationModal, setAllocationModal] = useState<{
    mode: 'create' | 'edit';
    original?: Investment;
    investorUid: string;
    productId: string;
    assetSymbol: string;
    amountUsd: string;
    feeUsd: string;
    entryPriceUsd: string;
    assetQuantity: string;
    realizedPnlUsd: string;
    status: Investment['status'];
    syncInvestorTotals: boolean;
    deductCashBalance: boolean;
    reason: string;
  } | null>(null);
  const [allocationBusy, setAllocationBusy] = useState(false);

  // New Admin Form
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRole>('financial_admin');

  // Website Settings Form
  const [setBrandName, setSetBrandName] = useState(platformSettings.brandName);
  const [setTagline, setSetTagline] = useState(platformSettings.tagline);
  const [setSupportEmail, setSetSupportEmail] = useState(platformSettings.supportEmail);
  const [setSandboxNotice, setSetSandboxNotice] = useState(platformSettings.sandboxNotice);
  const [setTerms, setSetTerms] = useState(platformSettings.termsText);
  const [setPrivacy, setSetPrivacy] = useState(platformSettings.privacyText);
  const [setRisk, setSetRisk] = useState(platformSettings.riskDisclosureText);
  const [setRestricted, setSetRestricted] = useState(platformSettings.restrictedCountries.join(', '));
  const [setDepFee, setSetDepFee] = useState(String(platformSettings.defaultDepositFeePct));
  const [setRiskThresh, setSetRiskThresh] = useState(String(platformSettings.defaultWithdrawalRiskThresholdUsd));

  // Action Note / Reason Inputs
  const [kycNotes, setKycNotes] = useState<Record<string, string>>({});
  const [wdReason, setWdReason] = useState<Record<string, string>>({});
  const [wdTxHash, setWdTxHash] = useState<Record<string, string>>({});
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  useEffect(() => {
    setSetBrandName(platformSettings.brandName);
    setSetTagline(platformSettings.tagline);
    setSetSupportEmail(platformSettings.supportEmail);
    setSetSandboxNotice(platformSettings.sandboxNotice);
    setSetTerms(platformSettings.termsText);
    setSetPrivacy(platformSettings.privacyText);
    setSetRisk(platformSettings.riskDisclosureText);
    setSetRestricted(platformSettings.restrictedCountries.join(', '));
    setSetDepFee(String(platformSettings.defaultDepositFeePct));
    setSetRiskThresh(String(platformSettings.defaultWithdrawalRiskThresholdUsd));
  }, [platformSettings]);

  // Seed default catalog on admin login if empty
  useEffect(() => {
    if (isAdmin) {
      seedInitialCatalogIfAdmin();
    }
  }, [isAdmin, seedInitialCatalogIfAdmin]);

  // Subscribe to administrative collections when verified admin is active
  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;

    const unsubs = [
      onSnapshot(
        query(collection(db, 'investors'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => setInvestors(snap.docs.map((d) => d.data() as Investor)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'investors')
      ),
      onSnapshot(
        query(collection(db, 'kycApplications'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => setKycApps(snap.docs.map((d) => d.data() as KycApplication)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'kycApplications')
      ),
      onSnapshot(
        query(collection(db, 'deposits'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => setDeposits(snap.docs.map((d) => d.data() as DepositRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'deposits')
      ),
      onSnapshot(
        query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
      ),
      onSnapshot(
        query(collection(db, 'investments'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => setInvestments(snap.docs.map((d) => d.data() as Investment)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'investments')
      ),
      onSnapshot(
        query(collection(db, 'ledgerEntries'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => setLedger(snap.docs.map((d) => d.data() as LedgerEntry)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'ledgerEntries')
      ),
      onSnapshot(
        query(collection(db, 'adjustments'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => setAdjustments(snap.docs.map((d) => d.data() as AccountAdjustment)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adjustments')
      ),
      onSnapshot(
        query(collection(db, 'admins'), limit(50)),
        (snap) => setAdmins(snap.docs.map((d) => d.data() as AdminUser)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
      ),
      onSnapshot(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLog)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
      ),
      onSnapshot(
        query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setTickets(snap.docs.map((d) => d.data() as SupportTicket)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, user, isAdmin]);

  const isSuper = adminRole === 'super_admin';
  const isFinancial = isSuper || adminRole === 'financial_admin';
  const isCompliance = isSuper || adminRole === 'compliance_admin';

  const investorMap = useMemo(() => {
    const m = new Map<string, Investor>();
    for (const inv of investors) m.set(inv.uid, inv);
    return m;
  }, [investors]);

  const marketMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of markets) m.set(q.symbol, q.priceUsd);
    return m;
  }, [markets]);

  // Platform KPIs from real database records
  const stats = useMemo(() => {
    const totalInvestors = investors.length;
    const verifiedInvestors = investors.filter((i) => i.kycStatus === 'approved').length;
    const pendingKyc = kycApps.filter((k) => k.status === 'pending_review').length;
    const totalVerifiedDepositsCents = deposits
      .filter((d) => d.status === 'verified')
      .reduce((s, d) => s + d.amountUsdCents, 0);
    const totalApprovedWithdrawalsCents = withdrawals
      .filter((w) => w.status === 'approved' || w.status === 'completed')
      .reduce((s, w) => s + w.amountUsdCents, 0);
    const activeInvestments = investments.filter((i) => i.status === 'active');
    const totalCashCents = investors.reduce((s, i) => s + i.availableUsdBalanceCents, 0);
    const activeInvValueCents = activeInvestments.reduce((s, i) => {
      const px = marketMap.get(i.assetSymbol) || i.entryPriceUsd;
      return s + Math.round(i.assetQuantity * px * 100);
    }, 0);
    const platformAumCents = totalCashCents + activeInvValueCents;
    const pendingDeposits = deposits.filter((d) => d.status === 'awaiting_tx' || d.status === 'confirming').length;
    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;
    const platformFeesCents = ledger
      .filter((e) => e.entryType === 'fee')
      .reduce((s, e) => s + Math.abs(e.amountUsdCents), 0);

    return {
      totalInvestors,
      verifiedInvestors,
      pendingKyc,
      totalVerifiedDepositsCents,
      totalApprovedWithdrawalsCents,
      activeInvestmentsCount: activeInvestments.length,
      platformAumCents,
      pendingTransactions: pendingDeposits + pendingWithdrawals,
      platformFeesCents,
    };
  }, [investors, kycApps, deposits, withdrawals, investments, ledger, marketMap]);

  const writeAuditLog = (batch: any, action: string, targetCollection: string, targetId: string, summary: string) => {
    const logId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: user?.uid || '',
      actorEmail: user?.email || '',
      actorRole: adminRole || 'admin',
      action,
      targetCollection,
      targetId,
      summary,
      createdAt: serverTimestamp(),
    });
  };

  // KYC Decision Handler
  const handleKycDecision = async (app: KycApplication, decision: 'approved' | 'rejected' | 'more_info_required') => {
    if (!isCompliance || !user) return;
    const note = (kycNotes[app.id] || '').trim();
    if (decision === 'rejected' && note.length < 4) {
      setBanner({ type: 'error', text: 'Document a rejection reason before rejecting KYC.' });
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'kycApplications', app.id), {
        status: decision,
        reviewerUid: user.uid,
        reviewerNote: note || (decision === 'approved' ? 'Verified against compliance checklist' : 'Additional documents requested'),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'investors', app.investorUid), {
        kycStatus: decision,
        updatedAt: serverTimestamp(),
      });

      const notifId = `notif_kyc_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: app.investorUid,
        category: 'kyc',
        title: `KYC Status Update: ${decision.replace('_', ' ').toUpperCase()}`,
        message:
          decision === 'approved'
            ? 'Your identity verification has been approved. Deposits, investments, and withdrawals are now enabled.'
            : `Your KYC application status is ${decision.replace('_', ' ')}. ${note}`,
        read: false,
        createdAt: serverTimestamp(),
      });

      writeAuditLog(batch, `kyc_${decision}`, 'kycApplications', app.id, `KYC ${decision} for ${app.investorEmail}`);
      await batch.commit();

      await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: app.investorEmail,
          template: 'kyc_update',
          subject: `Identity Verification Update — ${decision.toUpperCase()}`,
          headline: `KYC Application ${decision.replace('_', ' ').toUpperCase()}`,
          bodyText: `Your identity verification (${app.id}) has been updated to ${decision}. ${note}`,
        }),
      }).catch(() => {});

      setBanner({ type: 'success', text: `KYC application ${app.id} marked ${decision}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'KYC decision failed.' });
    }
  };

  // Deposit Verification & Atomic Balance Credit
  const handleVerifyDeposit = async (dep: DepositRecord) => {
    if (!isFinancial || !user) return;
    const inv = investorMap.get(dep.investorUid);
    if (!inv) return;

    try {
      const batch = writeBatch(db);
      const newBalanceCents = inv.availableUsdBalanceCents + dep.amountUsdCents;

      batch.update(doc(db, 'deposits', dep.id), {
        status: 'verified',
        confirmations: dep.requiredConfirmations,
        verificationSource: 'Financial Admin Blockchain Verification (Sandbox)',
        reviewerUid: user.uid,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'investors', inv.uid), {
        availableUsdBalanceCents: newBalanceCents,
        updatedAt: serverTimestamp(),
      });

      const ledId = `led_dep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      batch.set(doc(db, 'ledgerEntries', ledId), {
        id: ledId,
        investorUid: inv.uid,
        entryType: 'deposit',
        assetSymbol: dep.assetSymbol,
        amountUsdCents: dep.amountUsdCents,
        balanceBeforeCents: inv.availableUsdBalanceCents,
        balanceAfterCents: newBalanceCents,
        referenceId: dep.id,
        description: `Verified ${dep.assetSymbol} deposit (${dep.network}) · Tx ${dep.txHash.slice(0, 12) || 'Sandbox'}`,
        actorUid: user.uid,
        createdAt: serverTimestamp(),
      });

      const notifId = `notif_dep_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: inv.uid,
        category: 'deposit',
        title: `Deposit Verified & Credited`,
        message: `Your ${dep.amountCrypto} ${dep.assetSymbol} deposit (${formatUsd(dep.amountUsdCents / 100)}) has been verified and credited.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      writeAuditLog(
        batch,
        'deposit_verified',
        'deposits',
        dep.id,
        `Verified deposit ${dep.id} (+${formatUsd(dep.amountUsdCents / 100)}) for ${inv.email}`
      );

      await batch.commit();

      await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: inv.email,
          template: 'deposit_confirmation',
          subject: `Deposit Credited — ${formatUsd(dep.amountUsdCents / 100)}`,
          headline: `Deposit ${dep.id} Verified`,
          bodyText: `Your deposit of ${dep.amountCrypto} ${dep.assetSymbol} (${formatUsd(dep.amountUsdCents / 100)}) has been verified and added to your available balance.`,
        }),
      }).catch(() => {});

      setBanner({ type: 'success', text: `Deposit ${dep.id} verified and credited to ${inv.email}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Deposit verification failed.' });
    }
  };

  const handleFlagDeposit = async (dep: DepositRecord) => {
    if (!isFinancial || !user) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'deposits', dep.id), {
        status: 'flagged',
        reviewerUid: user.uid,
        reviewerNote: 'Flagged for AML / tx confirmation investigation',
        updatedAt: serverTimestamp(),
      });
      writeAuditLog(batch, 'deposit_flagged', 'deposits', dep.id, `Flagged deposit ${dep.id} for investigation`);
      await batch.commit();
      setBanner({ type: 'success', text: `Deposit ${dep.id} flagged.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Flagging failed.' });
    }
  };

  // Withdrawal Approval / Completion / Rejection (with Refund!)
  const handleWithdrawalAction = async (wd: WithdrawalRecord, nextStatus: 'approved' | 'completed' | 'rejected') => {
    if (!isFinancial || !user) return;
    const inv = investorMap.get(wd.investorUid);
    if (!inv) return;

    if (nextStatus === 'rejected' && (wdReason[wd.id] || '').trim().length < 5) {
      setBanner({ type: 'error', text: 'Enter a documented rejection reason before rejecting a withdrawal.' });
      return;
    }

    if ((nextStatus === 'approved' || nextStatus === 'completed') && inv.kycStatus !== 'approved') {
      setBanner({ type: 'error', text: 'Cannot approve withdrawal: investor KYC is not approved.' });
      return;
    }

    try {
      const batch = writeBatch(db);
      const txHash = (wdTxHash[wd.id] || '').trim();

      batch.update(doc(db, 'withdrawals', wd.id), {
        status: nextStatus,
        reviewerUid: user.uid,
        ...(txHash ? { txHash } : {}),
        ...(nextStatus === 'rejected' ? { rejectionReason: wdReason[wd.id].trim() } : {}),
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'rejected') {
        const refundedCents = inv.availableUsdBalanceCents + wd.amountUsdCents;
        batch.update(doc(db, 'investors', inv.uid), {
          availableUsdBalanceCents: refundedCents,
          updatedAt: serverTimestamp(),
        });
        const ledId = `led_wdr_${Date.now()}`;
        batch.set(doc(db, 'ledgerEntries', ledId), {
          id: ledId,
          investorUid: inv.uid,
          entryType: 'adjustment',
          assetSymbol: wd.assetSymbol,
          amountUsdCents: wd.amountUsdCents,
          balanceBeforeCents: inv.availableUsdBalanceCents,
          balanceAfterCents: refundedCents,
          referenceId: wd.id,
          description: `Withdrawal ${wd.id} rejected & reserved funds returned: ${wdReason[wd.id].trim()}`,
          actorUid: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      const notifId = `notif_wd_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: inv.uid,
        category: 'withdrawal',
        title: `Withdrawal ${nextStatus.toUpperCase()}`,
        message:
          nextStatus === 'rejected'
            ? `Withdrawal ${wd.id} was rejected (${wdReason[wd.id].trim()}). Funds were returned to your available balance.`
            : `Withdrawal ${wd.id} for ${formatUsd(wd.netAmountUsdCents / 100)} (${wd.assetSymbol}) has been marked ${nextStatus}.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      writeAuditLog(
        batch,
        `withdrawal_${nextStatus}`,
        'withdrawals',
        wd.id,
        `Withdrawal ${wd.id} (${formatUsd(wd.amountUsdCents / 100)}) marked ${nextStatus} for ${inv.email}`
      );
      await batch.commit();

      await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: inv.email,
          template: 'withdrawal_confirmation',
          subject: `Withdrawal Status Update — ${nextStatus.toUpperCase()}`,
          headline: `Withdrawal ${wd.id} ${nextStatus.toUpperCase()}`,
          bodyText: `Your withdrawal request for ${formatUsd(wd.amountUsdCents / 100)} (${wd.assetSymbol}) is now ${nextStatus}.`,
        }),
      }).catch(() => {});

      setBanner({ type: 'success', text: `Withdrawal ${wd.id} updated to ${nextStatus}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Withdrawal update failed.' });
    }
  };

  // Controlled Financial Adjustment (Dual-Approval for >= $10,000 by non-SuperAdmin)
  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFinancial || !user) return;
    const inv = investorMap.get(adjInvestorUid);
    if (!inv) {
      setBanner({ type: 'error', text: 'Select a target investor.' });
      return;
    }
    if (adjReason.trim().length < 5) {
      setBanner({ type: 'error', text: 'Mandatory adjustment reason must be at least 5 characters.' });
      return;
    }

    const deltaCents = Math.round(Number(adjDeltaUsd) * 100);
    if (!Number.isFinite(deltaCents) || deltaCents === 0) {
      setBanner({ type: 'error', text: 'Enter a valid non-zero USD adjustment delta.' });
      return;
    }

    const previousValueCents = inv.availableUsdBalanceCents;
    const newValueCents = previousValueCents + deltaCents;
    if (newValueCents < 0) {
      setBanner({ type: 'error', text: 'Adjustment cannot reduce investor cash balance below $0.00.' });
      return;
    }

    const requiresSecondApprover = !isSuper && Math.abs(deltaCents) >= 1_000_000; // >= $10,000
    setAdjBusy(true);
    try {
      const adjId = `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const batch = writeBatch(db);

      batch.set(doc(db, 'adjustments', adjId), {
        id: adjId,
        investorUid: inv.uid,
        category: adjCategory,
        reason: adjReason.trim(),
        previousValueCents,
        newValueCents,
        deltaCents,
        supportingRef: adjRef.trim() || 'INTERNAL-RECON',
        adminUid: user.uid,
        adminEmail: user.email || '',
        status: requiresSecondApprover ? 'pending_second_approval' : 'applied',
        createdAt: serverTimestamp(),
      });

      if (!requiresSecondApprover) {
        batch.update(doc(db, 'investors', inv.uid), {
          availableUsdBalanceCents: newValueCents,
          ...(adjCategory === 'realized_pnl_settlement'
            ? { realizedPnlCents: inv.realizedPnlCents + deltaCents }
            : {}),
          updatedAt: serverTimestamp(),
        });

        const ledId = `led_adj_${Date.now()}`;
        batch.set(doc(db, 'ledgerEntries', ledId), {
          id: ledId,
          investorUid: inv.uid,
          entryType: adjCategory === 'realized_pnl_settlement' ? 'realized_pnl' : 'adjustment',
          assetSymbol: 'USD',
          amountUsdCents: deltaCents,
          balanceBeforeCents: previousValueCents,
          balanceAfterCents: newValueCents,
          referenceId: adjId,
          description: `${adjCategory.replace('_', ' ')}: ${adjReason.trim()}`,
          actorUid: user.uid,
          createdAt: serverTimestamp(),
        });

        const notifId = `notif_adj_${Date.now()}`;
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          investorUid: inv.uid,
          category: 'announcement',
          title: 'Account Balance Reconciliation',
          message: `Authorized ${adjCategory.replace('_', ' ')} (${formatMoneyCents(deltaCents)}) applied: ${adjReason.trim()}`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      writeAuditLog(
        batch,
        requiresSecondApprover ? 'adjustment_queued' : 'adjustment_applied',
        'adjustments',
        adjId,
        `${adjCategory} ${formatMoneyCents(deltaCents)} for ${inv.email} — ${adjReason.trim()}`
      );

      await batch.commit();
      setAdjReason('');
      setAdjRef('');
      setBanner({
        type: 'success',
        text: requiresSecondApprover
          ? `Adjustment ${adjId} queued for Super Administrator second approval (>= $10,000 threshold).`
          : `Adjustment ${adjId} applied and recorded in immutable ledger.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Adjustment failed.' });
    } finally {
      setAdjBusy(false);
    }
  };

  // Super Admin Second Approval for Queued Adjustments
  const handleApproveQueuedAdjustment = async (adj: AccountAdjustment, approve: boolean) => {
    if (!isSuper || !user) return;
    const inv = investorMap.get(adj.investorUid);
    if (!inv) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'adjustments', adj.id), {
        status: approve ? 'applied' : 'rejected',
      });
      if (approve) {
        const newBal = inv.availableUsdBalanceCents + adj.deltaCents;
        batch.update(doc(db, 'investors', inv.uid), {
          availableUsdBalanceCents: newBal,
          updatedAt: serverTimestamp(),
        });
        const ledId = `led_adj2_${Date.now()}`;
        batch.set(doc(db, 'ledgerEntries', ledId), {
          id: ledId,
          investorUid: inv.uid,
          entryType: 'adjustment',
          assetSymbol: 'USD',
          amountUsdCents: adj.deltaCents,
          balanceBeforeCents: inv.availableUsdBalanceCents,
          balanceAfterCents: newBal,
          referenceId: adj.id,
          description: `Dual-approved ${adj.category}: ${adj.reason}`,
          actorUid: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      writeAuditLog(
        batch,
        approve ? 'adjustment_second_approved' : 'adjustment_rejected',
        'adjustments',
        adj.id,
        `Super Admin ${approve ? 'approved' : 'rejected'} queued adjustment ${adj.id}`
      );
      await batch.commit();
      setBanner({ type: 'success', text: `Adjustment ${adj.id} ${approve ? 'approved & applied' : 'rejected'}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Action failed.' });
    }
  };

  // Open Investor Inspector with Editable Financial Fields
  const openInvestorInspector = (inv: Investor) => {
    setSelectedInvestor(inv);
    setAdminNotesInput(inv.adminNotes || '');
    setEditBalanceUsd((inv.availableUsdBalanceCents / 100).toFixed(2));
    setEditInvestedUsd((inv.totalInvestedCents / 100).toFixed(2));
    setEditRealizedPnlUsd((inv.realizedPnlCents / 100).toFixed(2));
    setEditKycStatus(inv.kycStatus);
    setEditAccountStatus(inv.accountStatus);
    setEditInvestorReason('Administrative account reconciliation');
  };

  // Save Investor Financial Figures, KYC & Account Status
  const handleSaveInvestorProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvestor || !user) return;

    const newBalanceCents = Math.round(Number(editBalanceUsd) * 100);
    const newInvestedCents = Math.round(Number(editInvestedUsd) * 100);
    const newRealizedCents = Math.round(Number(editRealizedPnlUsd) * 100);

    if (!Number.isFinite(newBalanceCents) || newBalanceCents < 0) {
      setBanner({ type: 'error', text: 'Cash Balance must be $0.00 or greater.' });
      return;
    }
    if (!Number.isFinite(newInvestedCents) || newInvestedCents < 0) {
      setBanner({ type: 'error', text: 'Total Invested must be $0.00 or greater.' });
      return;
    }
    if (!Number.isFinite(newRealizedCents)) {
      setBanner({ type: 'error', text: 'Realized P&L must be a valid USD amount.' });
      return;
    }

    const balanceDelta = newBalanceCents - selectedInvestor.availableUsdBalanceCents;
    const investedDelta = newInvestedCents - selectedInvestor.totalInvestedCents;
    const realizedDelta = newRealizedCents - selectedInvestor.realizedPnlCents;
    const financialChanged = balanceDelta !== 0 || investedDelta !== 0 || realizedDelta !== 0;

    if (financialChanged && !isFinancial) {
      setBanner({ type: 'error', text: 'Financial or Super Administrator privileges are required to edit balances.' });
      return;
    }
    if (financialChanged && editInvestorReason.trim().length < 5) {
      setBanner({ type: 'error', text: 'Enter an audit reason (at least 5 characters) when modifying financial values.' });
      return;
    }

    const requiresSecondApprover = !isSuper && Math.abs(balanceDelta) >= 1_000_000;
    const appliedBalanceCents = requiresSecondApprover ? selectedInvestor.availableUsdBalanceCents : newBalanceCents;

    setInvestorSaveBusy(true);
    try {
      const batch = writeBatch(db);
      const reasonText = editInvestorReason.trim() || 'Administrative update';

      batch.update(doc(db, 'investors', selectedInvestor.uid), {
        availableUsdBalanceCents: appliedBalanceCents,
        totalInvestedCents: isFinancial ? newInvestedCents : selectedInvestor.totalInvestedCents,
        realizedPnlCents: isFinancial ? newRealizedCents : selectedInvestor.realizedPnlCents,
        kycStatus: isCompliance ? editKycStatus : selectedInvestor.kycStatus,
        accountStatus: isCompliance ? editAccountStatus : selectedInvestor.accountStatus,
        adminNotes: adminNotesInput.trim(),
        updatedAt: serverTimestamp(),
      });

      if (balanceDelta !== 0) {
        const adjId = `adj_bal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        batch.set(doc(db, 'adjustments', adjId), {
          id: adjId,
          investorUid: selectedInvestor.uid,
          category: 'balance_reconciliation',
          reason: reasonText,
          previousValueCents: selectedInvestor.availableUsdBalanceCents,
          newValueCents: newBalanceCents,
          deltaCents: balanceDelta,
          supportingRef: 'ADMIN-INSPECTOR',
          adminUid: user.uid,
          adminEmail: user.email || '',
          status: requiresSecondApprover ? 'pending_second_approval' : 'applied',
          createdAt: serverTimestamp(),
        });

        if (!requiresSecondApprover) {
          const ledId = `led_bal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          batch.set(doc(db, 'ledgerEntries', ledId), {
            id: ledId,
            investorUid: selectedInvestor.uid,
            entryType: 'adjustment',
            assetSymbol: 'USD',
            amountUsdCents: balanceDelta,
            balanceBeforeCents: selectedInvestor.availableUsdBalanceCents,
            balanceAfterCents: newBalanceCents,
            referenceId: adjId,
            description: `Balance reconciliation (${formatMoneyCents(balanceDelta)}): ${reasonText}`,
            actorUid: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      if (investedDelta !== 0) {
        const adjInvId = `adj_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        batch.set(doc(db, 'adjustments', adjInvId), {
          id: adjInvId,
          investorUid: selectedInvestor.uid,
          category: 'portfolio_correction',
          reason: `Total Invested updated: ${reasonText}`,
          previousValueCents: selectedInvestor.totalInvestedCents,
          newValueCents: newInvestedCents,
          deltaCents: investedDelta,
          supportingRef: 'ADMIN-INSPECTOR',
          adminUid: user.uid,
          adminEmail: user.email || '',
          status: 'applied',
          createdAt: serverTimestamp(),
        });
      }

      if (realizedDelta !== 0) {
        const adjPnlId = `adj_pnl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        batch.set(doc(db, 'adjustments', adjPnlId), {
          id: adjPnlId,
          investorUid: selectedInvestor.uid,
          category: 'realized_pnl_settlement',
          reason: `Realized P&L updated: ${reasonText}`,
          previousValueCents: selectedInvestor.realizedPnlCents,
          newValueCents: newRealizedCents,
          deltaCents: realizedDelta,
          supportingRef: 'ADMIN-INSPECTOR',
          adminUid: user.uid,
          adminEmail: user.email || '',
          status: 'applied',
          createdAt: serverTimestamp(),
        });
      }

      if (financialChanged || editKycStatus !== selectedInvestor.kycStatus || editAccountStatus !== selectedInvestor.accountStatus) {
        const notifId = `notif_adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          investorUid: selectedInvestor.uid,
          category: 'announcement',
          title: 'Investor Account Updated',
          message: `Account figures updated by compliance administration (${reasonText}). Balance: ${formatMoneyCents(appliedBalanceCents)} · Total Invested: ${formatMoneyCents(newInvestedCents)}.`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      writeAuditLog(
        batch,
        'investor_account_updated',
        'investors',
        selectedInvestor.uid,
        `Updated ${selectedInvestor.email}: bal=${formatMoneyCents(appliedBalanceCents)}, invested=${formatMoneyCents(newInvestedCents)}, pnl=${formatMoneyCents(newRealizedCents)}, kyc=${editKycStatus}, status=${editAccountStatus}`
      );

      await batch.commit();
      setSelectedInvestor({
        ...selectedInvestor,
        availableUsdBalanceCents: appliedBalanceCents,
        totalInvestedCents: isFinancial ? newInvestedCents : selectedInvestor.totalInvestedCents,
        realizedPnlCents: isFinancial ? newRealizedCents : selectedInvestor.realizedPnlCents,
        kycStatus: isCompliance ? editKycStatus : selectedInvestor.kycStatus,
        accountStatus: isCompliance ? editAccountStatus : selectedInvestor.accountStatus,
        adminNotes: adminNotesInput.trim(),
      });

      setBanner({
        type: 'success',
        text: requiresSecondApprover
          ? `Invested/status saved for ${selectedInvestor.email}; cash balance delta >= $10,000 queued for Super Admin approval.`
          : `Saved updated balance, total invested, and account settings for ${selectedInvestor.email}.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to update investor profile.' });
    } finally {
      setInvestorSaveBusy(false);
    }
  };

  // Open Modal to Create or Edit an Investor's Product Allocation
  const openCreateAllocationModal = (preselectedUid?: string) => {
    const defaultInvestorUid = preselectedUid || investors[0]?.uid || '';
    const defaultProduct = investmentProducts[0];
    const defaultAsset = supportedAssets[0]?.symbol || 'BTC';
    const livePrice = marketMap.get(defaultAsset) || 1;
    const defaultAmt = defaultProduct ? Math.max(100, defaultProduct.minAmountUsd) : 1000;
    const fee = defaultProduct ? Number(((defaultAmt * defaultProduct.managementFeePct) / 100).toFixed(2)) : 0;
    const qty = livePrice > 0 ? (defaultAmt - fee) / livePrice : 0;

    setAllocationModal({
      mode: 'create',
      investorUid: defaultInvestorUid,
      productId: defaultProduct?.id || '',
      assetSymbol: defaultAsset,
      amountUsd: String(defaultAmt),
      feeUsd: String(fee),
      entryPriceUsd: String(livePrice),
      assetQuantity: qty > 0 ? qty.toFixed(8) : '0.01',
      realizedPnlUsd: '0',
      status: 'active',
      syncInvestorTotals: true,
      deductCashBalance: false,
      reason: 'Administrative product allocation assignment',
    });
  };

  const openEditAllocationModal = (inv: Investment) => {
    setAllocationModal({
      mode: 'edit',
      original: inv,
      investorUid: inv.investorUid,
      productId: inv.productId,
      assetSymbol: inv.assetSymbol,
      amountUsd: (inv.amountUsdCents / 100).toFixed(2),
      feeUsd: (inv.feeUsdCents / 100).toFixed(2),
      entryPriceUsd: String(inv.entryPriceUsd),
      assetQuantity: String(inv.assetQuantity),
      realizedPnlUsd: (inv.realizedPnlUsdCents / 100).toFixed(2),
      status: inv.status,
      syncInvestorTotals: true,
      deductCashBalance: false,
      reason: 'Administrative product allocation adjustment',
    });
  };

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocationModal || !isFinancial || !user) return;

    const targetInvestor = investorMap.get(allocationModal.investorUid);
    const targetProduct = investmentProducts.find((p) => p.id === allocationModal.productId);
    if (!targetInvestor) {
      setBanner({ type: 'error', text: 'Select a valid investor.' });
      return;
    }
    if (!targetProduct) {
      setBanner({ type: 'error', text: 'Select a valid investment product.' });
      return;
    }

    const amountUsdCents = Math.round(Number(allocationModal.amountUsd) * 100);
    const feeUsdCents = Math.round(Number(allocationModal.feeUsd) * 100);
    const netAmountUsdCents = amountUsdCents - feeUsdCents;
    const entryPriceUsd = Number(allocationModal.entryPriceUsd);
    const assetQuantity = Number(allocationModal.assetQuantity);
    const realizedPnlUsdCents = Math.round(Number(allocationModal.realizedPnlUsd) * 100);

    if (!Number.isFinite(amountUsdCents) || amountUsdCents < 10000 || amountUsdCents > 100000000) {
      setBanner({ type: 'error', text: 'Invested amount must be between $100.00 and $1,000,000.00.' });
      return;
    }
    if (!Number.isFinite(feeUsdCents) || feeUsdCents < 0 || netAmountUsdCents <= 0) {
      setBanner({ type: 'error', text: 'Management fee must be non-negative and lower than the invested amount.' });
      return;
    }
    if (!Number.isFinite(entryPriceUsd) || entryPriceUsd <= 0) {
      setBanner({ type: 'error', text: 'Entry price must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(assetQuantity) || assetQuantity <= 0) {
      setBanner({ type: 'error', text: 'Asset quantity must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(realizedPnlUsdCents)) {
      setBanner({ type: 'error', text: 'Realized P&L must be a valid USD amount.' });
      return;
    }
    if (allocationModal.reason.trim().length < 5) {
      setBanner({ type: 'error', text: 'Enter an audit reason (at least 5 characters).' });
      return;
    }

    if (
      allocationModal.mode === 'create' &&
      allocationModal.deductCashBalance &&
      amountUsdCents > targetInvestor.availableUsdBalanceCents
    ) {
      setBanner({ type: 'error', text: 'Investor cash balance is lower than the allocation amount.' });
      return;
    }

    setAllocationBusy(true);
    try {
      const batch = writeBatch(db);
      const assetMeta = supportedAssets.find((a) => a.symbol === allocationModal.assetSymbol);

      if (allocationModal.mode === 'create') {
        const invId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        batch.set(doc(db, 'investments', invId), {
          id: invId,
          investorUid: targetInvestor.uid,
          productId: targetProduct.id,
          productName: targetProduct.name,
          assetSymbol: allocationModal.assetSymbol,
          amountUsdCents,
          feeUsdCents,
          netAmountUsdCents,
          entryPriceUsd,
          assetQuantity,
          realizedPnlUsdCents,
          status: allocationModal.status,
          riskAcknowledged: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        let nextBalance = targetInvestor.availableUsdBalanceCents;
        let nextTotalInvested = targetInvestor.totalInvestedCents;

        if (allocationModal.deductCashBalance) {
          nextBalance = targetInvestor.availableUsdBalanceCents - amountUsdCents;
          const ledId = `led_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          batch.set(doc(db, 'ledgerEntries', ledId), {
            id: ledId,
            investorUid: targetInvestor.uid,
            entryType: 'investment_purchase',
            assetSymbol: allocationModal.assetSymbol,
            amountUsdCents: -amountUsdCents,
            balanceBeforeCents: targetInvestor.availableUsdBalanceCents,
            balanceAfterCents: nextBalance,
            referenceId: invId,
            description: `Admin allocated ${targetProduct.name} (${allocationModal.assetSymbol}): ${allocationModal.reason.trim()}`,
            actorUid: user.uid,
            createdAt: serverTimestamp(),
          });
        }

        if (allocationModal.syncInvestorTotals && allocationModal.status !== 'cancelled') {
          nextTotalInvested = targetInvestor.totalInvestedCents + amountUsdCents;

          if (allocationModal.status === 'active') {
            const holdingId = `${targetInvestor.uid}_${allocationModal.assetSymbol}`;
            const holdingSnap = await getDoc(doc(db, 'portfolioHoldings', holdingId));
            const existingHolding = holdingSnap.exists() ? (holdingSnap.data() as any) : null;
            const prevQty = existingHolding?.quantity || 0;
            const prevAvg = existingHolding?.avgCostUsd || 0;
            const newQty = prevQty + assetQuantity;
            const newAvg = newQty > 0 ? (prevQty * prevAvg + assetQuantity * entryPriceUsd) / newQty : entryPriceUsd;

            if (existingHolding) {
              batch.update(doc(db, 'portfolioHoldings', holdingId), {
                quantity: newQty,
                avgCostUsd: newAvg,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(doc(db, 'portfolioHoldings', holdingId), {
                id: holdingId,
                investorUid: targetInvestor.uid,
                assetSymbol: allocationModal.assetSymbol,
                assetName: assetMeta?.name || allocationModal.assetSymbol,
                quantity: newQty,
                avgCostUsd: newAvg,
                realizedPnlUsdCents: 0,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        if (allocationModal.deductCashBalance || allocationModal.syncInvestorTotals) {
          batch.update(doc(db, 'investors', targetInvestor.uid), {
            availableUsdBalanceCents: nextBalance,
            totalInvestedCents: nextTotalInvested,
            updatedAt: serverTimestamp(),
          });
          if (selectedInvestor?.uid === targetInvestor.uid) {
            setSelectedInvestor({
              ...targetInvestor,
              availableUsdBalanceCents: nextBalance,
              totalInvestedCents: nextTotalInvested,
            });
            setEditBalanceUsd((nextBalance / 100).toFixed(2));
            setEditInvestedUsd((nextTotalInvested / 100).toFixed(2));
          }
        }

        const notifId = `notif_alloc_${Date.now()}`;
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          investorUid: targetInvestor.uid,
          category: 'investment',
          title: `Product Allocation Assigned: ${targetProduct.name}`,
          message: `${targetProduct.name} position in ${allocationModal.assetSymbol} (${formatMoneyCents(amountUsdCents)}) assigned to your portfolio.`,
          read: false,
          createdAt: serverTimestamp(),
        });

        writeAuditLog(
          batch,
          'investment_admin_created',
          'investments',
          invId,
          `Created ${targetProduct.name} (${allocationModal.assetSymbol}, ${formatMoneyCents(amountUsdCents)}) for ${targetInvestor.email}`
        );

        await batch.commit();
        setAllocationModal(null);
        setBanner({ type: 'success', text: `Created ${targetProduct.name} allocation (${invId}) for ${targetInvestor.email}.` });
      } else if (allocationModal.original) {
        const orig = allocationModal.original;
        batch.update(doc(db, 'investments', orig.id), {
          productId: targetProduct.id,
          productName: targetProduct.name,
          assetSymbol: allocationModal.assetSymbol,
          amountUsdCents,
          feeUsdCents,
          netAmountUsdCents,
          entryPriceUsd,
          assetQuantity,
          realizedPnlUsdCents,
          status: allocationModal.status,
          updatedAt: serverTimestamp(),
        });

        if (allocationModal.syncInvestorTotals) {
          const oldInvestedCounted = orig.status === 'cancelled' ? 0 : orig.amountUsdCents;
          const newInvestedCounted = allocationModal.status === 'cancelled' ? 0 : amountUsdCents;
          const investedDelta = newInvestedCounted - oldInvestedCounted;
          const pnlDelta = realizedPnlUsdCents - orig.realizedPnlUsdCents;
          const nextTotalInvested = Math.max(0, targetInvestor.totalInvestedCents + investedDelta);
          const nextRealizedPnl = targetInvestor.realizedPnlCents + pnlDelta;

          if (investedDelta !== 0 || pnlDelta !== 0) {
            batch.update(doc(db, 'investors', targetInvestor.uid), {
              totalInvestedCents: nextTotalInvested,
              realizedPnlCents: nextRealizedPnl,
              updatedAt: serverTimestamp(),
            });
            if (selectedInvestor?.uid === targetInvestor.uid) {
              setSelectedInvestor({
                ...targetInvestor,
                totalInvestedCents: nextTotalInvested,
                realizedPnlCents: nextRealizedPnl,
              });
              setEditInvestedUsd((nextTotalInvested / 100).toFixed(2));
              setEditRealizedPnlUsd((nextRealizedPnl / 100).toFixed(2));
            }
          }

          const oldActiveQty = orig.status === 'active' ? orig.assetQuantity : 0;
          const newActiveQty = allocationModal.status === 'active' ? assetQuantity : 0;

          if (orig.assetSymbol === allocationModal.assetSymbol) {
            const qtyDelta = newActiveQty - oldActiveQty;
            if (qtyDelta !== 0 || (newActiveQty > 0 && orig.entryPriceUsd !== entryPriceUsd)) {
              const holdingId = `${targetInvestor.uid}_${allocationModal.assetSymbol}`;
              const holdingSnap = await getDoc(doc(db, 'portfolioHoldings', holdingId));
              const existingHolding = holdingSnap.exists() ? (holdingSnap.data() as any) : null;
              if (existingHolding) {
                const nextQty = Math.max(0, existingHolding.quantity + qtyDelta);
                batch.update(doc(db, 'portfolioHoldings', holdingId), {
                  quantity: nextQty,
                  avgCostUsd: entryPriceUsd,
                  updatedAt: serverTimestamp(),
                });
              } else if (newActiveQty > 0) {
                batch.set(doc(db, 'portfolioHoldings', holdingId), {
                  id: holdingId,
                  investorUid: targetInvestor.uid,
                  assetSymbol: allocationModal.assetSymbol,
                  assetName: assetMeta?.name || allocationModal.assetSymbol,
                  quantity: newActiveQty,
                  avgCostUsd: entryPriceUsd,
                  realizedPnlUsdCents: 0,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          } else {
            // Asset symbol changed: subtract from old holding, add to new holding
            if (oldActiveQty > 0) {
              const oldHoldingId = `${targetInvestor.uid}_${orig.assetSymbol}`;
              const oldSnap = await getDoc(doc(db, 'portfolioHoldings', oldHoldingId));
              if (oldSnap.exists()) {
                const oldData = oldSnap.data() as any;
                batch.update(doc(db, 'portfolioHoldings', oldHoldingId), {
                  quantity: Math.max(0, (oldData.quantity || 0) - oldActiveQty),
                  updatedAt: serverTimestamp(),
                });
              }
            }
            if (newActiveQty > 0) {
              const newHoldingId = `${targetInvestor.uid}_${allocationModal.assetSymbol}`;
              const newSnap = await getDoc(doc(db, 'portfolioHoldings', newHoldingId));
              const newData = newSnap.exists() ? (newSnap.data() as any) : null;
              if (newData) {
                const prevQ = newData.quantity || 0;
                const prevA = newData.avgCostUsd || 0;
                const combinedQ = prevQ + newActiveQty;
                const combinedAvg = combinedQ > 0 ? (prevQ * prevA + newActiveQty * entryPriceUsd) / combinedQ : entryPriceUsd;
                batch.update(doc(db, 'portfolioHoldings', newHoldingId), {
                  quantity: combinedQ,
                  avgCostUsd: combinedAvg,
                  updatedAt: serverTimestamp(),
                });
              } else {
                batch.set(doc(db, 'portfolioHoldings', newHoldingId), {
                  id: newHoldingId,
                  investorUid: targetInvestor.uid,
                  assetSymbol: allocationModal.assetSymbol,
                  assetName: assetMeta?.name || allocationModal.assetSymbol,
                  quantity: newActiveQty,
                  avgCostUsd: entryPriceUsd,
                  realizedPnlUsdCents: 0,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }

        const notifId = `notif_alloc_${Date.now()}`;
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          investorUid: targetInvestor.uid,
          category: 'investment',
          title: `Investment Mandate Updated: ${targetProduct.name}`,
          message: `Mandate ${orig.id} updated (${targetProduct.name} · ${assetQuantity.toFixed(6)} ${allocationModal.assetSymbol} · ${formatMoneyCents(amountUsdCents)} · ${allocationModal.status}).`,
          read: false,
          createdAt: serverTimestamp(),
        });

        writeAuditLog(
          batch,
          'investment_admin_updated',
          'investments',
          orig.id,
          `Updated ${orig.id} for ${targetInvestor.email}: product=${targetProduct.name}, asset=${allocationModal.assetSymbol}, amount=${formatMoneyCents(amountUsdCents)}, status=${allocationModal.status} — ${allocationModal.reason.trim()}`
        );

        await batch.commit();
        setAllocationModal(null);
        setBanner({ type: 'success', text: `Updated investment ${orig.id} (${targetProduct.name}) for ${targetInvestor.email}.` });
      }
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to save investment allocation.' });
    } finally {
      setAllocationBusy(false);
    }
  };

  // Investor Account Status Control (Suspend / Reactivate / Restrict)
  const handleUpdateInvestorStatus = async (inv: Investor, nextStatus: Investor['accountStatus']) => {
    if (!isCompliance || !user) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'investors', inv.uid), {
        accountStatus: nextStatus,
        ...(adminNotesInput ? { adminNotes: adminNotesInput } : {}),
        updatedAt: serverTimestamp(),
      });
      writeAuditLog(batch, `investor_${nextStatus}`, 'investors', inv.uid, `Account ${inv.email} set to ${nextStatus}`);
      await batch.commit();
      setSelectedInvestor({ ...inv, accountStatus: nextStatus });
      setEditAccountStatus(nextStatus);
      setBanner({ type: 'success', text: `Investor ${inv.email} status updated to ${nextStatus}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Update failed.' });
    }
  };

  // Save Investment Product Configuration
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !isFinancial || !user) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'investmentProducts', editingProduct.id), {
        ...editingProduct,
        updatedAt: serverTimestamp(),
      });
      writeAuditLog(batch, 'product_updated', 'investmentProducts', editingProduct.id, `Updated ${editingProduct.name}`);
      await batch.commit();
      await refreshCatalog();
      setEditingProduct(null);
      setBanner({ type: 'success', text: `Product ${editingProduct.name} saved.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Product save failed.' });
    }
  };

  // Toggle Supported Asset
  const handleToggleAsset = async (symbol: string, currentEnabled: boolean) => {
    if (!user) return;
    const asset = supportedAssets.find((a) => a.symbol === symbol);
    if (!asset) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'supportedAssets', symbol), {
        ...asset,
        enabled: !currentEnabled,
        updatedAt: serverTimestamp(),
      });
      writeAuditLog(batch, 'asset_toggled', 'supportedAssets', symbol, `${symbol} enabled=${!currentEnabled}`);
      await batch.commit();
      await refreshCatalog();
      setBanner({ type: 'success', text: `${symbol} ${!currentEnabled ? 'enabled' : 'disabled'}.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Asset update failed.' });
    }
  };

  // Add Admin Account (Super Admin Only)
  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuper || !user) return;
    if (!newAdminUid.trim() || !newAdminEmail.trim() || !newAdminName.trim()) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'admins', newAdminUid.trim()), {
        uid: newAdminUid.trim(),
        email: newAdminEmail.trim(),
        displayName: newAdminName.trim(),
        role: newAdminRole,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeAuditLog(batch, 'admin_added', 'admins', newAdminUid.trim(), `Added ${newAdminEmail} as ${newAdminRole}`);
      await batch.commit();
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      setBanner({ type: 'success', text: `Administrator ${newAdminEmail} provisioned.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to add administrator.' });
    }
  };

  // Save Website & Platform Settings (Super Admin)
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuper || !user) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'platformSettings', 'public_config'), {
        id: 'public_config',
        brandName: setBrandName.trim(),
        tagline: setTagline.trim(),
        supportEmail: setSupportEmail.trim(),
        sandboxNotice: setSandboxNotice.trim(),
        termsText: setTerms.trim(),
        privacyText: setPrivacy.trim(),
        riskDisclosureText: setRisk.trim(),
        restrictedCountries: setRestricted
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 50),
        defaultDepositFeePct: Number(setDepFee) || 0,
        defaultWithdrawalRiskThresholdUsd: Number(setRiskThresh) || 10000,
        updatedAt: serverTimestamp(),
      });
      writeAuditLog(batch, 'settings_updated', 'platformSettings', 'public_config', 'Updated global platform configuration');
      await batch.commit();
      await refreshCatalog();
      setBanner({ type: 'success', text: 'Platform settings updated.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Settings update failed.' });
    }
  };

  // Dedicated Admin Login Gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#05080F] text-slate-300 flex items-center justify-center text-sm">
        Verifying administrative session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#05080F] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0D1321] border border-slate-800 rounded-xl p-8 space-y-6">
          <div className="flex items-center gap-3">
            <Lock className="w-6 h-6 text-emerald-400" />
            <div>
              <h1 className="text-xl font-display font-bold text-white">Administrator Control Center</h1>
              <p className="text-xs text-slate-400">Restricted Governance &amp; Custody Operations Portal</p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Access is limited strictly to authorized platform administrators with verified identities and active role assignments.
          </p>

          <button
            type="button"
            disabled={authBusy}
            onClick={async () => {
              setAuthBusy(true);
              try {
                await signInWithGoogle();
              } finally {
                setAuthBusy(false);
              }
            }}
            className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            {authBusy ? 'Authenticating...' : 'Sign In as Administrator'}
          </button>

          <button
            type="button"
            onClick={onExitToPublic}
            className="w-full text-center text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            Return to Public Website
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#05080F] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0D1321] border border-red-500/40 rounded-xl p-8 space-y-5 text-center">
          <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
          <h1 className="text-xl font-display font-bold text-white">Unauthorized Administrator Access</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            The signed-in account (<span className="font-mono text-white">{user.email}</span>) does not hold active administrative privileges.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => signOutUser()}
              className="px-4 py-2 bg-slate-900 border border-slate-700 text-xs text-white rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={onExitToPublic}
              className="px-4 py-2 bg-emerald-600 text-xs font-semibold text-white rounded-lg cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const adminNav: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <Activity className="w-4 h-4" /> },
    { id: 'investors', label: 'Investors', icon: <Users className="w-4 h-4" />, badge: investors.length },
    { id: 'investments', label: 'Investments', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'assets', label: 'Assets', icon: <Coins className="w-4 h-4" /> },
    { id: 'deposits', label: 'Deposits', icon: <Wallet className="w-4 h-4" /> },
    { id: 'withdrawals', label: 'Withdrawals', icon: <Landmark className="w-4 h-4" /> },
    { id: 'kyc', label: 'KYC Verification', icon: <UserCheck className="w-4 h-4" />, badge: stats.pendingKyc },
    { id: 'financials', label: 'Financial Records', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'adjustments', label: 'Adjustments', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'administrators', label: 'Administrators', icon: <UserCog className="w-4 h-4" /> },
    { id: 'reports', label: 'Reports', icon: <FileText className="w-4 h-4" /> },
    { id: 'settings', label: 'Website Settings', icon: <Settings className="w-4 h-4" /> },
    { id: 'audit', label: 'Audit Logs', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  const filteredInvestors = investors.filter((i) => {
    if (!investorSearch.trim()) return true;
    const q = investorSearch.toLowerCase();
    return (
      i.firstName.toLowerCase().includes(q) ||
      i.lastName.toLowerCase().includes(q) ||
      i.email.toLowerCase().includes(q) ||
      i.uid.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#05080F] text-slate-100 flex flex-col lg:flex-row">
      {/* Admin Sidebar */}
      <aside className="lg:w-64 shrink-0 bg-[#0A0F1C] border-b lg:border-b-0 lg:border-r border-slate-800/90 flex flex-col">
        <div className="h-16 px-6 border-b border-slate-800/90 flex items-center justify-between">
          <div className="font-display font-bold text-white text-sm tracking-tight">Admin Control Center</div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible flex-1">
          {adminNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setBanner(null);
              }}
              className={`flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900/50'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.badge ? <span className="font-mono text-[11px] text-emerald-400">{item.badge}</span> : null}
            </button>
          ))}
        </nav>

        <div className="hidden lg:block p-4 border-t border-slate-800/90 space-y-2 text-xs">
          <div className="font-semibold text-white truncate">{adminUser?.displayName || user.email}</div>
          <div className="font-mono text-[11px] text-emerald-400 uppercase">{adminRole?.replace('_', ' ')}</div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full mt-2 py-2 px-3 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-300 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-6 border-b border-slate-800/90 bg-[#05080F] flex items-center justify-between gap-4">
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span>Governance</span>
            <span>/</span>
            <span className="text-white font-medium capitalize">{tab}</span>
            <span>·</span>
            <span className="font-mono text-emerald-400">{adminRole}</span>
          </div>
          <button
            type="button"
            onClick={onExitToPublic}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs text-slate-200 cursor-pointer"
          >
            Exit to Public Site
          </button>
        </header>

        <main className="flex-1 p-6 max-w-[1280px] w-full mx-auto space-y-6">
          {banner && (
            <div
              className={`p-4 rounded-xl border text-xs flex items-center justify-between ${
                banner.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border-red-500/30 text-red-200'
              }`}
            >
              <span>{banner.text}</span>
              <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* DASHBOARD OVERVIEW */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-display font-bold text-white">Platform Operational Overview</h1>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Platform AUM (Cash + Active)', val: formatMoneyCents(stats.platformAumCents) },
                  { label: 'Registered / Verified Investors', val: `${stats.totalInvestors} / ${stats.verifiedInvestors}` },
                  { label: 'Total Verified Deposits', val: formatMoneyCents(stats.totalVerifiedDepositsCents) },
                  { label: 'Approved Withdrawals', val: formatMoneyCents(stats.totalApprovedWithdrawalsCents) },
                  { label: 'Pending KYC Applications', val: String(stats.pendingKyc) },
                  { label: 'Active Investments', val: String(stats.activeInvestmentsCount) },
                  { label: 'Pending Transactions', val: String(stats.pendingTransactions) },
                  { label: 'Platform Fee Revenue', val: formatMoneyCents(stats.platformFeesCents) },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-[#0D1321] border border-slate-800 rounded-xl p-5">
                    <div className="text-xs text-slate-400 mb-1">{kpi.label}</div>
                    <div className="text-xl font-mono font-semibold text-white tabular-nums">{kpi.val}</div>
                  </div>
                ))}
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-800 text-sm font-semibold text-white">
                  Recent Administrative &amp; Compliance Activity
                </div>
                <div className="divide-y divide-slate-800/70 text-xs">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="px-5 py-3 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-mono text-emerald-400">{log.action}</span> ·{' '}
                        <span className="text-slate-200">{log.summary}</span>
                      </div>
                      <div className="font-mono text-slate-500">
                        {log.actorEmail} · {formatTimestamp(log.createdAt)}
                      </div>
                    </div>
                  ))}
                  {auditLogs.length === 0 && (
                    <div className="p-6 text-center text-slate-400">No administrative activity logged yet.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* INVESTORS MANAGEMENT */}
          {tab === 'investors' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-display font-bold text-white">Investor Directory</h1>
                <div className="relative w-72">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search name, email, or UID..."
                    value={investorSearch}
                    onChange={(e) => setInvestorSearch(e.target.value)}
                    className="w-full bg-[#0D1321] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Investor</th>
                      <th className="py-3.5 px-5 font-medium">Country / Type</th>
                      <th className="py-3.5 px-5 font-medium">KYC</th>
                      <th className="py-3.5 px-5 font-medium">Account Status</th>
                      <th className="py-3.5 px-5 font-medium text-right">Cash Balance</th>
                      <th className="py-3.5 px-5 font-medium text-right">Invested</th>
                      <th className="py-3.5 px-5 font-medium text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredInvestors.map((inv) => (
                      <tr key={inv.uid} className="hover:bg-slate-900/40">
                        <td className="py-3.5 px-5">
                          <div className="font-semibold text-white">
                            {inv.firstName} {inv.lastName}
                          </div>
                          <div className="font-mono text-slate-400">{inv.email}</div>
                        </td>
                        <td className="py-3.5 px-5 text-slate-300 capitalize">
                          {inv.country} · {inv.accountType}
                        </td>
                        <td className="py-3.5 px-5 capitalize">
                          <span className={inv.kycStatus === 'approved' ? 'text-emerald-400' : 'text-amber-400'}>
                            {inv.kycStatus.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 capitalize">
                          <span className={inv.accountStatus === 'active' ? 'text-emerald-400' : 'text-red-400'}>
                            {inv.accountStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                          {formatMoneyCents(inv.availableUsdBalanceCents)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-slate-300 tabular-nums">
                          {formatMoneyCents(inv.totalInvestedCents)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => openInvestorInspector(inv)}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded cursor-pointer"
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* INVESTMENTS & PRODUCTS */}
          {tab === 'investments' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-display font-bold text-white">Investment Products &amp; Active Mandates</h1>
                {isFinancial && (
                  <button
                    type="button"
                    onClick={() => openCreateAllocationModal()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Assign Investor Product
                  </button>
                )}
              </div>

              <div className="grid md:grid-cols-3 gap-4">
                {investmentProducts.map((p) => (
                  <div key={p.id} className="bg-[#0D1321] border border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-white text-sm">{p.name}</span>
                      <span className={p.enabled ? 'text-emerald-400' : 'text-slate-500'}>
                        {p.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                    <div className="font-mono text-slate-300">
                      ${p.minAmountUsd.toLocaleString()} – ${p.maxAmountUsd.toLocaleString()}
                    </div>
                    <div className="text-slate-400">
                      Mgmt Fee: {p.managementFeePct}% · Perf Fee: {p.performanceFeePct}% · {p.lockPeriodDays}d
                    </div>
                    {isFinancial && (
                      <button
                        type="button"
                        onClick={() => setEditingProduct({ ...p })}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded cursor-pointer"
                      >
                        Configure Product
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
                  <span className="text-sm font-semibold text-white">Investor Allocations ({investments.length})</span>
                  {isFinancial && (
                    <button
                      type="button"
                      onClick={() => openCreateAllocationModal()}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Allocation
                    </button>
                  )}
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3 px-5 font-medium">ID</th>
                      <th className="py-3 px-5 font-medium">Investor</th>
                      <th className="py-3 px-5 font-medium">Package</th>
                      <th className="py-3 px-5 font-medium">Asset Units</th>
                      <th className="py-3 px-5 font-medium text-right">Amount</th>
                      <th className="py-3 px-5 font-medium text-right">Realized P&amp;L</th>
                      <th className="py-3 px-5 font-medium">Status</th>
                      {isFinancial && <th className="py-3 px-5 font-medium text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {investments.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-5 font-mono text-slate-400">{inv.id}</td>
                        <td className="py-3 px-5 text-white">{investorMap.get(inv.investorUid)?.email || inv.investorUid}</td>
                        <td className="py-3 px-5 text-slate-300">{inv.productName}</td>
                        <td className="py-3 px-5 font-mono text-slate-300">
                          {inv.assetQuantity.toFixed(6)} {inv.assetSymbol}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-white tabular-nums">
                          {formatMoneyCents(inv.amountUsdCents)}
                        </td>
                        <td
                          className={`py-3 px-5 text-right font-mono tabular-nums ${
                            inv.realizedPnlUsdCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {formatMoneyCents(inv.realizedPnlUsdCents)}
                        </td>
                        <td className="py-3 px-5 capitalize text-emerald-400">{inv.status}</td>
                        {isFinancial && (
                          <td className="py-3 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => openEditAllocationModal(inv)}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUPPORTED ASSETS */}
          {tab === 'assets' && (
            <div className="space-y-5">
              <h1 className="text-2xl font-display font-bold text-white">Supported Cryptocurrency Assets</h1>
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Asset</th>
                      <th className="py-3.5 px-5 font-medium">Live Price</th>
                      <th className="py-3.5 px-5 font-medium">Networks</th>
                      <th className="py-3.5 px-5 font-medium text-right">Min Deposit</th>
                      <th className="py-3.5 px-5 font-medium text-right">Wd Fee</th>
                      <th className="py-3.5 px-5 font-medium">Status</th>
                      <th className="py-3.5 px-5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {supportedAssets.map((a) => (
                      <tr key={a.symbol}>
                        <td className="py-3.5 px-5 font-semibold text-white">
                          {a.name} ({a.symbol})
                        </td>
                        <td className="py-3.5 px-5 font-mono text-slate-300 tabular-nums">
                          {formatUsd(marketMap.get(a.symbol) || 0)}
                        </td>
                        <td className="py-3.5 px-5 text-slate-400">{a.networks.join(', ')}</td>
                        <td className="py-3.5 px-5 text-right font-mono text-slate-300">
                          {a.minDeposit} {a.symbol}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-slate-300">
                          {a.withdrawalFee} {a.symbol}
                        </td>
                        <td className="py-3.5 px-5">
                          <span className={a.enabled ? 'text-emerald-400' : 'text-red-400'}>
                            {a.enabled ? 'Enabled' : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleAsset(a.symbol, a.enabled)}
                            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded cursor-pointer"
                          >
                            {a.enabled ? 'Disable' : 'Enable'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* DEPOSIT MANAGEMENT */}
          {tab === 'deposits' && (
            <div className="space-y-5">
              <h1 className="text-2xl font-display font-bold text-white">Deposit Verification Queue</h1>
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Investor</th>
                      <th className="py-3.5 px-5 font-medium">Asset &amp; Tx Hash</th>
                      <th className="py-3.5 px-5 font-medium text-right">Amount</th>
                      <th className="py-3.5 px-5 font-medium">Status</th>
                      <th className="py-3.5 px-5 font-medium text-right">Verification Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="py-3.5 px-5">
                          <div className="text-white">{investorMap.get(d.investorUid)?.email || d.investorUid}</div>
                          <div className="text-slate-500 font-mono">{formatTimestamp(d.createdAt)}</div>
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="text-white font-semibold">
                            {d.amountCrypto} {d.assetSymbol} ({d.network})
                          </div>
                          <div className="font-mono text-slate-400 truncate max-w-xs">{d.txHash || 'Awaiting tx hash'}</div>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                          {formatMoneyCents(d.amountUsdCents)}
                        </td>
                        <td className="py-3.5 px-5 capitalize text-slate-200">{d.status.replace('_', ' ')}</td>
                        <td className="py-3.5 px-5 text-right space-x-2">
                          {isFinancial && d.status !== 'verified' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleVerifyDeposit(d)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-semibold cursor-pointer"
                              >
                                Verify &amp; Credit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleFlagDeposit(d)}
                                className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 rounded cursor-pointer"
                              >
                                Flag
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* WITHDRAWAL MANAGEMENT */}
          {tab === 'withdrawals' && (
            <div className="space-y-5">
              <h1 className="text-2xl font-display font-bold text-white">Withdrawal Approval &amp; Risk Queue</h1>
              <div className="space-y-4">
                {withdrawals.map((w) => (
                  <div key={w.id} className="bg-[#0D1321] border border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap justify-between gap-4">
                      <div>
                        <div className="font-semibold text-white text-sm">
                          {investorMap.get(w.investorUid)?.email || w.investorUid} · {formatMoneyCents(w.amountUsdCents)} ({w.assetSymbol})
                        </div>
                        <div className="font-mono text-slate-400 mt-1">
                          To: {w.destinationAddress} ({w.network}) · Risk: <span className="uppercase">{w.riskScore}</span> · 2FA:{' '}
                          {w.twoFactorVerified ? 'Verified' : 'Not Used'}
                        </div>
                      </div>
                      <span className="capitalize font-semibold text-emerald-400">{w.status}</span>
                    </div>

                    {isFinancial && (w.status === 'pending' || w.status === 'approved') && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                        <input
                          type="text"
                          placeholder="Settlement Tx Hash (optional)"
                          value={wdTxHash[w.id] || ''}
                          onChange={(e) => setWdTxHash((p) => ({ ...p, [w.id]: e.target.value }))}
                          className="bg-[#070B14] border border-slate-800 rounded px-3 py-1.5 font-mono text-white w-56"
                        />
                        <input
                          type="text"
                          placeholder="Rejection reason (required if rejecting)"
                          value={wdReason[w.id] || ''}
                          onChange={(e) => setWdReason((p) => ({ ...p, [w.id]: e.target.value }))}
                          className="bg-[#070B14] border border-slate-800 rounded px-3 py-1.5 text-white flex-1 min-w-[200px]"
                        />
                        {w.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleWithdrawalAction(w, 'approved')}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleWithdrawalAction(w, 'completed')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded cursor-pointer"
                        >
                          Mark Completed
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWithdrawalAction(w, 'rejected')}
                          className="px-3 py-1.5 bg-red-600/20 border border-red-500/40 text-red-300 rounded cursor-pointer"
                        >
                          Reject &amp; Refund
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {withdrawals.length === 0 && (
                  <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                    No withdrawal requests found.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* KYC VERIFICATION */}
          {tab === 'kyc' && (
            <div className="space-y-5">
              <h1 className="text-2xl font-display font-bold text-white">KYC / KYB Compliance Review</h1>
              <div className="space-y-4">
                {kycApps.map((k) => (
                  <div key={k.id} className="bg-[#0D1321] border border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {k.investorName} ({k.investorEmail})
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          {k.documentType.replace('_', ' ')} · {k.documentNumberMasked} · Issuing: {k.issuingCountry} · Tax:{' '}
                          {k.taxResidencyCountry} · DOB: {k.dateOfBirth}
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          Source of Funds: {k.sourceOfFunds} · Ref: <span className="font-mono text-slate-200">{k.documentReference}</span>
                        </div>
                      </div>
                      <span className="capitalize font-semibold text-amber-400">{k.status.replace('_', ' ')}</span>
                    </div>

                    {isCompliance && k.status !== 'approved' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                        <input
                          type="text"
                          placeholder="Compliance review note / rejection reason..."
                          value={kycNotes[k.id] || ''}
                          onChange={(e) => setKycNotes((p) => ({ ...p, [k.id]: e.target.value }))}
                          className="bg-[#070B14] border border-slate-800 rounded px-3 py-1.5 text-white flex-1 min-w-[220px]"
                        />
                        <button
                          type="button"
                          onClick={() => handleKycDecision(k, 'approved')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded cursor-pointer"
                        >
                          Approve KYC
                        </button>
                        <button
                          type="button"
                          onClick={() => handleKycDecision(k, 'more_info_required')}
                          className="px-3 py-1.5 bg-amber-600/20 border border-amber-500/40 text-amber-300 rounded cursor-pointer"
                        >
                          Request Info
                        </button>
                        <button
                          type="button"
                          onClick={() => handleKycDecision(k, 'rejected')}
                          className="px-3 py-1.5 bg-red-600/20 border border-red-500/40 text-red-300 rounded cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {kycApps.length === 0 && (
                  <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                    No KYC submissions yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* FINANCIAL RECORDS */}
          {tab === 'financials' && (
            <div className="space-y-5">
              <div className="flex justify-between items-center">
                <h1 className="text-2xl font-display font-bold text-white">Global Financial Ledger</h1>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'meridian-global-ledger.csv',
                      ['Timestamp', 'Investor UID', 'Type', 'Asset', 'Amount USD', 'Balance After USD', 'Description'],
                      ledger.map((e) => [
                        formatTimestamp(e.createdAt),
                        e.investorUid,
                        e.entryType,
                        e.assetSymbol,
                        (e.amountUsdCents / 100).toFixed(2),
                        (e.balanceAfterCents / 100).toFixed(2),
                        e.description,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white rounded-lg cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export Ledger CSV
                </button>
              </div>
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3 px-5 font-medium">Timestamp</th>
                      <th className="py-3 px-5 font-medium">Investor</th>
                      <th className="py-3 px-5 font-medium">Type</th>
                      <th className="py-3 px-5 font-medium">Description</th>
                      <th className="py-3 px-5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {ledger.map((e) => (
                      <tr key={e.id}>
                        <td className="py-3 px-5 font-mono text-slate-400">{formatTimestamp(e.createdAt)}</td>
                        <td className="py-3 px-5 text-white">{investorMap.get(e.investorUid)?.email || e.investorUid}</td>
                        <td className="py-3 px-5 capitalize text-slate-300">{e.entryType.replace('_', ' ')}</td>
                        <td className="py-3 px-5 text-slate-300">{e.description}</td>
                        <td
                          className={`py-3 px-5 text-right font-mono tabular-nums ${
                            e.amountUsdCents >= 0 ? 'text-emerald-400' : 'text-slate-200'
                          }`}
                        >
                          {formatMoneyCents(e.amountUsdCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CONTROLLED ADJUSTMENTS */}
          {tab === 'adjustments' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-display font-bold text-white">Controlled Account Adjustments</h1>

              {isFinancial && (
                <form
                  onSubmit={handleCreateAdjustment}
                  className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4 max-w-3xl"
                >
                  <div className="text-sm font-semibold text-white">Record Authorized Financial Adjustment</div>
                  <p className="text-xs text-slate-400">
                    Every balance or realized P&amp;L adjustment requires a documented reason, category, supporting reference, and writes an immutable audit entry. Adjustments &ge; $10,000 by non-Super-Admins require second Super Admin approval.
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Target Investor</label>
                      <select
                        required
                        value={adjInvestorUid}
                        onChange={(e) => setAdjInvestorUid(e.target.value)}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                      >
                        <option value="">Select investor...</option>
                        {investors.map((i) => (
                          <option key={i.uid} value={i.uid}>
                            {i.firstName} {i.lastName} ({i.email}) — Bal: {formatMoneyCents(i.availableUsdBalanceCents)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Adjustment Category</label>
                      <select
                        value={adjCategory}
                        onChange={(e) => setAdjCategory(e.target.value as any)}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                      >
                        <option value="deposit_reconciliation">Deposit Reconciliation</option>
                        <option value="balance_reconciliation">Balance Reconciliation</option>
                        <option value="fee_rebate">Fee Rebate</option>
                        <option value="fee_charge">Authorized Fee Charge</option>
                        <option value="realized_pnl_settlement">Realized P&amp;L Settlement</option>
                        <option value="portfolio_correction">Portfolio Correction</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Adjustment Delta (USD, +/-)</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={adjDeltaUsd}
                        onChange={(e) => setAdjDeltaUsd(e.target.value)}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Supporting Reference / Ticket ID</label>
                      <input
                        type="text"
                        placeholder="RECON-2026-001"
                        value={adjRef}
                        onChange={(e) => setAdjRef(e.target.value)}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Mandatory Documented Reason</label>
                    <textarea
                      rows={2}
                      required
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={adjBusy}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {adjBusy ? 'Applying...' : 'Submit Documented Adjustment'}
                  </button>
                </form>
              )}

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3 px-5 font-medium">Date</th>
                      <th className="py-3 px-5 font-medium">Investor</th>
                      <th className="py-3 px-5 font-medium">Category &amp; Reason</th>
                      <th className="py-3 px-5 font-medium text-right">Previous -&gt; New</th>
                      <th className="py-3 px-5 font-medium">Admin / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {adjustments.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 px-5 font-mono text-slate-400">{formatTimestamp(a.createdAt)}</td>
                        <td className="py-3 px-5 text-white">{investorMap.get(a.investorUid)?.email || a.investorUid}</td>
                        <td className="py-3 px-5">
                          <div className="capitalize text-white font-medium">{a.category.replace('_', ' ')}</div>
                          <div className="text-slate-400">{a.reason}</div>
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-slate-200 tabular-nums">
                          {formatMoneyCents(a.previousValueCents)} -&gt; {formatMoneyCents(a.newValueCents)}
                        </td>
                        <td className="py-3 px-5">
                          <div className="text-slate-400">{a.adminEmail}</div>
                          <div className="capitalize text-emerald-400">{a.status.replace('_', ' ')}</div>
                          {isSuper && a.status === 'pending_second_approval' && (
                            <div className="flex gap-2 mt-1">
                              <button
                                type="button"
                                onClick={() => handleApproveQueuedAdjustment(a, true)}
                                className="px-2 py-1 bg-emerald-600 text-white rounded cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveQueuedAdjustment(a, false)}
                                className="px-2 py-1 bg-red-600/30 text-red-200 rounded cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ADMINISTRATORS (SUPER ADMIN) */}
          {tab === 'administrators' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-display font-bold text-white">Administrator Roles &amp; Permissions</h1>

              {isSuper && (
                <form
                  onSubmit={handleAddAdmin}
                  className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4 max-w-2xl"
                >
                  <div className="text-sm font-semibold text-white">Authorize Administrator Account</div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Firebase User UID"
                      value={newAdminUid}
                      onChange={(e) => setNewAdminUid(e.target.value)}
                      className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Admin Email"
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Display Name"
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                      className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={newAdminRole}
                      onChange={(e) => setNewAdminRole(e.target.value as AdminRole)}
                      className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                    >
                      <option value="super_admin">Super Administrator</option>
                      <option value="financial_admin">Financial Administrator</option>
                      <option value="compliance_admin">Compliance Administrator</option>
                      <option value="support_admin">Support Administrator</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Provision Administrator
                  </button>
                </form>
              )}

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3 px-5 font-medium">Administrator</th>
                      <th className="py-3 px-5 font-medium">Role</th>
                      <th className="py-3 px-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {admins.map((a) => (
                      <tr key={a.uid}>
                        <td className="py-3 px-5">
                          <div className="font-semibold text-white">{a.displayName}</div>
                          <div className="font-mono text-slate-400">{a.email} · {a.uid}</div>
                        </td>
                        <td className="py-3 px-5 font-mono text-emerald-400">{a.role}</td>
                        <td className="py-3 px-5 capitalize text-slate-200">{a.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* REPORTS & SUPPORT TICKETS */}
          {tab === 'reports' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-display font-bold text-white">Reconciliation Reports &amp; Support Desk</h1>
              <div className="grid sm:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'investors-compliance-report.csv',
                      ['UID', 'Name', 'Email', 'Country', 'KYC', 'Account Status', 'Cash USD', 'Invested USD'],
                      investors.map((i) => [
                        i.uid,
                        `${i.firstName} ${i.lastName}`,
                        i.email,
                        i.country,
                        i.kycStatus,
                        i.accountStatus,
                        (i.availableUsdBalanceCents / 100).toFixed(2),
                        (i.totalInvestedCents / 100).toFixed(2),
                      ])
                    )
                  }
                  className="bg-[#0D1321] border border-slate-800 hover:border-slate-700 rounded-xl p-5 text-left space-y-2 cursor-pointer"
                >
                  <Download className="w-5 h-5 text-emerald-400" />
                  <div className="text-sm font-semibold text-white">Investor &amp; KYC Roster CSV</div>
                  <div className="text-xs text-slate-400">Export full investor balances and KYC states.</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'deposits-reconciliation.csv',
                      ['Deposit ID', 'Investor UID', 'Asset', 'Network', 'Amount USD', 'Tx Hash', 'Status'],
                      deposits.map((d) => [
                        d.id,
                        d.investorUid,
                        d.assetSymbol,
                        d.network,
                        (d.amountUsdCents / 100).toFixed(2),
                        d.txHash,
                        d.status,
                      ])
                    )
                  }
                  className="bg-[#0D1321] border border-slate-800 hover:border-slate-700 rounded-xl p-5 text-left space-y-2 cursor-pointer"
                >
                  <Download className="w-5 h-5 text-emerald-400" />
                  <div className="text-sm font-semibold text-white">Deposit Reconciliation CSV</div>
                  <div className="text-xs text-slate-400">Export blockchain deposit hashes and confirmation status.</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'withdrawals-report.csv',
                      ['Withdrawal ID', 'Investor UID', 'Asset', 'Destination', 'Net USD', 'Risk', 'Status'],
                      withdrawals.map((w) => [
                        w.id,
                        w.investorUid,
                        w.assetSymbol,
                        w.destinationAddress,
                        (w.netAmountUsdCents / 100).toFixed(2),
                        w.riskScore,
                        w.status,
                      ])
                    )
                  }
                  className="bg-[#0D1321] border border-slate-800 hover:border-slate-700 rounded-xl p-5 text-left space-y-2 cursor-pointer"
                >
                  <Download className="w-5 h-5 text-emerald-400" />
                  <div className="text-sm font-semibold text-white">Withdrawal Risk Report CSV</div>
                  <div className="text-xs text-slate-400">Export withdrawal approvals, rejections, and risk levels.</div>
                </button>
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-white">Investor Support Desk ({tickets.length})</h2>
                {tickets.map((t) => (
                  <div key={t.id} className="p-4 rounded-lg bg-[#070B14] border border-slate-800 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">
                        {t.subject} — {t.investorEmail}
                      </span>
                      <span className="capitalize text-emerald-400">{t.status}</span>
                    </div>
                    <p className="text-slate-300">{t.message}</p>
                    <div className="flex gap-2 pt-2">
                      <input
                        type="text"
                        placeholder="Write support desk reply..."
                        value={ticketReplies[t.id] || ''}
                        onChange={(e) => setTicketReplies((p) => ({ ...p, [t.id]: e.target.value }))}
                        className="bg-[#0D1321] border border-slate-800 rounded px-3 py-1.5 text-white flex-1"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'supportTickets', t.id), {
                            adminReply: ticketReplies[t.id] || 'Resolved by Support Desk',
                            status: 'resolved',
                            updatedAt: serverTimestamp(),
                          });
                          setBanner({ type: 'success', text: `Support ticket ${t.id} resolved.` });
                        }}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded cursor-pointer"
                      >
                        Reply &amp; Resolve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* WEBSITE SETTINGS */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4 max-w-3xl">
              <h1 className="text-xl font-display font-bold text-white">Platform Branding, Fees &amp; Legal Disclosures</h1>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Brand Name</label>
                  <input
                    type="text"
                    value={setBrandName}
                    onChange={(e) => setSetBrandName(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Compliance / Support Email</label>
                  <input
                    type="email"
                    value={setSupportEmail}
                    onChange={(e) => setSetSupportEmail(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sandbox Custody &amp; Test Mode Notice</label>
                <textarea
                  rows={2}
                  value={setSandboxNotice}
                  onChange={(e) => setSetSandboxNotice(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Restricted Countries (comma-separated)</label>
                <input
                  type="text"
                  value={setRestricted}
                  onChange={(e) => setSetRestricted(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Default Deposit Fee (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={setDepFee}
                    onChange={(e) => setSetDepFee(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">High-Risk Withdrawal Threshold (USD)</label>
                  <input
                    type="number"
                    value={setRiskThresh}
                    onChange={(e) => setSetRiskThresh(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Risk Disclosure</label>
                <textarea
                  rows={3}
                  value={setRisk}
                  onChange={(e) => setSetRisk(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Terms &amp; Conditions</label>
                <textarea
                  rows={3}
                  value={setTerms}
                  onChange={(e) => setSetTerms(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Privacy Policy</label>
                <textarea
                  rows={3}
                  value={setPrivacy}
                  onChange={(e) => setSetPrivacy(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              {isSuper && (
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Save Platform Settings
                </button>
              )}
            </form>
          )}

          {/* AUDIT LOGS */}
          {tab === 'audit' && (
            <div className="space-y-5">
              <h1 className="text-2xl font-display font-bold text-white">Immutable Administrative Audit Trail</h1>
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3 px-5 font-medium">Timestamp</th>
                      <th className="py-3 px-5 font-medium">Actor</th>
                      <th className="py-3 px-5 font-medium">Action</th>
                      <th className="py-3 px-5 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {auditLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-3 px-5 font-mono text-slate-400 whitespace-nowrap">{formatTimestamp(l.createdAt)}</td>
                        <td className="py-3 px-5 text-white">
                          {l.actorEmail} ({l.actorRole})
                        </td>
                        <td className="py-3 px-5 font-mono text-emerald-400">{l.action}</td>
                        <td className="py-3 px-5 text-slate-300">{l.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Investor Inspector & Direct Financial Editor Modal */}
      {selectedInvestor && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0D1321] border border-slate-800 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-display font-bold text-white">
                  {selectedInvestor.firstName} {selectedInvestor.lastName}
                </h3>
                <div className="text-xs font-mono text-slate-400">
                  {selectedInvestor.email} · {selectedInvestor.uid}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvestor(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#070B14] border border-slate-800 rounded-lg p-3.5">
              <div>
                <div className="text-slate-500">Country</div>
                <div className="text-white font-medium mt-0.5">{selectedInvestor.country}</div>
              </div>
              <div>
                <div className="text-slate-500">Phone</div>
                <div className="text-white font-mono mt-0.5">{selectedInvestor.phone}</div>
              </div>
              <div>
                <div className="text-slate-500">Account Type</div>
                <div className="text-white capitalize mt-0.5">{selectedInvestor.accountType}</div>
              </div>
              <div>
                <div className="text-slate-500">2FA Status</div>
                <div className="text-emerald-400 mt-0.5">{selectedInvestor.twoFactorEnabled ? 'Enabled' : 'Disabled'}</div>
              </div>
            </div>

            <form onSubmit={handleSaveInvestorProfile} className="space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Edit Investor Balance, Total Invested &amp; Status
              </div>

              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Cash Balance (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    disabled={!isFinancial}
                    value={editBalanceUsd}
                    onChange={(e) => setEditBalanceUsd(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 font-mono text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Total Invested (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    disabled={!isFinancial}
                    value={editInvestedUsd}
                    onChange={(e) => setEditInvestedUsd(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 font-mono text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Realized P&amp;L (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={!isFinancial}
                    value={editRealizedPnlUsd}
                    onChange={(e) => setEditRealizedPnlUsd(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 font-mono text-white disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">KYC Verification Status</label>
                  <select
                    disabled={!isCompliance}
                    value={editKycStatus}
                    onChange={(e) => setEditKycStatus(e.target.value as Investor['kycStatus'])}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-white disabled:opacity-60"
                  >
                    <option value="unverified">Unverified</option>
                    <option value="pending_review">Pending Review</option>
                    <option value="approved">Approved</option>
                    <option value="more_info_required">More Info Required</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Account Status</label>
                  <select
                    disabled={!isCompliance}
                    value={editAccountStatus}
                    onChange={(e) => setEditAccountStatus(e.target.value as Investor['accountStatus'])}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-white disabled:opacity-60"
                  >
                    <option value="active">Active</option>
                    <option value="restricted">Restricted</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-400 mb-1">Audit / Reconciliation Reason (recorded in Ledger &amp; Audit Log)</label>
                <input
                  type="text"
                  value={editInvestorReason}
                  onChange={(e) => setEditInvestorReason(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-white"
                  placeholder="Document reason for balance or investment adjustment..."
                />
              </div>

              <div className="text-xs">
                <label className="block text-slate-400 mb-1">Internal Administrative Notes</label>
                <textarea
                  rows={2}
                  value={adminNotesInput}
                  onChange={(e) => setAdminNotesInput(e.target.value)}
                  className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {isCompliance && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateInvestorStatus(selectedInvestor, 'active')}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs rounded-lg cursor-pointer"
                    >
                      Quick Activate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateInvestorStatus(selectedInvestor, 'restricted')}
                      className="px-3 py-1.5 bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs rounded-lg cursor-pointer"
                    >
                      Restrict
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateInvestorStatus(selectedInvestor, 'suspended')}
                      className="px-3 py-1.5 bg-red-600/20 border border-red-500/40 text-red-300 text-xs rounded-lg cursor-pointer"
                    >
                      Suspend
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={investorSaveBusy}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer ml-auto"
                >
                  {investorSaveBusy ? 'Saving Changes...' : 'Save Investor Changes'}
                </button>
              </div>
            </form>

            {/* Selected Investor's Product Allocations */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Investor Product Allocations ({investments.filter((x) => x.investorUid === selectedInvestor.uid).length})
                </div>
                {isFinancial && (
                  <button
                    type="button"
                    onClick={() => openCreateAllocationModal(selectedInvestor.uid)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Assign Product
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto">
                {investments
                  .filter((x) => x.investorUid === selectedInvestor.uid)
                  .map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-lg bg-[#070B14] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">
                          {inv.productName} · {inv.assetSymbol}
                        </div>
                        <div className="font-mono text-slate-400">
                          {inv.assetQuantity.toFixed(6)} {inv.assetSymbol} · {formatMoneyCents(inv.amountUsdCents)} ·{' '}
                          <span className="capitalize text-emerald-400">{inv.status}</span>
                        </div>
                      </div>
                      {isFinancial && (
                        <button
                          type="button"
                          onClick={() => openEditAllocationModal(inv)}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit Product
                        </button>
                      )}
                    </div>
                  ))}
                {investments.filter((x) => x.investorUid === selectedInvestor.uid).length === 0 && (
                  <div className="text-xs text-slate-500 py-2">
                    No product allocations recorded for this investor yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Investor Product Allocation Editor / Creator Modal */}
      {allocationModal && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAllocation}
            className="bg-[#0D1321] border border-slate-800 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold text-white">
                {allocationModal.mode === 'create'
                  ? 'Assign Product Allocation to Investor'
                  : `Edit Product Allocation (${allocationModal.original?.id})`}
              </h3>
              <button
                type="button"
                onClick={() => setAllocationModal(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Investor</label>
                {allocationModal.mode === 'create' ? (
                  <select
                    value={allocationModal.investorUid}
                    onChange={(e) => setAllocationModal({ ...allocationModal, investorUid: e.target.value })}
                    className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                  >
                    {investors.map((inv) => (
                      <option key={inv.uid} value={inv.uid}>
                        {inv.firstName} {inv.lastName} ({inv.email}) — Bal {formatMoneyCents(inv.availableUsdBalanceCents)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-slate-200 font-mono">
                    {investorMap.get(allocationModal.investorUid)?.email || allocationModal.investorUid}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Investment Product / Tier</label>
                <select
                  value={allocationModal.productId}
                  onChange={(e) => {
                    const nextProd = investmentProducts.find((p) => p.id === e.target.value);
                    const amt = Number(allocationModal.amountUsd) || 0;
                    const fee = nextProd ? ((amt * nextProd.managementFeePct) / 100).toFixed(2) : allocationModal.feeUsd;
                    setAllocationModal({
                      ...allocationModal,
                      productId: e.target.value,
                      feeUsd: fee,
                    });
                  }}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                >
                  {investmentProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (${p.minAmountUsd.toLocaleString()}–${p.maxAmountUsd.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Cryptocurrency Asset</label>
                <select
                  value={allocationModal.assetSymbol}
                  onChange={(e) => {
                    const sym = e.target.value;
                    const px = marketMap.get(sym) || Number(allocationModal.entryPriceUsd) || 1;
                    const net = Math.max(0, (Number(allocationModal.amountUsd) || 0) - (Number(allocationModal.feeUsd) || 0));
                    setAllocationModal({
                      ...allocationModal,
                      assetSymbol: sym,
                      entryPriceUsd: String(px),
                      assetQuantity: px > 0 ? (net / px).toFixed(8) : allocationModal.assetQuantity,
                    });
                  }}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                >
                  {supportedAssets.map((a) => (
                    <option key={a.symbol} value={a.symbol}>
                      {a.name} ({a.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Invested Amount (USD, $100–$1M)</label>
                <input
                  type="number"
                  step="0.01"
                  min={100}
                  max={1000000}
                  value={allocationModal.amountUsd}
                  onChange={(e) => setAllocationModal({ ...allocationModal, amountUsd: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Management Fee (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={allocationModal.feeUsd}
                  onChange={(e) => setAllocationModal({ ...allocationModal, feeUsd: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-400">Entry Price (USD)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const px = marketMap.get(allocationModal.assetSymbol);
                      if (!px) return;
                      const net = Math.max(0, (Number(allocationModal.amountUsd) || 0) - (Number(allocationModal.feeUsd) || 0));
                      setAllocationModal({
                        ...allocationModal,
                        entryPriceUsd: String(px),
                        assetQuantity: (net / px).toFixed(8),
                      });
                    }}
                    className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    Use Live Spot
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min={0.000001}
                  value={allocationModal.entryPriceUsd}
                  onChange={(e) => setAllocationModal({ ...allocationModal, entryPriceUsd: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-400">Asset Quantity ({allocationModal.assetSymbol})</label>
                  <button
                    type="button"
                    onClick={() => {
                      const px = Number(allocationModal.entryPriceUsd) || 0;
                      const net = Math.max(0, (Number(allocationModal.amountUsd) || 0) - (Number(allocationModal.feeUsd) || 0));
                      if (px > 0 && net > 0) {
                        setAllocationModal({ ...allocationModal, assetQuantity: (net / px).toFixed(8) });
                      }
                    }}
                    className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    Recalculate
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min={0.00000001}
                  value={allocationModal.assetQuantity}
                  onChange={(e) => setAllocationModal({ ...allocationModal, assetQuantity: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Realized P&amp;L (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  value={allocationModal.realizedPnlUsd}
                  onChange={(e) => setAllocationModal({ ...allocationModal, realizedPnlUsd: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Allocation Status</label>
                <select
                  value={allocationModal.status}
                  onChange={(e) =>
                    setAllocationModal({ ...allocationModal, status: e.target.value as Investment['status'] })
                  }
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                >
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-300 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allocationModal.syncInvestorTotals}
                  onChange={(e) =>
                    setAllocationModal({ ...allocationModal, syncInvestorTotals: e.target.checked })
                  }
                  className="accent-emerald-600"
                />
                Sync Investor Total Invested &amp; Portfolio Holdings automatically
              </label>
              {allocationModal.mode === 'create' && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allocationModal.deductCashBalance}
                    onChange={(e) =>
                      setAllocationModal({ ...allocationModal, deductCashBalance: e.target.checked })
                    }
                    className="accent-emerald-600"
                  />
                  Deduct invested amount from investor&apos;s available cash balance
                </label>
              )}
            </div>

            <div className="text-xs">
              <label className="block text-slate-400 mb-1">Audit Reason</label>
              <input
                type="text"
                required
                value={allocationModal.reason}
                onChange={(e) => setAllocationModal({ ...allocationModal, reason: e.target.value })}
                className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAllocationModal(null)}
                className="px-4 py-2 bg-slate-900 border border-slate-700 text-xs text-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={allocationBusy}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {allocationBusy
                  ? 'Saving...'
                  : allocationModal.mode === 'create'
                  ? 'Assign Allocation'
                  : 'Save Allocation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product Config Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-[#0D1321] border border-slate-800 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold text-white">Configure {editingProduct.name}</h3>
              <button type="button" onClick={() => setEditingProduct(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Package Name</label>
                <input
                  type="text"
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Lock Horizon (Days)</label>
                <input
                  type="number"
                  value={editingProduct.lockPeriodDays}
                  onChange={(e) => setEditingProduct({ ...editingProduct, lockPeriodDays: Number(e.target.value) })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Min USD ($100+)</label>
                <input
                  type="number"
                  min={100}
                  value={editingProduct.minAmountUsd}
                  onChange={(e) => setEditingProduct({ ...editingProduct, minAmountUsd: Number(e.target.value) })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Max USD (&le;$1,000,000)</label>
                <input
                  type="number"
                  max={1000000}
                  value={editingProduct.maxAmountUsd}
                  onChange={(e) => setEditingProduct({ ...editingProduct, maxAmountUsd: Number(e.target.value) })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Management Fee (%)</label>
                <input
                  type="number"
                  step="0.05"
                  value={editingProduct.managementFeePct}
                  onChange={(e) => setEditingProduct({ ...editingProduct, managementFeePct: Number(e.target.value) })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Performance Fee (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={editingProduct.performanceFeePct}
                  onChange={(e) => setEditingProduct({ ...editingProduct, performanceFeePct: Number(e.target.value) })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1">Risk Profile</label>
                <select
                  value={editingProduct.riskProfile}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      riskProfile: e.target.value as InvestmentProduct['riskProfile'],
                    })
                  }
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                >
                  <option value="Conservative">Conservative</option>
                  <option value="Balanced">Balanced</option>
                  <option value="Growth">Growth</option>
                  <option value="Institutional">Institutional</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1">Investment Terms Summary</label>
                <textarea
                  rows={2}
                  value={editingProduct.termsSummary}
                  onChange={(e) => setEditingProduct({ ...editingProduct, termsSummary: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1">Outcome Methodology Note</label>
                <textarea
                  rows={2}
                  value={editingProduct.methodologyNote}
                  onChange={(e) => setEditingProduct({ ...editingProduct, methodologyNote: e.target.value })}
                  className="w-full bg-[#070B14] border border-slate-800 rounded px-3 py-2 text-white"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editingProduct.enabled}
                onChange={(e) => setEditingProduct({ ...editingProduct, enabled: e.target.checked })}
                className="accent-emerald-600"
              />
              Package Enabled for New Allocations
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 bg-slate-900 border border-slate-700 text-xs text-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Save Package
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
