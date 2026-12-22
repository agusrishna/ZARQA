'use client';

import type { ReactNode } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

/** A full-screen step of the product form. Edits stay in the form until it is saved. */
export function FormScreen({ title, onClose, done = 'Selesai', children }: { title: string; onClose: () => void; done?: string | null; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-30 flex flex-col bg-neutral-100">
      <header className="relative flex min-h-14 shrink-0 items-center justify-center border-b border-neutral-200 bg-white px-14">
        <button type="button" autoFocus aria-label="Kembali ke produk" onClick={onClose} className="absolute left-2 flex size-11 items-center justify-center text-accent"><ArrowLeft size={22} aria-hidden="true" /></button>
        <h2 className="truncate text-lg text-neutral-900">{title}</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-3xl pb-6">{children}</div></div>
      {done && (
        <div className="shrink-0 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgb(0_0_0/0.06)]">
          <button type="button" onClick={onClose} className="mx-auto block min-h-12 w-full max-w-3xl rounded-lg bg-accent text-base font-medium text-white">{done}</button>
        </div>
      )}
    </div>
  );
}

export const Required = () => <span className="text-red-600" aria-hidden="true"> *</span>;
export const FormCard = ({ children, label }: { children: ReactNode; label?: string }) => <section aria-label={label} className="divide-y divide-neutral-100 rounded-xl bg-white">{children}</section>;

const row = 'flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left';

export function OpenRow({ icon, title, value, required, onClick, muted }: { icon?: ReactNode; title: string; value?: ReactNode; required?: boolean; onClick: () => void; muted?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={row}>
      {icon && <span className="shrink-0 text-neutral-600" aria-hidden="true">{icon}</span>}
      <span className="shrink-0 text-[15px] text-neutral-900">{title}{required && <Required />}</span>
      <span className={cn('min-w-0 flex-1 truncate text-right text-[15px]', muted ? 'text-neutral-500' : 'text-neutral-900')}>{value}</span>
      <ChevronRight size={18} className="shrink-0 text-neutral-500" aria-hidden="true" />
    </button>
  );
}

export function FieldRow({ icon, title, required, detail, children }: { icon?: ReactNode; title: string; required?: boolean; detail?: string; children: ReactNode }) {
  return (
    <label className={row}>
      {icon && <span className="shrink-0 text-neutral-600" aria-hidden="true">{icon}</span>}
      <span className="max-w-[60%] shrink-0 text-[15px] text-neutral-900">{title}{required && <Required />}{detail && <span className="block text-xs text-neutral-600">{detail}</span>}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-1 text-[15px] text-neutral-900">{children}</span>
    </label>
  );
}

export function SwitchRow({ icon, title, detail, checked, onChange }: { icon?: ReactNode; title: string; detail?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={row}>
      {icon && <span className="shrink-0 text-neutral-600" aria-hidden="true">{icon}</span>}
      <span className="min-w-0 flex-1 text-[15px] text-neutral-900">{title}{detail && <span className="block text-xs text-neutral-600">{detail}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-7 w-12 shrink-0 rounded-full bg-neutral-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
    </label>
  );
}

/** Whole numbers only; empty is NaN. Money shows thousands separators. */
export function NumberInput({ value, onChange, money, className, ...rest }: {
  value: number; onChange: (value: number) => void; money?: boolean; className?: string;
  id?: string; placeholder?: string; 'aria-label'?: string; readOnly?: boolean;
}) {
  return (
    <input {...rest} type="text" inputMode="numeric" autoComplete="off" className={className}
      value={Number.isFinite(value) ? (money ? value.toLocaleString('id-ID') : String(value)) : ''}
      onChange={(e) => { const digits = e.target.value.replace(/\D/g, '').slice(0, 12); onChange(digits ? Number(digits) : NaN); }} />
  );
}

export const inlineInput = 'min-h-10 w-full min-w-0 bg-transparent text-right text-base text-neutral-900 placeholder:text-neutral-400 focus:outline-none';
export const boxInput = 'min-h-11 w-full min-w-0 rounded border border-neutral-300 bg-white px-3 text-base text-neutral-900 read-only:bg-neutral-100 read-only:text-neutral-500';
