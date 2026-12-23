'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ChevronRight, Maximize2, Minus, Plus, X } from 'lucide-react';
import { Drawer } from 'vaul';
import { cn } from '@/lib/cn';
import { sizeGuideText } from '@/lib/product/sizeGuide';
import { sizeNote } from '@/lib/product/sizeNote';
import { basePrice, effectivePrice, formatWibTime, liveFlash, livePromo, priceTag } from '@/lib/product/flashSale';
import { availableStock, type Product, type ProductVariant } from '@/lib/types/product';
import { useCart } from '@/lib/data/cart';
import { useAuth } from '@/lib/auth/AuthProvider';
import { RestockAlerts } from '@/components/customer/RestockAlerts';
import { preorderDays } from '@/lib/product/preorder';
import { formatRupiah } from '@/lib/format';

export function VariantBottomSheet({
  product,
  open,
  mode,
  onOpenChange,
}: {
  product: Product;
  open: boolean;
  mode: 'cart' | 'buy';
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { addItems } = useCart();
  const { user, loading: authLoading } = useAuth();
  const [size, setSize] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [qty, setQty] = useState(product.minPerOrder ?? 1);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(false);
  // What covers the sheet: the large photo, or the size table.
  const [view, setView] = useState<'photo' | 'sizes' | null>(null);
  // The time the sheet was rendered first; the server sets the final price.
  const [shownAt] = useState(() => Date.now());

  const sizes = useMemo(() => Array.from(new Set(product.variants.map((v) => v.size))), [product.variants]);
  const colors = useMemo(() => Array.from(new Set(product.variants.map((v) => v.color))), [product.variants]);

  const selectedVariant = useMemo(
    () => product.variants.find((v) => v.size === size && v.color === color) ?? null,
    [product.variants, size, color]
  );

  const tag = selectedVariant ? priceTag(product, shownAt, selectedVariant) : null;
  const flash = selectedVariant ? liveFlash(product, shownAt, selectedVariant) : null;
  // More units than the flash quota left are sold at the normal price, like at checkout.
  const overFlash = !!flash && qty > flash.remaining;
  const inPromo = (variant?: ProductVariant) => !!variant && !!(liveFlash(product, shownAt, variant) ?? livePromo(product, shownAt, variant));

  const stockFor = (s: string, c: string) => {
    const v = product.variants.find((variant) => variant.size === s && variant.color === c);
    return v ? availableStock(v) : 0;
  };

  const least = product.minPerOrder ?? 1;
  const photo = (color ? product.colorImages?.[color] : undefined) ?? product.images[0];
  // Until both are picked: the price range and the stock of what is still possible.
  const prices = product.variants.map((v) => priceTag(product, shownAt, v).price);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const stock = selectedVariant ? availableStock(selectedVariant)
    : product.variants.filter((v) => (!color || v.color === color) && (!size || v.size === size)).reduce((sum, v) => sum + Math.max(0, availableStock(v)), 0);
  const note = size ? sizeNote(product.sizeGuide, size) : null;
  const preorder = preorderDays(product);
  // The owner may cap units per order; the server checks it again at checkout.
  // The server also counts what this buyer already ordered against maxPerBuyer.
  const cap = Math.min(product.maxPerOrder && product.maxPerOrder > 0 ? product.maxPerOrder : Infinity,
    product.maxPerBuyer && product.maxPerBuyer > 0 ? product.maxPerBuyer : Infinity);
  const canConfirm = selectedVariant !== null && availableStock(selectedVariant) >= qty && qty <= cap && (mode === 'cart' || qty >= least);

  async function handleConfirm() {
    if (!selectedVariant) return;

    if (mode === 'buy') {
      onOpenChange(false);
      const params = new URLSearchParams({
        productId: product.id,
        sku: selectedVariant.sku,
        qty: String(qty),
      });
      router.push(`/checkout?${params.toString()}`);
      return;
    }

    if (!user) {
      router.push('/login');
      return;
    }

    setAdding(true);
    setError(false);
    try {
      await addItems([{
        productId: product.id,
        sku: selectedVariant.sku,
        name: product.name,
        image: product.colorImages?.[selectedVariant.color] ?? product.images[0] ?? '',
        // The server sets the final price at checkout.
        price: effectivePrice(product, Date.now(), selectedVariant),
        size: selectedVariant.size,
        color: selectedVariant.color,
        quantity: qty,
      }]);
      onOpenChange(false);
    } catch {
      setError(true);
    } finally {
      setAdding(false);
    }
  }

  const chip = 'flex min-h-11 items-center gap-2 rounded-md border text-sm disabled:cursor-not-allowed disabled:opacity-40';
  const picked = 'border-accent bg-white text-accent';
  const idle = 'border-transparent bg-neutral-100 text-neutral-900';
  const step = 'flex size-11 items-center justify-center text-neutral-700 disabled:opacity-30';

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Drawer.Content aria-describedby={undefined} className="fixed bottom-0 left-0 right-0 z-50 mx-auto flex max-h-[88vh] w-full max-w-3xl flex-col rounded-t-2xl bg-white">
          <Drawer.Title className="sr-only">Pilih Varian — {product.name}</Drawer.Title>

          <div className="relative flex items-end gap-3 border-b border-neutral-200 p-4">
            <button type="button" onClick={() => setView('photo')} disabled={!photo} aria-label="Perbesar foto" className="relative size-28 shrink-0 overflow-hidden rounded-lg bg-neutral-100">
              {photo && <><Image src={photo} alt={color ? `${product.name} warna ${color}` : product.name} fill sizes="112px" className="object-cover" />
                <span className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/50 text-white"><Maximize2 size={14} aria-hidden="true" /></span></>}
            </button>
            <div className="min-w-0">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-2xl font-bold text-accent">{selectedVariant
                  ? formatRupiah(overFlash ? basePrice(product, shownAt, selectedVariant) : tag!.price)
                  : low === high ? formatRupiah(low) : `${formatRupiah(low)} - ${formatRupiah(high)}`}</span>
                {selectedVariant && !overFlash && tag!.strike && <s className="text-sm text-neutral-500">{formatRupiah(tag!.strike)}</s>}
                {selectedVariant && !overFlash && tag!.discountPct !== null && <span className="rounded-sm bg-accent-soft px-1 text-xs font-semibold text-accent">-{tag!.discountPct}%</span>}
              </p>
              <p className="mt-1 text-sm text-neutral-600">Stok: {stock}</p>
              {flash && <p className="mt-1 text-xs text-neutral-700">{overFlash ? `Kuota flash sale varian ini tinggal ${flash.remaining}. Jumlah di atas itu memakai harga biasa.` : `Flash Sale · sisa ${flash.remaining} · sampai ${formatWibTime(flash.endsAtMs)}`}</p>}
            </div>
            <button type="button" onClick={() => onOpenChange(false)} aria-label="Tutup" className="absolute right-1 top-1 flex size-11 items-center justify-center text-neutral-500"><X size={24} aria-hidden="true" /></button>
          </div>

          <div className="flex-1 divide-y divide-neutral-200 overflow-y-auto">
            <section className="p-4">
              <h3 className="mb-3 text-sm text-neutral-900">Warna</h3>
              <div className="flex flex-wrap gap-2">
                {colors.map((c) => (
                  <button key={c} type="button" aria-pressed={color === c} onClick={() => setColor(c)} className={cn(chip, color === c ? picked : idle, product.colorImages?.[c] ? 'py-1.5 pl-1.5 pr-3' : 'px-3')}>
                    {product.colorImages?.[c] && <span className="relative block size-10 shrink-0 overflow-hidden rounded"><Image src={product.colorImages[c]} alt="" fill sizes="40px" className="object-cover" /></span>}
                    {c}
                  </button>
                ))}
              </div>
            </section>

            <section className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm text-neutral-900">Ukuran</h3>
                <button type="button" onClick={() => setView('sizes')} className="-my-2 flex min-h-11 items-center text-sm text-neutral-500">Tabel Ukuran<ChevronRight size={16} aria-hidden="true" /></button>
              </div>
              <div className="flex flex-wrap gap-2">
                {sizes.map((s) => (
                  <button key={s} type="button" aria-pressed={size === s} disabled={color !== null && stockFor(s, color) <= 0} onClick={() => setSize(s)} className={cn(chip, 'px-3', size === s ? picked : idle)}>
                    {s}{inPromo(product.variants.find((v) => v.size === s && v.color === color)) && <span className="text-[10px] font-semibold text-accent">Promo</span>}
                  </button>
                ))}
              </div>
              {note && <p className="mt-3 text-sm text-neutral-600">{note}</p>}
              {color !== null && (
                <RestockAlerts uid={user?.uid} productId={product.id}
                  soldOut={product.variants.filter((v) => v.color === color && availableStock(v) <= 0).map((v) => ({ sku: v.sku, size: v.size }))} />
              )}
            </section>

            <section className="p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm text-neutral-900">Jumlah</h3>
                <div className="flex items-center rounded-lg border border-neutral-300">
                  <button type="button" aria-label="Kurangi jumlah" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} className={step}><Minus size={16} aria-hidden="true" /></button>
                  <span className="w-12 border-x border-neutral-300 text-center text-sm leading-[2.75rem] text-accent">{qty}</span>
                  <button type="button" aria-label="Tambah jumlah" onClick={() => setQty((q) => Math.min(cap, selectedVariant ? Math.min(availableStock(selectedVariant), q + 1) : q + 1))} className={step}><Plus size={16} aria-hidden="true" /></button>
                </div>
              </div>
              {cap !== Infinity && <p className="mt-2 text-xs text-neutral-500">Maks. {cap} per {product.maxPerBuyer && product.maxPerBuyer <= (product.maxPerOrder || Infinity) ? 'pembeli' : 'pesanan'}</p>}
              {least > 1 && <p className="mt-1 text-xs text-neutral-500">Minimal beli {least} barang per pesanan</p>}
              {preorder > 0 && <p className="mt-2 rounded-md bg-accent-soft p-2 text-xs text-neutral-800">Pre-Order: dikirim paling lambat {preorder} hari setelah pembayaran diterima.</p>}
            </section>
          </div>

          <div className="border-t border-neutral-200 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {error && <p role="alert" className="mb-2 text-sm text-neutral-800">Produk belum masuk keranjang. Coba lagi.</p>}
            <button type="button" onClick={handleConfirm} disabled={!canConfirm || adding || (mode === 'cart' && authLoading)}
              className="min-h-12 w-full rounded-lg bg-accent font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
              {mode === 'cart' ? (adding ? 'Menambahkan...' : 'Masukkan Keranjang') : 'Beli Sekarang'}
            </button>
          </div>

          {view && (
            <div className="absolute inset-0 z-10 flex flex-col rounded-t-2xl bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-neutral-900">{view === 'photo' ? color ?? product.name : 'Tabel Ukuran'}</h3>
                <button type="button" onClick={() => setView(null)} aria-label="Kembali ke pilihan" className="-mr-3 -mt-3 flex size-11 items-center justify-center text-neutral-500"><X size={24} aria-hidden="true" /></button>
              </div>
              {view === 'photo' ? (
                <div className="relative mt-2 min-h-0 flex-1">{photo && <Image src={photo} alt={product.name} fill sizes="100vw" className="object-contain" />}</div>
              ) : (
                <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
                  {product.sizeChartUrl && <Image src={product.sizeChartUrl} alt={`Tabel ukuran ${product.name}`} width={1600} height={1600} unoptimized className="h-auto w-full rounded" />}
                  {(product.sizeGuide || !product.sizeChartUrl) && <p className="mt-2 whitespace-pre-line text-sm text-neutral-700">{sizeGuideText(product.sizeGuide, product.category)}</p>}
                </div>
              )}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
