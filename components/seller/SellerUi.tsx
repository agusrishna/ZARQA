import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight, Package } from 'lucide-react';
import { cn } from '@/lib/cn';

// Building blocks shared by the phone-first seller screens.
export function Card({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <section aria-label={label} className={cn('rounded-xl bg-white p-4', className)}>{children}</section>;
}

export function CardTitle({ children, href, more = 'Lihat semua' }: { children: ReactNode; href?: string; more?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-neutral-900">{children}</h2>
      {href && <Link href={href} className="flex shrink-0 items-center text-sm text-neutral-600">{more}<ChevronRight size={16} aria-hidden="true" /></Link>}
    </div>
  );
}

export function RowLink({ href, icon, title, detail, value, external }: {
  href: string; icon?: ReactNode; title: string; detail?: string; value?: ReactNode; external?: boolean;
}) {
  return (
    <Link href={href} target={external ? '_blank' : undefined} className="flex min-h-14 items-center gap-3 border-b border-neutral-100 py-3 last:border-b-0">
      {icon && <span className="shrink-0 text-accent" aria-hidden="true">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-neutral-900">{title}</span>
        {detail && <span className="block text-xs text-neutral-600">{detail}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-sm text-neutral-600">{value}</span>}
      <ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
    </Link>
  );
}

const pill = (active: boolean) => cn('shrink-0 rounded-full border px-3.5 py-1.5 text-sm',
  active ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-neutral-200 bg-white text-neutral-700');

export function PillLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return <Link href={href} scroll={false} aria-current={active ? 'true' : undefined} className={pill(active)}>{children}</Link>;
}

export function PillButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={pill(active)}>{children}</button>;
}

export function PillRow({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label} className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]">{children}</div>;
}

const underline = (active: boolean) => cn('shrink-0 border-b-2 px-3 py-3 text-sm',
  active ? 'border-accent font-semibold text-accent' : 'border-transparent text-neutral-700');

export function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" role="tab" aria-selected={active} onClick={onClick} className={cn(underline(active), 'flex-1')}>{children}</button>;
}

export function TabLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return <Link href={href} aria-current={active ? 'page' : undefined} className={underline(active)}>{children}</Link>;
}

export function Thumb({ src, alt = '', size = 64, overlay }: { src?: string; alt?: string; size?: number; overlay?: string }) {
  return (
    <span className="relative block shrink-0 overflow-hidden rounded-md bg-neutral-100" style={{ width: size, height: size }}>
      {src ? <Image src={src} alt={alt} fill sizes={`${size}px`} className="object-cover" />
        : <span className="flex h-full items-center justify-center text-neutral-400"><Package size={size / 3} aria-hidden="true" /></span>}
      {overlay && <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center text-[11px] leading-5 text-white">{overlay}</span>}
    </span>
  );
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent"
      style={{ width: size, height: size, fontSize: size * 0.42 }}>{(name.trim()[0] ?? 'Z').toUpperCase()}</span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl bg-white px-6 py-14 text-center">
      <Package size={40} strokeWidth={1.25} className="text-neutral-400" aria-hidden="true" />
      <p className="text-sm font-medium text-neutral-900">{title}</p>
      {children && <div className="text-sm text-neutral-600">{children}</div>}
    </div>
  );
}

export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <p role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-800">
      <span>{children}</span>
      {onRetry && <button type="button" onClick={onRetry} className="font-semibold underline">Coba lagi</button>}
    </p>
  );
}

export function Loading({ children = 'Memuat…' }: { children?: ReactNode }) {
  return <p role="status" className="py-10 text-center text-sm text-neutral-600">{children}</p>;
}

// "–" while a figure is loading or may not be read, never a made-up zero.
export const figure = (value: number | null | undefined) => (value === null || value === undefined ? '–' : value.toLocaleString('id-ID'));
