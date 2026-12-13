import React, { useMemo, useState } from 'react';
import type { PricePoint } from '../types/platform';
import { formatUsd } from '../lib/formatters';

interface SparklineProps {
  data: number[];
  positive?: boolean;
  height?: number;
}

export const Sparkline: React.FC<SparklineProps> = ({ data, positive = true, height = 36 }) => {
  if (!data || data.length < 2) {
    return <div className="h-9 w-24 flex items-center text-xs text-slate-500 font-mono">—</div>;
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 96;
  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - 4 - ((val - min) / range) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? '#10B981' : '#EF4444'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
};

interface PriceHistoryChartProps {
  data: PricePoint[];
  symbol: string;
  height?: number;
}

export const PriceHistoryChart: React.FC<PriceHistoryChartProps> = ({ data, symbol, height = 260 }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const metrics = useMemo(() => {
    if (!data || data.length < 2) return null;
    const width = 720;
    const padTop = 18;
    const padBottom = 26;
    const chartH = height - padTop - padBottom;
    const prices = data.map((d) => d.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || max * 0.01 || 1;

    const coords = data.map((pt, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = padTop + chartH - ((pt.price - min) / range) * chartH;
      return { x, y, ...pt };
    });

    const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${width} ${padTop + chartH} L 0 ${padTop + chartH} Z`;
    const isUp = coords[coords.length - 1].price >= coords[0].price;

    return { width, padTop, chartH, min, max, coords, linePath, areaPath, isUp };
  }, [data, height]);

  if (!metrics) {
    return (
      <div
        className="w-full flex items-center justify-center border border-slate-800 rounded-lg bg-[#070B14]/60 text-sm text-slate-400"
        style={{ height }}
      >
        Historical price data loading or unavailable for {symbol}.
      </div>
    );
  }

  const activePoint = hoverIdx !== null ? metrics.coords[hoverIdx] : metrics.coords[metrics.coords.length - 1];
  const strokeColor = metrics.isUp ? '#10B981' : '#EF4444';

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between mb-3">
        <div>
          <span className="text-xs text-slate-400">
            {hoverIdx !== null
              ? new Date(activePoint.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
              : `Latest ${symbol} Reference Price`}
          </span>
          <div className="text-xl font-mono font-semibold text-white tabular-nums mt-0.5">
            {formatUsd(activePoint.price)}
          </div>
        </div>
        <div className="text-right text-xs font-mono text-slate-400 tabular-nums">
          <div>High: {formatUsd(metrics.max)}</div>
          <div>Low: {formatUsd(metrics.min)}</div>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${metrics.width} ${height}`}
          className="w-full h-auto select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const idx = Math.round(relX * (metrics.coords.length - 1));
            setHoverIdx(idx);
          }}
        >
          <defs>
            <linearGradient id={`grad-${symbol}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75].map((pct) => {
            const y = metrics.padTop + metrics.chartH * pct;
            return (
              <line
                key={pct}
                x1={0}
                y1={y}
                x2={metrics.width}
                y2={y}
                stroke="rgba(148, 163, 184, 0.12)"
                strokeDasharray="4 4"
              />
            );
          })}

          <path d={metrics.areaPath} fill={`url(#grad-${symbol})`} />
          <path d={metrics.linePath} fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinejoin="round" />

          {hoverIdx !== null && (
            <>
              <line
                x1={activePoint.x}
                y1={metrics.padTop}
                x2={activePoint.x}
                y2={metrics.padTop + metrics.chartH}
                stroke="rgba(226, 232, 240, 0.35)"
                strokeWidth="1"
              />
              <circle cx={activePoint.x} cy={activePoint.y} r="4.5" fill={strokeColor} stroke="#070B14" strokeWidth="2" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
};

export interface AllocationSlice {
  label: string;
  valueUsd: number;
  color: string;
}

export const PortfolioAllocationChart: React.FC<{ slices: AllocationSlice[] }> = ({ slices }) => {
  const total = slices.reduce((acc, s) => acc + Math.max(0, s.valueUsd), 0);
  if (total <= 0) {
    return (
      <div className="py-8 text-center text-sm text-slate-400 border border-slate-800/80 rounded-lg bg-[#070B14]/40">
        No active asset allocations yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-800">
        {slices.map((s) => {
          const pct = (s.valueUsd / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={s.label}
              style={{ width: `${pct}%`, backgroundColor: s.color }}
              title={`${s.label}: ${pct.toFixed(1)}%`}
              className="h-full transition-all duration-300"
            />
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {slices.map((s) => {
          const pct = (s.valueUsd / total) * 100;
          return (
            <div key={s.label} className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-md bg-slate-900/70 border border-slate-800/80">
              <span className="flex items-center gap-2 text-slate-200 font-medium">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
              <span className="font-mono text-slate-400 tabular-nums">{pct.toFixed(1)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
