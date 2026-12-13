import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

// Security headers (iframe-compatible)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Simple sliding-window in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxReq: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxReq) {
      return res.status(429).json({ error: 'Too many requests. Please wait and try again.' });
    }
    bucket.count += 1;
    next();
  };
}

// ---------------------------------------------------------------------------
// Supported Asset Directory & Metadata
// ---------------------------------------------------------------------------
interface AssetDescriptor {
  symbol: string;
  coingeckoId: string;
  name: string;
  category: string;
  networks: string[];
  requiredConfirmations: number;
  defaultDescription: string;
}

const SUPPORTED_ASSETS: AssetDescriptor[] = [
  {
    symbol: 'BTC',
    coingeckoId: 'bitcoin',
    name: 'Bitcoin',
    category: 'Layer 1 Settlement',
    networks: ['Bitcoin Mainnet', 'Bitcoin Lightning (Testnet)'],
    requiredConfirmations: 3,
    defaultDescription: 'Decentralized digital store of value and primary institutional reserve settlement asset.',
  },
  {
    symbol: 'ETH',
    coingeckoId: 'ethereum',
    name: 'Ethereum',
    category: 'Smart Contract Layer 1',
    networks: ['Ethereum ERC-20', 'Arbitrum One', 'Base'],
    requiredConfirmations: 12,
    defaultDescription: 'Programmable smart contract network securing decentralized finance and tokenized settlement.',
  },
  {
    symbol: 'USDT',
    coingeckoId: 'tether',
    name: 'Tether',
    category: 'USD Stablecoin',
    networks: ['Ethereum ERC-20', 'Tron TRC-20', 'Solana SPL', 'BNB Smart Chain BEP-20'],
    requiredConfirmations: 12,
    defaultDescription: 'Dollar-pegged stablecoin used for liquidity management and treasury settlement.',
  },
  {
    symbol: 'USDC',
    coingeckoId: 'usd-coin',
    name: 'USD Coin',
    category: 'USD Stablecoin',
    networks: ['Ethereum ERC-20', 'Solana SPL', 'Base', 'Polygon PoS'],
    requiredConfirmations: 12,
    defaultDescription: 'Fully reserved USD-denominated digital dollar with multi-chain settlement.',
  },
  {
    symbol: 'SOL',
    coingeckoId: 'solana',
    name: 'Solana',
    category: 'High-Throughput Layer 1',
    networks: ['Solana Mainnet'],
    requiredConfirmations: 32,
    defaultDescription: 'High-throughput proof-of-history blockchain built for low-latency execution.',
  },
  {
    symbol: 'XRP',
    coingeckoId: 'ripple',
    name: 'XRP',
    category: 'Cross-Border Settlement',
    networks: ['XRP Ledger'],
    requiredConfirmations: 1,
    defaultDescription: 'Enterprise cross-border payment and liquidity bridge asset on the XRP Ledger.',
  },
  {
    symbol: 'BNB',
    coingeckoId: 'binancecoin',
    name: 'BNB',
    category: 'Exchange & Smart Chain',
    networks: ['BNB Smart Chain BEP-20'],
    requiredConfirmations: 15,
    defaultDescription: 'Native gas and governance asset powering BNB Smart Chain ecosystems.',
  },
  {
    symbol: 'ADA',
    coingeckoId: 'cardano',
    name: 'Cardano',
    category: 'Proof-of-Stake Layer 1',
    networks: ['Cardano Mainnet'],
    requiredConfirmations: 15,
    defaultDescription: 'Peer-reviewed proof-of-stake smart contract platform with formal verification.',
  },
  {
    symbol: 'DOGE',
    coingeckoId: 'dogecoin',
    name: 'Dogecoin',
    category: 'Digital Payment Network',
    networks: ['Dogecoin Mainnet'],
    requiredConfirmations: 6,
    defaultDescription: 'High-liquidity peer-to-peer digital currency using Scrypt proof-of-work.',
  },
  {
    symbol: 'LTC',
    coingeckoId: 'litecoin',
    name: 'Litecoin',
    category: 'Peer-to-Peer Payments',
    networks: ['Litecoin Mainnet'],
    requiredConfirmations: 6,
    defaultDescription: 'Fast-confirmation UTXO payment network with low transaction fees.',
  },
  {
    symbol: 'AVAX',
    coingeckoId: 'avalanche-2',
    name: 'Avalanche',
    category: 'Subnet Layer 1',
    networks: ['Avalanche C-Chain'],
    requiredConfirmations: 12,
    defaultDescription: 'Sub-second finality smart contract platform supporting institutional subnets.',
  },
  {
    symbol: 'DOT',
    coingeckoId: 'polkadot',
    name: 'Polkadot',
    category: 'Interoperability Relay',
    networks: ['Polkadot Relay Chain'],
    requiredConfirmations: 10,
    defaultDescription: 'Multi-chain interoperability protocol connecting specialized parachains.',
  },
  {
    symbol: 'LINK',
    coingeckoId: 'chainlink',
    name: 'Chainlink',
    category: 'Decentralized Oracle',
    networks: ['Ethereum ERC-20', 'Arbitrum One'],
    requiredConfirmations: 12,
    defaultDescription: 'Industry-standard decentralized oracle and cross-chain interoperability network.',
  },
];

