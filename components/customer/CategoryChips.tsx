import Link from 'next/link';
import type { Product } from '@/lib/types/product';
import { slugify } from '@/lib/slug';

export function CategoryChips({ products }: { products: Product[] }) {
  const categories = Array.from(new Set(products.map((p) => p.category))).sort((a, b) => a.localeCompare(b));

  if (categories.length === 0) return null;

  return (
    <div className="flex gap-2 overflow-x-auto px-4 py-3">
      {categories.map((category) => (
        <Link
          key={category}
          href={`/kategori/${slugify(category)}`}
          className="shrink-0 rounded-full border border-neutral-300 px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:border-neutral-900 hover:text-neutral-900"
        >
          {category}
        </Link>
      ))}
    </div>
  );
}
