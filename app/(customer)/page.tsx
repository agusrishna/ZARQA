import { getActiveProducts } from '@/lib/data/products';
import { ProductGrid } from '@/components/customer/ProductGrid';
import { CategoryChips } from '@/components/customer/CategoryChips';
import { PromoBanner } from '@/components/customer/PromoBanner';
import { FlashSaleSection } from '@/components/customer/FlashSaleSection';

export const revalidate = 0;

export default async function HomePage() {
  const products = await getActiveProducts();

  return (
    <div className="flex flex-col gap-2 pb-4">
      <PromoBanner />
      <CategoryChips products={products} />
      <FlashSaleSection products={products} />
      <section className="px-4 py-2">
        <h2 className="mb-2 text-sm font-bold text-neutral-900">Rekomendasi</h2>
        <ProductGrid products={products} />
      </section>
    </div>
  );
}