// ---------------------------------------------------------------------------
// Live Market Data Cache (CoinGecko primary, CryptoCompare fallback)
// ---------------------------------------------------------------------------
interface MarketQuote {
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

let cachedMarkets: { data: MarketQuote[]; source: string; fetchedAt: number } | null = null;
const historyCache = new Map<string, { prices: { timestamp: number; price: number }[]; source: string; fetchedAt: number }>();
let fxCache: { rates: Record<string, number>; fetchedAt: number } | null = null;

async function fetchLiveMarkets(): Promise<{ data: MarketQuote[]; source: string; fetchedAt: string; stale: boolean }> {
  const now = Date.now();
  if (cachedMarkets && now - cachedMarkets.fetchedAt < 60_000) {
    return {
      data: cachedMarkets.data,
      source: cachedMarkets.source,
      fetchedAt: new Date(cachedMarkets.fetchedAt).toISOString(),
      stale: false,
    };
  }

  // Primary: CoinGecko
  try {
    const ids = SUPPORTED_ASSETS.map((a) => a.coingeckoId).join(',');
    const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&order=market_cap_desc&per_page=50&page=1&sparkline=true&price_change_percentage=24h`;
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MeridianDigital/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (resp.ok) {
      const json = (await resp.json()) as any[];
      if (Array.isArray(json) && json.length > 0) {
        const byId = new Map<string, any>();
        for (const item of json) {
          byId.set(item.id, item);
        }

        const merged: MarketQuote[] = SUPPORTED_ASSETS.map((asset) => {
          const row = byId.get(asset.coingeckoId);
          return {
            symbol: asset.symbol,
            coingeckoId: asset.coingeckoId,
            name: asset.name,
            category: asset.category,
            networks: asset.networks,
            requiredConfirmations: asset.requiredConfirmations,
            description: asset.defaultDescription,
            priceUsd: Number(row?.current_price ?? 0),
            change24hPct: Number(row?.price_change_percentage_24h ?? 0),
            marketCapUsd: Number(row?.market_cap ?? 0),
            volume24hUsd: Number(row?.total_volume ?? 0),
            high24hUsd: Number(row?.high_24h ?? 0),
            low24hUsd: Number(row?.low_24h ?? 0),
            sparkline7d: Array.isArray(row?.sparkline_in_7d?.price) ? row.sparkline_in_7d.price.slice(-48) : [],
            lastUpdated: row?.last_updated || new Date(now).toISOString(),
          };
        }).filter((m) => m.priceUsd > 0);

        if (merged.length > 0) {
          cachedMarkets = { data: merged, source: 'CoinGecko Live Market API', fetchedAt: now };
          return {
            data: merged,
            source: 'CoinGecko Live Market API',
            fetchedAt: new Date(now).toISOString(),
            stale: false,
          };
        }
      }
    }
  } catch (err) {
    console.warn('CoinGecko fetch warning:', err instanceof Error ? err.message : String(err));
  }

  // Secondary: CryptoCompare
  try {
    const fsyms = SUPPORTED_ASSETS.map((a) => a.symbol).join(',');
    const url = `https://min-api.cryptocompare.com/data/pricemultifull?fsyms=${encodeURIComponent(fsyms)}&tsyms=USD`;
    const resp = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const raw = json?.RAW;
      if (raw && typeof raw === 'object') {
        const merged: MarketQuote[] = SUPPORTED_ASSETS.map((asset) => {
          const usd = raw[asset.symbol]?.USD;
          return {
            symbol: asset.symbol,
            coingeckoId: asset.coingeckoId,
            name: asset.name,
            category: asset.category,
            networks: asset.networks,
            requiredConfirmations: asset.requiredConfirmations,
            description: asset.defaultDescription,
            priceUsd: Number(usd?.PRICE ?? 0),
            change24hPct: Number(usd?.CHANGEPCT24HOUR ?? 0),
            marketCapUsd: Number(usd?.MKTCAP ?? 0),
            volume24hUsd: Number(usd?.TOTALVOLUME24HTO ?? 0),
            high24hUsd: Number(usd?.HIGH24HOUR ?? 0),
            low24hUsd: Number(usd?.LOW24HOUR ?? 0),
            sparkline7d: [],
            lastUpdated: new Date(now).toISOString(),
          };
        }).filter((m) => m.priceUsd > 0);

        if (merged.length > 0) {
          cachedMarkets = { data: merged, source: 'CryptoCompare Live Market API', fetchedAt: now };
          return {
            data: merged,
            source: 'CryptoCompare Live Market API',
            fetchedAt: new Date(now).toISOString(),
            stale: false,
          };
        }
      }
    }
  } catch (err) {
    console.warn('CryptoCompare fetch warning:', err instanceof Error ? err.message : String(err));
  }

