/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InvestorDashboard } from './components/InvestorDashboard';
import { PublicSite } from './components/PublicSite';
import { AuthProvider, useAuth } from './context/AuthContext';

type AppRoute = 'public' | 'investor' | 'admin';

function resolveInitialRoute(): AppRoute {
  const p = window.location.pathname.toLowerCase();
  if (p === '/admin' || p.startsWith('/admin/')) {
    return 'admin';
  }
  if (p === '/dashboard' || p.startsWith('/dashboard/')) {
    return 'investor';
  }
  return 'public';
}

function PlatformRouter() {
  const { user, investor, authReady } = useAuth();
  const [route, setRoute] = useState<AppRoute>(resolveInitialRoute);

  useEffect(() => {
    const onPop = () => setRoute(resolveInitialRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    const nextPath = next === 'admin' ? '/admin/login' : next === 'investor' ? '/dashboard' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (route === 'admin') {
    return <AdminDashboard onExitToPublic={() => navigate('public')} />;
  }

  if (route === 'investor' && authReady && user && investor) {
    return <InvestorDashboard onBackToPublic={() => navigate('public')} />;
  }

  return <PublicSite onOpenDashboard={() => navigate('investor')} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PlatformRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
