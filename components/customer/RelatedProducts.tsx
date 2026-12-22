import type { Product } from '@/lib/types/product';
import { ProductCard } from '@/components/customer/ProductCard';

export function RelatedProducts({ products }: { products: Product[] }) {
  if (products.length === 0) return null;

  return (
    <section className="bg-neutral-100 px-2 py-4">
      <h2 className="mb-2 text-sm font-bold text-neutral-900">Produk Serupa</h2>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}
