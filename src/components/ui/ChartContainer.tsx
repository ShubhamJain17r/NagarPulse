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
  emptyMessage = 'No data available.',
  heightClass = 'h-56',
  footer,
  children,
  className = '',
}: ChartContainerProps) {
  return (
    <section
      className={`rounded-lg border border-zinc-200 bg-white flex flex-col overflow-hidden ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
            {badge && (
              <span className="text-[11px] font-medium text-zinc-400">
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>
          )}
        </div>
        {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
      </div>

      <div className={`w-full min-w-0 px-3 pt-3 pb-2.5 ${heightClass}`}>
        {empty ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-400">
            {emptyMessage}
          </div>
        ) : (
          children
        )}
      </div>

      {footer && (
        <div className="border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-500">
          {footer}
        </div>
      )}
    </section>
  );
}
