'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useCart } from '@/lib/data/cart';
import { CartItemRow } from '@/components/customer/CartItemRow';
import { formatRupiah } from '@/lib/format';

export default function CartPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { items, selectedItems, selectedSubtotal, loading, toggleSelected, toggleSelectAll, updateQty, removeItem } =
    useCart();

  if (!authLoading && !user) {
    return (
      <p className="p-6 text-center text-sm text-neutral-500">
        <a href="/login" className="font-semibold text-neutral-900 underline">Masuk</a> untuk melihat keranjang Anda.
      </p>
    );
  }

  if (!loading && items.length === 0) {
    return <p className="p-6 text-center text-sm text-neutral-500">Keranjang Anda masih kosong.</p>;
  }

  const allSelected = items.length > 0 && items.every((i) => i.selected);

  return (
    <div className="pb-28">
      <h1 className="p-4 text-lg font-semibold text-neutral-900">Keranjang</h1>
      {items.map((item) => (
        <CartItemRow
          key={item.sku}
          item={item}
          onToggle={() => toggleSelected(item.sku)}
          onQtyChange={(qty) => updateQty(item.sku, qty)}
          onRemove={() => removeItem(item.sku)}
        />
      ))}

      <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto flex w-full max-w-3xl flex-col gap-2 border-t border-neutral-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(e) => toggleSelectAll(e.target.checked)}
              className="h-4 w-4 accent-neutral-900"
            />
            Semua
          </label>
          <p className="text-sm font-semibold text-neutral-900">{formatRupiah(selectedSubtotal)}</p>
        </div>
        <button
          onClick={() => router.push('/checkout?mode=cart')}
          disabled={selectedItems.length === 0}
          className="w-full rounded-md bg-neutral-900 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Checkout ({selectedItems.length})
        </button>
      </div>
    </div>
  );
}
