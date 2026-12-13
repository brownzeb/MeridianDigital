import React from 'react';
import { ASSET_COLORS } from '../data/catalog';

interface CryptoLogoProps {
  symbol: string;
  size?: 'sm' | 'md' | 'lg';
}

export const CryptoLogo: React.FC<CryptoLogoProps> = ({ symbol, size = 'md' }) => {
  const sym = symbol.toUpperCase();
  const palette = ASSET_COLORS[sym] || { bg: '#1E293B', fg: '#F8FAFC', accent: '#10B981' };
  const dims =
    size === 'sm' ? 'w-7 h-7 text-[10px]' : size === 'lg' ? 'w-11 h-11 text-xs' : 'w-9 h-9 text-[11px]';

  return (
    <div
      className={`${dims} rounded-full flex items-center justify-center font-mono font-semibold tracking-tight shrink-0 border border-white/10`}
      style={{ backgroundColor: palette.bg, color: palette.fg }}
      aria-label={`${sym} emblem`}
    >
      {sym.slice(0, 4)}
    </div>
  );
};
