import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight, PackageCheck, Ruler, ShieldCheck } from 'lucide-react';
import { getActiveProducts } from '@/lib/data/products';
import { getLiveCampaign, getStorefrontHome } from '@/lib/data/storefront';
import { formatWib } from '@/lib/storefront/campaigns';
import { flashItems, homeCategories, type HomeSlide } from '@/lib/storefront/homeView';
import { priceTag } from '@/lib/product/flashSale';
import { FlashSaleStrip } from '@/components/customer/FlashSaleStrip';
import { HomeBanner } from '@/components/customer/HomeBanner';
import { HomeFeed } from '@/components/customer/HomeFeed';
import { HomeShortcuts } from '@/components/customer/HomeShortcuts';

export const revalidate = 0;

const PROMISES = [
  { icon: Ruler, label: 'Panduan ukuran di tiap produk' },
  { icon: PackageCheck, label: 'Pesanan bisa dilacak' },
  { icon: ShieldCheck, label: 'Ongkir tampil sebelum bayar' },
];

export default async function HomePage() {
  // Bounded home read: discovery pages own the full catalog and pagination.
  const [products, standing, campaign] = await Promise.all([getActiveProducts(48), getStorefrontHome(), getLiveCampaign()]);
  // Rendered per request, so this is the request time.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const categories = homeCategories(products);
  const flash = flashItems(products, now);
  const discounted = products.filter((p) => priceTag(p, now).discountPct).sort((a, b) => priceTag(b, now).discountPct! - priceTag(a, now).discountPct!);
  const pictures = products.flatMap((p) => p.images.slice(0, 1));

  // Every slide describes something that is really running in the shop.
  const slides: HomeSlide[] = [
    ...(campaign ? [{ id: 'campaign', eyebrow: `Sampai ${formatWib(campaign.endsAt)}`, title: campaign.title, body: campaign.body, cta: campaign.cta, href: campaign.href, image: campaign.image ?? pictures[0] }] : []),
    ...(flash.length ? [{ id: 'flash', eyebrow: 'Waktu terbatas', title: 'Flash Sale sedang berjalan', body: `${flash.length} produk dengan harga khusus selama kuota masih ada.`, cta: 'Lihat flash sale', href: '/deals', image: flash[0].product.images[0] }] : []),
    ...(discounted.length ? [{ id: 'deals', eyebrow: 'ZARQA Deals', title: `Hemat sampai ${priceTag(discounted[0], now).discountPct}%`, body: 'Produk pilihan yang harganya sedang turun.', cta: 'Lihat deals', href: '/deals', image: discounted.at(-1)?.images[0] }] : []),
    { id: 'standing', eyebrow: 'ZARQA Fashion', title: standing.heroTitle, body: standing.heroBody, cta: standing.heroCta, href: standing.heroHref, image: pictures[1] ?? pictures[0] },
  ];

  return (
    <div className="grid grid-cols-1 gap-2 bg-neutral-100 pb-6">
      <h1 className="sr-only">ZARQA, toko fashion online</h1>
      <div>
        <HomeBanner slides={slides} />
        <ul className="flex justify-between gap-2 bg-accent-soft px-3 py-2 text-[11px] leading-tight text-neutral-800 sm:px-8 sm:text-sm">
          {PROMISES.map(({ icon: Icon, label }) => <li key={label} className="flex items-center gap-1.5"><Icon size={16} className="shrink-0 text-accent" aria-hidden="true" />{label}</li>)}
        </ul>
        <HomeShortcuts />
      </div>

      <FlashSaleStrip products={flash.map((item) => item.product)} serverNow={now} />

      {categories.length > 0 && (
        <section aria-label="Kategori" className="bg-white py-3">
          <div className="flex items-center justify-between px-3 sm:px-8">
            <h2 className="text-base font-semibold text-neutral-900">Kategori</h2>
            <Link href="/kategori" className="flex items-center text-sm text-neutral-600">Lihat semua<ChevronRight size={16} aria-hidden="true" /></Link>
          </div>
          <ul className="mt-3 flex gap-3 overflow-x-auto px-3 sm:px-8">
            {categories.map((category) => (
              <li key={category.name} className="w-20 shrink-0 sm:w-28">
                <Link href={category.href} className="block text-center text-xs text-neutral-800">
                  <span className="relative mb-1.5 block aspect-square overflow-hidden rounded-full bg-neutral-100">
                    {category.image && <Image src={category.image} alt="" fill sizes="112px" className="object-cover" />}
                  </span>
                  <span className="line-clamp-2">{category.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {products.length > 0 ? <HomeFeed products={products} /> : (
        <section className="bg-white px-6 py-12 text-center"><h2 className="text-lg font-semibold text-neutral-900">Koleksi sedang disiapkan</h2><p className="mt-1 text-sm text-neutral-700">Kunjungi lagi untuk melihat produk ZARQA yang tersedia.</p></section>
      )}

      <footer className="mt-4 grid gap-5 border-t border-neutral-200 bg-white px-6 py-8 text-sm text-neutral-700 sm:grid-cols-3 sm:px-10">
        <div><p className="text-xl font-extrabold text-neutral-900">ZARQA</p><p className="mt-2">Toko fashion online dengan harga dan ukuran yang jelas.</p></div>
        <div><p className="font-semibold text-neutral-900">Belanja</p><Link className="mt-2 block hover:underline" href="/kategori">Kategori</Link><Link className="mt-1 block hover:underline" href="/search">Cari produk</Link><Link className="mt-1 block hover:underline" href="/artikel">Jurnal ZARQA</Link><Link className="mt-1 block hover:underline" href="/bantuan">Pusat Bantuan</Link></div>
        <div><p className="font-semibold text-neutral-900">Akun</p><Link className="mt-2 block hover:underline" href="/profile">Profil</Link><Link className="mt-1 block hover:underline" href="/orders">Pesanan Saya</Link><Link className="mt-1 block hover:underline" href="/wishlist">Favorit</Link></div>
      </footer>
    </div>
  );
}