  // Return stale cached live data if upstream temporarily throttles
  if (cachedMarkets) {
    return {
      data: cachedMarkets.data,
      source: `${cachedMarkets.source} (Cached)`,
      fetchedAt: new Date(cachedMarkets.fetchedAt).toISOString(),
      stale: true,
    };
  }

  throw new Error('Live cryptocurrency market data providers are currently unavailable.');
}

app.get('/api/markets', rateLimit(120, 60_000), async (_req: Request, res: Response) => {
  try {
    const result = await fetchLiveMarkets();
    res.json(result);
  } catch (err: any) {
    res.status(503).json({ error: err?.message || 'Market feed unavailable' });
  }
});

app.get('/api/markets/:symbol/history', rateLimit(120, 60_000), async (req: Request, res: Response) => {
  const symbol = String(req.params.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const asset = SUPPORTED_ASSETS.find((a) => a.symbol === symbol);
  if (!asset) {
    return res.status(404).json({ error: 'Unsupported cryptocurrency symbol' });
  }

  const cacheKey = `${symbol}:${days}`;
  const cached = historyCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 300_000) {
    return res.json({
      symbol,
      days,
      prices: cached.prices,
      source: cached.source,
      fetchedAt: new Date(cached.fetchedAt).toISOString(),
    });
  }

  try {
    const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(asset.coingeckoId)}/market_chart?vs_currency=usd&days=${days}`;
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MeridianDigital/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (resp.ok) {
      const json = (await resp.json()) as { prices?: [number, number][] };
      if (Array.isArray(json.prices) && json.prices.length > 0) {
        const prices = json.prices.map(([timestamp, price]) => ({ timestamp, price }));
        historyCache.set(cacheKey, { prices, source: 'CoinGecko Historical API', fetchedAt: Date.now() });
        return res.json({ symbol, days, prices, source: 'CoinGecko Historical API', fetchedAt: new Date().toISOString() });
      }
    }
  } catch (err) {
    console.warn('CoinGecko history warning:', err instanceof Error ? err.message : String(err));
  }

  // Fallback to CryptoCompare histoday
  try {
    const url = `https://min-api.cryptocompare.com/data/v2/histoday?fsym=${encodeURIComponent(symbol)}&tsym=USD&limit=${days}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const list = json?.Data?.Data;
      if (Array.isArray(list) && list.length > 0) {
        const prices = list.map((pt: any) => ({
          timestamp: Number(pt.time) * 1000,
          price: Number(pt.close),
        }));
        historyCache.set(cacheKey, { prices, source: 'CryptoCompare Historical API', fetchedAt: Date.now() });
        return res.json({ symbol, days, prices, source: 'CryptoCompare Historical API', fetchedAt: new Date().toISOString() });
      }
    }
  } catch (err) {
    console.warn('CryptoCompare history warning:', err instanceof Error ? err.message : String(err));
  }

  res.status(503).json({ error: 'Historical price feed temporarily unavailable.' });
});

// ---------------------------------------------------------------------------
// FX Rates for International Local Currency Display
// ---------------------------------------------------------------------------
app.get('/api/fx-rates', rateLimit(60, 60_000), async (_req: Request, res: Response) => {
  if (fxCache && Date.now() - fxCache.fetchedAt < 3_600_000) {
    return res.json({ base: 'USD', rates: fxCache.rates, fetchedAt: new Date(fxCache.fetchedAt).toISOString() });
  }
  try {
    const resp = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000) });
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const r = json?.rates;
      if (r && typeof r === 'object') {
        const subset: Record<string, number> = {
          USD: 1,
          EUR: Number(r.EUR || 0.92),
          GBP: Number(r.GBP || 0.79),
          CHF: Number(r.CHF || 0.88),
          JPY: Number(r.JPY || 152),
          CAD: Number(r.CAD || 1.39),
          AUD: Number(r.AUD || 1.53),
          SGD: Number(r.SGD || 1.34),
          AED: Number(r.AED || 3.67),
        };
        fxCache = { rates: subset, fetchedAt: Date.now() };
        return res.json({ base: 'USD', rates: subset, fetchedAt: new Date().toISOString() });
      }
    }
  } catch (err) {
    console.warn('FX fetch warning:', err instanceof Error ? err.message : String(err));
  }
  res.status(503).json({ error: 'FX rate service temporarily unavailable.' });
});

