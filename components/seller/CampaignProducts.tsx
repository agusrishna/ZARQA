'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { MAX_CAMPAIGN_PRODUCTS } from '@/lib/storefront/campaigns';
import { Thumb } from '@/components/seller/SellerUi';

/** Chooses the products listed on a campaign's own page. */
export function CampaignProducts({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { data: products, isError } = useActiveProductsQuery();
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const byId = new Map(products?.map((product) => [product.id, product]));
  const found = (products ?? []).filter((product) => !ids.includes(product.id) && product.name.toLowerCase().includes(term)).slice(0, 5);
  return (
    <div className="grid grid-cols-1 gap-2">
      <p className="text-sm font-medium text-neutral-900">Produk promo ({ids.length}/{MAX_CAMPAIGN_PRODUCTS})</p>
      <ul className="divide-y divide-neutral-100">
        {ids.map((id) => {
          const name = byId.get(id)?.name ?? 'Produk nonaktif';
          return (
            <li key={id} className="flex items-center gap-3 py-2 text-sm">
              <Thumb src={byId.get(id)?.images?.[0]} size={40} /><span className="line-clamp-2 min-w-0 flex-1 text-neutral-900">{name}</span>
              <button type="button" aria-label={`Hapus ${name}`} onClick={() => onChange(ids.filter((other) => other !== id))} className="p-2 text-neutral-700"><X size={18} aria-hidden="true" /></button>
            </li>
          );
        })}
      </ul>
      {ids.length < MAX_CAMPAIGN_PRODUCTS && (
        <>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama produk" aria-label="Cari produk promo" className="w-full rounded-lg border border-neutral-200 px-3 py-2" />
          {isError ? <p role="alert" className="text-sm text-red-700">Daftar produk belum dapat dimuat.</p> : !products ? <p role="status" className="text-sm text-neutral-600">Memuat produk…</p> : found.length === 0 && <p className="text-sm text-neutral-600">Tidak ada produk lain yang cocok.</p>}
          <ul className="divide-y divide-neutral-100">
            {found.map((product) => (
              <li key={product.id}><button type="button" onClick={() => onChange([...ids, product.id])} className="flex w-full items-center gap-3 py-2 text-left text-sm">
                <Thumb src={product.images?.[0]} size={40} /><span className="line-clamp-2 min-w-0 flex-1 text-neutral-900">{product.name}</span><span className="rounded border border-accent px-2 py-1 text-xs text-accent">Tambah</span>
              </button></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
