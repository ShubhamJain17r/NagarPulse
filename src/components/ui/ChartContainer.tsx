'use client';

import type { ReactNode } from 'react';

interface ChartContainerProps {
  title: string;
  subtitle?: string;
  badge?: string;
  action?: ReactNode;
  empty?: boolean;
  emptyMessage?: string;
  heightClass?: string;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ChartContainer({
  title,
  subtitle,
  badge,
  action,
  empty = false,
  emptyMessage = 'No data available for the current filter.',
  heightClass = 'h-64',
  footer,
  children,
  className = '',
}: ChartContainerProps) {
  return (
    <section
      className={`rounded-xl border border-slate-200/90 bg-white shadow-xs flex flex-col overflow-hidden ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            {badge && (
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
          )}
        </div>
        {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
      </div>

      <div className={`w-full min-w-0 px-4 pt-4 pb-3 ${heightClass}`}>
        {empty ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            {emptyMessage}
          </div>
        ) : (
          children
        )}
      </div>

      {footer && (
        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-600">
          {footer}
        </div>
      )}
    </section>
  );
}
