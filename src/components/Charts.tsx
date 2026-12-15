import React, { useState } from 'react';
import { formatMoney } from '../lib/crmRules.ts';

export interface ChartBucket {
  label: string;
  clinic: number;
  travel: number;
  store: number;
  debt?: number;
  customersCount?: number;
}

export const RevenueComparisonChart: React.FC<{
  buckets: ChartBucket[];
  currency: 'UZS' | 'USD';
}> = ({ buckets, currency }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxTotal = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.clinic + b.travel + b.store, b.debt || 0)),
  );

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 text-xs text-[#7D5A68] dark:text-pink-200/80">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#C94A7C]" />
            Muolajalar (Klinika)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
            Kosmetika savdosi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F472B6]" />
            Avia komissiya
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
            Qarzdorlik (Nasiya)
          </span>
        </div>
        {hoveredIdx !== null && buckets[hoveredIdx] && (
          <div className="font-mono tabular-nums text-[#2B1622] dark:text-rose-50 font-medium">
            {buckets[hoveredIdx].label}:{' '}
            {formatMoney(
              buckets[hoveredIdx].clinic +
                buckets[hoveredIdx].travel +
                buckets[hoveredIdx].store,
              currency,
            )}
            {(buckets[hoveredIdx].debt || 0) > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                {' '}
                · Qarz: {formatMoney(buckets[hoveredIdx].debt || 0, currency)}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="h-56 flex items-end gap-2 sm:gap-3 pt-4 border-b border-pink-200/80 dark:border-pink-900/50">
        {buckets.map((b, idx) => {
          const clinicH = Math.round((b.clinic / maxTotal) * 100);
          const travelH = Math.round((b.travel / maxTotal) * 100);
          const storeH = Math.round((b.store / maxTotal) * 100);
          const debtVal = b.debt || 0;
          const debtH = Math.round((debtVal / maxTotal) * 100);
          const total = b.clinic + b.travel + b.store;

          return (
            <div
              key={b.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 flex items-end justify-center gap-1 h-full group cursor-pointer"
            >
              <div className="w-full max-w-[34px] flex flex-col-reverse gap-0.5 items-stretch justify-start h-44">
                {b.clinic > 0 && (
                  <div
                    style={{ height: `${Math.max(4, clinicH)}%` }}
                    className="w-full bg-[#C94A7C] rounded-t-[2px] transition-opacity group-hover:opacity-85"
                    title={`Klinika: ${formatMoney(b.clinic, currency)}`}
                  />
                )}
                {b.store > 0 && (
                  <div
                    style={{ height: `${Math.max(4, storeH)}%` }}
                    className="w-full bg-[#10B981] rounded-t-[2px] transition-opacity group-hover:opacity-85"
                    title={`Do‘kon: ${formatMoney(b.store, currency)}`}
                  />
                )}
                {b.travel > 0 && (
                  <div
                    style={{ height: `${Math.max(4, travelH)}%` }}
                    className="w-full bg-[#F472B6] rounded-t-[2px] transition-opacity group-hover:opacity-85"
                    title={`Avia komissiya: ${formatMoney(b.travel, currency)}`}
                  />
                )}
                {total === 0 && (
                  <div className="w-full h-1 bg-pink-100 dark:bg-pink-950/60 rounded" />
                )}
              </div>

              {debtVal > 0 && (
                <div className="w-2.5 flex items-end h-44">
                  <div
                    style={{ height: `${Math.max(4, debtH)}%` }}
                    className="w-full bg-amber-500 rounded-t-[2px] transition-opacity group-hover:opacity-85"
                    title={`Qarzdorlik: ${formatMoney(debtVal, currency)}`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 pt-2">
        {buckets.map((b) => (
          <div
            key={b.label}
            className="flex-1 text-center text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/70 truncate"
          >
            {b.label}
          </div>
        ))}
      </div>
    </div>
  );
};

export const BusinessShareDonut: React.FC<{
  clinic: number;
  travel: number;
  store: number;
  currency: 'UZS' | 'USD';
}> = ({ clinic, travel, store, currency }) => {
  const total = Math.max(1, clinic + travel + store);
  const clinicPct = Math.round((clinic / total) * 100);
  const storePct = Math.round((store / total) * 100);
  const travelPct = Math.max(0, 100 - clinicPct - storePct);

  const r = 72;
  const circ = 2 * Math.PI * r;
  const cLen = (clinic / total) * circ;
  const sLen = (store / total) * circ;
  const tLen = (travel / total) * circ;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-48 h-48">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          <circle
            cx="90"
            cy="90"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="16"
            className="text-pink-100 dark:text-pink-950/60"
          />
          {clinic > 0 && (
            <circle
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke="#C94A7C"
              strokeWidth="16"
              strokeDasharray={`${cLen} ${circ}`}
              strokeDashoffset={0}
            />
          )}
          {store > 0 && (
            <circle
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke="#10B981"
              strokeWidth="16"
              strokeDasharray={`${sLen} ${circ}`}
              strokeDashoffset={-cLen}
            />
          )}
          {travel > 0 && (
            <circle
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke="#F472B6"
              strokeWidth="16"
              strokeDasharray={`${tLen} ${circ}`}
              strokeDashoffset={-(cLen + sLen)}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <span className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">Jami tushum</span>
          <span className="text-[13px] font-semibold font-mono tabular-nums text-[#2B1622] dark:text-rose-50 leading-tight mt-0.5">
            {formatMoney(clinic + travel + store, currency)}
          </span>
        </div>
      </div>

      <div className="w-full mt-5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[#2B1622] dark:text-rose-100">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#C94A7C]" />
            Klinika muolajalari
          </span>
          <span className="font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {clinicPct}% · {formatMoney(clinic, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[#2B1622] dark:text-rose-100">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
            Kosmetika savdosi
          </span>
          <span className="font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {storePct}% · {formatMoney(store, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[#2B1622] dark:text-rose-100">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F472B6]" />
            Avia Kassa
          </span>
          <span className="font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
            {travelPct}% · {formatMoney(travel, currency)}
          </span>
        </div>
      </div>
    </div>
  );
};

export const CustomerFlowChart: React.FC<{
  buckets: ChartBucket[];
}> = ({ buckets }) => {
  const maxClients = Math.max(1, ...buckets.map((b) => b.customersCount || 0));

  return (
    <div className="w-full">
      <div className="h-36 flex items-end gap-2 sm:gap-3 pt-3 border-b border-pink-200/80 dark:border-pink-900/50">
        {buckets.map((b) => {
          const count = b.customersCount || 0;
          const hPct = Math.round((count / maxClients) * 100);
          return (
            <div key={b.label} className="flex-1 flex flex-col items-center justify-end h-full">
              <div className="text-[11px] font-mono tabular-nums text-[#9D174D] dark:text-pink-300 font-semibold mb-1">
                {count}
              </div>
              <div className="w-full max-w-[36px] flex items-end h-24">
                <div
                  style={{ height: `${count > 0 ? Math.max(10, hPct) : 4}%` }}
                  className={`w-full rounded-t-[3px] transition-all ${
                    count > 0 ? 'bg-[#C94A7C] dark:bg-pink-500' : 'bg-pink-100 dark:bg-pink-950/60'
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2 sm:gap-3 pt-2">
        {buckets.map((b) => (
          <div
            key={b.label}
            className="flex-1 text-center text-[11px] font-mono text-[#7D5A68] dark:text-pink-200/70 truncate"
          >
            {b.label}
          </div>
        ))}
      </div>
    </div>
  );
};
