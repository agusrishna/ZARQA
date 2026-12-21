'use client';

import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '@/lib/firebase/client';
import { isShopeeImage } from '@/lib/seller/shopeeImport';

const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// Shopee file ids are already unique; keep them so a retry overwrites, not duplicates.
function fileId(url: string) {
  return new URL(url).pathname.split('/').filter(Boolean).at(-1)?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'image';
}

// Copies the Shopee images among `urls` into products/{productId}/ and
// returns the list with Storage URLs in their place.
export async function copyShopeeImages(productId: string, urls: string[]): Promise<string[]> {
  return Promise.all(urls.map(async (url) => {
    if (!isShopeeImage(url)) return url;
    const response = await fetch(`/api/seller/shopee-image?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(body?.error ?? 'Gambar Shopee tidak dapat disalin.');
    }
    const blob = await response.blob();
    const contentType = blob.type || 'image/jpeg';
    const target = ref(storage, `products/${productId}/shopee-${fileId(url)}.${EXTENSION[contentType] ?? 'jpg'}`);
    await uploadBytes(target, blob, { contentType, cacheControl: 'public, max-age=31536000' });
    return getDownloadURL(target);
  }));
}
