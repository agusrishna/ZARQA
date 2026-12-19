// Kept in step with firestore.rules and the Rust prototype (rust/src/detail.rs).
export const SIZE_GUIDE_MAX_LENGTH = 2000;

export function sizeGuideText(sizeGuide: string | undefined, category: string) {
  const guide = sizeGuide?.trim();
  if (guide) return guide;
  return category === 'Celana'
    ? 'Bentangkan celana yang pas, ukur lebar pinggang dan panjang dari pinggang ke ujung kaki. Tabel ukuran produk ini belum tersedia.'
    : 'Bentangkan atasan yang pas. Ukur lebar dada dari ketiak ke ketiak dan panjang dari bahu ke ujung bawah. Tabel ukuran produk ini belum tersedia.';
}
