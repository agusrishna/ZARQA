import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'neutral' | 'urgent' | 'outline';

const variantClasses: Record<Variant, string> = {
  neutral: 'bg-neutral-100 text-neutral-700',
  urgent: 'bg-accent text-white',
  outline: 'border border-neutral-300 text-neutral-600',
};

export function Badge({
  variant = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none',
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
}
