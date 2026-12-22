// Photos are made smaller on the device before upload.
export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024; // Chat photo limit in storage.rules.
export const PHOTO_MAX_INPUT_BYTES = 25 * 1024 * 1024;

export class PhotoError extends Error {}

export function fitWithin(width: number, height: number, maxEdge = PHOTO_MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Redraws the picture smaller as JPEG, which also drops its location and camera data. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new PhotoError('Pilih berkas gambar.');
  if (file.size > PHOTO_MAX_INPUT_BYTES) throw new PhotoError('Foto terlalu besar. Pilih foto di bawah 25 MB.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError('Foto ini tidak bisa dibaca. Coba format JPG atau PNG.');
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new PhotoError('Foto belum bisa diproses di perangkat ini.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const quality of [0.82, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size < PHOTO_MAX_BYTES) return blob;
  }
  throw new PhotoError('Foto belum bisa dikecilkan. Pilih foto lain.');
}
