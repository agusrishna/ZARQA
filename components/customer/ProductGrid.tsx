import type { Product } from '@/lib/types/product';
import { ProductCard } from '@/components/customer/ProductCard';

export function ProductGrid({ products }: { products: Product[] }) {
  if (products.length === 0) {
    return <p className="p-6 text-center text-neutral-500">Belum ada produk.</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-2 p-2 sm:px-4 md:grid-cols-4 lg:grid-cols-6">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