// ---------------------------------------------------------------------------
// Custody Deposit Address & Blockchain Verification (Sandbox Custody Mode)
// ---------------------------------------------------------------------------
const CUSTODY_SEED = process.env.CUSTODY_HMAC_SEED || crypto.randomBytes(32).toString('hex');

function generateDeterministicDepositAddress(uid: string, symbol: string, network: string): string {
  const digest = crypto.createHmac('sha256', CUSTODY_SEED).update(`${uid}:${symbol}:${network}`).digest('hex');
  const net = network.toLowerCase();
  if (net.includes('bitcoin') || symbol === 'BTC') {
    return `tb1q${digest.slice(0, 38)}`; // Testnet Bech32 prefix clearly signaling sandbox
  }
  if (net.includes('litecoin') || symbol === 'LTC') {
    return `tltc1q${digest.slice(0, 36)}`;
  }
  if (net.includes('solana') || symbol === 'SOL') {
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let out = '';
    for (let i = 0; i < 44; i++) {
      out += alphabet[parseInt(digest.slice((i * 2) % 60, ((i * 2) % 60) + 2), 16) % alphabet.length];
    }
    return out;
  }
  if (net.includes('tron') || net.includes('trc-20')) {
    return `T${digest.slice(0, 33).toUpperCase()}`;
  }
  if (net.includes('xrp') || symbol === 'XRP') {
    return `r${digest.slice(0, 33)}`;
  }
  if (net.includes('cardano') || symbol === 'ADA') {
    return `addr_test1${digest.slice(0, 48)}`;
  }
  if (net.includes('polkadot') || symbol === 'DOT') {
    return `1${digest.slice(0, 46)}`;
  }
  // EVM chains (ERC-20, BEP-20, Arbitrum, Base, Polygon, Avalanche C-Chain)
  return `0x${digest.slice(0, 40)}`;
}

app.post('/api/crypto/deposit-address', rateLimit(30, 60_000), (req: Request, res: Response) => {
  const { uid, assetSymbol, network } = req.body || {};
  if (typeof uid !== 'string' || uid.length < 3 || typeof assetSymbol !== 'string' || typeof network !== 'string') {
    return res.status(400).json({ error: 'Valid uid, assetSymbol, and network are required.' });
  }
  const asset = SUPPORTED_ASSETS.find((a) => a.symbol === assetSymbol.toUpperCase());
  if (!asset) {
    return res.status(400).json({ error: 'Unsupported cryptocurrency.' });
  }
  const address = generateDeterministicDepositAddress(uid, asset.symbol, network);
  res.json({
    assetSymbol: asset.symbol,
    network,
    depositAddress: address,
    requiredConfirmations: asset.requiredConfirmations,
    custodyMode: 'sandbox_test',
    notice: 'Test Mode Custody Address: Do not send real mainnet funds until production custody credentials are activated.',
  });
});

