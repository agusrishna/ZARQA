import { cleanColorImages } from '@/lib/product/colorImages';
import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { validBundle } from '@/lib/product/bundles';
import { preorderDays } from '@/lib/product/preorder';
import { variantPrice } from '@/lib/product/variantPrice';
import { cleanAttributes } from '@/lib/product/attributes';
import { DEFAULT_TOP_PICKS, parseTopPicks } from '@/lib/storefront/topPicks';
import type { FlashSale, Product, ShopPromo } from '@/lib/types/product';

// Plain numbers so the product can be passed to client components.
function toFlashSale(value: unknown): FlashSale | undefined {
  const flash = value as Record<string, unknown> | null;
  const starts = (flash?.startsAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  const ends = (flash?.endsAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  if (!flash || starts === undefined || ends === undefined) return undefined;
  if (typeof flash.id !== 'string' || typeof flash.price !== 'number' || typeof flash.quota !== 'number' || typeof flash.sold !== 'number') return undefined;
  const map = (value: unknown) => (value && typeof value === 'object' ? { ...(value as Record<string, number>) } : {});
  return {
    id: flash.id, price: flash.price, startsAt: starts, endsAt: ends, quota: flash.quota, sold: flash.sold,
    ...(flash.variantPrices ? { variantPrices: map(flash.variantPrices), variantQuotas: map(flash.variantQuotas), variantSold: map(flash.variantSold) } : {}),
  };
}

function toPromo(value: unknown): ShopPromo | undefined {
  const promo = value as Record<string, unknown> | null;
  const starts = (promo?.startsAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  const ends = (promo?.endsAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  if (!promo || starts === undefined || ends === undefined || typeof promo.id !== 'string' || !promo.prices || typeof promo.prices !== 'object') return undefined;
  return { id: promo.id, name: String(promo.name ?? ''), startsAt: starts, endsAt: ends, prices: { ...(promo.prices as Record<string, number>) } };
}

function toProduct(id: string, data: FirebaseFirestore.DocumentData): Product {
  return {
    id,
    name: data.name,
    slug: data.slug,
    description: data.description,
    sizeGuide: typeof data.sizeGuide === 'string' ? data.sizeGuide : undefined,
    sizeChartUrl: typeof data.sizeChartUrl === 'string' ? data.sizeChartUrl : undefined,
    colorImages: cleanColorImages(data.colorImages),
    attributes: cleanAttributes(data.attributes),
    category: data.category,
    subcategory: typeof data.subcategory === 'string' ? data.subcategory : undefined,
    condition: data.condition === 'used' ? 'used' : undefined,
    price: data.price,
    compareAtPrice: data.compareAtPrice ?? undefined,
    preorderDays: preorderDays(data) || undefined,
    minPerOrder: data.minPerOrder ?? undefined,
    maxPerOrder: data.maxPerOrder ?? undefined,
    maxPerBuyer: data.maxPerBuyer ?? undefined,
    flashSale: toFlashSale(data.flashSale),
    promo: toPromo(data.promo),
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

// The shop's chosen products, in the chosen order, without the open product.
export async function getTopPicks(currentId: string): Promise<{ title: string; products: Product[] }> {
  try {
    const picks = parseTopPicks((await adminDb.collection('zarqa_storefront').doc('top_picks').get()).data());
    const ids = picks.productIds.filter((id) => id !== currentId);
    return { title: picks.title, products: await getProductsByIds(ids) };
  } catch {
    // An extra on the page; the product itself must still open.
    return { title: DEFAULT_TOP_PICKS.title, products: [] };
  }
}

/** Active products by id, in the given order. */
export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return [];
  const docs = await adminDb.getAll(...ids.map((id) => adminDb.collection('products').doc(id)));
  return docs.filter((d) => d.exists && d.data()?.isActive === true).map((d) => toProduct(d.id, d.data()!));
}

export interface ProductBundle {
  id: string;
  title: string;
  // Rupiah saved per set; 0 for an add-on deal.
  discountPerSet: number;
  // Set for an add-on deal: units each main product unlocks.
  maxAddons?: number;
  // variants: the ones that take part, when not all of them do. dealPrice: lowest add-on price.
  products: { id: string; name: string; price: number; image: string; variants?: string; dealPrice?: number }[];
}

// Active bundles that include this product, with the other products' cards.
export async function getBundlesForProduct(productId: string): Promise<ProductBundle[]> {
  const snap = await adminDb.collection('zarqa_bundles')
    .where('isActive', '==', true).where('productIds', 'array-contains', productId).limit(3).get();
  const bundles: ProductBundle[] = [];
  for (const doc of snap.docs) {
    const bundle = validBundle(doc.id, doc.data());
    if (!bundle) continue;
    const ids = bundle.productIds;
    const refs = ids.map((id) => adminDb.collection('products').doc(id));
    const products = (await adminDb.getAll(...refs))
      .filter((p) => p.exists && p.data()?.isActive)
      .map((p) => {
        const product = toProduct(p.id, p.data()!);
        const prices = bundle.kind === 'addon' ? bundle.addonPrices[p.id] : undefined;
        const only = bundle.kind === 'addon' ? prices && Object.keys(prices) : bundle.skus?.[p.id];
        const variants = only && product.variants.filter((v) => only.includes(v.sku));
        return {
          id: p.id, name: product.name, image: product.images[0] ?? '',
          price: variants?.length ? Math.min(...variants.map((v) => variantPrice(product, v))) : product.price,
          ...(variants && variants.length < product.variants.length ? { variants: variants.map((v) => `${v.color} ${v.size}`).join(', ') } : {}),
          ...(prices && variants?.length ? { dealPrice: Math.min(...variants.map((v) => prices[v.sku])) } : {}),
        };
      });
    // A set with an inactive product cannot be completed; an add-on deal needs its main product and one add-on.
    if (bundle.kind === 'addon' ? products.length > 1 && products[0].id === ids[0] : products.length === ids.length) {
      bundles.push({ id: doc.id, title: bundle.title, products, ...(bundle.kind === 'addon' ? { discountPerSet: 0, maxAddons: bundle.maxAddons } : { discountPerSet: bundle.discountPerSet }) });
    }
  }
  return bundles;
}

export async function getProductById(id: string): Promise<Product | null> {
  const snap = await adminDb.collection('products').doc(id).get();
  if (!snap.exists) return null;
  return toProduct(snap.id, snap.data()!);
}
