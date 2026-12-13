import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_INVESTMENT_PRODUCTS,
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_SUPPORTED_ASSETS,
} from '../data/catalog';
import type {
  AdminRole,
  AdminUser,
  CurrencyCode,
  InvestmentProduct,
  Investor,
  MarketQuote,
  PlatformSettings,
  SupportedAsset,
} from '../types/platform';

interface RegistrationInput {
  firstName: string;
  lastName: string;
  phone: string;
  country: string;
  accountType: 'individual' | 'business';
  companyName?: string;
  preferredCurrency: CurrencyCode;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  investor: Investor | null;
  investorLoading: boolean;
  adminUser: AdminUser | null;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  markets: MarketQuote[];
  marketSource: string;
  marketsLoading: boolean;
  marketsError: string | null;
  refreshMarkets: () => Promise<void>;
  fxRates: Record<string, number>;
  supportedAssets: SupportedAsset[];
  investmentProducts: InvestmentProduct[];
  platformSettings: PlatformSettings;
  refreshCatalog: () => Promise<void>;
  signInWithGoogle: () => Promise<User>;
  registerInvestorProfile: (input: RegistrationInput) => Promise<void>;
  signOutUser: () => Promise<void>;
  seedInitialCatalogIfAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [investor, setInvestor] = useState<Investor | null>(null);
  const [investorLoading, setInvestorLoading] = useState(false);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);

  const [markets, setMarkets] = useState<MarketQuote[]>([]);
  const [marketSource, setMarketSource] = useState<string>('');
  const [marketsLoading, setMarketsLoading] = useState<boolean>(true);
  const [marketsError, setMarketsError] = useState<string | null>(null);
  const [fxRates, setFxRates] = useState<Record<string, number>>({ USD: 1 });

  const [supportedAssets, setSupportedAssets] = useState<SupportedAsset[]>(DEFAULT_SUPPORTED_ASSETS);
  const [investmentProducts, setInvestmentProducts] = useState<InvestmentProduct[]>(DEFAULT_INVESTMENT_PRODUCTS);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);

  const refreshMarkets = useCallback(async () => {
    try {
      setMarketsError(null);
      const resp = await fetch('/api/markets');
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to load live market prices.');
      }
      const data = await resp.json();
      setMarkets(Array.isArray(data.data) ? data.data : []);
      setMarketSource(data.source || 'Live Market API');
    } catch (err: any) {
      setMarketsError(err?.message || 'Market feed temporarily unavailable.');
    } finally {
      setMarketsLoading(false);
    }
  }, []);

  const refreshFx = useCallback(async () => {
    try {
      const resp = await fetch('/api/fx-rates');
      if (resp.ok) {
        const json = await resp.json();
        if (json?.rates) setFxRates(json.rates);
      }
    } catch {
      // Fallback remains USD=1
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const assetsSnap = await getDocs(query(collection(db, 'supportedAssets'), limit(50)));
      if (!assetsSnap.empty) {
        const list = assetsSnap.docs.map((d) => d.data() as SupportedAsset);
        setSupportedAssets(list);
      }

      const productsSnap = await getDocs(query(collection(db, 'investmentProducts'), orderBy('tierOrder', 'asc'), limit(30)));
      if (!productsSnap.empty) {
        const list = productsSnap.docs.map((d) => d.data() as InvestmentProduct);
        setInvestmentProducts(list);
      }

      const settingsSnap = await getDoc(doc(db, 'platformSettings', 'public_config'));
      if (settingsSnap.exists()) {
        setPlatformSettings(settingsSnap.data() as PlatformSettings);
      }
    } catch {
      // Keep default institutional catalog on initial unseeded state
    }
  }, []);

  useEffect(() => {
    refreshMarkets();
    refreshFx();
    refreshCatalog();
    const marketTimer = setInterval(refreshMarkets, 60_000);
    return () => clearInterval(marketTimer);
  }, [refreshMarkets, refreshFx, refreshCatalog]);

  // Auth State Subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setInvestor(null);
        setAdminUser(null);
        setInvestorLoading(false);
        return;
      }

      // Resolve Admin status
      try {
        const adminRef = doc(db, 'admins', firebaseUser.uid);
        const adminSnap = await getDoc(adminRef);
        if (adminSnap.exists()) {
          const a = adminSnap.data() as AdminUser;
          if (a.status === 'active') {
            setAdminUser(a);
          } else {
            setAdminUser(null);
          }
        } else if (firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL && firebaseUser.emailVerified) {
          // Auto-bootstrap Super Admin profile in Firestore on first login
          const bootstrapAdmin: AdminUser = {
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName || 'Chief Platform Administrator',
            role: 'super_admin',
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(adminRef, bootstrapAdmin);
          setAdminUser({ ...bootstrapAdmin, createdAt: new Date(), updatedAt: new Date() });
        } else {
          setAdminUser(null);
        }
      } catch {
        if (firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL && firebaseUser.emailVerified) {
          setAdminUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName || 'Super Administrator',
            role: 'super_admin',
            status: 'active',
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        } else {
          setAdminUser(null);
        }
      }
    });
    return unsub;
  }, []);

  // Subscribe to investor profile document when signed in
  useEffect(() => {
    if (!authReady || !user) return;
    setInvestorLoading(true);
    const ref = doc(db, 'investors', user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setInvestor(snap.data() as Investor);
        } else {
          setInvestor(null);
        }
        setInvestorLoading(false);
      },
      (error) => {
        setInvestorLoading(false);
        handleFirestoreError(error, OperationType.GET, `investors/${user.uid}`);
      }
    );
    return unsub;
  }, [authReady, user]);

  const recordLoginEvent = async (firebaseUser: User) => {
    try {
      const loginId = `login_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await setDoc(doc(db, 'loginHistory', loginId), {
        id: loginId,
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        userAgent: navigator.userAgent.slice(0, 190),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        status: 'success',
        createdAt: serverTimestamp(),
      });
    } catch {
      // Do not block sign-in if login history write fails
    }
  };

  const signInWithGoogle = async (): Promise<User> => {
    const result = await signInWithPopup(auth, googleAuthProvider);
    await recordLoginEvent(result.user);
    return result.user;
  };

  const registerInvestorProfile = async (input: RegistrationInput): Promise<void> => {
    if (!user || !user.email) {
      throw new Error('You must sign in first before completing investor registration.');
    }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const docRef = doc(db, 'investors', user.uid);
    const payload: Record<string, any> = {
      uid: user.uid,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: user.email,
      phone: input.phone.trim(),
      country: input.country.trim(),
      preferredCurrency: input.preferredCurrency,
      timezone: tz,
      accountType: input.accountType,
      kycStatus: 'unverified',
      accountStatus: 'active',
      twoFactorEnabled: false,
      availableUsdBalanceCents: 0,
      totalInvestedCents: 0,
      realizedPnlCents: 0,
      notifyDeposits: true,
      notifyWithdrawals: true,
      notifySecurity: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.accountType === 'business' && input.companyName?.trim()) {
      payload.companyName = input.companyName.trim();
    }

    try {
      const batch = writeBatch(db);
      batch.set(docRef, payload);

      const notifId = `notif_welcome_${Date.now()}`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        investorUid: user.uid,
        category: 'kyc',
        title: 'Complete Identity Verification (KYC)',
        message: 'Your Meridian Digital account has been registered. Submit your identity verification documents to enable deposits, investments, and withdrawals.',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      // Dispatch transactional registration email
      await fetch('/api/notifications/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: user.email,
          template: 'registration_confirmation',
          subject: 'Welcome to Meridian Digital — Complete Identity Verification',
          headline: `Welcome, ${input.firstName.trim()}`,
          bodyText: `Your investor profile (${input.accountType}) has been registered for ${input.country}. Next step: complete KYC verification inside your Investor Dashboard to activate custody deposits and investment mandates.`,
        }),
      }).catch(() => {});
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `investors/${user.uid}`);
    }
  };

  const seedInitialCatalogIfAdmin = useCallback(async () => {
    if (!user || !adminUser) return;
    try {
      const existingProducts = await getDocs(query(collection(db, 'investmentProducts'), limit(1)));
      const existingAssets = await getDocs(query(collection(db, 'supportedAssets'), limit(1)));
      const existingSettings = await getDoc(doc(db, 'platformSettings', 'public_config'));

      if (!existingProducts.empty && !existingAssets.empty && existingSettings.exists()) {
        return;
      }

      const batch = writeBatch(db);
      if (existingAssets.empty) {
        for (const asset of DEFAULT_SUPPORTED_ASSETS) {
          batch.set(doc(db, 'supportedAssets', asset.symbol), {
            ...asset,
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (existingProducts.empty) {
        for (const product of DEFAULT_INVESTMENT_PRODUCTS) {
          batch.set(doc(db, 'investmentProducts', product.id), {
            ...product,
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (!existingSettings.exists()) {
        batch.set(doc(db, 'platformSettings', 'public_config'), {
          ...DEFAULT_PLATFORM_SETTINGS,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await refreshCatalog();
    } catch (err) {
      console.warn('Catalog seed notice:', err);
    }
  }, [user, adminUser, refreshCatalog]);

  const signOutUser = async () => {
    await signOut(auth);
    setInvestor(null);
    setAdminUser(null);
  };

  const isAdmin = Boolean(adminUser && adminUser.status === 'active');

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        investor,
        investorLoading,
        adminUser,
        isAdmin,
        adminRole: adminUser?.role || null,
        markets,
        marketSource,
        marketsLoading,
        marketsError,
        refreshMarkets,
        fxRates,
        supportedAssets,
        investmentProducts,
        platformSettings,
        refreshCatalog,
        signInWithGoogle,
        registerInvestorProfile,
        signOutUser,
        seedInitialCatalogIfAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
