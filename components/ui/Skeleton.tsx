import { cn } from '@/lib/cn';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-neutral-200', className)} />;
}

/** Grey blocks in the shape of the page that is coming, so nothing jumps or stays blank. */
const block = 'animate-pulse rounded-lg bg-neutral-200';

export function ProductGridSkeleton({ banner = true }: { banner?: boolean }) {
  return (
    <div role="status" aria-label="Memuat halaman" className="grid gap-3 p-3">
      {banner && <div className={`${block} aspect-[16/7] w-full`} />}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="grid gap-2"><div className={`${block} aspect-square`} /><div className={`${block} h-4`} /><div className={`${block} h-4 w-2/3`} /></div>)}
      </div>
    </div>
  );
}

export function ProductSkeleton() {
  return (
    <div role="status" aria-label="Memuat produk" className="mx-auto grid w-full max-w-3xl gap-3">
      <div className="aspect-square w-full animate-pulse bg-neutral-200" />
      <div className="grid gap-3 px-4"><div className={`${block} h-7 w-1/2`} /><div className={`${block} h-4`} /><div className={`${block} h-4 w-3/4`} /><div className={`${block} h-24`} /></div>
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div role="status" aria-label="Memuat halaman" className="mx-auto grid w-full max-w-3xl gap-3 p-3">
      {Array.from({ length: 4 }, (_, i) => <div key={i} className={`${block} h-24`} />)}
    </div>
  );
}
