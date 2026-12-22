import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getProductsByIds } from '@/lib/data/products';
import { getCampaign } from '@/lib/data/storefront';
import { campaignStatus, formatWib } from '@/lib/storefront/campaigns';
import { ProductCard } from '@/components/customer/ProductCard';

const load = cache(getCampaign);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const campaign = await load((await params).id);
  return campaign ? { title: `${campaign.title} | ZARQA`, description: campaign.body } : {};
}

/** A campaign's own page. It opens when the campaign starts and says so once it has ended. */
export default async function PromoPage({ params }: { params: Promise<{ id: string }> }) {
  const campaign = await load((await params).id);
  // Rendered per request, so this is the request time.
  // eslint-disable-next-line react-hooks/purity
  const status = campaign && campaignStatus(campaign, Math.floor(Date.now() / 1000));
  if (!campaign || status === 'scheduled') notFound();
  if (status === 'ended') {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 text-center">
        <h1 className="text-lg font-semibold text-neutral-900">Promo ini sudah berakhir</h1>
        <p className="mt-1 text-sm text-neutral-600">{campaign.title} selesai pada {formatWib(campaign.endsAt)}.</p>
        <Link href="/deals" className="mt-4 inline-block rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-white">Lihat promo lain</Link>
      </div>
    );
  }
  const products = await getProductsByIds(campaign.productIds ?? []);
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-2 bg-neutral-100 pb-24">
      <section className="bg-white">
        {campaign.image && <div className="relative aspect-[2/1] w-full bg-neutral-100"><Image src={campaign.image} alt="" fill priority sizes="(max-width: 1024px) 100vw, 1024px" className="object-cover" /></div>}
        <div className="grid gap-2 p-4 sm:p-6">
          <p className="text-xs font-semibold text-accent">Sampai {formatWib(campaign.endsAt)}</p>
          <h1 className="text-xl font-bold text-neutral-900 sm:text-3xl">{campaign.title}</h1>
          <p className="text-sm text-neutral-700">{campaign.body}</p>
          {campaign.story && <p className="whitespace-pre-line pt-2 text-sm text-neutral-700">{campaign.story}</p>}
        </div>
      </section>
      <section aria-label="Produk promo" className="p-2 sm:p-4">
        {products.length > 0 ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div>
          : <p className="p-6 text-center text-sm text-neutral-600"><Link href="/kategori" className="text-accent underline">Lihat semua kategori</Link></p>}
      </section>
    </div>
  );
}
