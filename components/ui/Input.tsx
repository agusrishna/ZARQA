import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-md border border-neutral-300 p-2.5 text-sm text-neutral-900 placeholder:text-neutral-400',
        'focus:border-neutral-900 focus:outline-none',
        className
      )}
      {...props}
    />
  );
}
