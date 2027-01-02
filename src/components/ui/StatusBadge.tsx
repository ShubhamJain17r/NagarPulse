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
  neutral: 'bg-zinc-50 text-zinc-700 border-zinc-200',
  slate: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  teal: 'bg-teal-50/70 text-teal-800 border-teal-200/80',
  emerald: 'bg-emerald-50/70 text-emerald-800 border-emerald-200/80',
  navy: 'bg-zinc-900 text-white border-zinc-900',
  amber: 'bg-amber-50/80 text-amber-800 border-amber-200/80',
  red: 'bg-red-50/80 text-red-700 border-red-200/80',
  indigo: 'bg-indigo-50/70 text-indigo-800 border-indigo-200/80',
  sky: 'bg-sky-50/70 text-sky-800 border-sky-200/80',
};

const DOT_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-zinc-400',
  slate: 'bg-zinc-500',
  teal: 'bg-teal-600',
  emerald: 'bg-emerald-600',
  navy: 'bg-zinc-300',
  amber: 'bg-amber-600',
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
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap ${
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
