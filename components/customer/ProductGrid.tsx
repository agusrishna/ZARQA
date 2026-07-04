import type { Product } from '@/lib/types/product';
import { ProductCard } from '@/components/customer/ProductCard';

export function ProductGrid({ products }: { products: Product[] }) {
  if (products.length === 0) {
    return <p className="p-6 text-center text-neutral-500">Belum ada produk.</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-3 p-3 md:grid-cols-4">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
