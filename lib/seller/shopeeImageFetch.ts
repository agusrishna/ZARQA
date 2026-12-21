import { isShopeeImage } from '@/lib/seller/shopeeImport';

// Matches storage.rules: product images are under 10 MB.
export const SHOPEE_IMAGE_MAX_BYTES = 10 * 1024 * 1024 - 1;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
// Roles storage.rules lets write product images.
export const PRODUCT_IMAGE_ROLES = new Set(['owner', 'catalog_manager', 'warehouse_manager']);

export class ShopeeImageError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

// Fetches one image from Shopee's CDN for the Seller Center to copy into
// Storage. Only Shopee hosts, no redirects, images only, size-capped.
export async function fetchShopeeImage(url: string, fetchImpl: typeof fetch = fetch) {
  if (!isShopeeImage(url)) throw new ShopeeImageError('Hanya gambar dari Shopee.', 400);
  let response: Response;
  try {
    response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  } catch {
    throw new ShopeeImageError('Gambar Shopee tidak dapat diambil.', 502);
  }
  if (!response.ok) throw new ShopeeImageError('Gambar Shopee tidak ditemukan.', 502);
  const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!TYPES.has(contentType)) throw new ShopeeImageError('File dari Shopee bukan gambar.', 502);
  if (Number(response.headers.get('content-length') ?? 0) > SHOPEE_IMAGE_MAX_BYTES || !response.body) {
    throw new ShopeeImageError('Gambar Shopee terlalu besar.', 502);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > SHOPEE_IMAGE_MAX_BYTES) {
      await reader.cancel();
      throw new ShopeeImageError('Gambar Shopee terlalu besar.', 502);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  return { bytes, contentType };
}
