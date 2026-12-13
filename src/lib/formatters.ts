import type { CurrencyCode } from '../types/platform';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  CHF: 'CHF ',
  JPY: '¥',
  CAD: 'CA$',
  AUD: 'A$',
  SGD: 'S$',
  AED: 'AED ',
};

export function formatMoneyCents(
  cents: number,
  currency: CurrencyCode = 'USD',
  fxRates: Record<string, number> = { USD: 1 }
): string {
  const usd = cents / 100;
  const rate = fxRates[currency] ?? 1;
  const converted = usd * rate;
  const decimals = currency === 'JPY' ? 0 : 2;
  const sign = converted < 0 ? '-' : '';
  const abs = Math.abs(converted);
  return `${sign}${CURRENCY_SYMBOLS[currency] || '$'}${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return '$0.00';
  if (amount > 0 && amount < 0.01) {
    return `$${amount.toFixed(6)}`;
  }
  if (amount > 0 && amount < 1) {
    return `$${amount.toFixed(4)}`;
  }
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  if (amount >= 1e12) return `$${(amount / 1e12).toFixed(2)}T`;
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(2)}M`;
  return `$${amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function formatCryptoQty(qty: number, symbol: string): string {
  if (!Number.isFinite(qty)) return `0 ${symbol}`;
  const decimals = ['USDT', 'USDC', 'XRP', 'ADA', 'DOGE'].includes(symbol) ? 2 : 6;
  return `${qty.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: decimals })} ${symbol}`;
}

export function formatTimestamp(ts: any, timezone?: string): string {
  if (!ts) return 'Pending';
  let date: Date;
  if (typeof ts?.toDate === 'function') {
    date = ts.toDate();
  } else if (ts?.seconds) {
    date = new Date(ts.seconds * 1000);
  } else {
    date = new Date(ts);
  }
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleString('en-US', {
      timeZone: timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function validateWalletAddress(address: string, network: string): boolean {
  const clean = address.trim();
  if (clean.length < 20 || clean.length > 128) return false;
  const net = network.toLowerCase();
  if (net.includes('erc-20') || net.includes('bep-20') || net.includes('arbitrum') || net.includes('base') || net.includes('polygon') || net.includes('avalanche')) {
    return /^0x[a-fA-F0-9]{40}$/.test(clean);
  }
  if (net.includes('bitcoin') || net.includes('lightning')) {
    return /^(bc1|tb1|[13mn2])[a-zA-HJ-NP-Z0-9]{24,62}$/.test(clean);
  }
  if (net.includes('tron') || net.includes('trc-20')) {
    return /^T[a-zA-Z0-9]{33}$/.test(clean);
  }
  if (net.includes('solana')) {
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(clean);
  }
  if (net.includes('xrp')) {
    return /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(clean);
  }
  return /^[a-zA-Z0-9_:\-]{20,128}$/.test(clean);
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
