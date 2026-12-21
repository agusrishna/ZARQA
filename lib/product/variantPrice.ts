import type { Product, ProductVariant } from '@/lib/types/product';

// Mirrors unit_price in functions/services/flash_sale.py. products/{id}.price
// is the lowest price; a variant may carry a higher price of its own.
export function variantPrice(product: Pick<Product, 'price'>, variant?: Pick<ProductVariant, 'price'> | null): number {
  const own = variant?.price;
  return typeof own === 'number' && Number.isSafeInteger(own) && own > 0 ? own : product.price;
}

// Lowest and highest unit price across the variants, for "mulai dari" tags.
export function priceRange(product: Pick<Product, 'price' | 'variants'>): { min: number; max: number } {
  const prices = (product.variants ?? []).map(variant => variantPrice(product, variant));
  if (prices.length === 0) return { min: product.price, max: product.price };
  return { min: Math.min(product.price, ...prices), max: Math.max(...prices) };
}
