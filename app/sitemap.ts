import type { MetadataRoute } from 'next';
import { getPublishedArticles } from '@/lib/data/articles';
import { getActiveProducts } from '@/lib/data/products';
import { siteUrl } from '@/lib/site';

// Read per request, so new products appear without a new release.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = siteUrl();
  if (!url) return [];
  const [products, articles] = await Promise.all([getActiveProducts(5000), getPublishedArticles(500)]);
  return [
    ...['', '/kategori', '/deals', '/artikel', '/bantuan', '/privasi', '/syarat-ketentuan'].map((path) => ({ url: `${url}${path}` })),
    ...products.map((product) => ({ url: `${url}/product/${encodeURIComponent(product.id)}` })),
    ...articles.map((article) => ({ url: `${url}/artikel/${encodeURIComponent(article.slug)}` })),
  ];
}
