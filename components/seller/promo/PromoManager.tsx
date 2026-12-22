'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { EmptyState, ErrorNote, Loading, PillButton, PillRow, Thumb } from '@/components/seller/SellerUi';
import { FormScreen } from '@/components/seller/product/FormUi';
import { PromoEditor } from '@/components/seller/promo/PromoEditor';
import { PROMO_LIMITS, promoGroups, promoOf, type PromoGroup, type PromoKind, type PromoState } from '@/lib/seller/variantPromo';
import { formatWib } from '@/lib/storefront/campaigns';

const STATES: Array<{ id: PromoState | 'all'; label: string }> = [
  { id: 'all', label: 'Semua' }, { id: 'live', label: 'Berlangsung' }, { id: 'scheduled', label: 'Terjadwal' }, { id: 'ended', label: 'Selesai' },
];

function reach(group: PromoGroup, kind: PromoKind) {
  let variants = 0;
  let sold = 0;
  for (const product of group.products) {
    const promo = promoOf(product, kind);
    variants += Object.keys((promo && 'prices' in promo ? promo.prices : product.flashSale?.variantPrices) ?? {}).length || product.variants.length;
    if (kind === 'flash') sold += product.flashSale?.sold ?? 0;
  }
  return `${group.products.length} produk · ${variants} varian${kind === 'flash' ? ` · ${sold} unit terpakai` : ''}`;
}

/** Every flash sale or shop discount of the shop, with a form to add or change one. */
export function PromoManager({ kind }: { kind: PromoKind }) {
  const { isOwner, loading } = useRole();
  const products = useActiveProductsQuery();
  const cache = useQueryClient();
  const [now] = useState(() => Date.now());
  const [state, setState] = useState<PromoState | 'all'>('all');
  const [open, setOpen] = useState<PromoGroup | 'new' | null>(null);
  const [message, setMessage] = useState('');
  const label = PROMO_LIMITS[kind].label;

  if (loading) return <Loading />;
  if (!isOwner) return <p className="text-sm text-neutral-700">{label} hanya untuk owner.</p>;
  const groups = promoGroups(products.data ?? [], kind, now);
  const shown = groups.filter((group) => state === 'all' || group.state === state);

  return (
    <section className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">{label}</h1>
      <button type="button" onClick={() => { setMessage(''); setOpen('new'); }} disabled={!products.data} className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-accent text-base font-medium text-white disabled:opacity-40"><Plus size={18} aria-hidden="true" />Buat {label.toLowerCase()}</button>
      {message && <p role="status" className="rounded-xl bg-accent-soft p-3 text-sm text-accent">{message}</p>}
      <PillRow label="Status promo">{STATES.map((s) => <PillButton key={s.id} active={state === s.id} onClick={() => setState(s.id)}>{s.label}</PillButton>)}</PillRow>
      {products.isError ? <ErrorNote onRetry={() => { void products.refetch(); }}>Daftar produk belum dapat dimuat.</ErrorNote> : !products.data ? <Loading /> : shown.length === 0
        ? <EmptyState title={`Belum ada ${label.toLowerCase()} di sini`}>Atur harga promo untuk tiap warna dan ukuran.</EmptyState> : (
          <ul className="grid gap-2">
            {shown.map((group) => (
              <li key={group.id}>
                <button type="button" onClick={() => { setMessage(''); setOpen(group); }} className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left">
                  <Thumb src={group.products[0].images?.[0]} size={52} />
                  <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-1 font-medium text-neutral-900">{kind === 'flash' ? group.products.map((p) => p.name).join(', ') : group.name}</span>
                    <span className="block text-xs text-neutral-600">{formatWib(group.startsAtMs / 1000)} sampai {formatWib(group.endsAtMs / 1000)}</span>
                    <span className="block text-xs text-neutral-600">{reach(group, kind)}</span></span>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${group.state === 'live' ? 'bg-accent text-white' : 'bg-neutral-100 text-neutral-700'}`}>{STATES.find((s) => s.id === group.state)!.label}</span>
                  <ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      {open && products.data && (
        <FormScreen title={open === 'new' ? `Buat ${label}` : `Ubah ${label}`} onClose={() => setOpen(null)} done={null}>
          <div className="p-3"><PromoEditor kind={kind} products={products.data} group={open === 'new' ? null : open}
            onDone={(text) => { setOpen(null); setMessage(text); void cache.invalidateQueries({ queryKey: ['products'] }); }} /></div>
        </FormScreen>
      )}
    </section>
  );
}
