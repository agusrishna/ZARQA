import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import type { Product } from '@/lib/types/product';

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

export async function getProductById(id: string): Promise<Product | null> {
  const snap = await adminDb.collection('products').doc(id).get();
  if (!snap.exists) return null;
  return toProduct(snap.id, snap.data()!);
}
