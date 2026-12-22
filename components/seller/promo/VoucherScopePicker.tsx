'use client';

import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { ProductPicker, VariantChips } from '@/components/seller/promo/ProductPicker';
import type { VoucherScope } from '@/lib/types/voucher';
import { SCOPE_MAX } from '@/lib/vouchers/scope';

/** What a voucher counts: the whole shop, chosen products, or chosen variants of them. */
export function VoucherScopePicker({ scope, onChange }: { scope: VoucherScope[] | null; onChange: (scope: VoucherScope[] | null) => void }) {
  const products = useActiveProductsQuery();
  const tab = (on: boolean) => `min-h-10 flex-1 rounded-md border px-3 text-sm ${on ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-neutral-300 bg-white text-neutral-700'}`;
  return (
    <fieldset className="col-span-2 grid min-w-0 grid-cols-1 gap-2">
      <legend className="mb-1 text-xs text-neutral-700">Berlaku untuk</legend>
      <div className="flex gap-2">
        <button type="button" aria-pressed={!scope} onClick={() => onChange(null)} className={tab(!scope)}>Seluruh toko</button>
        <button type="button" aria-pressed={!!scope} onClick={() => onChange(scope ?? [])} className={tab(!!scope)}>Produk atau varian tertentu</button>
      </div>
      {scope && (
        <>
          {products.isError ? <p role="alert" className="text-sm text-red-700">Daftar produk belum dapat dimuat.</p> : (
            <ProductPicker products={products.data ?? []} picked={scope.map((entry) => entry.productId)} max={SCOPE_MAX}
              onToggle={(product) => onChange(scope.some((entry) => entry.productId === product.id)
                ? scope.filter((entry) => entry.productId !== product.id)
                : [...scope, { productId: product.id, name: product.name.slice(0, 120) }])} />
          )}
          {scope.map((entry) => {
            const product = products.data?.find((p) => p.id === entry.productId);
            return product && (
              <div key={entry.productId} className="grid gap-2 rounded-lg border border-neutral-200 bg-white p-3">
                <p className="text-sm font-medium text-neutral-900">{entry.name}</p>
                <VariantChips product={product} skus={entry.skus}
                  onChange={(skus) => onChange(scope.map((e) => (e.productId === entry.productId ? { productId: e.productId, name: e.name, ...(skus ? { skus } : {}) } : e)))} />
              </div>
            );
          })}
          <p className="text-xs text-neutral-600">Minimal belanja dan potongan hanya dihitung dari barang yang dipilih.</p>
        </>
      )}
    </fieldset>
  );
}
