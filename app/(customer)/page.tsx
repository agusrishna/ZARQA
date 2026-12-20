import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, PackageCheck, Ruler, ShieldCheck } from 'lucide-react';
import { getActiveProducts } from '@/lib/data/products';
import { getLiveCampaign, getStorefrontHome } from '@/lib/data/storefront';
import { formatWib } from '@/lib/storefront/campaigns';
import { ProductCard } from '@/components/customer/ProductCard';
import { slugify } from '@/lib/slug';
import type { Product } from '@/lib/types/product';

export const revalidate = 0;

function ProductRail({ title, note, products, href }: { title: string; note: string; products: Product[]; href: string }) {
  if (!products.length) return null;
  return (
    <section className="space-y-4 px-4 py-7 sm:px-8" aria-label={title}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">Koleksi ZARQA</p>
          <h2 className="mt-1 font-serif text-2xl text-neutral-900 sm:text-3xl">{title}</h2>
          <p className="mt-1 text-sm text-neutral-700">{note}</p>
        </div>
        <Link href={href} className="shrink-0 text-sm font-semibold text-accent underline underline-offset-4">Lihat semua</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product} />)}
      </div>
    </section>
  );
}

export default async function HomePage() {
  // Bounded home read: discovery pages own the full catalog and pagination.
  const [products, standing, campaign] = await Promise.all([getActiveProducts(48), getStorefrontHome(), getLiveCampaign()]);
  // A live campaign replaces the standing hero text until it ends.
  const content = campaign
    ? { heroTitle: campaign.title, heroBody: campaign.body, heroCta: campaign.cta, heroHref: campaign.href }
    : standing;
  const visual = products.find((product) => product.images[0]);
  const categories = Array.from(new Set(products.map((product) => product.category).filter(Boolean))).slice(0, 8);
  const popular = [...products].sort((a, b) => b.soldCount - a.soldCount).slice(0, 4);

  return (
    <div className="pb-8">
      <section className="grid min-h-[360px] overflow-hidden bg-neutral-900 text-white md:grid-cols-2" aria-labelledby="home-hero-title">
        <div className="flex flex-col justify-center px-6 py-12 sm:px-10 md:py-20">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-highlight">{campaign ? 'ZARQA · Kampanye' : 'ZARQA · Fashion'}</p>
          <h1 id="home-hero-title" className="mt-5 max-w-xl font-serif text-4xl leading-tight sm:text-5xl">{content.heroTitle}</h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-white/85 sm:text-base">{content.heroBody}</p>
          {campaign && <p className="mt-3 text-xs text-white/70">Berlaku sampai {formatWib(campaign.endsAt)}</p>}
          <Link href={content.heroHref} className="mt-8 inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-highlight px-6 py-3 text-sm font-semibold text-neutral-900 transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            {content.heroCta}<ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="relative order-first min-h-[260px] bg-neutral-800 md:order-last md:min-h-[360px]">
          {visual?.images[0] ? <Image src={visual.images[0]} alt={`Pilihan busana ${visual.name}`} fill priority sizes="(max-width: 1024px) 50vw, 600px" className="object-cover" /> : <div className="flex h-full items-center justify-center font-serif text-7xl text-white/20">Z</div>}
        </div>
      </section>

      {products.length === 0 && <section className="px-6 py-10 text-center"><h2 className="font-serif text-2xl text-neutral-900">Koleksi sedang disiapkan</h2><p className="mt-2 text-sm text-neutral-700">Kunjungi lagi untuk melihat produk ZARQA yang tersedia.</p></section>}

      <nav aria-label="Kategori pilihan" className="border-b border-neutral-200 bg-white px-4 py-5 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-xl text-neutral-900">Temukan gaya Anda</h2>
          <Link href="/kategori" className="text-sm font-medium text-accent underline underline-offset-4">Semua kategori</Link>
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {categories.map((category) => <Link key={category} href={`/kategori/${slugify(category)}`} className="shrink-0 rounded-full border border-neutral-200 bg-neutral-50 px-4 py-2 text-sm text-neutral-900 transition hover:border-accent focus-visible:outline-2 focus-visible:outline-accent">{category}</Link>)}
        </div>
      </nav>

      <ProductRail title="Baru di ZARQA" note="Pilihan terbaru untuk melengkapi hari Anda." products={products} href="/search?sort=newest" />
      <ProductRail title="Paling diminati" note="Produk yang sering dipilih dari koleksi terbaru." products={popular} href="/search?sort=bestselling" />

      <section className="mx-4 my-5 rounded-2xl bg-accent-soft px-6 py-8 sm:mx-8 sm:px-10">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">Belanja lebih yakin</p>
        <h2 className="mt-2 max-w-xl font-serif text-2xl text-neutral-900 sm:text-3xl">Detail yang membantu Anda memilih.</h2>
        <div className="mt-6 grid gap-5 text-sm text-neutral-800 sm:grid-cols-3">
          <div><Ruler className="mb-2 text-accent" aria-hidden="true" /><h3 className="font-semibold">Ukuran lebih jelas</h3><p className="mt-1">Lihat pilihan ukuran dan panduannya sebelum memesan.</p></div>
          <div><PackageCheck className="mb-2 text-accent" aria-hidden="true" /><h3 className="font-semibold">Pesanan mudah dipantau</h3><p className="mt-1">Ikuti status pembayaran dan pengiriman dari akun Anda.</p></div>
          <div><ShieldCheck className="mb-2 text-accent" aria-hidden="true" /><h3 className="font-semibold">Harga transparan</h3><p className="mt-1">Tinjau potongan dan ongkir sebelum menyelesaikan pembayaran.</p></div>
        </div>
      </section>

      <footer className="grid gap-5 border-t border-neutral-200 px-6 py-8 text-sm text-neutral-700 sm:grid-cols-3 sm:px-10">
        <div><p className="font-serif text-2xl text-neutral-900">ZARQA</p><p className="mt-2">Fashion dengan pilihan yang jelas dan pengalaman belanja yang nyaman.</p></div>
        <div><p className="font-semibold text-neutral-900">Belanja</p><Link className="mt-2 block hover:underline" href="/kategori">Kategori</Link><Link className="mt-1 block hover:underline" href="/search">Cari produk</Link><Link className="mt-1 block hover:underline" href="/artikel">Jurnal ZARQA</Link><Link className="mt-1 block hover:underline" href="/orders">Lacak pesanan</Link></div>
        <div><p className="font-semibold text-neutral-900">Akun</p><Link className="mt-2 block hover:underline" href="/profile">Profil</Link><Link className="mt-1 block hover:underline" href="/wishlist">Favorit</Link><Link className="mt-1 block hover:underline" href="/notifications">Notifikasi</Link></div>
      </footer>
    </div>
  );
}
