'use client';

export type BadgeTone =
  | 'neutral'
  | 'slate'
  | 'teal'
  | 'emerald'
  | 'navy'
  | 'amber'
  | 'red'
  | 'indigo'
  | 'sky';

const TONE_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-50 text-slate-700 border-slate-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-300/80',
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  navy: 'bg-slate-900 text-amber-300 border-slate-800',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  sky: 'bg-sky-50 text-sky-800 border-sky-200',
};

const DOT_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-400',
  slate: 'bg-slate-500',
  teal: 'bg-teal-600',
  emerald: 'bg-emerald-600',
  navy: 'bg-amber-400',
  amber: 'bg-amber-500',
  red: 'bg-red-600',
  indigo: 'bg-indigo-600',
  sky: 'bg-sky-600',
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  pulse?: boolean;
  capitalize?: boolean;
  className?: string;
}

export function StatusBadge({
  label,
  tone = 'neutral',
  dot = false,
  pulse = false,
  capitalize = false,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-4 whitespace-nowrap ${
        TONE_STYLES[tone]
      } ${capitalize ? 'capitalize' : ''} ${className}`}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_STYLES[tone]} ${
            pulse ? 'animate-pulse' : ''
          }`}
        />
      )}
      {label}
    </span>
  );
}
