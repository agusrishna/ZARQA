'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { MapPin, ChevronRight, Plus } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useCart } from '@/lib/data/cart';
import { useAddresses, type Address } from '@/lib/data/useAddresses';
import { calculateShipping, checkoutPayment, type CourierOption, type CheckoutItemInput } from '@/lib/functions/callable';
import { CourierSelector } from '@/components/customer/CourierSelector';
import { PriceBreakdown } from '@/components/customer/PriceBreakdown';
import { AddressForm } from '@/components/customer/AddressForm';
import { VoucherPicker } from '@/components/customer/VoucherPicker';
import { calcVoucherDiscount } from '@/lib/data/vouchers';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import type { Product } from '@/lib/types/product';
import type { Voucher } from '@/lib/types/voucher';
import { formatRupiah } from '@/lib/format';

interface LineItem {
  productId: string;
  sku: string;
  name: string;
  image: string;
  price: number;
  size: string;
  color: string;
  quantity: number;
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<p className="p-6 text-center text-neutral-500">Memuat...</p>}>
      <CheckoutPageInner />
    </Suspense>
  );
}

function CheckoutPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const cart = useCart();
  const { addresses, defaultAddress, upsert, loading: addressesLoading } = useAddresses();

  const mode = params.get('mode') === 'cart' ? 'cart' : 'buy';
  const productId = params.get('productId') ?? '';
  const sku = params.get('sku') ?? '';
  const qty = Number(params.get('qty') ?? '1');

  const [buyNowItem, setBuyNowItem] = useState<LineItem | null>(null);
  const [couriers, setCouriers] = useState<CourierOption[]>([]);
  const [selectedCourier, setSelectedCourier] = useState<CourierOption | null>(null);
  const [checkingShipping, setCheckingShipping] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);
  const [voucherSheetOpen, setVoucherSheetOpen] = useState(false);

  useEffect(() => {
    if (mode !== 'buy' || !productId) return;
    getDoc(doc(db, 'products', productId)).then((snap) => {
      if (!snap.exists()) return;
      const product = { id: snap.id, ...(snap.data() as Omit<Product, 'id'>) };
      const variant = product.variants.find((v) => v.sku === sku);
      if (!variant) return;
      setBuyNowItem({
        productId: product.id,
        sku: variant.sku,
        name: product.name,
        image: product.images[0] ?? '',
        price: product.price,
        size: variant.size,
        color: variant.color,
        quantity: qty,
      });
    });
  }, [mode, productId, sku, qty]);

  const lineItems: LineItem[] = mode === 'cart' ? cart.selectedItems : buyNowItem ? [buyNowItem] : [];
  const subtotal = lineItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const selectedAddress = useMemo(() => {
    if (selectedAddressId) return addresses.find((a) => a.id === selectedAddressId) ?? defaultAddress;
    return defaultAddress;
  }, [addresses, selectedAddressId, defaultAddress]);

  function toCheckoutItems(): CheckoutItemInput[] {
    return lineItems.map(({ productId, sku, quantity }) => ({ productId, sku, quantity }));
  }

  async function handleCheckShipping() {
    if (!selectedAddress) {
      setError('Pilih alamat pengiriman terlebih dahulu.');
      return;
    }
    setError(null);
    setCheckingShipping(true);
    try {
      const result = await calculateShipping(toCheckoutItems(), selectedAddress.district_id);
      setCouriers(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengecek ongkir.');
    } finally {
      setCheckingShipping(false);
    }
  }

  async function handleSaveNewAddress(address: Address) {
    setSavingAddress(true);
    await upsert(address);
    setSavingAddress(false);
    setSelectedAddressId(address.id);
    setAddingNew(false);
    setSheetOpen(false);
  }

  async function handlePay() {
    if (!user) {
      setError('Silakan masuk terlebih dahulu.');
      return;
    }
    if (!selectedAddress) {
      setError('Pilih alamat pengiriman terlebih dahulu.');
      return;
    }
    if (!selectedCourier) {
      setError('Pilih ekspedisi terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const { orderId, snap_token } = await checkoutPayment(
        toCheckoutItems(),
        {
          customer_name: selectedAddress.recipientName,
          phone: selectedAddress.phone,
          address: {
            province: selectedAddress.province,
            city: selectedAddress.city,
            district: selectedAddress.district,
            district_id: selectedAddress.district_id,
            postalCode: selectedAddress.postalCode,
            detail: selectedAddress.detail,
          },
        },
        selectedCourier,
        selectedVoucher?.code
      );
      if (mode === 'cart') {
        await cart.removeItems(lineItems.map((i) => i.sku));
      }
      if (window.snap) {
        window.snap.pay(snap_token, {
          onSuccess: () => router.push(`/orders/${orderId}`),
          onPending: () => router.push(`/orders/${orderId}`),
          onError: () => router.push(`/orders/${orderId}`),
          onClose: () => router.push(`/orders/${orderId}`),
        });
      } else {
        router.push(`/orders/${orderId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout gagal.');
    } finally {
      setSubmitting(false);
    }
  }

  if (lineItems.length === 0) {
    return <p className="p-6 text-center text-neutral-500">Tidak ada produk untuk checkout.</p>;
  }

  return (
    <div className="space-y-4 p-4 pb-8">
      <h1 className="text-lg font-semibold text-neutral-900">Checkout</h1>

      {!authLoading && !user && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          Anda belum masuk. <a href="/login" className="underline">Masuk</a> untuk melanjutkan.
        </p>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-neutral-900">Alamat Pengiriman</h2>
        {!addressesLoading && !selectedAddress ? (
          <button
            onClick={() => {
              setAddingNew(true);
              setSheetOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg border border-dashed border-neutral-300 p-3 text-sm text-neutral-600"
          >
            <Plus size={16} /> Tambah Alamat Pengiriman
          </button>
        ) : (
          selectedAddress && (
            <button
              onClick={() => {
                setAddingNew(false);
                setSheetOpen(true);
              }}
              className="flex w-full items-start gap-2 rounded-lg border border-neutral-200 p-3 text-left text-sm"
            >
              <MapPin size={16} className="mt-0.5 shrink-0 text-neutral-500" />
              <div className="flex-1">
                <p className="font-semibold text-neutral-900">
                  {selectedAddress.recipientName} · {selectedAddress.phone}
                </p>
                <p className="text-neutral-500">
                  {selectedAddress.detail}, {selectedAddress.district}, {selectedAddress.city}
                </p>
              </div>
              <ChevronRight size={16} className="mt-0.5 shrink-0 text-neutral-400" />
            </button>
          )
        )}
      </section>

      <div className="space-y-2 rounded-lg border border-neutral-200 p-3">
        {lineItems.map((item) => (
          <div key={item.sku} className="flex gap-3 text-sm">
            <div className="flex-1">
              <p className="font-medium text-neutral-900">{item.name}</p>
              <p className="text-neutral-500">{item.color}, {item.size} · x{item.quantity}</p>
              <p className="font-semibold">{formatRupiah(item.price)}</p>
            </div>
          </div>
        ))}
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-neutral-900">Ekspedisi</h2>
        <CourierSelector
          couriers={couriers}
          loading={checkingShipping}
          selected={selectedCourier}
          onSelect={setSelectedCourier}
          onCheck={handleCheckShipping}
          canCheck={!!selectedAddress}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-neutral-900">Voucher</h2>
        <VoucherPicker
          subtotal={subtotal}
          selected={selectedVoucher}
          onSelect={setSelectedVoucher}
          open={voucherSheetOpen}
          onOpenChange={setVoucherSheetOpen}
        />
      </section>

      <PriceBreakdown
        subtotal={subtotal}
        shippingFee={selectedCourier?.price ?? null}
        discount={selectedVoucher ? calcVoucherDiscount(selectedVoucher, subtotal) : 0}
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        onClick={handlePay}
        disabled={submitting || !user}
        className="w-full rounded-md bg-neutral-900 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? 'Memproses...' : 'Bayar Sekarang'}
      </button>

      <BottomSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) setAddingNew(false);
        }}
        title={addingNew ? 'Tambah Alamat Baru' : 'Pilih Alamat Pengiriman'}
      >
        {addingNew ? (
          <AddressForm onSave={handleSaveNewAddress} onCancel={() => setAddingNew(false)} saving={savingAddress} />
        ) : (
          <div className="space-y-2">
            {addresses.map((address) => (
              <label
                key={address.id}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${
                  selectedAddress?.id === address.id ? 'border-neutral-900' : 'border-neutral-200'
                }`}
              >
                <input
                  type="radio"
                  className="mt-1"
                  checked={selectedAddress?.id === address.id}
                  onChange={() => {
                    setSelectedAddressId(address.id);
                    setSheetOpen(false);
                  }}
                />
                <div>
                  <p className="font-semibold text-neutral-900">{address.label} — {address.recipientName}</p>
                  <p className="text-neutral-500">
                    {address.detail}, {address.district}, {address.city}, {address.province} {address.postalCode}
                  </p>
                </div>
              </label>
            ))}
            <Button variant="secondary" className="w-full" onClick={() => setAddingNew(true)}>
              <Plus size={14} /> Tambah Alamat Baru
            </Button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
