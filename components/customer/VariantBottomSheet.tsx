'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Drawer } from 'vaul';
import { effectivePrice } from '@/lib/product/flashSale';
import { availableStock, type Product } from '@/lib/types/product';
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
  // The time the sheet was rendered first; the server sets the final price.
  const [shownAt] = useState(() => Date.now());

  const sizes = useMemo(() => Array.from(new Set(product.variants.map((v) => v.size))), [product.variants]);
  const colors = useMemo(() => Array.from(new Set(product.variants.map((v) => v.color))), [product.variants]);

  const selectedVariant = useMemo(
    () => product.variants.find((v) => v.size === size && v.color === color) ?? null,
    [product.variants, size, color]
  );

  const stockFor = (s: string, c: string) => {
    const v = product.variants.find((variant) => variant.size === s && variant.color === c);
    return v ? availableStock(v) : 0;
  };

  const least = product.minPerOrder ?? 1;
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
        image: product.images[0] ?? '',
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

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto flex max-h-[85vh] w-full max-w-3xl flex-col rounded-t-2xl bg-white p-4">
          <Drawer.Title className="mb-1 text-sm font-semibold text-neutral-900">
            Pilih Varian — {product.name}
          </Drawer.Title>
          {selectedVariant && (
            <p className="mb-3 text-base font-bold text-neutral-900">{formatRupiah(effectivePrice(product, shownAt, selectedVariant))}</p>
          )}

          <div className="flex-1 overflow-y-auto">
            <p className="mb-1 text-xs font-medium text-neutral-500">Warna</p>
            <div className="mb-4 flex flex-wrap gap-2">
              {colors.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`rounded-full border px-3 py-1.5 text-sm ${
                    color === c ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 text-neutral-700'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <p className="mb-1 text-xs font-medium text-neutral-500">Ukuran</p>
            <div className="mb-4 flex flex-wrap gap-2">
              {sizes.map((s) => {
                const disabled = color !== null && stockFor(s, color) <= 0;
                return (
                  <button
                    key={s}
                    disabled={disabled}
                    onClick={() => setSize(s)}
                    className={`rounded-md border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                      size === s ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 text-neutral-700'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>

            {color !== null && (
              <RestockAlerts uid={user?.uid} productId={product.id}
                soldOut={product.variants.filter((v) => v.color === color && availableStock(v) <= 0).map((v) => ({ sku: v.sku, size: v.size }))} />
            )}

            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-medium text-neutral-500">Jumlah</p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="h-7 w-7 rounded-full border border-neutral-300 text-neutral-700"
                >
                  −
                </button>
                <span className="w-6 text-center text-sm">{qty}</span>
                <button
                  onClick={() => setQty((q) => Math.min(cap, selectedVariant ? Math.min(availableStock(selectedVariant), q + 1) : q + 1))}
                  className="h-7 w-7 rounded-full border border-neutral-300 text-neutral-700"
                >
                  +
                </button>
              </div>
            </div>

            {selectedVariant && (
              <p className="text-xs text-neutral-500">Stok tersedia: {availableStock(selectedVariant)}{cap !== Infinity && ` · Maks. ${cap} per ${product.maxPerBuyer && product.maxPerBuyer <= (product.maxPerOrder || Infinity) ? 'pembeli' : 'pesanan'}`}</p>
            )}
            {least > 1 && <p className="text-xs text-neutral-500">Minimal beli {least} barang per pesanan</p>}
            {preorder > 0 && <p className="mt-2 rounded-md bg-accent-soft p-2 text-xs text-neutral-800">Pre-Order: dikirim paling lambat {preorder} hari setelah pembayaran diterima.</p>}
          </div>

          {error && <p role="alert" className="mt-2 text-sm text-neutral-800">Produk belum masuk keranjang. Coba lagi.</p>}
          <button
            onClick={handleConfirm}
            disabled={!canConfirm || adding || (mode === 'cart' && authLoading)}
            className="mt-4 w-full rounded-md bg-neutral-900 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {mode === 'cart' ? (adding ? 'Menambahkan...' : 'Masukkan Keranjang') : 'Beli Sekarang'}
          </button>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
