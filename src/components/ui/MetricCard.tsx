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

const ACCENT_TOP: Record<NonNullable<MetricCardProps['accent']>, string> = {
  slate: 'border-t-slate-400',
  teal: 'border-t-teal-600',
  emerald: 'border-t-emerald-600',
  amber: 'border-t-amber-500',
  sky: 'border-t-sky-600',
  red: 'border-t-red-600',
};

const ICON_TONE: Record<NonNullable<MetricCardProps['accent']>, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  teal: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200/80',
  emerald: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80',
  sky: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/80',
  red: 'bg-red-50 text-red-700 ring-1 ring-red-200/80',
};

export function MetricCard({
  label,
  value,
  unit,
  subtext,
  icon: Icon,
  accent = 'slate',
  tag,
  className = '',
}: MetricCardProps) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 border-t-[3px] bg-white p-4 shadow-xs transition-[box-shadow,border-color,transform] duration-150 hover:shadow-sm ${ACCENT_TOP[accent]} flex flex-col justify-between gap-2.5 ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 leading-snug">
              {label}
            </p>
            {tag && (
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                {tag}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 flex-wrap">
            <span className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums leading-none">
              {value}
            </span>
            {unit && (
              <span className="text-xs font-medium text-slate-500">{unit}</span>
            )}
          </div>
        </div>
        {Icon && (
          <div className={`rounded-lg p-2 shrink-0 ${ICON_TONE[accent]}`}>
            <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </div>
        )}
      </div>
      {subtext && (
        <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 leading-snug">
          {subtext}
        </p>
      )}
    </div>
  );
}
