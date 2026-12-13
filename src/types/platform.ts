export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CHF' | 'JPY' | 'CAD' | 'AUD' | 'SGD' | 'AED';
export type KycStatus = 'unverified' | 'pending_review' | 'approved' | 'rejected' | 'more_info_required';
export type AccountStatus = 'active' | 'suspended' | 'restricted';
export type AdminRole = 'super_admin' | 'financial_admin' | 'compliance_admin' | 'support_admin';

export interface Investor {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  preferredCurrency: CurrencyCode;
  timezone: string;
  accountType: 'individual' | 'business';
  companyName?: string;
  kycStatus: KycStatus;
  accountStatus: AccountStatus;
  twoFactorEnabled: boolean;
  availableUsdBalanceCents: number;
  totalInvestedCents: number;
  realizedPnlCents: number;
  notifyDeposits: boolean;
  notifyWithdrawals: boolean;
  notifySecurity: boolean;
  adminNotes?: string;
  createdAt: any;
  updatedAt: any;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  createdAt: any;
  updatedAt: any;
}

export interface KycApplication {
  id: string;
  investorUid: string;
  investorEmail: string;
  investorName: string;
  documentType: 'passport' | 'national_id' | 'drivers_license' | 'corporate_registry';
  documentNumberMasked: string;
  issuingCountry: string;
  dateOfBirth: string;
  taxResidencyCountry: string;
  sourceOfFunds: string;
  documentReference: string;
  status: 'pending_review' | 'approved' | 'rejected' | 'more_info_required';
  reviewerUid?: string;
  reviewerNote?: string;
  createdAt: any;
  updatedAt: any;
}

export interface SupportedAsset {
  symbol: string;
  name: string;
  networks: string[];
  minDeposit: number;
  minWithdrawal: number;
  withdrawalFee: number;
  enabled: boolean;
  description: string;
  updatedAt?: any;
}

export interface InvestmentProduct {
  id: string;
  name: string;
  tierOrder: number;
  minAmountUsd: number;
  maxAmountUsd: number;
  managementFeePct: number;
  performanceFeePct: number;
  lockPeriodDays: number;
  riskProfile: 'Conservative' | 'Balanced' | 'Growth' | 'Institutional';
  methodologyNote: string;
  termsSummary: string;
  enabled: boolean;
  updatedAt?: any;
}

export interface Investment {
  id: string;
  investorUid: string;
  productId: string;
  productName: string;
  assetSymbol: string;
  amountUsdCents: number;
  feeUsdCents: number;
  netAmountUsdCents: number;
  entryPriceUsd: number;
  assetQuantity: number;
  realizedPnlUsdCents: number;
  status: 'active' | 'completed' | 'cancelled';
  riskAcknowledged: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface PortfolioHolding {
  id: string;
  investorUid: string;
  assetSymbol: string;
  assetName: string;
  quantity: number;
  avgCostUsd: number;
  realizedPnlUsdCents: number;
  updatedAt: any;
}

export interface DepositRecord {
  id: string;
  investorUid: string;
  assetSymbol: string;
  network: string;
  depositAddress: string;
  amountCrypto: number;
  amountUsdCents: number;
  txHash: string;
  confirmations: number;
  requiredConfirmations: number;
  status: 'awaiting_tx' | 'confirming' | 'verified' | 'flagged' | 'failed';
  verificationSource?: string;
  reviewerUid?: string;
  reviewerNote?: string;
  createdAt: any;
  updatedAt: any;
}

export interface WithdrawalRecord {
  id: string;
  investorUid: string;
  assetSymbol: string;
  network: string;
  destinationAddress: string;
  amountUsdCents: number;
  networkFeeUsdCents: number;
  netAmountUsdCents: number;
  twoFactorVerified: boolean;
  riskScore: 'low' | 'medium' | 'high';
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  txHash?: string;
  reviewerUid?: string;
  rejectionReason?: string;
  createdAt: any;
  updatedAt: any;
}

export interface LedgerEntry {
  id: string;
  investorUid: string;
  entryType: 'deposit' | 'withdrawal' | 'investment_purchase' | 'investment_sale' | 'fee' | 'realized_pnl' | 'adjustment';
  assetSymbol: string;
  amountUsdCents: number;
  balanceBeforeCents: number;
  balanceAfterCents: number;
  referenceId: string;
  description: string;
  actorUid: string;
  createdAt: any;
}

export interface AccountAdjustment {
  id: string;
  investorUid: string;
  category:
    | 'balance_reconciliation'
    | 'fee_rebate'
    | 'fee_charge'
    | 'portfolio_correction'
    | 'realized_pnl_settlement'
    | 'deposit_reconciliation';
  reason: string;
  previousValueCents: number;
  newValueCents: number;
  deltaCents: number;
  supportingRef?: string;
  adminUid: string;
  adminEmail: string;
  status: 'applied' | 'pending_second_approval' | 'rejected';
  createdAt: any;
}

export interface PlatformNotification {
  id: string;
  investorUid: string;
  category: 'deposit' | 'withdrawal' | 'investment' | 'security' | 'kyc' | 'announcement';
  title: string;
  message: string;
  read: boolean;
  createdAt: any;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: any;
}

export interface PlatformSettings {
  id: string;
  brandName: string;
  tagline: string;
  supportEmail: string;
  sandboxNotice: string;
  termsText: string;
  privacyText: string;
  riskDisclosureText: string;
  restrictedCountries: string[];
  defaultDepositFeePct: number;
  defaultWithdrawalRiskThresholdUsd: number;
  updatedAt?: any;
}

export interface LoginHistoryEntry {
  id: string;
  uid: string;
  email: string;
  userAgent: string;
  timezone: string;
  status: 'success';
  createdAt: any;
}

export interface SupportTicket {
  id: string;
  investorUid: string;
  investorEmail: string;
  subject: string;
  category: 'account' | 'kyc' | 'deposit' | 'withdrawal' | 'investment' | 'security';
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  adminReply?: string;
  createdAt: any;
  updatedAt: any;
}

export interface MarketQuote {
  symbol: string;
  coingeckoId: string;
  name: string;
  category: string;
  networks: string[];
  requiredConfirmations: number;
  description: string;
  priceUsd: number;
  change24hPct: number;
  marketCapUsd: number;
  volume24hUsd: number;
  high24hUsd: number;
  low24hUsd: number;
  sparkline7d: number[];
  lastUpdated: string;
}

export interface PricePoint {
  timestamp: number;
  price: number;
}
