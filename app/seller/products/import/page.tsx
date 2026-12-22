'use client';

import { ProductCsvPanel } from '@/components/seller/ProductCsvPanel';
import { useRole } from '@/lib/auth/useRole';

export default function ProductImportPage() {
  const { isOwner } = useRole();
  if (!isOwner) return <p className="rounded-xl bg-white p-4 text-sm text-neutral-700">Impor dan ekspor produk hanya untuk owner.</p>;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="sr-only">Impor dan ekspor produk</h1>
      <ProductCsvPanel />
    </div>
  );
}
