import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Globe,
  Lock,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { INTERNATIONAL_COUNTRIES } from '../data/catalog';
import { formatCompactUsd, formatMoneyCents, formatUsd } from '../lib/formatters';
import type { CurrencyCode, MarketQuote, PricePoint } from '../types/platform';
import { PriceHistoryChart, Sparkline } from './Charts';
import { CryptoLogo } from './CryptoLogo';

type PublicPage = 'home' | 'markets' | 'packages' | 'about' | 'legal';

interface PublicSiteProps {
  onOpenDashboard: () => void;
  initialAsset?: string | null;
}

export const PublicSite: React.FC<PublicSiteProps> = ({ onOpenDashboard }) => {
  const {
    user,
    investor,
    investorLoading,
    markets,
    marketSource,
    marketsLoading,
    marketsError,
    fxRates,
    supportedAssets,
    investmentProducts,
    platformSettings,
    signInWithGoogle,
    registerInvestorProfile,
    signOutUser,
  } = useAuth();

  const [page, setPage] = useState<PublicPage>('home');
  const [legalTab, setLegalTab] = useState<'terms' | 'privacy' | 'risk'>('risk');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'layer1' | 'stablecoin' | 'infrastructure'>('all');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTC');
  const [historyDays, setHistoryDays] = useState<number>(30);
  const [historyData, setHistoryData] = useState<PricePoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>('USD');

  // Auth / Registration Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Registration Form State
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [country, setCountry] = useState('United States');
  const [phone, setPhone] = useState('+1 ');
  const [accountType, setAccountType] = useState<'individual' | 'business'>('individual');
  const [companyName, setCompanyName] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('USD');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [botChallengeA] = useState(() => Math.floor(Math.random() * 8) + 2);
  const [botChallengeB] = useState(() => Math.floor(Math.random() * 7) + 2);
  const [botAnswer, setBotAnswer] = useState('');

  // Pre-fill name from Google account when signed in without investor profile
  useEffect(() => {
    if (user?.displayName && !firstName && !lastName) {
      const parts = user.displayName.trim().split(/\s+/);
      setFirstName(parts[0] || '');
      setLastName(parts.slice(1).join(' ') || '');
    }
  }, [user, firstName, lastName]);

  // Automatically open onboarding if signed in without profile
  useEffect(() => {
    if (user && !investorLoading && !investor && authModalOpen) {
      // Keep modal open on registration step
    }
  }, [user, investorLoading, investor, authModalOpen]);

  // Load historical price chart when selectedSymbol or historyDays changes
  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    fetch(`/api/markets/${encodeURIComponent(selectedSymbol)}/history?days=${historyDays}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('History unavailable'))))
      .then((json) => {
        if (!cancelled) {
          setHistoryData(Array.isArray(json.prices) ? json.prices : []);
        }
      })
      .catch(() => {
        if (!cancelled) setHistoryData([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, historyDays]);

  const activeMarketMap = useMemo(() => {
    const m = new Map<string, MarketQuote>();
    for (const q of markets) m.set(q.symbol, q);
    return m;
  }, [markets]);

  const filteredMarkets = useMemo(() => {
    return markets.filter((q) => {
      const enabledAsset = supportedAssets.find((a) => a.symbol === q.symbol);
      if (enabledAsset && !enabledAsset.enabled) return false;
      const matchesSearch =
        !searchQuery.trim() ||
        q.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.symbol.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;
      if (categoryFilter === 'stablecoin') return q.category.includes('Stablecoin');
      if (categoryFilter === 'layer1') return q.category.includes('Layer 1') || q.category.includes('Proof-of-Stake');
      if (categoryFilter === 'infrastructure') {
        return !q.category.includes('Stablecoin') && !q.category.includes('Layer 1');
      }
      return true;
    });
  }, [markets, supportedAssets, searchQuery, categoryFilter]);

  const selectedQuote = activeMarketMap.get(selectedSymbol) || markets[0] || null;
  const selectedAssetConfig = supportedAssets.find((a) => a.symbol === (selectedQuote?.symbol || selectedSymbol));

  const totalSupportedMarketCap = useMemo(
    () => markets.reduce((sum, m) => sum + (m.marketCapUsd || 0), 0),
    [markets]
  );

  const handleGoogleAuth = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setAuthError(err?.message || 'Sign-in could not be completed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegistrationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!firstName.trim() || !lastName.trim()) {
      setAuthError('First name and last name are required.');
      return;
    }
    if (phone.trim().length < 6) {
      setAuthError('Please enter a valid international phone number.');
      return;
    }
    const selectedCountryObj = INTERNATIONAL_COUNTRIES.find((c) => c.name === country);
    if (selectedCountryObj?.restricted || platformSettings.restrictedCountries.includes(country)) {
      setAuthError(`Registrations from ${country} are currently restricted under compliance policy.`);
      return;
    }
    if (Number(botAnswer.trim()) !== botChallengeA + botChallengeB) {
      setAuthError('Please solve the verification check accurately.');
      return;
    }
    if (!acceptedTerms) {
      setAuthError('You must acknowledge the Risk Disclosure and Terms of Service.');
      return;
    }

    setAuthBusy(true);
    try {
      await registerInvestorProfile({
        firstName,
        lastName,
        phone,
        country,
        accountType,
        companyName: accountType === 'business' ? companyName : undefined,
        preferredCurrency,
      });
      setAuthModalOpen(false);
      onOpenDashboard();
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to complete registration.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openAuthFlow = () => {
    setAuthError(null);
    if (user && investor) {
      onOpenDashboard();
    } else {
      setAuthModalOpen(true);
    }
  };

  const faqs = [
    {
      q: 'How are live cryptocurrency prices sourced?',
      a: 'All asset quotes, 24-hour movements, market capitalizations, and historical price charts are streamed through our server-side market data proxy from CoinGecko and CryptoCompare APIs. No simulated or fabricated price feeds are used.',
    },
    {
      q: 'What verification is required before investing or withdrawing?',
      a: 'Under international AML/KYC standards, every individual or corporate investor must verify their email and complete Identity Verification (KYC/KYB) before funding deposits, entering investment packages, or requesting withdrawals.',
    },
    {
      q: 'Does Meridian Digital guarantee fixed investment returns?',
      a: 'No. Digital asset markets are volatile and investments can lose value. Meridian Digital provides transparent fee schedules, disclosed valuation methodologies, and real-time mark-to-market reporting without promising fixed or guaranteed profits.',
    },
    {
      q: 'Is the platform currently operating in live custody or test mode?',
      a: platformSettings.sandboxNotice,
    },
  ];

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
      {/* Top Bar Contract: Exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-[#070B14]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setPage('home')}
            className="text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {platformSettings.brandName}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => setPage('home')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                page === 'home' ? 'text-white underline underline-offset-8 decoration-emerald-500' : ''
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setPage('markets')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                page === 'markets' ? 'text-white underline underline-offset-8 decoration-emerald-500' : ''
              }`}
            >
              Markets
            </button>
            <button
              type="button"
              onClick={() => setPage('packages')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                page === 'packages' ? 'text-white underline underline-offset-8 decoration-emerald-500' : ''
              }`}
            >
              Packages
            </button>
            <button
              type="button"
              onClick={() => setPage('about')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                page === 'about' ? 'text-white underline underline-offset-8 decoration-emerald-500' : ''
              }`}
            >
              About Us
            </button>
            <button
              type="button"
              onClick={openAuthFlow}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user && investor ? 'Investor Portal' : 'Sign In'}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={openAuthFlow}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user && investor ? 'Open Dashboard' : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Secondary Nav */}
      <div className="md:hidden border-b border-slate-800/80 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-300">
        {(['home', 'markets', 'packages', 'about'] as PublicPage[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setPage(tab)}
            className={`whitespace-nowrap shrink-0 py-1 ${page === tab ? 'text-emerald-400 font-semibold' : ''}`}
          >
            {tab === 'home' ? 'Overview' : tab === 'about' ? 'About Us' : tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
        <button type="button" onClick={openAuthFlow} className="whitespace-nowrap shrink-0 py-1 text-slate-200">
          {user && investor ? 'Portal' : 'Sign In'}
        </button>
      </div>

      {/* Main Public Content */}
      <main className="flex-1">
        {page === 'home' && (
          <>
            {/* Hero Section */}
            <section className="border-b border-slate-800/80 bg-gradient-to-b from-[#0A101F] to-[#070B14]">
              <div className="max-w-[1280px] mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <p className="text-xs font-medium text-emerald-400 tracking-wide mb-4">
                    International Digital Asset Wealth &amp; Custody · Sandbox Test Mode
                  </p>
                  <h1
                    className="font-display font-bold text-white tracking-tight leading-[1.08] mb-6"
                    style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
                  >
                    Invest in the Future of Digital Assets.
                  </h1>
                  <p className="text-base text-slate-300 leading-relaxed max-w-xl mb-8">
                    {platformSettings.brandName} provides individuals and corporate treasuries across eligible jurisdictions with structured digital asset allocation, live mark-to-market reporting, and segregated custody controls.
                  </p>
                  <div className="flex flex-wrap items-center gap-4 mb-8">
                    <button
                      type="button"
                      onClick={openAuthFlow}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Get Started
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage('packages')}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-700 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Explore Investment Opportunities
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-lg">
                    Risk notice: Cryptocurrency investments are subject to market volatility and can lose value. Past performance does not guarantee future returns.
                  </p>
                </div>

                <div className="lg:col-span-6 relative min-h-[320px] lg:min-h-[440px] rounded-xl overflow-hidden border border-slate-800 bg-[#0D1321]">
                  <img
                    src="/src/assets/images/hero_institutional_vault_1796472403219.jpg"
                    alt="Meridian Digital international institutional headquarters overlooking global financial district"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-right"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070B14]/85 via-[#070B14]/25 to-transparent" />
                  <div className="absolute bottom-6 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-xs text-emerald-400 font-medium mb-1">Live Spot Reference</div>
                      <div className="text-lg font-mono font-semibold text-white tabular-nums">
                        {activeMarketMap.get('BTC')
                          ? `BTC ${formatUsd(activeMarketMap.get('BTC')!.priceUsd)}`
                          : 'Connecting to Market Feed...'}
                      </div>
                    </div>
                    <div className="text-xs text-slate-300 font-mono tabular-nums">
                      {markets.length} Supported Assets · {marketSource || 'CoinGecko / CryptoCompare'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Verified Platform Metrics Row below Hero Split */}
              <div className="border-t border-slate-800/80 bg-[#0A0F1C]">
                <div className="max-w-[1280px] mx-auto px-6 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
                  <div>
                    <div className="text-xs text-slate-400 mb-1">Tracked Asset Market Cap</div>
                    <div className="text-xl font-mono font-semibold text-white tabular-nums">
                      {totalSupportedMarketCap > 0 ? formatCompactUsd(totalSupportedMarketCap) : 'Loading...'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 mb-1">Supported Cryptocurrencies</div>
                    <div className="text-xl font-mono font-semibold text-white tabular-nums">
                      {supportedAssets.filter((a) => a.enabled).length} Digital Assets
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 mb-1">Investment Allocation Range</div>
                    <div className="text-xl font-mono font-semibold text-white tabular-nums">$100 – $1,000,000</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 mb-1">Ledger Precision &amp; Audit</div>
                    <div className="text-xl font-mono font-semibold text-emerald-400 tabular-nums">Integer-Cent + 2FA</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Featured Cryptocurrencies Section */}
            <section className="max-w-[1280px] mx-auto px-6 py-20 border-b border-slate-800/80">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl lg:text-3xl font-display font-bold text-white tracking-tight">
                    Featured Digital Assets
                  </h2>
                  <p className="text-sm text-slate-400 mt-2">
                    Live institutional spot quotes from {marketSource || 'CoinGecko & CryptoCompare'} · Updated every 60 seconds
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <select
                    aria-label="Select display currency"
                    value={displayCurrency}
                    onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
                    className="bg-[#0D1321] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    {(['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'SGD', 'AED', 'JPY'] as CurrencyCode[]).map((c) => (
                      <option key={c} value={c}>
                        Display: {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setPage('markets')}
                    className="text-sm font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    View All 13+ Assets
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {marketsError && (
                <div className="p-4 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-200 text-sm mb-6">
                  {marketsError}
                </div>
              )}

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {(marketsLoading ? Array.from({ length: 4 }) : markets.slice(0, 8)).map((quote: any, idx) => {
                  if (marketsLoading) {
                    return (
                      <div key={idx} className="bg-[#0D1321] border border-slate-800 rounded-xl p-5 animate-pulse h-44" />
                    );
                  }
                  const up = quote.change24hPct >= 0;
                  const rate = fxRates[displayCurrency] ?? 1;
                  return (
                    <div
                      key={quote.symbol}
                      className="bg-[#0D1321] border border-slate-800 hover:border-slate-700 rounded-xl p-5 flex flex-col justify-between transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <CryptoLogo symbol={quote.symbol} />
                          <div>
                            <div className="text-sm font-semibold text-white">{quote.name}</div>
                            <div className="text-xs text-slate-400 font-mono">
                              {quote.symbol} · {quote.category.split(' ')[0]}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-mono font-medium tabular-nums inline-flex items-center gap-1 ${
                            up ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                          {up ? '+' : ''}
                          {quote.change24hPct.toFixed(2)}%
                        </span>
                      </div>

                      <div className="my-4 flex items-end justify-between gap-3">
                        <div>
                          <div className="text-lg font-mono font-semibold text-white tabular-nums">
                            {displayCurrency === 'USD'
                              ? formatUsd(quote.priceUsd)
                              : formatMoneyCents(Math.round(quote.priceUsd * 100), displayCurrency, fxRates)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            MCap {formatCompactUsd(quote.marketCapUsd * rate)}
                          </div>
                        </div>
                        <Sparkline data={quote.sparkline7d} positive={up} />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSymbol(quote.symbol);
                          setPage('markets');
                        }}
                        className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                      >
                        Inspect &amp; Invest
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* How It Works */}
            <section className="max-w-[1280px] mx-auto px-6 py-20 border-b border-slate-800/80">
              <div className="max-w-2xl mb-12">
                <h2 className="text-2xl lg:text-3xl font-display font-bold text-white tracking-tight">
                  Structured Onboarding and Custody Process
                </h2>
                <p className="text-sm text-slate-400 mt-3 leading-relaxed">
                  Every account follows institutional compliance checks before capital deployment or withdrawal authorization.
                </p>
              </div>

              <div className="grid md:grid-cols-4 gap-8">
                {[
                  {
                    num: '01. Account & KYC Verification',
                    desc: 'Register an individual or corporate profile, confirm jurisdictional eligibility, and submit government or corporate verification documents.',
                  },
                  {
                    num: '02. Segregated Custody Deposit',
                    desc: 'Select your asset and blockchain network to retrieve a dedicated deposit address and submit verifiable transaction hashes.',
                  },
                  {
                    num: '03. Mandate Allocation',
                    desc: 'Choose an investment tier from $100 to $1,000,000, review disclosed fees and risk terms, and allocate into supported digital assets.',
                  },
                  {
                    num: '04. Oversight & Withdrawal',
                    desc: 'Track live mark-to-market valuations, download ledger statements, and initiate 2FA-protected withdrawals subject to risk checks.',
                  },
                ].map((step) => (
                  <div key={step.num} className="pt-4 border-t border-slate-800">
                    <h3 className="text-base font-display font-semibold text-white mb-2">{step.num}</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">{step.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Investment Opportunities Preview */}
            <section className="max-w-[1280px] mx-auto px-6 py-20 border-b border-slate-800/80">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl lg:text-3xl font-display font-bold text-white tracking-tight">
                    Investment Tiers &amp; Fee Schedules
                  </h2>
                  <p className="text-sm text-slate-400 mt-2 max-w-2xl">
                    Flexible capital tiers spanning $100 to $1,000,000 with transparent management fees and documented valuation methodologies. No fixed returns are promised.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPage('packages')}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  Compare All 6 Tiers
                </button>
              </div>

              <div className="grid md:grid-cols-3 gap-6">
                {investmentProducts.slice(0, 3).map((pkg) => (
                  <div key={pkg.id} className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                        <span>{pkg.riskProfile} Mandate</span>
                        <span className="font-mono">{pkg.lockPeriodDays}d Horizon</span>
                      </div>
                      <h3 className="text-lg font-display font-bold text-white mb-2">{pkg.name}</h3>
                      <div className="text-2xl font-mono font-semibold text-emerald-400 tabular-nums mb-4">
                        ${pkg.minAmountUsd.toLocaleString()} – ${pkg.maxAmountUsd.toLocaleString()}
                      </div>
                      <p className="text-sm text-slate-300 leading-relaxed mb-5">{pkg.termsSummary}</p>
                    </div>
                    <div className="pt-4 border-t border-slate-800/90 space-y-2 text-xs text-slate-400">
                      <div className="flex justify-between">
                        <span>Management Fee</span>
                        <span className="font-mono text-slate-200 tabular-nums">{pkg.managementFeePct}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Performance Fee</span>
                        <span className="font-mono text-slate-200 tabular-nums">{pkg.performanceFeePct}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={openAuthFlow}
                        className="mt-4 w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        Select Tier
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Security & Compliance Section */}
            <section className="max-w-[1280px] mx-auto px-6 py-20 border-b border-slate-800/80 grid lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-5">
                <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0D1321]">
                  <img
                    src="/src/assets/images/security_custody_hardware_1796472404629.jpg"
                    alt="Hardware security module and cold storage cryptographic key architecture"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-cover"
                  />
                </div>
              </div>
              <div className="lg:col-span-7 space-y-6">
                <h2 className="text-2xl lg:text-3xl font-display font-bold text-white tracking-tight">
                  Security Architecture, Risk Controls &amp; Regulatory Transparency
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Investor balances are accounted in integer USD cents with immutable ledger entries, role-separated administrative controls, RFC 6238 two-factor authentication, and strict jurisdictional screening.
                </p>
                <div className="grid sm:grid-cols-2 gap-6 pt-2">
                  <div>
                    <div className="flex items-center gap-2 text-white font-semibold text-sm mb-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      Mandatory KYC &amp; AML Screening
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Identity verification and country compliance checks are enforced at the database rules layer prior to deposits or withdrawals.
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-white font-semibold text-sm mb-1.5">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      Role-Separated Governance
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Financial adjustments require documented justification, prior-to-new value tracking, and dual-approver escalation for high-value changes.
                    </p>
                  </div>
                </div>
                <div className="p-4 rounded-lg bg-[#0D1321] border border-slate-800 text-xs text-slate-300 leading-relaxed">
                  <strong className="text-white">Sandbox Custody Notice:</strong> {platformSettings.sandboxNotice}
                </div>
              </div>
            </section>

            {/* FAQ Section */}
            <section className="max-w-[900px] mx-auto px-6 py-20">
              <h2 className="text-2xl lg:text-3xl font-display font-bold text-white tracking-tight mb-8 text-center">
                Frequently Asked Questions
              </h2>
              <div className="divide-y divide-slate-800 border-y border-slate-800">
                {faqs.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q} className="py-4">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="w-full flex items-center justify-between gap-4 text-left text-sm font-semibold text-white cursor-pointer"
                      >
                        <span>{item.q}</span>
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {isOpen && <p className="text-sm text-slate-400 leading-relaxed mt-3">{item.a}</p>}
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* Supported Cryptocurrencies Marketplace Page */}
        {page === 'markets' && (
          <section className="max-w-[1280px] mx-auto px-6 py-12 space-y-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-3xl font-display font-bold text-white tracking-tight">
                  Supported Cryptocurrency Marketplace
                </h1>
                <p className="text-sm text-slate-400 mt-2">
                  Live market prices, 24-hour performance, market capitalization, and historical charts via {marketSource || 'CoinGecko'}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search BTC, ETH, Solana..."
                    className="bg-[#0D1321] border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#0D1321] border border-slate-800 rounded-lg">
                  {[
                    { id: 'all', label: 'All Assets' },
                    { id: 'layer1', label: 'Layer 1' },
                    { id: 'stablecoin', label: 'Stablecoins' },
                    { id: 'infrastructure', label: 'Payments & DeFi' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategoryFilter(tab.id as any)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        categoryFilter === tab.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Selected Asset Interactive Chart & Details */}
            {selectedQuote && (
              <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 grid lg:grid-cols-12 gap-8">
                <div className="lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                    <div className="flex items-center gap-3">
                      <CryptoLogo symbol={selectedQuote.symbol} size="lg" />
                      <div>
                        <h2 className="text-xl font-display font-bold text-white">
                          {selectedQuote.name} ({selectedQuote.symbol})
                        </h2>
                        <div className="text-xs text-slate-400">
                          {selectedQuote.category} · 24h Change:{' '}
                          <span className={selectedQuote.change24hPct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                            {selectedQuote.change24hPct >= 0 ? '+' : ''}
                            {selectedQuote.change24hPct.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-[#070B14] border border-slate-800 rounded-lg">
                      {[7, 30, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setHistoryDays(d)}
                          className={`px-3 py-1 text-xs font-mono rounded-md cursor-pointer ${
                            historyDays === d ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {d}D
                        </button>
                      ))}
                    </div>
                  </div>
                  {historyLoading ? (
                    <div className="h-[260px] flex items-center justify-center text-sm text-slate-400">
                      Loading historical chart...
                    </div>
                  ) : (
                    <PriceHistoryChart data={historyData} symbol={selectedQuote.symbol} />
                  )}
                </div>

                <div className="lg:col-span-4 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-slate-800 pt-6 lg:pt-0 lg:pl-8">
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold text-white">Asset Investment Profile</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {selectedAssetConfig?.description || selectedQuote.description}
                    </p>
                    <div className="space-y-2.5 text-xs pt-2 border-t border-slate-800/80">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Market Capitalization</span>
                        <span className="font-mono text-white tabular-nums">{formatCompactUsd(selectedQuote.marketCapUsd)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">24h Trading Volume</span>
                        <span className="font-mono text-white tabular-nums">{formatCompactUsd(selectedQuote.volume24hUsd)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Supported Networks</span>
                        <span className="text-right text-slate-200 max-w-[180px]">
                          {(selectedAssetConfig?.networks || selectedQuote.networks).join(', ')}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Min Deposit</span>
                        <span className="font-mono text-white tabular-nums">
                          {selectedAssetConfig?.minDeposit ?? 0.01} {selectedQuote.symbol}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 space-y-3">
                    <button
                      type="button"
                      onClick={openAuthFlow}
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      Invest in {selectedQuote.symbol}
                    </button>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      KYC verification required prior to capital allocation. Asset values fluctuate with market conditions.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Complete Market Table */}
            <div className="bg-[#0D1321] border border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3.5 px-5 font-medium">Asset</th>
                    <th className="py-3.5 px-5 font-medium text-right">Price (USD)</th>
                    <th className="py-3.5 px-5 font-medium text-right">24h Change</th>
                    <th className="py-3.5 px-5 font-medium text-right">Market Cap</th>
                    <th className="py-3.5 px-5 font-medium text-right">24h Volume</th>
                    <th className="py-3.5 px-5 font-medium text-center">7D Trend</th>
                    <th className="py-3.5 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredMarkets.map((q) => {
                    const up = q.change24hPct >= 0;
                    return (
                      <tr
                        key={q.symbol}
                        onClick={() => setSelectedSymbol(q.symbol)}
                        className={`hover:bg-slate-900/60 transition-colors cursor-pointer ${
                          selectedSymbol === q.symbol ? 'bg-slate-900/40' : ''
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <CryptoLogo symbol={q.symbol} size="sm" />
                            <div>
                              <div className="font-semibold text-white">{q.name}</div>
                              <div className="text-xs text-slate-400 font-mono">
                                {q.symbol} · {q.category}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-white tabular-nums">{formatUsd(q.priceUsd)}</td>
                        <td className={`py-3.5 px-5 text-right font-mono tabular-nums ${up ? 'text-emerald-400' : 'text-red-400'}`}>
                          {up ? '+' : ''}
                          {q.change24hPct.toFixed(2)}%
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-slate-300 tabular-nums">
                          {formatCompactUsd(q.marketCapUsd)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono text-slate-400 tabular-nums">
                          {formatCompactUsd(q.volume24hUsd)}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex justify-center">
                            <Sparkline data={q.sparkline7d} positive={up} />
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openAuthFlow();
                            }}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
                          >
                            Invest Now
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Investment Packages Page */}
        {page === 'packages' && (
          <section className="max-w-[1280px] mx-auto px-6 py-12 space-y-10">
            <div className="max-w-3xl">
              <h1 className="text-3xl font-display font-bold text-white tracking-tight">
                Institutional &amp; Individual Investment Packages
              </h1>
              <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                Select a mandate ranging from $100 to $1,000,000. All tiers operate with transparent fee disclosures, live spot pricing, and clear risk governance. Digital asset allocations can lose value.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {investmentProducts
                .filter((p) => p.enabled)
                .map((pkg) => (
                  <div key={pkg.id} className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                        <span>{pkg.riskProfile} Tier</span>
                        <span className="font-mono">{pkg.lockPeriodDays} Days Horizon</span>
                      </div>
                      <h2 className="text-xl font-display font-bold text-white mb-2">{pkg.name}</h2>
                      <div className="text-2xl font-mono font-semibold text-emerald-400 tabular-nums mb-4">
                        ${pkg.minAmountUsd.toLocaleString()} – ${pkg.maxAmountUsd.toLocaleString()}
                      </div>
                      <p className="text-sm text-slate-300 leading-relaxed mb-4">{pkg.termsSummary}</p>
                      <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800/80 text-xs text-slate-400 leading-relaxed mb-5">
                        <strong className="text-slate-200 block mb-1">Disclosed Valuation Methodology</strong>
                        {pkg.methodologyNote}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-800 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Management Fee</span>
                        <span className="font-mono text-white tabular-nums">{pkg.managementFeePct}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Performance Fee</span>
                        <span className="font-mono text-white tabular-nums">{pkg.performanceFeePct}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={openAuthFlow}
                        className="mt-4 w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        Allocate Under {pkg.name}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* About Us Page */}
        {page === 'about' && (
          <section className="max-w-[1280px] mx-auto px-6 py-12 space-y-16">
            <div className="grid lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-6 space-y-5">
                <h1 className="text-3xl lg:text-4xl font-display font-bold text-white tracking-tight">
                  Built for Disciplined International Digital Asset Stewardship
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {platformSettings.brandName} was architected to bridge institutional financial accounting standards with decentralized digital asset markets. We prioritize verifiable ledger integrity, strict KYC/AML compliance, and transparent fee structures over speculative promises.
                </p>
                <div className="grid sm:grid-cols-2 gap-6 pt-4 border-t border-slate-800">
                  <div>
                    <h3 className="text-sm font-semibold text-white mb-1.5">Mission</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Deliver transparent, audit-ready cryptocurrency portfolio administration for global individuals and corporate treasuries.
                    </p>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white mb-1.5">Investment Philosophy</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Capital preservation begins with honest risk disclosure, real-time spot valuation, and disciplined fee accounting.
                    </p>
                  </div>
                </div>
              </div>
              <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-800">
                <img
                  src="/src/assets/images/about_zurich_office_1796472403745.jpg"
                  alt="International private wealth executive boardroom"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto object-cover"
                />
              </div>
            </div>

            {/* Leadership */}
            <div>
              <h2 className="text-2xl font-display font-bold text-white mb-8">Executive Leadership</h2>
              <div className="grid md:grid-cols-2 gap-8">
                <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row gap-6 items-start">
                  <img
                    src="/src/assets/images/leader_elena_vance_1796472403955.jpg"
                    alt="Elena Vance, Chief Executive Officer"
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-xl object-cover shrink-0 border border-slate-700"
                  />
                  <div>
                    <h3 className="text-lg font-display font-semibold text-white">Elena Vance</h3>
                    <div className="text-xs text-emerald-400 mb-3">Chief Executive Officer · Institutional Governance</div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Former cross-border custody director with 16 years overseeing multi-jurisdictional clearing, treasury controls, and compliance frameworks across London and Zurich.
                    </p>
                  </div>
                </div>
                <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row gap-6 items-start">
                  <img
                    src="/src/assets/images/leader_marcus_chen_1796472405318.jpg"
                    alt="Marcus Chen, Chief Investment Officer"
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-xl object-cover shrink-0 border border-slate-700"
                  />
                  <div>
                    <h3 className="text-lg font-display font-semibold text-white">Marcus Chen</h3>
                    <div className="text-xs text-emerald-400 mb-3">Chief Investment Officer · Digital Asset Strategy</div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Quantitative portfolio architect specializing in spot digital asset liquidity, counterparty risk mitigation, and transparent NAV accounting systems.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Regulatory & Test Mode Disclosure */}
            <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 space-y-4">
              <div className="flex items-center gap-2 text-white font-semibold">
                <Globe className="w-5 h-5 text-emerald-400" />
                Regulatory &amp; Operational Status Disclosure
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{platformSettings.sandboxNotice}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{platformSettings.riskDisclosureText}</p>
            </div>
          </section>
        )}

        {/* Legal / Policy Disclosures Page */}
        {page === 'legal' && (
          <section className="max-w-[900px] mx-auto px-6 py-12 space-y-6">
            <div className="flex items-center gap-2 p-1 bg-[#0D1321] border border-slate-800 rounded-lg w-fit">
              {[
                { id: 'risk', label: 'Risk Disclosure' },
                { id: 'terms', label: 'Terms & Conditions' },
                { id: 'privacy', label: 'Privacy Policy' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLegalTab(t.id as any)}
                  className={`px-4 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    legalTab === t.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="bg-[#0D1321] border border-slate-800 rounded-xl p-8 space-y-4">
              <h1 className="text-2xl font-display font-bold text-white">
                {legalTab === 'risk'
                  ? 'Digital Asset Risk Disclosure'
                  : legalTab === 'terms'
                  ? 'Platform Terms and Conditions'
                  : 'Investor Privacy & Data Protection Policy'}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                {legalTab === 'risk'
                  ? platformSettings.riskDisclosureText
                  : legalTab === 'terms'
                  ? platformSettings.termsText
                  : platformSettings.privacyText}
              </p>
              <div className="pt-4 border-t border-slate-800 text-xs text-slate-400">
                Restricted Jurisdictions: {platformSettings.restrictedCountries.join(', ')}.
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-slate-800/80 bg-[#05080F] mt-16">
        <div className="max-w-[1280px] mx-auto px-6 py-12 grid md:grid-cols-4 gap-8 text-xs text-slate-400">
          <div className="space-y-3">
            <div className="text-base font-display font-bold text-white">{platformSettings.brandName}</div>
            <p className="leading-relaxed">
              International digital asset investment and portfolio oversight platform. Operating in verified Sandbox Test Mode.
            </p>
            <div className="text-slate-500">Compliance Desk: {platformSettings.supportEmail}</div>
          </div>

          <div className="space-y-2.5">
            <div className="text-slate-200 font-semibold">Platform</div>
            <div>
              <button type="button" onClick={() => setPage('markets')} className="hover:text-white cursor-pointer">
                Supported Cryptocurrencies
              </button>
            </div>
            <div>
              <button type="button" onClick={() => setPage('packages')} className="hover:text-white cursor-pointer">
                Investment Packages
              </button>
            </div>
            <div>
              <button type="button" onClick={() => setPage('about')} className="hover:text-white cursor-pointer">
                About &amp; Leadership
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-slate-200 font-semibold">Legal &amp; Compliance</div>
            <div>
              <button
                type="button"
                onClick={() => {
                  setLegalTab('risk');
                  setPage('legal');
                }}
                className="hover:text-white cursor-pointer"
              >
                Risk Disclosures
              </button>
            </div>
            <div>
              <button
                type="button"
                onClick={() => {
                  setLegalTab('terms');
                  setPage('legal');
                }}
                className="hover:text-white cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
            </div>
            <div>
              <button
                type="button"
                onClick={() => {
                  setLegalTab('privacy');
                  setPage('legal');
                }}
                className="hover:text-white cursor-pointer"
              >
                Privacy Policy
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-slate-200 font-semibold">Investor Access</div>
            <div>
              <button type="button" onClick={openAuthFlow} className="hover:text-white cursor-pointer">
                Register / Sign In
              </button>
            </div>
            <p className="text-slate-500 leading-relaxed pt-1">
              Cryptocurrency investments carry risk and may lose value. No guaranteed returns.
            </p>
          </div>
        </div>
      </footer>

      {/* Investor Authentication & Onboarding Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#0D1321] border border-slate-800 rounded-xl max-w-lg w-full p-6 sm:p-8 relative my-8">
            <button
              type="button"
              aria-label="Close authentication modal"
              onClick={() => setAuthModalOpen(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {!user ? (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-display font-bold text-white">Investor Sign In &amp; Registration</h2>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    Authenticate securely via verified Google Identity to access your investor dashboard or complete international onboarding.
                  </p>
                </div>

                {authError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                    {authError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleAuth}
                  className="w-full py-3 px-4 bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm rounded-lg flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  {authBusy ? 'Authenticating...' : 'Continue with Google Account'}
                </button>

                <div className="pt-4 border-t border-slate-800 text-xs text-slate-400 space-y-2 leading-relaxed">
                  <p>
                    Your email verification status is checked automatically. New accounts proceed directly to international profile registration and KYC submission.
                  </p>
                </div>
              </div>
            ) : investor ? (
              <div className="space-y-5 text-center py-4">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <div>
                  <h2 className="text-xl font-display font-bold text-white">
                    Signed in as {investor.firstName} {investor.lastName}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">{investor.email}</p>
                </div>
                <div className="flex gap-3 justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalOpen(false);
                      onOpenDashboard();
                    }}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Open Investor Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => signOutUser()}
                    className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded-lg cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegistrationSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-white">Complete Investor Registration</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Verified Email: <span className="text-slate-200 font-mono">{user.email}</span>
                  </p>
                </div>

                {authError && (
                  <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                    {authError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">First Name</label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Last Name</label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Country of Residence</label>
                    <select
                      value={country}
                      onChange={(e) => {
                        const cName = e.target.value;
                        setCountry(cName);
                        const match = INTERNATIONAL_COUNTRIES.find((c) => c.name === cName);
                        if (match) setPhone(`${match.dialCode} `);
                      }}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    >
                      {INTERNATIONAL_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.name}>
                          {c.name} {c.restricted ? '(Restricted)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Phone Number</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555 0192"
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Account Type</label>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value as 'individual' | 'business')}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="individual">Individual Investor</option>
                      <option value="business">Business / Treasury</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Preferred Display Currency</label>
                    <select
                      value={preferredCurrency}
                      onChange={(e) => setPreferredCurrency(e.target.value as CurrencyCode)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                    >
                      {(['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'SGD', 'AED', 'JPY'] as CurrencyCode[]).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {accountType === 'business' && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Registered Entity / Company Name</label>
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Anti-Bot Verification: What is {botChallengeA} + {botChallengeB}?
                  </label>
                  <input
                    type="number"
                    required
                    value={botAnswer}
                    onChange={(e) => setBotAnswer(e.target.value)}
                    className="w-full bg-[#070B14] border border-slate-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span>
                    I acknowledge that cryptocurrency investments can lose value, are not guaranteed, and are subject to KYC verification prior to funding or trading.
                  </span>
                </label>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => signOutUser()}
                    className="text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Switch Google Account
                  </button>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {authBusy ? 'Creating Account...' : 'Create Investor Account'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
