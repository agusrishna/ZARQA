import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import type { FlashSale, Product } from '@/lib/types/product';

// Plain numbers so the product can be passed to client components.
function toFlashSale(value: unknown): FlashSale | undefined {
  const flash = value as Record<string, unknown> | null;
  const starts = (flash?.startsAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  const ends = (flash?.endsAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  if (!flash || starts === undefined || ends === undefined) return undefined;
  if (typeof flash.id !== 'string' || typeof flash.price !== 'number' || typeof flash.quota !== 'number' || typeof flash.sold !== 'number') return undefined;
  return { id: flash.id, price: flash.price, startsAt: starts, endsAt: ends, quota: flash.quota, sold: flash.sold };
}

function toProduct(id: string, data: FirebaseFirestore.DocumentData): Product {
  return {
    id,
    name: data.name,
    slug: data.slug,
    description: data.description,
    sizeGuide: typeof data.sizeGuide === 'string' ? data.sizeGuide : undefined,
    category: data.category,
    price: data.price,
    compareAtPrice: data.compareAtPrice ?? undefined,
    flashSale: toFlashSale(data.flashSale),
    weight_grams: data.weight_grams,
    variants: data.variants ?? [],
    images: data.images ?? [],
    videoUrl: data.videoUrl,
    isActive: data.isActive,
    soldCount: data.soldCount ?? 0,
    ratingAvg: data.ratingAvg ?? undefined,
    ratingCount: data.ratingCount ?? undefined,
    createdAt: data.createdAt?.toMillis?.() ?? 0,
    updatedAt: data.updatedAt?.toMillis?.() ?? 0,
  };
}

export async function getActiveProducts(maxResults?: number): Promise<Product[]> {
  let query = adminDb
    .collection('products')
    .where('isActive', '==', true)
    .orderBy('createdAt', 'desc');
  if (maxResults !== undefined) query = query.limit(maxResults);
  const snap = await query.get();

  return snap.docs.map((d) => toProduct(d.id, d.data()));
}

export async function getRelatedProducts(product: Product): Promise<Product[]> {
  const relatedCount = 4;
  const snap = await adminDb
    .collection('products')
    .where('isActive', '==', true)
    .where('category', '==', product.category)
    .orderBy('createdAt', 'desc')
    .limit(relatedCount + 1)
    .get();

  return snap.docs
    .filter((doc) => doc.id !== product.id)
    .slice(0, relatedCount)
    .map((doc) => toProduct(doc.id, doc.data()));
}

export interface ProductBundle {
  id: string;
  title: string;
  discountPerSet: number;
  products: { id: string; name: string; price: number; image: string }[];
}

// Active bundles that include this product, with the other products' cards.
export async function getBundlesForProduct(productId: string): Promise<ProductBundle[]> {
  const snap = await adminDb.collection('zarqa_bundles')
    .where('isActive', '==', true).where('productIds', 'array-contains', productId).limit(3).get();
  const bundles: ProductBundle[] = [];
  for (const doc of snap.docs) {
    const data = doc.data();
    const ids: string[] = Array.isArray(data.productIds) ? data.productIds : [];
    if (typeof data.discountPerSet !== 'number' || ids.length < 2) continue;
    const refs = ids.map((id) => adminDb.collection('products').doc(id));
    const products = (await adminDb.getAll(...refs))
      .filter((p) => p.exists && p.data()?.isActive)
      .map((p) => ({ id: p.id, name: String(p.data()?.name ?? ''), price: Number(p.data()?.price ?? 0), image: String(p.data()?.images?.[0] ?? '') }));
    // A bundle with an inactive product cannot be completed; leave it out.
    if (products.length === ids.length) bundles.push({ id: doc.id, title: String(data.title ?? ''), discountPerSet: data.discountPerSet, products });
  }
  return bundles;
}

export async function getProductById(id: string): Promise<Product | null> {
  const snap = await adminDb.collection('products').doc(id).get();
  if (!snap.exists) return null;
  return toProduct(snap.id, snap.data()!);
}
