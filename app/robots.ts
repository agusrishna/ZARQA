import type { MetadataRoute } from 'next';
import { PRIVATE_PATHS, siteUrl } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  const url = siteUrl();
  // A test site stays crawlable on purpose: crawlers must reach a page to see its noindex header.
  if (!url) return { rules: { userAgent: '*', allow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS }, sitemap: `${url}/sitemap.xml` };
}
