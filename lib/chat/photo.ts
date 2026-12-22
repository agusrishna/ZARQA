/** Photos in the order chat: one JPEG per message, private to the buyer and chat staff. */
export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024; // Same limit as storage.rules.
export const PHOTO_MAX_INPUT_BYTES = 25 * 1024 * 1024;
// Message text for a photo sent without words; previews and notices show it.
export const PHOTO_TEXT = '📷 Foto';

export class ChatPhotoError extends Error {}

// Rules accept only this path for a message, so a photo cannot point elsewhere.
export function chatPhotoPath(buyerId: string, orderId: string, messageId: string) {
  return `chat_photos/${buyerId}/${orderId}/${messageId}.jpg`;
}

export function fitWithin(width: number, height: number, maxEdge = PHOTO_MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Redraws the picture smaller as JPEG, which also drops its location and camera data. */
export async function prepareChatPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new ChatPhotoError('Pilih berkas gambar.');
  if (file.size > PHOTO_MAX_INPUT_BYTES) throw new ChatPhotoError('Foto terlalu besar. Pilih foto di bawah 25 MB.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ChatPhotoError('Foto ini tidak bisa dibaca. Coba format JPG atau PNG.');
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new ChatPhotoError('Foto belum bisa diproses di perangkat ini.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const quality of [0.82, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size < PHOTO_MAX_BYTES) return blob;
  }
  throw new ChatPhotoError('Foto belum bisa dikecilkan. Pilih foto lain.');
}