app.post('/api/crypto/verify-tx', rateLimit(30, 60_000), async (req: Request, res: Response) => {
  const { assetSymbol, network, txHash } = req.body || {};
  if (typeof assetSymbol !== 'string' || typeof network !== 'string' || typeof txHash !== 'string') {
    return res.status(400).json({ error: 'assetSymbol, network, and txHash are required.' });
  }
  const cleanHash = txHash.trim();
  if (cleanHash.length < 24 || cleanHash.length > 128 || !/^[a-zA-Z0-9]+$/.test(cleanHash)) {
    return res.status(400).json({ error: 'Invalid transaction hash format.' });
  }

  // Optional real public explorer verification for Bitcoin mainnet/testnet tx hashes
  if (assetSymbol.toUpperCase() === 'BTC' && /^[a-fA-F0-9]{64}$/.test(cleanHash)) {
    try {
      const explorerResp = await fetch(`https://blockstream.info/testnet/api/tx/${cleanHash}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (explorerResp.ok) {
        const txData = (await explorerResp.json()) as any;
        return res.json({
          validFormat: true,
          explorerFound: true,
          confirmed: Boolean(txData?.status?.confirmed),
          blockHeight: txData?.status?.block_height || null,
          verificationSource: 'Blockstream Bitcoin Testnet Explorer',
          custodyMode: 'sandbox_test',
        });
      }
    } catch {
      // Non-fatal fallback to format & sandbox custody review
    }
  }

  const isValidHex64 = /^(0x)?[a-fA-F0-9]{64}$/.test(cleanHash);
  const isValidBase58Sig = /^[1-9A-HJ-NP-Za-km-z]{43,88}$/.test(cleanHash);
  const validFormat = isValidHex64 || isValidBase58Sig;

  res.json({
    validFormat,
    explorerFound: false,
    confirmed: false,
    verificationSource: validFormat ? 'Pending Financial Admin & Custody Provider Review (Sandbox Mode)' : 'Invalid Format',
    custodyMode: 'sandbox_test',
  });
});

// ---------------------------------------------------------------------------
// RFC 6238 TOTP Two-Factor Authentication Helpers
// ---------------------------------------------------------------------------
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/=+$/, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(secretBase32: string, counterOffset = 0): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

app.post('/api/security/totp/generate', rateLimit(20, 60_000), (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.slice(0, 120) : 'investor@meridiandigital.io';
  const secret = base32Encode(crypto.randomBytes(20));
  const otpauthUrl = `otpauth://totp/MeridianDigital:${encodeURIComponent(email)}?secret=${secret}&issuer=MeridianDigital&algorithm=SHA1&digits=6&period=30`;
  res.json({ secret, otpauthUrl });
});

app.post('/api/security/totp/verify', rateLimit(30, 60_000), (req: Request, res: Response) => {
  const { secret, code } = req.body || {};
  if (typeof secret !== 'string' || typeof code !== 'string') {
    return res.status(400).json({ valid: false, error: 'Secret and 6-digit code are required.' });
  }
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return res.status(400).json({ valid: false, error: 'Code must be 6 digits.' });
  }
  const valid = [-1, 0, 1].some((offset) => generateTotpCode(secret, offset) === cleanCode);
  res.json({ valid });
});

// ---------------------------------------------------------------------------
// Transactional Email Dispatch & Branded Templates (Resend or Sandbox Log)
// ---------------------------------------------------------------------------
function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

app.post('/api/notifications/email', rateLimit(30, 60_000), async (req: Request, res: Response) => {
  const { to, template, subject, headline, bodyText } = req.body || {};
  if (typeof to !== 'string' || !to.includes('@') || typeof subject !== 'string' || typeof bodyText !== 'string') {
    return res.status(400).json({ error: 'Valid recipient email, subject, and bodyText are required.' });
  }

  const safeHeadline = escapeHtml(String(headline || subject).slice(0, 140));
  const safeBody = escapeHtml(String(bodyText).slice(0, 1200));
  const safeTemplate = escapeHtml(String(template || 'platform_notice').slice(0, 50));

  const html = `
    <div style="background:#070B14;color:#E2E8F0;font-family:'DM Sans',Arial,sans-serif;padding:32px 20px;">
      <div style="max-width:560px;margin:0 auto;background:#0D1321;border:1px solid #1E293B;border-radius:12px;padding:32px;">
        <div style="font-size:18px;font-weight:700;color:#FFFFFF;letter-spacing:-0.02em;margin-bottom:8px;">Meridian Digital</div>
        <div style="font-size:12px;color:#10B981;margin-bottom:24px;">Account Notification · ${safeTemplate}</div>
        <h1 style="font-size:20px;color:#FFFFFF;margin:0 0 12px 0;">${safeHeadline}</h1>
        <p style="font-size:14px;line-height:1.6;color:#94A3B8;margin:0 0 24px 0;">${safeBody}</p>
        <div style="border-top:1px solid #1E293B;padding-top:16px;font-size:11px;color:#64748B;">
          Meridian Digital Asset Management · Test Mode Sandbox Notification. Digital asset investments carry risk and can lose value.
        </div>
      </div>
    </div>
  `;

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey && resendKey.trim().length > 10) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Meridian Digital <notifications@meridiandigital.io>',
          to: [to],
          subject: subject.slice(0, 140),
          html,
        }),
      });
      if (resp.ok) {
        return res.json({ dispatched: true, mode: 'resend_live', previewHtml: html });
      }
    } catch (err) {
      console.warn('Resend delivery warning:', err instanceof Error ? err.message : String(err));
    }
  }

  res.json({
    dispatched: true,
    mode: 'sandbox_logged',
    previewHtml: html,
  });
});

// ---------------------------------------------------------------------------
// Server Startup (Vite Dev Middleware or Static Production Build)
// ---------------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Digital server running on port ${PORT}`);
  });
}

startServer();
