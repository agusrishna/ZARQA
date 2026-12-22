'use client';

import { Timestamp, deleteField, doc, runTransaction } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { promoMaps, promoTaken, type PromoKind, type PromoRows, type PromoWindow } from '@/lib/seller/variantPromo';
import type { Product } from '@/lib/types/product';

export class PromoTakenError extends Error {}

const newId = (kind: PromoKind) => `${kind === 'flash' ? 'fs' : 'pd'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Writes one promo onto its products, all or none, and takes it off products that left it. */
export async function savePromo(kind: PromoKind, form: PromoWindow, rows: PromoRows, own: { id: string; productIds: string[] } | null) {
  const id = own?.id ?? newId(kind);
  const field = kind === 'flash' ? 'flashSale' : 'promo';
  const all = [...new Set([...Object.keys(rows), ...(own?.productIds ?? [])])];
  await runTransaction(db, async (transaction) => {
    const latest = await Promise.all(all.map((pid) => transaction.get(doc(db, 'products', pid))));
    latest.forEach((snap, index) => {
      if (!snap.exists()) throw new PromoTakenError('Salah satu produk sudah dihapus. Muat ulang halaman ini.');
      const product = { ...(snap.data() as Omit<Product, 'id'>), id: snap.id } as Product;
      const chosen = rows[all[index]];
      if (!chosen) {
        if (product[field]?.id === own?.id) transaction.update(snap.ref, { [field]: deleteField() });
        return;
      }
      if (promoTaken(product, kind, own?.id ?? null, Date.now())) throw new PromoTakenError(`${product.name} sudah ikut promo lain yang belum selesai.`);
      const maps = promoMaps(chosen);
      const window = { startsAt: Timestamp.fromMillis(form.startsAtMs), endsAt: Timestamp.fromMillis(form.endsAtMs) };
      if (kind === 'discount') {
        transaction.update(snap.ref, { promo: { id, name: form.name.trim(), ...window, prices: maps.prices } });
        return;
      }
      const flash = product.flashSale;
      // The same sale keeps what it sold. A sale from before per-variant quotas starts under a new id.
      const same = flash?.id === id && !!flash.variantPrices;
      transaction.update(snap.ref, {
        flashSale: {
          id: flash?.id === id && !same ? newId(kind) : id, price: maps.lowest, quota: maps.total, ...window,
          sold: same ? flash.sold : 0, variantPrices: maps.prices, variantQuotas: maps.quotas, variantSold: same ? flash.variantSold ?? {} : {},
        },
      });
    });
  });
}

/** Takes the promo off its products; prices go back to normal at once. */
export async function removePromo(kind: PromoKind, id: string, productIds: string[]) {
  const field = kind === 'flash' ? 'flashSale' : 'promo';
  await runTransaction(db, async (transaction) => {
    const latest = await Promise.all(productIds.map((pid) => transaction.get(doc(db, 'products', pid))));
    for (const snap of latest) if (snap.data()?.[field]?.id === id) transaction.update(snap.ref, { [field]: deleteField() });
  });
}
