import Image from 'next/image';
import Link from 'next/link';
import { formatRupiah } from '@/lib/format';
import type { ProductBundle } from '@/lib/data/products';

// Shown on a product page when the product is part of an active bundle.
export function BundleOffer({ bundle, currentId }: { bundle: ProductBundle; currentId: string }) {
  const addon = bundle.maxAddons !== undefined;
  const main = bundle.products[0];
  const setPrice = bundle.products.reduce((sum, p) => sum + p.price, 0);
  return (
    <section aria-label={`${addon ? 'Kombo hemat' : 'Paket hemat'} ${bundle.title}`} className="mx-4 my-3 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
      <div>
        <h2 className="text-sm font-semibold text-emerald-900">{addon ? 'Kombo hemat' : 'Paket hemat'}: {bundle.title}</h2>
        {addon ? <p className="text-xs text-emerald-900">
          Setiap beli {main.name}, sampai {bundle.maxAddons} produk tambahan di bawah ini dapat harga khusus. Potongan otomatis di checkout.
        </p> : <p className="text-xs text-emerald-900">
          Beli satu dari setiap produk ini, hemat {formatRupiah(bundle.discountPerSet)} per paket
          ({formatRupiah(setPrice - bundle.discountPerSet)} dari {formatRupiah(setPrice)}). Potongan otomatis di checkout.
        </p>}
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {bundle.products.map((p) => (
          <li key={p.id}>
            <Link href={`/product/${p.id}`} aria-current={p.id === currentId ? 'page' : undefined}
              className="flex items-center gap-2 rounded-md bg-white p-2 text-xs hover:shadow">
              {p.image && <Image src={p.image} alt="" width={40} height={40} className="h-10 w-10 rounded object-cover" />}
              <span className="min-w-0">
                <span className="block truncate font-medium text-neutral-900">{p.name}</span>
                <span className="text-neutral-600">{p.dealPrice !== undefined ? <><span className="font-semibold text-accent">{formatRupiah(p.dealPrice)}</span> <s>{formatRupiah(p.price)}</s></> : p.id === currentId ? 'Produk ini' : formatRupiah(p.price)}</span>
                {p.variants && <span className="block truncate text-neutral-500">{p.variants}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
