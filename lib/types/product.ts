export interface ProductVariant {
  sku: string;
  size: string;
  color: string;
  stock: number;
  reserved: number;
  weight_grams?: number;
  // Own unit price when it differs from the product price (the lowest).
  price?: number;
}

// Set by the owner; times are Firestore Timestamps or epoch ms after mapping.
export interface FlashSale {
  id: string;
  price: number;
  startsAt: number | { toMillis(): number };
  endsAt: number | { toMillis(): number };
  quota: number;
  sold: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  // Free text shown as the size guide; empty means show how to measure.
  sizeGuide?: string;
  category: string;
  price: number;
  compareAtPrice?: number;
  // Most units of this product, all variants together, in one order.
  maxPerOrder?: number;
  // Units one buyer may hold across orders that were not cancelled.
  maxPerBuyer?: number;
  flashSale?: FlashSale;
  weight_grams: number;
  variants: ProductVariant[];
  images: string[];
  videoUrl?: string;
  isActive: boolean;
  soldCount: number;
  ratingAvg?: number;
  ratingCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProductCosts {
  base_hpp: number;
  updatedAt: number;
  updatedBy: string;
}

export function availableStock(variant: ProductVariant): number {
  return variant.stock - variant.reserved;
}
