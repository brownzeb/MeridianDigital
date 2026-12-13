import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LogOut,
  PieChart,
  Search,
  Shield,
  ShieldAlert,
  TrendingUp,
  User,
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
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { ASSET_COLORS, INTERNATIONAL_COUNTRIES } from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  downloadCsv,
  formatCryptoQty,
  formatMoneyCents,
  formatTimestamp,
  formatUsd,
  validateWalletAddress,
} from '../lib/formatters';
import type {
  CurrencyCode,
  DepositRecord,
  Investment,
  KycApplication,
  LedgerEntry,
  LoginHistoryEntry,
  PlatformNotification,
  PortfolioHolding,
  SupportTicket,
  WithdrawalRecord,
} from '../types/platform';
import { PortfolioAllocationChart } from './Charts';
import { CryptoLogo } from './CryptoLogo';
import { QrCodeDisplay } from './QrCodeDisplay';

type InvestorTab =
  | 'overview'
  | 'portfolio'
  | 'investments'
  | 'deposit'
  | 'withdraw'
  | 'transactions'
  | 'notifications'
  | 'profile'
  | 'security'
  | 'support';

interface InvestorDashboardProps {
  onBackToPublic: () => void;
}

export const InvestorDashboard: React.FC<InvestorDashboardProps> = ({ onBackToPublic }) => {
  const {
    user,
    authReady,
    investor,
    markets,
    fxRates,
    supportedAssets,
    investmentProducts,
    platformSettings,
    signOutUser,
  } = useAuth();

  const [tab, setTab] = useState<InvestorTab>('overview');
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>(investor?.preferredCurrency || 'USD');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Live Investor Subscribed Records
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [kycApps, setKycApps] = useState<KycApplication[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Investment Flow State
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [investSymbol, setInvestSymbol] = useState<string>('BTC');
  const [investAmountUsd, setInvestAmountUsd] = useState<string>('500');
  const [investRiskAck, setInvestRiskAck] = useState(false);
  const [investConfirmOpen, setInvestConfirmOpen] = useState(false);
  const [investBusy, setInvestBusy] = useState(false);
  const [inspectInvestment, setInspectInvestment] = useState<Investment | null>(null);

  // Deposit Flow State
  const [depSymbol, setDepSymbol] = useState<string>('BTC');
  const [depNetwork, setDepNetwork] = useState<string>('Bitcoin Mainnet');
  const [depAmountCrypto, setDepAmountCrypto] = useState<string>('0.05');
  const [depAddressInfo, setDepAddressInfo] = useState<{
    depositAddress: string;
    requiredConfirmations: number;
    notice: string;
  } | null>(null);
  const [depBusy, setDepBusy] = useState(false);
  const [txHashInput, setTxHashInput] = useState<Record<string, string>>({});
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Withdrawal Flow State
  const [wdSymbol, setWdSymbol] = useState<string>('USDT');
  const [wdNetwork, setWdNetwork] = useState<string>('Ethereum ERC-20');
  const [wdAmountUsd, setWdAmountUsd] = useState<string>('250');
  const [wdDestAddress, setWdDestAddress] = useState<string>('');
  const [wdTotpCode, setWdTotpCode] = useState<string>('');
  const [wdBusy, setWdBusy] = useState(false);

  // Transactions Filters
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');
  const [txFromDate, setTxFromDate] = useState<string>('');
  const [txToDate, setTxToDate] = useState<string>('');

  // Profile & KYC State
  const [profFirst, setProfFirst] = useState('');
  const [profLast, setProfLast] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profCountry, setProfCountry] = useState('');
  const [profNotifyDep, setProfNotifyDep] = useState(true);
  const [profNotifyWd, setProfNotifyWd] = useState(true);
  const [profNotifySec, setProfNotifySec] = useState(true);
  const [kycDocType, setKycDocType] = useState<KycApplication['documentType']>('passport');
  const [kycDocMasked, setKycDocMasked] = useState('');
  const [kycIssuingCountry, setKycIssuingCountry] = useState('United States');
  const [kycDob, setKycDob] = useState('');
  const [kycTaxCountry, setKycTaxCountry] = useState('United States');
  const [kycSourceFunds, setKycSourceFunds] = useState('Employment & Business Income');
  const [kycDocRef, setKycDocRef] = useState('');
  const [kycBusy, setKycBusy] = useState(false);

  // 2FA Security State
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);

  // Support State
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<SupportTicket['category']>('account');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);

  useEffect(() => {
    if (investor) {
      setDisplayCurrency(investor.preferredCurrency);
      setProfFirst(investor.firstName);
      setProfLast(investor.lastName);
      setProfPhone(investor.phone);
      setProfCountry(investor.country);
      setKycIssuingCountry(investor.country);
      setKycTaxCountry(investor.country);
      setProfNotifyDep(investor.notifyDeposits);
      setProfNotifyWd(investor.notifyWithdrawals);
      setProfNotifySec(investor.notifySecurity);
    }
  }, [investor]);

  useEffect(() => {
    if (!selectedProductId && investmentProducts.length > 0) {
      setSelectedProductId(investmentProducts[0].id);
    }
  }, [investmentProducts, selectedProductId]);

  useEffect(() => {
    const asset = supportedAssets.find((a) => a.symbol === depSymbol);
    if (asset && asset.networks.length > 0 && !asset.networks.includes(depNetwork)) {
      setDepNetwork(asset.networks[0]);
    }
  }, [depSymbol, supportedAssets, depNetwork]);

  useEffect(() => {
    const asset = supportedAssets.find((a) => a.symbol === wdSymbol);
    if (asset && asset.networks.length > 0 && !asset.networks.includes(wdNetwork)) {
      setWdNetwork(asset.networks[0]);
    }
  }, [wdSymbol, supportedAssets, wdNetwork]);

  // Real-time Firestore subscriptions for authenticated investor
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    const uid = user.uid;

    const unsubs = [
      onSnapshot(
        query(collection(db, 'portfolioHoldings'), where('investorUid', '==', uid), limit(50)),
        (snap) => setHoldings(snap.docs.map((d) => d.data() as PortfolioHolding)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'portfolioHoldings')
      ),
      onSnapshot(
        query(collection(db, 'investments'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setInvestments(snap.docs.map((d) => d.data() as Investment)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'investments')
      ),
      onSnapshot(
        query(collection(db, 'deposits'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setDeposits(snap.docs.map((d) => d.data() as DepositRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'deposits')
      ),
      onSnapshot(
        query(collection(db, 'withdrawals'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
      ),
      onSnapshot(
        query(collection(db, 'ledgerEntries'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => setLedger(snap.docs.map((d) => d.data() as LedgerEntry)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'ledgerEntries')
      ),
      onSnapshot(
        query(collection(db, 'notifications'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as PlatformNotification)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      ),
      onSnapshot(
        query(collection(db, 'kycApplications'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(10)),
        (snap) => setKycApps(snap.docs.map((d) => d.data() as KycApplication)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'kycApplications')
      ),
      onSnapshot(
        query(collection(db, 'loginHistory'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(20)),
        (snap) => setLoginHistory(snap.docs.map((d) => d.data() as LoginHistoryEntry)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'loginHistory')
      ),
      onSnapshot(
        query(collection(db, 'supportTickets'), where('investorUid', '==', uid), orderBy('createdAt', 'desc'), limit(20)),
        (snap) => setTickets(snap.docs.map((d) => d.data() as SupportTicket)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, user?.uid]);

  const marketMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of markets) m.set(q.symbol, q.priceUsd);
    return m;
  }, [markets]);

  // Portfolio Valuations (strict integer cents)
  const portfolioMetrics = useMemo(() => {
    let holdingsMarketCents = 0;
    let holdingsCostCents = 0;

    const enrichedHoldings = holdings
      .filter((h) => h.quantity > 0)
      .map((h) => {
        const livePrice = marketMap.get(h.assetSymbol) ?? h.avgCostUsd;
        const currentValueCents = Math.round(h.quantity * livePrice * 100);
        const costBasisCents = Math.round(h.quantity * h.avgCostUsd * 100);
        const unrealizedCents = currentValueCents - costBasisCents;
        const pctChange = costBasisCents > 0 ? (unrealizedCents / costBasisCents) * 100 : 0;
        holdingsMarketCents += currentValueCents;
        holdingsCostCents += costBasisCents;
        return {
          ...h,
          livePrice,
          currentValueCents,
          costBasisCents,
          unrealizedCents,
          pctChange,
        };
      });

    const cashCents = investor?.availableUsdBalanceCents ?? 0;
    const totalPortfolioCents = cashCents + holdingsMarketCents;
    const unrealizedPnlCents = holdingsMarketCents - holdingsCostCents;
    const pendingDepositsCount = deposits.filter((d) => d.status === 'awaiting_tx' || d.status === 'confirming').length;
    const pendingWithdrawalsCount = withdrawals.filter((w) => w.status === 'pending' || w.status === 'approved').length;

    return {
      enrichedHoldings,
      cashCents,
      holdingsMarketCents,
      totalPortfolioCents,
      unrealizedPnlCents,
      pendingTransactionsCount: pendingDepositsCount + pendingWithdrawalsCount,
      activeInvestmentsCount: investments.filter((i) => i.status === 'active').length,
    };
  }, [holdings, marketMap, investor?.availableUsdBalanceCents, deposits, withdrawals, investments]);

  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const isKycApproved = investor?.kycStatus === 'approved' && investor?.accountStatus === 'active';

  // Fetch segregated deposit address
  const handleGenerateDepositAddress = async () => {
    if (!user || !investor) return;
    setDepBusy(true);
    setStatusBanner(null);
    try {
      const resp = await fetch('/api/crypto/deposit-address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: user.uid, assetSymbol: depSymbol, network: depNetwork }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Could not generate deposit address.');
      setDepAddressInfo(json);
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Address generation failed.' });
    } finally {
      setDepBusy(false);
    }
  };

  // Create Deposit Record (awaiting_tx)
  const handleCreateDepositRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !investor || !isKycApproved) {
      setStatusBanner({ type: 'error', text: 'Identity verification (KYC) must be approved before depositing.' });
      return;
    }
    const qty = Number(depAmountCrypto);
    const assetCfg = supportedAssets.find((a) => a.symbol === depSymbol);
    const livePrice = marketMap.get(depSymbol) || 0;
    if (!Number.isFinite(qty) || qty <= 0) {
      setStatusBanner({ type: 'error', text: 'Enter a valid deposit quantity.' });
      return;
    }
    if (assetCfg && qty < assetCfg.minDeposit) {
      setStatusBanner({ type: 'error', text: `Minimum deposit for ${depSymbol} is ${assetCfg.minDeposit} ${depSymbol}.` });
      return;
    }
    if (!depAddressInfo?.depositAddress) {
      setStatusBanner({ type: 'error', text: 'Generate your deposit address first.' });
      return;
    }
    if (livePrice <= 0) {
      setStatusBanner({ type: 'error', text: 'Live asset price unavailable. Please retry in a moment.' });
      return;
    }

    setDepBusy(true);
    const depositId = `dep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const amountUsdCents = Math.round(qty * livePrice * 100);
    try {
      await setDoc(doc(db, 'deposits', depositId), {
        id: depositId,
        investorUid: user.uid,
        assetSymbol: depSymbol,
        network: depNetwork,
        depositAddress: depAddressInfo.depositAddress,
        amountCrypto: qty,
        amountUsdCents,
        txHash: '',
        confirmations: 0,
        requiredConfirmations: depAddressInfo.requiredConfirmations,
        status: 'awaiting_tx',
        verificationSource: 'Pending Transaction Hash',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'success',
        text: `Deposit intent ${depositId} recorded. Submit your blockchain transaction hash below once broadcast.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `deposits/${depositId}`);
    } finally {
      setDepBusy(false);
    }
  };

  // Submit TxHash for Blockchain Verification
  const handleSubmitDepositTx = async (dep: DepositRecord) => {
    const hash = (txHashInput[dep.id] || '').trim();
    if (hash.length < 24) {
      setStatusBanner({ type: 'error', text: 'Enter a valid blockchain transaction hash (at least 24 characters).' });
      return;
    }
    setDepBusy(true);
    try {
      const verifyResp = await fetch('/api/crypto/verify-tx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetSymbol: dep.assetSymbol, network: dep.network, txHash: hash }),
      });
      const verifyJson = await verifyResp.json();
      if (!verifyResp.ok || !verifyJson.validFormat) {
        throw new Error(verifyJson.error || 'Transaction hash format invalid for selected network.');
      }

      await updateDoc(doc(db, 'deposits', dep.id), {
        txHash: hash,
        status: 'confirming',
        confirmations: 0,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'success',
        text: `Transaction hash submitted (${verifyJson.verificationSource}). Awaiting confirmation & financial settlement.`,
      });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Failed to submit transaction hash.' });
    } finally {
      setDepBusy(false);
    }
  };

  // Execute Investment Allocation (Atomic Batch)
  const selectedProduct = investmentProducts.find((p) => p.id === selectedProductId) || investmentProducts[0];
  const investLivePrice = marketMap.get(investSymbol) || 0;
  const investAmountNum = Number(investAmountUsd) || 0;
  const investGrossCents = Math.round(investAmountNum * 100);
  const investFeeCents = selectedProduct
    ? Math.round(investGrossCents * (selectedProduct.managementFeePct / 100))
    : 0;
  const investNetCents = Math.max(0, investGrossCents - investFeeCents);
  const investEstimatedQty = investLivePrice > 0 ? investNetCents / 100 / investLivePrice : 0;

  const handleConfirmInvestment = async () => {
    if (!user || !investor || !selectedProduct) return;
    if (!isKycApproved) {
      setStatusBanner({ type: 'error', text: 'KYC approval is required before executing investments.' });
      return;
    }
    if (investAmountNum < selectedProduct.minAmountUsd || investAmountNum > selectedProduct.maxAmountUsd) {
      setStatusBanner({
        type: 'error',
        text: `Amount must be between $${selectedProduct.minAmountUsd.toLocaleString()} and $${selectedProduct.maxAmountUsd.toLocaleString()} for ${selectedProduct.name}.`,
      });
      return;
    }
    if (investGrossCents > investor.availableUsdBalanceCents) {
      setStatusBanner({
        type: 'error',
        text: 'Insufficient available balance. Fund your account via Deposit first.',
      });
      return;
    }
    if (investLivePrice <= 0 || investNetCents <= 0) {
      setStatusBanner({ type: 'error', text: 'Live asset price unavailable.' });
      return;
    }
    if (!investRiskAck) {
      setStatusBanner({ type: 'error', text: 'Please acknowledge the market risk disclosure.' });
      return;
    }

    setInvestBusy(true);
    try {
      const invId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ledgerInvId = `led_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const ledgerFeeId = `led_fee_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const notifId = `notif_inv_${Date.now()}`;
      const holdingId = `${user.uid}_${investSymbol}`;
      const assetMeta = supportedAssets.find((a) => a.symbol === investSymbol);

      const holdingSnap = await getDoc(doc(db, 'portfolioHoldings', holdingId));
      const existingHolding = holdingSnap.exists() ? (holdingSnap.data() as PortfolioHolding) : null;

      const prevQty = existingHolding?.quantity || 0;
      const prevAvg = existingHolding?.avgCostUsd || 0;
      const newQty = prevQty + investEstimatedQty;
      const newAvgCost =
        newQty > 0 ? (prevQty * prevAvg + investEstimatedQty * investLivePrice) / newQty : investLivePrice;

      const newBalanceCents = investor.availableUsdBalanceCents - investGrossCents;
      const newTotalInvestedCents = investor.totalInvestedCents + investGrossCents;

      const batch = writeBatch(db);
      batch.update(doc(db, 'investors', user.uid), {
        availableUsdBalanceCents: newBalanceCents,
        totalInvestedCents: newTotalInvestedCents,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'investments', invId), {
        id: invId,
        investorUid: user.uid,
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        assetSymbol: investSymbol,
        amountUsdCents: investGrossCents,
        feeUsdCents: investFeeCents,
        netAmountUsdCents: investNetCents,
        entryPriceUsd: investLivePrice,
        assetQuantity: investEstimatedQty,
        realizedPnlUsdCents: 0,
        status: 'active',
        riskAcknowledged: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (existingHolding) {
        batch.update(doc(db, 'portfolioHoldings', holdingId), {
          quantity: newQty,
          avgCostUsd: newAvgCost,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'portfolioHoldings', holdingId), {
          id: holdingId,
          investorUid: user.uid,
          assetSymbol: investSymbol,
          assetName: assetMeta?.name || investSymbol,
          quantity: newQty,
          avgCostUsd: newAvgCost,
          realizedPnlUsdCents: 0,
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'ledgerEntries', ledgerInvId), {
        id: ledgerInvId,
        investorUid: user.uid,
        entryType: 'investment_purchase',
        assetSymbol: investSymbol,
        amountUsdCents: -investNetCents,
        balanceBeforeCents: investor.availableUsdBalanceCents,
        balanceAfterCents: investor.availableUsdBalanceCents - investNetCents,
        referenceId: invId,
        description: `${selectedProduct.name} allocation into ${investSymbol} @ ${formatUsd(investLivePrice)}`,
        actorUid: user.uid,
        createdAt: serverTimestamp(),
      });

      if (investFeeCents > 0) {
        batch.set(doc(db, 'ledgerEntries', ledgerFeeId), {
          id: ledgerFeeId,
          investorUid: user.uid,
          entryType: 'fee',
          assetSymbol: investSymbol,
          amountUsdCents: -investFeeCents,
          balanceBeforeCents: investor.availableUsdBalanceCents - investNetCents,
          balanceAfterCents: newBalanceCents,
          referenceId: invId,
          description: `Management fee (${selectedProduct.managementFeePct}%) for ${selectedProduct.name}`,
          actorUid: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: user.uid,
        category: 'investment',
        title: `Investment Confirmed: ${selectedProduct.name}`,
        message: `Allocated ${formatUsd(investAmountNum)} (${formatCryptoQty(investEstimatedQty, investSymbol)}) at spot price ${formatUsd(investLivePrice)}.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: investor.email,
          template: 'investment_confirmation',
          subject: `Investment Confirmation — ${selectedProduct.name}`,
          headline: `Investment Mandate ${invId} Confirmed`,
          bodyText: `Your allocation of ${formatUsd(investAmountNum)} into ${investSymbol} (${formatCryptoQty(investEstimatedQty, investSymbol)}) under ${selectedProduct.name} has been recorded at spot rate ${formatUsd(investLivePrice)}.`,
        }),
      }).catch(() => {});

      setInvestConfirmOpen(false);
      setInvestRiskAck(false);
      setStatusBanner({
        type: 'success',
        text: `Investment ${invId} allocated cleanly into ${investSymbol}.`,
      });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Investment execution failed.' });
    } finally {
      setInvestBusy(false);
    }
  };

  // Submit Withdrawal Request
  const wdAssetCfg = supportedAssets.find((a) => a.symbol === wdSymbol);
  const wdLivePrice = marketMap.get(wdSymbol) || 1;
  const wdFeeUsdCents = Math.max(100, Math.round((wdAssetCfg?.withdrawalFee || 2) * wdLivePrice * 100));
  const wdGrossCents = Math.round((Number(wdAmountUsd) || 0) * 100);
  const wdNetCents = Math.max(0, wdGrossCents - wdFeeUsdCents);

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !investor) return;
    if (!isKycApproved) {
      setStatusBanner({ type: 'error', text: 'KYC verification is required before withdrawing funds.' });
      return;
    }
    if (wdGrossCents <= wdFeeUsdCents) {
      setStatusBanner({ type: 'error', text: 'Withdrawal amount must exceed the network fee.' });
      return;
    }
    if (wdGrossCents > investor.availableUsdBalanceCents) {
      setStatusBanner({ type: 'error', text: 'Withdrawal exceeds available withdrawal balance.' });
      return;
    }
    if (!validateWalletAddress(wdDestAddress, wdNetwork)) {
      setStatusBanner({ type: 'error', text: `Destination address format is invalid for ${wdNetwork}.` });
      return;
    }

    setWdBusy(true);
    try {
      // Verify 2FA TOTP if enabled
      let twoFactorVerified = false;
      if (investor.twoFactorEnabled) {
        if (!/^\d{6}$/.test(wdTotpCode.trim())) {
          throw new Error('Enter your 6-digit authenticator 2FA code to authorize withdrawal.');
        }
        const secSnap = await getDoc(doc(db, 'investors', user.uid, 'security', 'totp'));
        const secret = secSnap.exists() ? secSnap.data()?.totpSecret : '';
        if (!secret) throw new Error('2FA configuration missing. Re-enroll 2FA in Security settings.');
        const resp = await fetch('/api/security/totp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret, code: wdTotpCode.trim() }),
        });
        const vJson = await resp.json();
        if (!vJson.valid) throw new Error('Invalid 2FA authenticator code.');
        twoFactorVerified = true;
      }

      const riskThresholdCents = (platformSettings.defaultWithdrawalRiskThresholdUsd || 10000) * 100;
      const riskScore: WithdrawalRecord['riskScore'] =
        wdGrossCents >= riskThresholdCents ? 'high' : wdGrossCents >= 250000 ? 'medium' : 'low';

      const wdId = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ledgerId = `led_wd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const notifId = `notif_wd_${Date.now()}`;
      const newBalanceCents = investor.availableUsdBalanceCents - wdGrossCents;

      const batch = writeBatch(db);
      batch.update(doc(db, 'investors', user.uid), {
        availableUsdBalanceCents: newBalanceCents,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'withdrawals', wdId), {
        id: wdId,
        investorUid: user.uid,
        assetSymbol: wdSymbol,
        network: wdNetwork,
        destinationAddress: wdDestAddress.trim(),
        amountUsdCents: wdGrossCents,
        networkFeeUsdCents: wdFeeUsdCents,
        netAmountUsdCents: wdNetCents,
        twoFactorVerified,
        riskScore,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'ledgerEntries', ledgerId), {
        id: ledgerId,
        investorUid: user.uid,
        entryType: 'withdrawal',
        assetSymbol: wdSymbol,
        amountUsdCents: -wdGrossCents,
        balanceBeforeCents: investor.availableUsdBalanceCents,
        balanceAfterCents: newBalanceCents,
        referenceId: wdId,
        description: `Withdrawal request (${wdSymbol} on ${wdNetwork}) pending compliance review`,
        actorUid: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: user.uid,
        category: 'withdrawal',
        title: 'Withdrawal Request Submitted',
        message: `Withdrawal ${wdId} for ${formatUsd(wdGrossCents / 100)} (${wdSymbol}) is pending compliance review.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: investor.email,
          template: 'withdrawal_request',
          subject: `Withdrawal Request Received — ${wdId}`,
          headline: `Withdrawal Request ${wdId}`,
          bodyText: `We received your ${wdSymbol} withdrawal request for ${formatUsd(wdGrossCents / 100)} to ${wdDestAddress.trim()} on ${wdNetwork}. It is currently undergoing security & compliance checks.`,
        }),
      }).catch(() => {});

      setWdDestAddress('');
      setWdTotpCode('');
      setStatusBanner({
        type: 'success',
        text: `Withdrawal ${wdId} submitted for compliance review. Funds have been reserved from available balance.`,
      });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Withdrawal submission failed.' });
    } finally {
      setWdBusy(false);
    }
  };

  // Submit KYC Application
  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !investor) return;
    if (kycDocMasked.trim().length < 3 || kycDob.trim().length < 4 || kycDocRef.trim().length < 3) {
      setStatusBanner({ type: 'error', text: 'Complete all identity verification fields.' });
      return;
    }

    setKycBusy(true);
    try {
      const appId = `kyc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const notifId = `notif_kyc_${Date.now()}`;
      const batch = writeBatch(db);

      batch.set(doc(db, 'kycApplications', appId), {
        id: appId,
        investorUid: user.uid,
        investorEmail: investor.email,
        investorName: `${investor.firstName} ${investor.lastName}`,
        documentType: kycDocType,
        documentNumberMasked: kycDocMasked.trim(),
        issuingCountry: kycIssuingCountry,
        dateOfBirth: kycDob.trim(),
        taxResidencyCountry: kycTaxCountry,
        sourceOfFunds: kycSourceFunds.trim(),
        documentReference: kycDocRef.trim(),
        status: 'pending_review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'investors', user.uid), {
        kycStatus: 'pending_review',
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: user.uid,
        category: 'kyc',
        title: 'KYC Application Under Review',
        message: `Application ${appId} has been received by our compliance team.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setStatusBanner({ type: 'success', text: `KYC verification ${appId} submitted for compliance review.` });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Failed to submit KYC application.' });
    } finally {
      setKycBusy(false);
    }
  };

  // Profile Save
  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !investor) return;
    try {
      await updateDoc(doc(db, 'investors', user.uid), {
        firstName: profFirst.trim(),
        lastName: profLast.trim(),
        phone: profPhone.trim(),
        country: profCountry,
        preferredCurrency: displayCurrency,
        notifyDeposits: profNotifyDep,
        notifyWithdrawals: profNotifyWd,
        notifySecurity: profNotifySec,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({ type: 'success', text: 'Profile and notification preferences saved.' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `investors/${user.uid}`);
    }
  };

  // 2FA TOTP Setup & Verification
  const handleStartTotpSetup = async () => {
    if (!investor) return;
    setTotpBusy(true);
    try {
      const resp = await fetch('/api/security/totp/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: investor.email }),
      });
      const json = await resp.json();
      setTotpSetupData(json);
    } catch {
      setStatusBanner({ type: 'error', text: 'Failed to generate 2FA secret.' });
    } finally {
      setTotpBusy(false);
    }
  };

  const handleEnableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !investor || !totpSetupData) return;
    setTotpBusy(true);
    try {
      const resp = await fetch('/api/security/totp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: totpSetupData.secret, code: totpVerifyCode.trim() }),
      });
      const vJson = await resp.json();
      if (!vJson.valid) {
        throw new Error('Authenticator code did not match. Ensure your device clock is synchronized.');
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'investors', user.uid, 'security', 'totp'), {
        uid: user.uid,
        totpSecret: totpSetupData.secret,
        enabled: true,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'investors', user.uid), {
        twoFactorEnabled: true,
        updatedAt: serverTimestamp(),
      });
      const notifId = `notif_2fa_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: user.uid,
        category: 'security',
        title: 'Two-Factor Authentication Enabled',
        message: 'TOTP hardware/app 2FA protection is now active on your investor account.',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      setTotpSetupData(null);
      setTotpVerifyCode('');
      setStatusBanner({ type: 'success', text: 'Two-factor authentication enabled successfully.' });
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err?.message || 'Failed to enable 2FA.' });
    } finally {
      setTotpBusy(false);
    }
  };

  // Submit Support Ticket
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !investor) return;
    setTicketBusy(true);
    try {
      const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'supportTickets', ticketId), {
        id: ticketId,
        investorUid: user.uid,
        investorEmail: investor.email,
        subject: ticketSubject.trim(),
        category: ticketCategory,
        message: ticketMessage.trim(),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTicketSubject('');
      setTicketMessage('');
      setStatusBanner({ type: 'success', text: `Support inquiry ${ticketId} created.` });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'supportTickets');
    } finally {
      setTicketBusy(false);
    }
  };

  // Filtered Ledger Entries
  const filteredLedger = useMemo(() => {
    return ledger.filter((entry) => {
      if (txTypeFilter !== 'all' && entry.entryType !== txTypeFilter) return false;
      if (txSearch.trim()) {
        const q = txSearch.toLowerCase();
        if (
          !entry.description.toLowerCase().includes(q) &&
          !entry.assetSymbol.toLowerCase().includes(q) &&
          !entry.referenceId.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (txFromDate || txToDate) {
        const dt = entry.createdAt?.toDate ? entry.createdAt.toDate() : new Date(entry.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          const iso = dt.toISOString().slice(0, 10);
          if (txFromDate && iso < txFromDate) return false;
          if (txToDate && iso > txToDate) return false;
        }
      }
      return true;
    });
  }, [ledger, txTypeFilter, txSearch, txFromDate, txToDate]);

  if (!investor) {
    return (
      <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
        <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 max-w-md w-full text-center space-y-4">
          <h2 className="text-lg font-display font-bold text-white">Investor Profile Required</h2>
          <p className="text-sm text-slate-400">
            Complete your registration details on the public portal before accessing the Investor Dashboard.
          </p>
          <button
            type="button"
            onClick={onBackToPublic}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Return to Registration
          </button>
        </div>
      </div>
    );
  }

  const navItems: { id: InvestorTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'portfolio', label: 'My Portfolio', icon: <PieChart className="w-4 h-4" /> },
    { id: 'investments', label: 'Investments', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'deposit', label: 'Deposit', icon: <ArrowDownLeft className="w-4 h-4" /> },
    { id: 'withdraw', label: 'Withdraw', icon: <ArrowUpRight className="w-4 h-4" /> },
    { id: 'transactions', label: 'Transactions', icon: <FileText className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badge: unreadNotifications },
    { id: 'profile', label: 'Profile & KYC', icon: <User className="w-4 h-4" /> },
    { id: 'security', label: 'Security', icon: <Shield className="w-4 h-4" /> },
    { id: 'support', label: 'Support', icon: <HelpCircle className="w-4 h-4" /> },
  ];

  const kycLabel =
    investor.kycStatus === 'approved'
      ? 'KYC Verified'
      : investor.kycStatus === 'pending_review'
      ? 'KYC Pending Review'
      : investor.kycStatus === 'rejected'
      ? 'KYC Rejected'
      : investor.kycStatus === 'more_info_required'
      ? 'KYC Action Needed'
      : 'KYC Unverified';

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 shrink-0 bg-[#0A0F1C] border-b lg:border-b-0 lg:border-r border-slate-800/80 flex flex-col">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80">
          <button
            type="button"
            onClick={onBackToPublic}
            className="text-base font-display font-bold text-white tracking-tight cursor-pointer whitespace-nowrap"
          >
            {platformSettings.brandName}
          </button>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible flex-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setStatusBanner(null);
                }}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="font-mono text-[11px] text-emerald-400 tabular-nums">{item.badge}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block p-4 border-t border-slate-800/80 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">
              {investor.firstName} {investor.lastName}
            </div>
            <div className="text-slate-400 truncate font-mono text-[11px]">{investor.email}</div>
          </div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs text-slate-300 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 px-6 border-b border-slate-800/80 bg-[#070B14] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
            <span>Investor Portal</span>
            <span>/</span>
            <span className="text-white font-medium capitalize">{tab}</span>
            <span>·</span>
            <span className={investor.kycStatus === 'approved' ? 'text-emerald-400' : 'text-amber-400'}>
              {kycLabel}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <select
              aria-label="Preferred display currency"
              value={displayCurrency}
              onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
              className="bg-[#0D1321] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200"
            >
              {(['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'SGD', 'AED', 'JPY'] as CurrencyCode[]).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onBackToPublic}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Public Markets
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1200px] w-full mx-auto space-y-6">
          {/* Account Suspension / Restriction Alert */}
          {investor.accountStatus !== 'active' && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-sm text-red-200">
              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Account {investor.accountStatus.toUpperCase()}</div>
                <p className="text-xs text-red-200/80 mt-1">
                  Your account currently has compliance restrictions. Contact Support to review documentation requirements.
                </p>
              </div>
            </div>
          )}

          {/* KYC Required Gate Banner */}
          {investor.kycStatus !== 'approved' && tab !== 'profile' && (
            <div className="p-4 rounded-xl bg-[#0D1321] border border-amber-500/40 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-white">Identity Verification Required ({kycLabel})</div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Complete KYC verification to unlock deposits, investment mandates, and withdrawals.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('profile')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Complete KYC Now
              </button>
            </div>
          )}

          {statusBanner && (
            <div
              className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                statusBanner.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border-red-500/30 text-red-200'
              }`}
            >
              <span>{statusBanner.text}</span>
              <button type="button" onClick={() => setStatusBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-display font-bold text-white">
                    Welcome, {investor.firstName} {investor.lastName}
                  </h1>
                  <p className="text-xs text-slate-400 mt-1">
                    {investor.accountType === 'business' && investor.companyName ? `${investor.companyName} · ` : ''}
                    {investor.country} · {kycLabel} · Account {investor.accountStatus}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('deposit')}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Deposit Funds
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('investments')}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    New Investment
                  </button>
                </div>
              </div>

              {/* Primary Financial Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-400 mb-1">Total Portfolio Value</div>
                  <div className="text-xl font-mono font-semibold text-white tabular-nums">
                    {formatMoneyCents(portfolioMetrics.totalPortfolioCents, displayCurrency, fxRates)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Cash + Live Market Holdings</div>
                </div>
                <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-400 mb-1">Available Withdrawal Balance</div>
                  <div className="text-xl font-mono font-semibold text-emerald-400 tabular-nums">
                    {formatMoneyCents(portfolioMetrics.cashCents, displayCurrency, fxRates)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Verified Settled USD</div>
                </div>
                <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-400 mb-1">Total Invested Capital</div>
                  <div className="text-xl font-mono font-semibold text-white tabular-nums">
                    {formatMoneyCents(investor.totalInvestedCents, displayCurrency, fxRates)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {portfolioMetrics.activeInvestmentsCount} Active Investments
                  </div>
                </div>
                <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-400 mb-1">Unrealized / Realized P&amp;L</div>
                  <div
                    className={`text-xl font-mono font-semibold tabular-nums ${
                      portfolioMetrics.unrealizedPnlCents + investor.realizedPnlCents >= 0
                        ? 'text-emerald-400'
                        : 'text-red-400'
                    }`}
                  >
                    {formatMoneyCents(portfolioMetrics.unrealizedPnlCents, displayCurrency, fxRates)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                    Realized: {formatMoneyCents(investor.realizedPnlCents, displayCurrency, fxRates)}
                  </div>
                </div>
              </div>

              {/* Allocation + Pending Summary */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Asset Allocation Breakdown</h2>
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      {portfolioMetrics.enrichedHoldings.length} Positions
                    </span>
                  </div>
                  <PortfolioAllocationChart
                    slices={[
                      ...(portfolioMetrics.cashCents > 0
                        ? [{ label: 'USD Cash', valueUsd: portfolioMetrics.cashCents / 100, color: '#64748B' }]
                        : []),
                      ...portfolioMetrics.enrichedHoldings.map((h) => ({
                        label: h.assetSymbol,
                        valueUsd: h.currentValueCents / 100,
                        color: ASSET_COLORS[h.assetSymbol]?.bg || '#10B981',
                      })),
                    ]}
                  />
                </div>

                <div className="lg:col-span-5 bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4">
                  <h2 className="text-sm font-semibold text-white">Account Status &amp; Pending Queue</h2>
                  <div className="space-y-3 text-xs">
                    <div className="flex justify-between py-2 border-b border-slate-800/80">
                      <span className="text-slate-400">Pending Transactions</span>
                      <span className="font-mono text-white tabular-nums">{portfolioMetrics.pendingTransactionsCount}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-slate-800/80">
                      <span className="text-slate-400">Active Mandates</span>
                      <span className="font-mono text-white tabular-nums">{portfolioMetrics.activeInvestmentsCount}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-slate-800/80">
                      <span className="text-slate-400">Two-Factor Security</span>
                      <span className={investor.twoFactorEnabled ? 'text-emerald-400' : 'text-amber-400'}>
                        {investor.twoFactorEnabled ? 'Enabled (TOTP)' : 'Not Enabled'}
                      </span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-slate-400">Custody Environment</span>
                      <span className="text-slate-300 font-mono">Sandbox Test Mode</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MY PORTFOLIO TAB */}
          {tab === 'portfolio' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-display font-bold text-white">My Cryptocurrency Portfolio</h1>
                <p className="text-xs text-slate-400 mt-1">
                  Positions are valued continuously against live spot market rates.
                </p>
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6">
                <PortfolioAllocationChart
                  slices={portfolioMetrics.enrichedHoldings.map((h) => ({
                    label: h.assetSymbol,
                    valueUsd: h.currentValueCents / 100,
                    color: ASSET_COLORS[h.assetSymbol]?.bg || '#10B981',
                  }))}
                />
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Asset</th>
                      <th className="py-3.5 px-5 font-medium text-right">Quantity</th>
                      <th className="py-3.5 px-5 font-medium text-right">Avg Purchase Price</th>
                      <th className="py-3.5 px-5 font-medium text-right">Live Market Price</th>
                      <th className="py-3.5 px-5 font-medium text-right">Current Value</th>
                      <th className="py-3.5 px-5 font-medium text-right">Unrealized P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {portfolioMetrics.enrichedHoldings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                          No digital asset holdings yet. Fund your balance and allocate an investment mandate.
                        </td>
                      </tr>
                    ) : (
                      portfolioMetrics.enrichedHoldings.map((h) => {
                        const up = h.unrealizedCents >= 0;
                        return (
                          <tr key={h.id} className="hover:bg-slate-900/50">
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <CryptoLogo symbol={h.assetSymbol} size="sm" />
                                <div>
                                  <div className="font-semibold text-white">{h.assetName}</div>
                                  <div className="text-xs text-slate-400 font-mono">{h.assetSymbol}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                              {formatCryptoQty(h.quantity, h.assetSymbol)}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-slate-300 tabular-nums">
                              {formatUsd(h.avgCostUsd)}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                              {formatUsd(h.livePrice)}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                              {formatMoneyCents(h.currentValueCents, displayCurrency, fxRates)}
                            </td>
                            <td
                              className={`py-3.5 px-5 text-right font-mono tabular-nums ${
                                up ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {formatMoneyCents(h.unrealizedCents, displayCurrency, fxRates)} ({up ? '+' : ''}
                              {h.pctChange.toFixed(2)}%)
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* INVESTMENTS TAB */}
          {tab === 'investments' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-display font-bold text-white">Investment Mandates</h1>
                <p className="text-xs text-slate-400 mt-1">
                  Allocate verified cash balance into supported digital assets ($100 – $1,000,000). Digital assets fluctuate and can lose value.
                </p>
              </div>

              {/* Create Allocation Form */}
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white">Allocate New Investment</h2>
                  <span className="text-xs font-mono text-emerald-400 tabular-nums">
                    Available Balance: {formatMoneyCents(investor.availableUsdBalanceCents, displayCurrency, fxRates)}
                  </span>
                </div>

                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Investment Package</label>
                    <select
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2.5 text-sm text-white"
                    >
                      {investmentProducts
                        .filter((p) => p.enabled)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (${p.minAmountUsd.toLocaleString()}–${p.maxAmountUsd.toLocaleString()})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Supported Cryptocurrency</label>
                    <select
                      value={investSymbol}
                      onChange={(e) => setInvestSymbol(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2.5 text-sm text-white"
                    >
                      {supportedAssets
                        .filter((a) => a.enabled)
                        .map((a) => (
                          <option key={a.symbol} value={a.symbol}>
                            {a.name} ({a.symbol}) — {formatUsd(marketMap.get(a.symbol) || 0)}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Investment Amount (USD)</label>
                    <input
                      type="number"
                      min={100}
                      max={1000000}
                      step="1"
                      value={investAmountUsd}
                      onChange={(e) => setInvestAmountUsd(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2.5 text-sm text-white font-mono"
                    />
                  </div>
                </div>

                {selectedProduct && (
                  <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800/90 grid sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <div className="text-slate-400">Management Fee ({selectedProduct.managementFeePct}%)</div>
                      <div className="font-mono text-white tabular-nums mt-0.5">{formatMoneyCents(investFeeCents)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Net Capital Deployed</div>
                      <div className="font-mono text-white tabular-nums mt-0.5">{formatMoneyCents(investNetCents)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Estimated {investSymbol} Units</div>
                      <div className="font-mono text-emerald-400 tabular-nums mt-0.5">
                        {formatCryptoQty(investEstimatedQty, investSymbol)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Horizon / Performance Fee</div>
                      <div className="font-mono text-slate-200 tabular-nums mt-0.5">
                        {selectedProduct.lockPeriodDays}d · {selectedProduct.performanceFeePct}%
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs text-slate-400 max-w-2xl">
                    {selectedProduct?.methodologyNote}
                  </p>
                  <button
                    type="button"
                    disabled={!isKycApproved}
                    onClick={() => setInvestConfirmOpen(true)}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Review &amp; Confirm Investment
                  </button>
                </div>
              </div>

              {/* Investments History Table */}
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Investment ID</th>
                      <th className="py-3.5 px-5 font-medium">Package</th>
                      <th className="py-3.5 px-5 font-medium">Asset</th>
                      <th className="py-3.5 px-5 font-medium text-right">Invested</th>
                      <th className="py-3.5 px-5 font-medium text-right">Live Value</th>
                      <th className="py-3.5 px-5 font-medium text-right">Return</th>
                      <th className="py-3.5 px-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {investments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                          No investments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      investments.map((inv) => {
                        const livePx = marketMap.get(inv.assetSymbol) || inv.entryPriceUsd;
                        const currentCents = Math.round(inv.assetQuantity * livePx * 100);
                        const pnlCents =
                          inv.status === 'completed'
                            ? inv.realizedPnlUsdCents
                            : currentCents - inv.netAmountUsdCents;
                        return (
                          <tr
                            key={inv.id}
                            onClick={() => setInspectInvestment(inv)}
                            className="hover:bg-slate-900/50 cursor-pointer"
                          >
                            <td className="py-3.5 px-5 font-mono text-xs text-slate-300">{inv.id}</td>
                            <td className="py-3.5 px-5 text-white font-medium">{inv.productName}</td>
                            <td className="py-3.5 px-5">
                              <span className="font-mono text-xs text-slate-200">
                                {formatCryptoQty(inv.assetQuantity, inv.assetSymbol)}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                              {formatMoneyCents(inv.amountUsdCents, displayCurrency, fxRates)}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                              {formatMoneyCents(currentCents, displayCurrency, fxRates)}
                            </td>
                            <td
                              className={`py-3.5 px-5 text-right font-mono tabular-nums ${
                                pnlCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {formatMoneyCents(pnlCents, displayCurrency, fxRates)}
                            </td>
                            <td className="py-3.5 px-5 text-xs capitalize text-slate-300">{inv.status}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* DEPOSIT TAB */}
          {tab === 'deposit' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-display font-bold text-white">Custody Cryptocurrency Deposit</h1>
                <p className="text-xs text-slate-400 mt-1">
                  {platformSettings.sandboxNotice}
                </p>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleCreateDepositRequest}
                  className="lg:col-span-6 bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <h2 className="text-sm font-semibold text-white">1. Select Asset &amp; Network</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Cryptocurrency</label>
                      <select
                        value={depSymbol}
                        onChange={(e) => {
                          setDepSymbol(e.target.value);
                          setDepAddressInfo(null);
                        }}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                      >
                        {supportedAssets
                          .filter((a) => a.enabled)
                          .map((a) => (
                            <option key={a.symbol} value={a.symbol}>
                              {a.name} ({a.symbol})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Network</label>
                      <select
                        value={depNetwork}
                        onChange={(e) => {
                          setDepNetwork(e.target.value);
                          setDepAddressInfo(null);
                        }}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                      >
                        {(supportedAssets.find((a) => a.symbol === depSymbol)?.networks || []).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Expected Deposit Amount ({depSymbol})</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={depAmountCrypto}
                      onChange={(e) => setDepAmountCrypto(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono"
                    />
                    <div className="text-[11px] text-slate-400 font-mono mt-1 tabular-nums">
                      Est. USD Value: {formatUsd((Number(depAmountCrypto) || 0) * (marketMap.get(depSymbol) || 0))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      disabled={depBusy}
                      onClick={handleGenerateDepositAddress}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Retrieve Segregated Address
                    </button>
                    <button
                      type="submit"
                      disabled={depBusy || !depAddressInfo || !isKycApproved}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Register Deposit Intent
                    </button>
                  </div>
                </form>

                <div className="lg:col-span-6 bg-[#0D1321] border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
                  {depAddressInfo ? (
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="text-xs text-emerald-400 font-medium">Segregated Sandbox Deposit Address</div>
                          <div className="text-sm font-semibold text-white mt-0.5">
                            {depSymbol} · {depNetwork}
                          </div>
                        </div>
                        <QrCodeDisplay value={depAddressInfo.depositAddress} size={112} />
                      </div>
                      <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-between gap-3">
                        <code className="text-xs font-mono text-slate-200 break-all">{depAddressInfo.depositAddress}</code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(depAddressInfo.depositAddress);
                            setCopiedAddr(true);
                            setTimeout(() => setCopiedAddr(false), 1800);
                          }}
                          className="text-xs text-emerald-400 hover:text-emerald-300 shrink-0 flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedAddr ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {depAddressInfo.notice} Required confirmations: {depAddressInfo.requiredConfirmations}. Deposits are credited strictly after blockchain and financial verification.
                      </p>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center py-8 text-xs text-slate-400">
                      <Wallet className="w-8 h-8 text-slate-600 mb-3" />
                      Select your asset and network, then click &ldquo;Retrieve Segregated Address&rdquo; to display QR code and transfer instructions.
                    </div>
                  )}
                </div>
              </div>

              {/* Deposit History & TxHash Submission */}
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Date</th>
                      <th className="py-3.5 px-5 font-medium">Asset &amp; Network</th>
                      <th className="py-3.5 px-5 font-medium text-right">Amount</th>
                      <th className="py-3.5 px-5 font-medium">Transaction Hash / Verification</th>
                      <th className="py-3.5 px-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs">
                    {deposits.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          No deposit records yet.
                        </td>
                      </tr>
                    ) : (
                      deposits.map((dep) => (
                        <tr key={dep.id} className="hover:bg-slate-900/40">
                          <td className="py-3.5 px-5 text-slate-400 font-mono">
                            {formatTimestamp(dep.createdAt, investor.timezone)}
                          </td>
                          <td className="py-3.5 px-5">
                            <div className="font-semibold text-white">{dep.assetSymbol}</div>
                            <div className="text-slate-400">{dep.network}</div>
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                            <div className="text-white">{formatCryptoQty(dep.amountCrypto, dep.assetSymbol)}</div>
                            <div className="text-slate-400">{formatMoneyCents(dep.amountUsdCents, displayCurrency, fxRates)}</div>
                          </td>
                          <td className="py-3.5 px-5">
                            {dep.status === 'awaiting_tx' ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  placeholder="Paste blockchain tx hash..."
                                  value={txHashInput[dep.id] || ''}
                                  onChange={(e) => setTxHashInput((prev) => ({ ...prev, [dep.id]: e.target.value }))}
                                  className="bg-[#070B14] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono text-white w-48"
                                />
                                <button
                                  type="button"
                                  disabled={depBusy}
                                  onClick={() => handleSubmitDepositTx(dep)}
                                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-medium cursor-pointer"
                                >
                                  Submit Hash
                                </button>
                              </div>
                            ) : (
                              <div>
                                <div className="font-mono text-slate-300 truncate max-w-[220px]">{dep.txHash || '—'}</div>
                                <div className="text-slate-500">
                                  Confirmations: {dep.confirmations}/{dep.requiredConfirmations}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-5 capitalize">
                            <span
                              className={
                                dep.status === 'verified'
                                  ? 'text-emerald-400 font-semibold'
                                  : dep.status === 'flagged' || dep.status === 'failed'
                                  ? 'text-red-400'
                                  : 'text-amber-400'
                              }
                            >
                              {dep.status.replace('_', ' ')}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* WITHDRAW TAB */}
          {tab === 'withdraw' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-display font-bold text-white">Withdrawal Request</h1>
                <p className="text-xs text-slate-400 mt-1">
                  Available Withdrawal Balance:{' '}
                  <span className="font-mono text-emerald-400">
                    {formatMoneyCents(investor.availableUsdBalanceCents, displayCurrency, fxRates)}
                  </span>
                </p>
              </div>

              <form
                onSubmit={handleWithdrawalSubmit}
                className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4 max-w-2xl"
              >
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Withdrawal Asset</label>
                    <select
                      value={wdSymbol}
                      onChange={(e) => setWdSymbol(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                    >
                      {supportedAssets
                        .filter((a) => a.enabled)
                        .map((a) => (
                          <option key={a.symbol} value={a.symbol}>
                            {a.name} ({a.symbol})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Destination Network</label>
                    <select
                      value={wdNetwork}
                      onChange={(e) => setWdNetwork(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                    >
                      {(supportedAssets.find((a) => a.symbol === wdSymbol)?.networks || []).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Withdrawal Amount (USD)</label>
                  <input
                    type="number"
                    min="10"
                    step="0.01"
                    required
                    value={wdAmountUsd}
                    onChange={(e) => setWdAmountUsd(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Destination Wallet Address ({wdNetwork})</label>
                  <input
                    type="text"
                    required
                    value={wdDestAddress}
                    onChange={(e) => setWdDestAddress(e.target.value)}
                    placeholder="Enter external wallet address"
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono"
                  />
                </div>

                {investor.twoFactorEnabled && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">6-Digit 2FA Authenticator Code</label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={wdTotpCode}
                      onChange={(e) => setWdTotpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                )}

                <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1.5 font-mono tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Network Fee</span>
                    <span className="text-slate-200">{formatMoneyCents(wdFeeUsdCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Estimated Net Settlement</span>
                    <span className="text-emerald-400 font-semibold">{formatMoneyCents(wdNetCents)}</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={wdBusy || !isKycApproved}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {wdBusy ? 'Submitting...' : 'Submit Withdrawal Request'}
                </button>
              </form>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Date</th>
                      <th className="py-3.5 px-5 font-medium">Asset &amp; Network</th>
                      <th className="py-3.5 px-5 font-medium">Destination</th>
                      <th className="py-3.5 px-5 font-medium text-right">Net Amount</th>
                      <th className="py-3.5 px-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs">
                    {withdrawals.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          No withdrawal requests recorded.
                        </td>
                      </tr>
                    ) : (
                      withdrawals.map((w) => (
                        <tr key={w.id} className="hover:bg-slate-900/40">
                          <td className="py-3.5 px-5 font-mono text-slate-400">
                            {formatTimestamp(w.createdAt, investor.timezone)}
                          </td>
                          <td className="py-3.5 px-5">
                            <div className="font-semibold text-white">{w.assetSymbol}</div>
                            <div className="text-slate-400">{w.network}</div>
                          </td>
                          <td className="py-3.5 px-5 font-mono text-slate-300 truncate max-w-[200px]">
                            {w.destinationAddress}
                            {w.rejectionReason ? (
                              <div className="text-red-400 font-sans mt-0.5">{w.rejectionReason}</div>
                            ) : null}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">
                            {formatMoneyCents(w.netAmountUsdCents, displayCurrency, fxRates)}
                          </td>
                          <td className="py-3.5 px-5 capitalize">
                            <span
                              className={
                                w.status === 'completed' || w.status === 'approved'
                                  ? 'text-emerald-400 font-semibold'
                                  : w.status === 'rejected'
                                  ? 'text-red-400'
                                  : 'text-amber-400'
                              }
                            >
                              {w.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TRANSACTIONS TAB */}
          {tab === 'transactions' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-display font-bold text-white">Transaction Ledger</h1>
                  <p className="text-xs text-slate-400 mt-1">
                    Immutable financial statement covering deposits, investments, fees, realized P&amp;L, and adjustments.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `meridian-statement-${investor.uid.slice(0, 8)}.csv`,
                      ['Timestamp', 'Type', 'Asset', 'Amount USD', 'Balance After USD', 'Reference', 'Description'],
                      filteredLedger.map((e) => [
                        formatTimestamp(e.createdAt, investor.timezone),
                        e.entryType,
                        e.assetSymbol,
                        (e.amountUsdCents / 100).toFixed(2),
                        (e.balanceAfterCents / 100).toFixed(2),
                        e.referenceId,
                        e.description,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white rounded-lg cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Statement (CSV)
                </button>
              </div>

              <div className="flex flex-wrap gap-3 bg-[#0D1321] border border-slate-800 rounded-xl p-4">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search reference or description..."
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white"
                  />
                </div>
                <select
                  value={txTypeFilter}
                  onChange={(e) => setTxTypeFilter(e.target.value)}
                  className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="all">All Categories</option>
                  <option value="deposit">Deposits</option>
                  <option value="withdrawal">Withdrawals</option>
                  <option value="investment_purchase">Investment Purchases</option>
                  <option value="investment_sale">Investment Sales</option>
                  <option value="fee">Fees</option>
                  <option value="realized_pnl">Realized P&amp;L</option>
                  <option value="adjustment">Adjustments</option>
                </select>
                <input
                  type="date"
                  value={txFromDate}
                  onChange={(e) => setTxFromDate(e.target.value)}
                  className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
                <input
                  type="date"
                  value={txToDate}
                  onChange={(e) => setTxToDate(e.target.value)}
                  className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Timestamp</th>
                      <th className="py-3.5 px-5 font-medium">Category</th>
                      <th className="py-3.5 px-5 font-medium">Description</th>
                      <th className="py-3.5 px-5 font-medium text-right">Amount</th>
                      <th className="py-3.5 px-5 font-medium text-right">Balance After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs">
                    {filteredLedger.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          No ledger entries match your filters.
                        </td>
                      </tr>
                    ) : (
                      filteredLedger.map((entry) => (
                        <tr key={entry.id} className="hover:bg-slate-900/40">
                          <td className="py-3.5 px-5 font-mono text-slate-400 whitespace-nowrap">
                            {formatTimestamp(entry.createdAt, investor.timezone)}
                          </td>
                          <td className="py-3.5 px-5 capitalize text-slate-200">
                            {entry.entryType.replace('_', ' ')} · {entry.assetSymbol}
                          </td>
                          <td className="py-3.5 px-5 text-slate-300">{entry.description}</td>
                          <td
                            className={`py-3.5 px-5 text-right font-mono tabular-nums ${
                              entry.amountUsdCents >= 0 ? 'text-emerald-400' : 'text-slate-200'
                            }`}
                          >
                            {entry.amountUsdCents >= 0 ? '+' : ''}
                            {formatMoneyCents(entry.amountUsdCents, displayCurrency, fxRates)}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-slate-300 tabular-nums">
                            {formatMoneyCents(entry.balanceAfterCents, displayCurrency, fxRates)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* NOTIFICATIONS TAB */}
          {tab === 'notifications' && (
            <div className="space-y-4 max-w-3xl">
              <h1 className="text-2xl font-display font-bold text-white">Notification Center</h1>
              <div className="space-y-3">
                {notifications.length === 0 ? (
                  <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border transition-colors ${
                        n.read ? 'bg-[#0D1321]/60 border-slate-800/70' : 'bg-[#0D1321] border-emerald-500/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="text-xs text-slate-400 capitalize mb-1">
                            {n.category} · {formatTimestamp(n.createdAt, investor.timezone)}
                          </div>
                          <div className="text-sm font-semibold text-white">{n.title}</div>
                          <p className="text-xs text-slate-300 mt-1 leading-relaxed">{n.message}</p>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => updateDoc(doc(db, 'notifications', n.id), { read: true })}
                            className="text-xs text-emerald-400 hover:text-emerald-300 shrink-0 cursor-pointer"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* PROFILE & KYC TAB */}
          {tab === 'profile' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleProfileSave}
                className="lg:col-span-6 bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4"
              >
                <h2 className="text-lg font-display font-bold text-white">Personal Profile &amp; Preferences</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">First Name</label>
                    <input
                      type="text"
                      value={profFirst}
                      onChange={(e) => setProfFirst(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Last Name</label>
                    <input
                      type="text"
                      value={profLast}
                      onChange={(e) => setProfLast(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Phone</label>
                    <input
                      type="text"
                      value={profPhone}
                      onChange={(e) => setProfPhone(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Country</label>
                    <select
                      value={profCountry}
                      onChange={(e) => setProfCountry(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                    >
                      {INTERNATIONAL_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800 text-xs text-slate-300">
                  <div className="font-semibold text-white">Email Notification Preferences</div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profNotifyDep}
                      onChange={(e) => setProfNotifyDep(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    Deposit &amp; Blockchain Settlement Alerts
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profNotifyWd}
                      onChange={(e) => setProfNotifyWd(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    Withdrawal Status Notifications
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profNotifySec}
                      onChange={(e) => setProfNotifySec(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    Security &amp; Compliance Alerts
                  </label>
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Save Profile Settings
                </button>
              </form>

              <div className="lg:col-span-6 bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-display font-bold text-white">Identity Verification (KYC)</h2>
                  <span
                    className={`text-xs font-semibold ${
                      investor.kycStatus === 'approved' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {kycLabel}
                  </span>
                </div>

                {kycApps.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs space-y-1">
                    <div className="text-white font-semibold">Latest Submission: {kycApps[0].id}</div>
                    <div className="text-slate-400">
                      {kycApps[0].documentType.replace('_', ' ')} · {kycApps[0].documentNumberMasked} · Status:{' '}
                      <span className="text-slate-200 capitalize">{kycApps[0].status.replace('_', ' ')}</span>
                    </div>
                    {kycApps[0].reviewerNote && (
                      <div className="text-amber-300 pt-1">Compliance Note: {kycApps[0].reviewerNote}</div>
                    )}
                  </div>
                )}

                {investor.kycStatus !== 'approved' && investor.kycStatus !== 'pending_review' && (
                  <form onSubmit={handleKycSubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Document Type</label>
                        <select
                          value={kycDocType}
                          onChange={(e) => setKycDocType(e.target.value as any)}
                          className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                        >
                          <option value="passport">Passport</option>
                          <option value="national_id">National ID Card</option>
                          <option value="drivers_license">Driver&apos;s License</option>
                          <option value="corporate_registry">Corporate Registry Certificate</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Masked ID Number (Last 4)</label>
                        <input
                          type="text"
                          required
                          placeholder="****4829"
                          value={kycDocMasked}
                          onChange={(e) => setKycDocMasked(e.target.value)}
                          className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Date of Birth</label>
                        <input
                          type="date"
                          required
                          value={kycDob}
                          onChange={(e) => setKycDob(e.target.value)}
                          className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Tax Residency</label>
                        <input
                          type="text"
                          required
                          value={kycTaxCountry}
                          onChange={(e) => setKycTaxCountry(e.target.value)}
                          className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Primary Source of Funds</label>
                      <input
                        type="text"
                        required
                        value={kycSourceFunds}
                        onChange={(e) => setKycSourceFunds(e.target.value)}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Document Upload Reference / Verification ID</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. PASSPORT-2026-VERIFIED-REF"
                        value={kycDocRef}
                        onChange={(e) => setKycDocRef(e.target.value)}
                        className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={kycBusy}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      {kycBusy ? 'Submitting...' : 'Submit KYC for Verification'}
                    </button>
                  </form>
                )}

                {investor.kycStatus === 'approved' && (
                  <div className="flex items-center gap-2 text-xs text-emerald-400 pt-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Your identity verification has been approved. Full custody and investment mandates are unlocked.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECURITY TAB */}
          {tab === 'security' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-display font-bold text-white">Security &amp; Access Controls</h1>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4 max-w-2xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="w-5 h-5 text-emerald-400" />
                    <div>
                      <h2 className="text-sm font-semibold text-white">Two-Factor Authentication (RFC 6238 TOTP)</h2>
                      <p className="text-xs text-slate-400">
                        Required for high-trust withdrawal authorization.
                      </p>
                    </div>
                  </div>
                  <span className={`text-xs font-semibold ${investor.twoFactorEnabled ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {investor.twoFactorEnabled ? 'Active' : 'Disabled'}
                  </span>
                </div>

                {!investor.twoFactorEnabled && !totpSetupData && (
                  <button
                    type="button"
                    disabled={totpBusy}
                    onClick={handleStartTotpSetup}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Configure Authenticator App (2FA)
                  </button>
                )}

                {totpSetupData && (
                  <form onSubmit={handleEnableTotp} className="space-y-4 pt-3 border-t border-slate-800">
                    <div className="flex flex-wrap gap-5 items-center">
                      <QrCodeDisplay value={totpSetupData.otpauthUrl} size={140} />
                      <div className="space-y-2 text-xs flex-1 min-w-[200px]">
                        <div className="text-slate-300">
                          Scan this QR code with Google Authenticator, Authy, or 1Password, or enter the manual secret key:
                        </div>
                        <code className="block p-2.5 rounded bg-[#070B14] border border-slate-800 font-mono text-emerald-400 break-all">
                          {totpSetupData.secret}
                        </code>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="text"
                        required
                        maxLength={6}
                        placeholder="Enter 6-digit code"
                        value={totpVerifyCode}
                        onChange={(e) => setTotpVerifyCode(e.target.value)}
                        className="bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm font-mono text-white w-44"
                      />
                      <button
                        type="submit"
                        disabled={totpBusy}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Verify &amp; Activate 2FA
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
                <div className="px-5 py-4 border-b border-slate-800 text-sm font-semibold text-white">
                  Recent Login &amp; Session History
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-3 px-5 font-medium">Timestamp</th>
                      <th className="py-3 px-5 font-medium">Timezone</th>
                      <th className="py-3 px-5 font-medium">Client Environment</th>
                      <th className="py-3 px-5 font-medium">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {loginHistory.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 px-5 font-mono text-slate-300">
                          {formatTimestamp(item.createdAt, investor.timezone)}
                        </td>
                        <td className="py-3 px-5 text-slate-400 font-mono">{item.timezone}</td>
                        <td className="py-3 px-5 text-slate-400 truncate max-w-xs">{item.userAgent}</td>
                        <td className="py-3 px-5 text-emerald-400 capitalize">{item.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUPPORT TAB */}
          {tab === 'support' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateTicket}
                className="lg:col-span-5 bg-[#0D1321] border border-slate-800 rounded-xl p-6 space-y-4"
              >
                <h2 className="text-lg font-display font-bold text-white">Open Support Inquiry</h2>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Category</label>
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value as any)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="account">Account &amp; Profile</option>
                    <option value="kyc">KYC Compliance</option>
                    <option value="deposit">Deposit Verification</option>
                    <option value="withdrawal">Withdrawal Review</option>
                    <option value="investment">Investment Mandate</option>
                    <option value="security">Security Alert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Subject</label>
                  <input
                    type="text"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Message</label>
                  <textarea
                    rows={4}
                    required
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={ticketBusy}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {ticketBusy ? 'Submitting...' : 'Submit Inquiry'}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                <h2 className="text-lg font-display font-bold text-white">Support History</h2>
                {tickets.length === 0 ? (
                  <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
                    No support tickets submitted.
                  </div>
                ) : (
                  tickets.map((t) => (
                    <div key={t.id} className="bg-[#0D1321] border border-slate-800 rounded-xl p-5 space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono text-slate-400">
                          {t.id} · {t.category}
                        </span>
                        <span className="capitalize text-emerald-400">{t.status.replace('_', ' ')}</span>
                      </div>
                      <div className="text-sm font-semibold text-white">{t.subject}</div>
                      <p className="text-xs text-slate-300">{t.message}</p>
                      {t.adminReply && (
                        <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-emerald-200 mt-2">
                          <strong className="block text-emerald-400 mb-1">Support Desk Response</strong>
                          {t.adminReply}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Investment Confirmation Modal */}
      {investConfirmOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0D1321] border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold text-white">Confirm Investment Allocation</h3>
              <button
                type="button"
                onClick={() => setInvestConfirmOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs bg-[#070B14] border border-slate-800 rounded-lg p-4 font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">Mandate</span>
                <span className="text-white">{selectedProduct.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Asset</span>
                <span className="text-white">{investSymbol}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Gross Allocation</span>
                <span className="text-white">{formatMoneyCents(investGrossCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Management Fee ({selectedProduct.managementFeePct}%)</span>
                <span className="text-slate-300">{formatMoneyCents(investFeeCents)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-800">
                <span className="text-slate-400">Estimated {investSymbol} Acquired</span>
                <span className="text-emerald-400 font-semibold">{formatCryptoQty(investEstimatedQty, investSymbol)}</span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={investRiskAck}
                onChange={(e) => setInvestRiskAck(e.target.checked)}
                className="mt-0.5 accent-emerald-600"
              />
              <span>
                I understand digital asset investments can lose value, returns are not guaranteed, and fees are non-refundable once executed.
              </span>
            </label>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setInvestConfirmOpen(false)}
                className="px-4 py-2 bg-slate-900 border border-slate-700 text-xs text-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={investBusy || !investRiskAck}
                onClick={handleConfirmInvestment}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {investBusy ? 'Executing...' : 'Execute Allocation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Investment Detail Inspector Modal */}
      {inspectInvestment && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0D1321] border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold text-white">Investment Mandate Details</h3>
              <button
                type="button"
                onClick={() => setInspectInvestment(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs font-mono tabular-nums bg-[#070B14] border border-slate-800 rounded-lg p-4">
              <div className="flex justify-between">
                <span className="text-slate-400">Investment ID</span>
                <span className="text-white">{inspectInvestment.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Package</span>
                <span className="text-white">{inspectInvestment.productName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Entry Spot Price</span>
                <span className="text-white">{formatUsd(inspectInvestment.entryPriceUsd)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Units Held</span>
                <span className="text-emerald-400">
                  {formatCryptoQty(inspectInvestment.assetQuantity, inspectInvestment.assetSymbol)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Management Fee Paid</span>
                <span className="text-white">{formatMoneyCents(inspectInvestment.feeUsdCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Created</span>
                <span className="text-slate-300">{formatTimestamp(inspectInvestment.createdAt, investor.timezone)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Status</span>
                <span className="text-white uppercase">{inspectInvestment.status}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
