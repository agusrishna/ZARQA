import { Zap } from 'lucide-react';
import type { Product } from '@/lib/types/product';
import { ProductCard } from '@/components/customer/ProductCard';

// Derived, not schema-backed: top sellers stand in for a real flash-sale
// window since there's no time-boxed sale schema (out of scope).
export function FlashSaleSection({ products }: { products: Product[] }) {
  const topSellers = [...products].sort((a, b) => b.soldCount - a.soldCount).slice(0, 6);

  if (topSellers.length === 0) return null;

  return (
    <section className="px-4 py-2">
      <div className="mb-2 flex items-center gap-1.5">
        <Zap size={16} className="fill-accent text-accent" />
        <h2 className="text-sm font-bold text-neutral-900">Terlaris</h2>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {topSellers.map((product) => (
          <div key={product.id} className="w-36 shrink-0">
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </section>
  );
}
