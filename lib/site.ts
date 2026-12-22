/** Public address of the shop, set only for production. Without it the site asks search engines to stay away. */
export function siteUrl(value = process.env.NEXT_PUBLIC_SITE_URL): string | null {
  if (!value || process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT === 'staging') return null;
  const url = new URL(value);
  if (url.protocol !== 'https:') throw new Error('NEXT_PUBLIC_SITE_URL must start with https://');
  return url.origin;
}

/** Pages that belong to one buyer or to staff, never to search results. */
export const PRIVATE_PATHS = ['/api/', '/seller', '/profile', '/orders', '/cart', '/checkout', '/chat', '/notifications', '/wishlist', '/login', '/register', '/search'];

export function noIndexHeaders() {
  return siteUrl() ? [] : [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }];
}
