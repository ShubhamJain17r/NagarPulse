'use client';

import type { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  subtext?: string;
  icon?: LucideIcon;
  accent?: 'slate' | 'teal' | 'emerald' | 'amber' | 'sky' | 'red';
  tag?: string;
  className?: string;
}

const VALUE_TONE: Record<NonNullable<MetricCardProps['accent']>, string> = {
  slate: 'text-zinc-900',
  teal: 'text-zinc-900',
  emerald: 'text-emerald-700',
  amber: 'text-amber-700',
  sky: 'text-sky-700',
  red: 'text-red-700',
};

export function MetricCard({
  label,
  value,
  unit,
  subtext,
  accent = 'slate',
  tag,
  className = '',
}: MetricCardProps) {
  return (
    <div
      className={`rounded-lg border border-zinc-200 bg-white px-4 py-3.5 ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <p className="text-[11px] font-medium text-zinc-500 leading-snug">
          {label}
        </p>
        {tag && (
          <span className="text-[10px] font-medium text-zinc-400">{tag}</span>
        )}
      </div>
      <div className="mt-1 flex items-baseline gap-1 flex-wrap">
        <span
          className={`text-xl font-semibold tracking-tight tabular-nums leading-tight ${VALUE_TONE[accent]}`}
        >
          {value}
        </span>
        {unit && <span className="text-xs text-zinc-500">{unit}</span>}
      </div>
      {subtext && (
        <p className="mt-1 text-[11px] text-zinc-500 leading-snug">{subtext}</p>
      )}
    </div>
  );
}
