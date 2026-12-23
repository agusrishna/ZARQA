export interface ProductVariant {
  sku: string;
  size: string;
  color: string;
  stock: number;
  reserved: number;
  weight_grams?: number;
  // Own unit price when it differs from the product price (the lowest).
  price?: number;
  // Units of stock, and of them reserved, in each extra warehouse (services/warehouses.py).
  at?: Record<string, number>;
  held?: Record<string, number>;
}

export interface ParcelSize { length: number; width: number; height: number }

// Set by the owner; times are Firestore Timestamps or epoch ms after mapping.
export interface FlashSale {
  id: string;
  price: number;
  startsAt: number | { toMillis(): number };
  endsAt: number | { toMillis(): number };
  quota: number;
  sold: number;
  // Set per variant: the SKUs that take part, with their own price and quota.
  // price, quota and sold above are then the lowest price and the totals.
  variantPrices?: Record<string, number>;
  variantQuotas?: Record<string, number>;
  variantSold?: Record<string, number>;
}

// Scheduled shop discount: a price per SKU that takes part, without a quota.
export interface ShopPromo {
  id: string;
  name: string;
  startsAt: number | { toMillis(): number };
  endsAt: number | { toMillis(): number };
  prices: Record<string, number>;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  // Free text shown as the size guide; empty means show how to measure.
  sizeGuide?: string;
  // Picture of the size table, shown with the guide.
  sizeChartUrl?: string;
  // One photo per colour name, shown when the buyer picks a colour.
  colorImages?: Record<string, string>;
  // Filled-in details by field id, see lib/product/attributes.ts.
  attributes?: Record<string, string>;
  category: string;
  subcategory?: string;
  // Absent for a new item.
  condition?: 'used';
  price: number;
  compareAtPrice?: number;
  // Set for a pre-order product: days to ship after payment.
  preorderDays?: number;
  // Fewest units of this product, all variants together, in one order.
  minPerOrder?: number;
  // Most units of this product, all variants together, in one order.
  maxPerOrder?: number;
  // Units one buyer may hold across orders that were not cancelled.
  maxPerBuyer?: number;
  flashSale?: FlashSale;
  promo?: ShopPromo;
  weight_grams: number;
  // Packed size of one unit; couriers charge the larger of weight and volume.
  dimensions_cm?: ParcelSize;
  // While hidden: when Functions show it in the shop.
  publishAt?: number | { toMillis(): number };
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
