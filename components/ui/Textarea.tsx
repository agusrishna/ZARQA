import type { TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-md border border-neutral-300 p-2.5 text-sm text-neutral-900 placeholder:text-neutral-400',
        'focus:border-neutral-900 focus:outline-none',
        className
      )}
      {...props}
    />
  );
}
