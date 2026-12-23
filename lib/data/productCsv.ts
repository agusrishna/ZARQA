'use client';

import {
  collection, deleteField, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product, ProductVariant } from '@/lib/types/product';
import { reconcileVariants } from '@/lib/seller/reconcileVariants';
import { EXPORT_MAX_PRODUCTS, mergedVariants, productFields, type PlanItem } from '@/lib/seller/productCsv';
import { copyShopeeImages } from '@/lib/data/shopeeImages';
import { cleanColorImages } from '@/lib/product/colorImages';

function toProduct(id: string, data: DocumentData): Product {
  return {
    id,
    name: data.name ?? '',
    slug: data.slug ?? '',
    description: data.description ?? '',
    category: data.category ?? '',
    price: data.price ?? 0,
    compareAtPrice: data.compareAtPrice ?? undefined,
    weight_grams: data.weight_grams ?? 0,
    variants: Array.isArray(data.variants) ? data.variants : [],
    images: Array.isArray(data.images) ? data.images : [],
    colorImages: cleanColorImages(data.colorImages),
    isActive: data.isActive === true,
    soldCount: data.soldCount ?? 0,
    createdAt: data.createdAt?.toMillis?.() ?? 0,
    updatedAt: data.updatedAt?.toMillis?.() ?? 0,
  };
}

// Newest first; `more` says the export stopped at the cap.
export async function fetchProductsForExport() {
  const snap = await getDocs(query(collection(db, 'products'), orderBy('createdAt', 'desc'), limit(EXPORT_MAX_PRODUCTS + 1)));
  const docs = snap.docs.slice(0, EXPORT_MAX_PRODUCTS);
  return { products: docs.map((d) => toProduct(d.id, d.data())), more: snap.docs.length > EXPORT_MAX_PRODUCTS };
}

export async function fetchProductsById(ids: string[]) {
  const found = new Map<string, Product>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 20) {
    const snaps = await Promise.all(unique.slice(i, i + 20).map((id) => getDoc(doc(db, 'products', id))));
    for (const snap of snaps) if (snap.exists()) found.set(snap.id, toProduct(snap.id, snap.data()));
  }
  return found;
}

// Shopee photos, the colour ones included, are copied to Storage first.
async function copyPhotos(productId: string, images: string[], colorImages: Record<string, string> | undefined) {
  const colors = Object.entries(colorImages ?? {});
  const copied = await copyShopeeImages(productId, [...images, ...colors.map(([, url]) => url)]);
  return {
    images: copied.slice(0, images.length),
    ...(colors.length ? { colorImages: Object.fromEntries(colors.map(([color], i) => [color, copied[images.length + i]])) } : {}),
  };
}

// Saves one previewed product. Stock edits are checked against what the
// preview read, so a sale in between is not overwritten.
export async function applyPlanItem(item: PlanItem): Promise<string> {
  const { group } = item;
  const compare = group.compareAtPrice > 0 ? { compareAtPrice: group.compareAtPrice } : {};
  if (item.action === 'create') {
    const ref = doc(collection(db, 'products'));
    const fields = productFields(group);
    const photos = await copyPhotos(ref.id, fields.images, fields.colorImages);
    const batch = writeBatch(db);
    batch.set(ref, {
      ...fields, ...photos, ...compare, id: ref.id, soldCount: 0,
      variants: reconcileVariants([], group.variants, []),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return ref.id;
  }
  if (item.action !== 'update' || !item.base) throw new Error('Baris ini tidak bisa disimpan.');
  const base = item.base;
  const ref = doc(db, 'products', base.id);
  const fields = productFields(group, base);
  const photos = await copyPhotos(base.id, fields.images, fields.colorImages);
  await runTransaction(db, async (transaction) => {
    const latest = await transaction.get(ref);
    if (!latest.exists()) throw new Error('Produk sudah dihapus.');
    const current = latest.data().variants;
    if (!Array.isArray(current)) throw new Error('Data varian produk tidak valid.');
    transaction.update(ref, {
      ...fields, ...photos,
      compareAtPrice: group.compareAtPrice > 0 ? group.compareAtPrice : deleteField(),
      variants: reconcileVariants(base.variants, mergedVariants(base, group), current as ProductVariant[]),
      updatedAt: serverTimestamp(),
    });
  });
  return base.id;
}
