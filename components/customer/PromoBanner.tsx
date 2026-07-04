// Placeholder promo carousel — no banner CMS/collection exists (out of scope).
// Swap these entries for real banner data if one is ever built.
const banners = [
  { title: 'Koleksi Baru', subtitle: 'Gaya monokrom, tampil beda' },
  { title: 'Gratis Ongkir', subtitle: 'Min. belanja Rp100.000' },
  { title: 'Diskon Spesial', subtitle: 'Cek produk pilihan hari ini' },
];

export function PromoBanner() {
  return (
    <div className="flex gap-3 overflow-x-auto px-4 py-1">
      {banners.map((banner) => (
        <div
          key={banner.title}
          className="flex h-28 w-full shrink-0 flex-col justify-end rounded-lg bg-neutral-900 p-4 text-white"
        >
          <p className="text-base font-bold">{banner.title}</p>
          <p className="text-xs text-neutral-300">{banner.subtitle}</p>
        </div>
      ))}
    </div>
  );
}
