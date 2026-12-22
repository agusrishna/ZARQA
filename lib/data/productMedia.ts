'use client';

import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '@/lib/firebase/client';
import { PhotoError, preparePhoto } from '@/lib/photos/prepare';
import { VIDEO_MAX_BYTES } from '@/lib/seller/productDraft';

async function store(productId: string, name: string, body: Blob, contentType: string) {
  const target = ref(storage, `products/${productId}/${name}`);
  await uploadBytes(target, body, { contentType, cacheControl: 'public, max-age=31536000' });
  return getDownloadURL(target);
}

// Files are never deleted here: past orders still show the photo they were bought with.
export async function uploadProductPhoto(productId: string, file: File) {
  return store(productId, `${crypto.randomUUID()}.jpg`, await preparePhoto(file), 'image/jpeg');
}

const VIDEO_EXTENSION: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

export async function uploadProductVideo(productId: string, file: File) {
  const extension = VIDEO_EXTENSION[file.type];
  if (!extension) throw new PhotoError('Pilih video MP4, WebM, atau MOV.');
  if (file.size >= VIDEO_MAX_BYTES) throw new PhotoError('Video terlalu besar. Maksimal 10 MB.');
  return store(productId, `${crypto.randomUUID()}.${extension}`, file, file.type);
}
