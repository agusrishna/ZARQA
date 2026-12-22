'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { MapPin, ChevronRight, Plus } from 'lucide-react';
import { useCheckoutProducts } from '@/lib/data/checkout-products';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useCart } from '@/lib/data/cart';
import { useAddresses, type Address } from '@/lib/data/useAddresses';
import { calculateShipping, checkoutPayment, type CourierOption, type CheckoutItemInput } from '@/lib/functions/callable';
import { CourierSelector } from '@/components/customer/CourierSelector';
import { PriceBreakdown } from '@/components/customer/PriceBreakdown';
import { AddressForm } from '@/components/customer/AddressForm';
import { VoucherPicker } from '@/components/customer/VoucherPicker';
import { calcShippingDiscount, calcVoucherDiscount, isShippingVoucher, useActiveVouchers } from '@/lib/data/vouchers';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { availableStock } from '@/lib/types/product';
import { formatRupiah } from '@/lib/format';
import { basePrice, liveFlash } from '@/lib/product/flashSale';
import { preorderDays } from '@/lib/product/preorder';
import { useActiveBundles } from '@/lib/data/bundles';
import { FLASH_NOT_IN_BUNDLES, bundleLinesOf, bundleSavings } from '@/lib/product/bundles';
import { voucherBase as voucherBaseOf } from '@/lib/vouchers/scope';
import { useLoyaltySettings, usePointBalance } from '@/lib/data/loyalty';
import { redeemLimit } from '@/lib/loyalty/points';
import { PaymentMethodPicker } from '@/components/customer/PaymentMethodPicker';
import { COD_CHANNEL, lastPaymentChannel, rememberPaymentChannel } from '@/lib/payment/channels';
import { codBlocked, codFee } from '@/lib/payment/cod';
import { useCodSettings } from '@/lib/data/cod';
import { cheapestCourier } from '@/lib/shipping/cheapest';
import { cleanPoint } from '@/lib/shipping/point';

const MAX_CHECKOUT_LINES = 100;

type CheckoutSelection = CheckoutItemInput & { name?: string; size?: string; color?: string; price?: number };

function validProductId(id: string) {
  return !!id.trim() && !id.includes('/') && id !== '.' && id !== '..';
}

type ShippingQuote =
  | { key: string; status: 'idle' | 'error'; message?: string }
  | { key: string; status: 'loading' }
  | { key: string; status: 'ready'; options: CourierOption[]; needsPoint?: boolean; selected: CourierOption | null };

function isShippingQuoteChanged(error: unknown) {
  if (!error || typeof error !== 'object' || !('details' in error)) return false;
  const details = error.details;
  return !!details && typeof details === 'object' && 'reason' in details &&
    details.reason === 'SHIPPING_QUOTE_CHANGED';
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

  const validBuyInput = validProductId(productId) && !!sku.trim() && Number.isSafeInteger(qty) && qty > 0;
  const selection: CheckoutSelection[] = mode === 'cart' ? cart.selectedItems :
    validBuyInput ? [{ productId, sku, quantity: qty }] : [];
  const tooManyItems = selection.length > MAX_CHECKOUT_LINES;
  const catalog = useCheckoutProducts(tooManyItems ? [] : selection.map(item => item.productId).filter(validProductId));
  const [submitting, setSubmitting] = useState(false);
  // Flash prices are read at this time; the server confirms the total.
  const [nowMs] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState(false);
  const { vouchers } = useActiveVouchers();
  // The cart can hand over the voucher and points choice, like Shopee's cart bar.
  const [voucherCode, setVoucherCode] = useState<string | null>(() => params.get('voucher')?.trim().toUpperCase().slice(0, 40) || null);
  const [usePoints, setUsePoints] = useState(() => params.get('points') === '1');
  const [voucherSheetOpen, setVoucherSheetOpen] = useState(false);
  const [shippingVoucherCode, setShippingVoucherCode] = useState<string | null | undefined>(undefined);
  const [shippingVoucherOpen, setShippingVoucherOpen] = useState(false);
  // Like Shopee, start from the method this buyer used last time on this device.
  const [pickedChannelId, setPaymentChannelId] = useState<string | null>(
    () => typeof window === 'undefined' ? null : lastPaymentChannel(window.localStorage));

  const flashClaims = new Map<string, number>();
  const unitsOf = (id: string) => selection.reduce((sum, item) => sum + (item.productId === id ? item.quantity : 0), 0);
  const lineItems = selection.map(item => {
    const product = catalog.products.get(item.productId);
    const variant = product?.variants?.find(option => option.sku === item.sku);
    const stock = variant ? availableStock(variant) : 0;
    const flash = product && variant ? liveFlash(product, nowMs, variant) : null;
    // A per-variant sale counts its quota per SKU, an older one per product.
    const claimKey = product?.flashSale?.variantPrices ? JSON.stringify([item.productId, item.sku]) : item.productId;
    const claimed = flashClaims.get(claimKey) ?? 0;
    const flashApplied = !!flash && Number.isSafeInteger(item.quantity) && item.quantity > 0
      && claimed + item.quantity <= flash.remaining;
    if (flashApplied) flashClaims.set(claimKey, claimed + item.quantity);
    const price = product ? (flashApplied ? flash!.price : basePrice(product, nowMs, variant)) : 0;
    const weight = variant?.weight_grams ?? product?.weight_grams ?? 0;
    let issue = '';
    if (!product?.isActive || !variant) issue = 'Produk atau varian tidak tersedia.';
    else if (!Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(weight) || weight <= 0) {
      issue = 'Harga atau berat produk belum tersedia.';
    } else if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) issue = 'Jumlah produk tidak valid.';
    else if (!Number.isFinite(stock) || stock <= 0) issue = 'Stok habis.';
    else if (stock < item.quantity) issue = 'Stok tersisa ' + stock + ' unit.';
    else if (unitsOf(item.productId) < (product.minPerOrder ?? 1)) issue = `Minimal beli ${product.minPerOrder} barang untuk produk ini.`;

    return {
      ...item,
      name: product?.name ?? item.name ?? 'Produk',
      size: variant?.size ?? item.size ?? '',
      color: variant?.color ?? item.color ?? '',
      price,
      flashApplied,
      preorderDays: preorderDays(product),
      weight,
      issue,
      priceChanged: item.price !== undefined && item.price !== price,
    };
  });
  const orderPreorderDays = Math.max(0, ...lineItems.map(item => item.preorderDays));
  const canOrder = !tooManyItems && lineItems.length > 0 && lineItems.every(item => !item.issue);
  const subtotal = lineItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const { bundles } = useActiveBundles();
  const bundleSaving = Math.min(bundleSavings(bundles, bundleLinesOf(lineItems)).total, subtotal);
  // Tell the buyer when flash sale units would have completed a bundle.
  const flashSkippedBundle = bundleSavings(bundles, lineItems).total > bundleSavings(bundles, bundleLinesOf(lineItems)).total;
  const voucherBase = subtotal - bundleSaving;
  const selectedAddress = useMemo(() => {
    if (selectedAddressId) return addresses.find((a) => a.id === selectedAddressId) ?? defaultAddress;
    return defaultAddress;
  }, [addresses, selectedAddressId, defaultAddress]);

  const checkoutItems: CheckoutItemInput[] = lineItems.map(({ productId, sku, quantity }) => ({ productId, sku, quantity }));
  const shippingKey = JSON.stringify([
    user?.uid ?? null, mode, selectedAddress?.id ?? null, selectedAddress?.district_id ?? null,
    selectedAddress?.latitude ?? null, selectedAddress?.longitude ?? null,
    lineItems.map(item => JSON.stringify([
      item.productId, item.sku, item.quantity, item.price, item.weight, item.name, item.issue,
    ])).sort(),
  ]);
  const [shipping, setShipping] = useState<ShippingQuote>({ key: shippingKey, status: 'idle' });
  const quote: ShippingQuote = shipping.key === shippingKey ? shipping : {
    key: shippingKey,
    status: 'idle',
    message: shipping.status !== 'idle' || shipping.message ? 'Alamat atau detail pesanan berubah. Cek ulang ongkir.' : undefined,
  };
  if (quote !== shipping) setShipping(quote);

  const selectedCourier = quote.status === 'ready' ? quote.selected : null;
  const availableVoucher = vouchers.find(voucher => voucher.code === voucherCode && !isShippingVoucher(voucher));
  // What a voucher counts: the whole cart, or only the products and variants it names.
  const baseOf = (voucher: (typeof vouchers)[number]) => voucherBaseOf(voucher, lineItems, bundleSaving);
  const usable = (voucher: (typeof vouchers)[number]) => baseOf(voucher) > 0 && baseOf(voucher) >= voucher.minSpend;
  const selectedVoucher = availableVoucher && usable(availableVoucher) ? availableVoucher : null;
  // Same order as the server: bundle savings first, then the voucher up to what is left.
  const discount = selectedVoucher ? calcVoucherDiscount(selectedVoucher, baseOf(selectedVoucher)) : 0;
  // One shipping voucher may join the goods voucher; the one that saves most is applied until the buyer picks.
  const shippingFee = selectedCourier?.price ?? null;
  const shippingVouchers = vouchers.filter(isShippingVoucher);
  const shippingSaving = (voucher: (typeof vouchers)[number]) => usable(voucher) ? calcShippingDiscount(voucher, baseOf(voucher), shippingFee ?? 0) : 0;
  const bestShipping = shippingVouchers.filter(voucher => shippingSaving(voucher) > 0).sort((a, b) => shippingSaving(b) - shippingSaving(a))[0];
  const shippingVoucher = shippingVoucherCode === undefined ? bestShipping ?? null
    : shippingVouchers.find(voucher => voucher.code === shippingVoucherCode && usable(voucher)) ?? null;
  const shippingDiscount = shippingVoucher ? shippingSaving(shippingVoucher) : 0;
  const loyalty = useLoyaltySettings();
  const pointBalance = usePointBalance(user?.uid);
  // Points come last, from what is left of the goods after bundles and the voucher.
  const usablePoints = loyalty && pointBalance ? redeemLimit(pointBalance, voucherBase - discount, loyalty) : 0;
  const redeemPoints = usePoints ? usablePoints : 0;
  const pointsDiscount = loyalty ? redeemPoints * loyalty.pointValue : 0;
  const codSettings = useCodSettings();
  const totalBeforeFee = subtotal + (shippingFee ?? 0) - shippingDiscount - discount - bundleSaving - pointsDiscount;
  const codHandling = codSettings ? codFee(totalBeforeFee, codSettings) : 0;
  const codReason = codSettings?.enabled ? codBlocked(codSettings, {
    total: totalBeforeFee + codHandling, preorder: orderPreorderDays > 0,
    courierCod: selectedCourier ? selectedCourier.available_for_cash_on_delivery === true : null,
  }) : 'off';
  // Changing the courier or the items can take COD away again.
  const paymentChannelId = pickedChannelId === COD_CHANNEL.id && codReason ? null : pickedChannelId;
  const payingCod = paymentChannelId === COD_CHANNEL.id;
  const orderTotal = totalBeforeFee + (payingCod ? codHandling : 0);

  async function handleCheckShipping() {
    if (!selectedAddress?.district_id || !user || !canOrder || submitting || quote.status === 'loading') return;
    setError(null);
    const pending: ShippingQuote = { key: shippingKey, status: 'loading' };
    setShipping(pending);
    try {
      const { couriers: options, needsPoint } = await calculateShipping(checkoutItems, selectedAddress.district_id, cleanPoint(selectedAddress));
      const result: ShippingQuote = options.length > 0
        ? { key: shippingKey, status: 'ready', options, needsPoint, selected: cheapestCourier(options) }
        : { key: shippingKey, status: 'error', message: 'Belum ada ekspedisi untuk alamat ini.' };
      setShipping(current => current === pending ? result : current);
    } catch (err) {
      setShipping(current => current !== pending ? current : {
        key: shippingKey,
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengecek ongkir.',
      });
    }
  }

  // Rates load on their own once an address and valid items are known.
  const autoQuote = quote.status === 'idle' && canOrder && !!user && !!selectedAddress?.district_id && !submitting;
  useEffect(() => {
    if (autoQuote) void handleCheckShipping();
    // handleCheckShipping reads the same render's values; shippingKey names them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoQuote, shippingKey]);

  async function handleSaveNewAddress(address: Address) {
    setSavingAddress(true);
    setAddressError(false);
    try {
      await upsert(address);
      setSelectedAddressId(address.id);
      setAddingNew(false);
      setSheetOpen(false);
    } catch {
      setAddressError(true);
    } finally {
      setSavingAddress(false);
    }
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
    if (submitting || !canOrder) return;
    if (!selectedCourier) {
      setError('Pilih ekspedisi terlebih dahulu.');
      return;
    }
    if (!paymentChannelId) {
      setError('Pilih metode pembayaran terlebih dahulu.');
      return;
    }

    if ([selectedVoucher, shippingVoucher].some(voucher => voucher && voucher.expiresAt <= Date.now())) {
      if (selectedVoucher && selectedVoucher.expiresAt <= Date.now()) setVoucherCode(null);
      else setShippingVoucherCode(null);
      setError('Voucher sudah kedaluwarsa. Cek total sebelum membayar.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const purchased = checkoutItems;
      const { orderId, snap_token } = await checkoutPayment(
        purchased,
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
            ...cleanPoint(selectedAddress),
          },
        },
        selectedCourier,
        orderTotal,
        selectedVoucher?.code,
        redeemPoints || undefined,
        paymentChannelId,
        shippingDiscount > 0 ? shippingVoucher?.code : undefined
      );
      rememberPaymentChannel(window.localStorage, paymentChannelId);
      if (mode === 'cart') {
        // The order already exists. A cart write failure should still leave payment available.
        await cart.removePurchased(purchased).catch(() => {});
      }
      if (payingCod) {
        // Nothing to pay now: the order is placed and its page says what to prepare.
        router.replace(`/orders/${encodeURIComponent(orderId)}`);
        return;
      }
      // Like Shopee: straight to the waiting-for-payment page. Only cards open Midtrans.
      const payPage = `/orders/${encodeURIComponent(orderId)}/pay`;
      if (snap_token && !snap_token.startsWith('MOCK-') && window.snap) {
        const toPayPage = () => router.replace(payPage);
        window.snap.pay(snap_token, { onSuccess: toPayPage, onPending: toPayPage, onError: toPayPage, onClose: toPayPage });
      } else {
        router.replace(payPage);
      }
    } catch (err) {
      if (isShippingQuoteChanged(err)) {
        setShipping(current => current === quote ? {
          key: shippingKey, status: 'idle', message: 'Tarif atau layanan ekspedisi berubah. Cek ulang ongkir.',
        } : current);
      } else {
        setError(err instanceof Error ? err.message : 'Checkout gagal.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === 'cart' && cart.loadError) {
    return <p role="alert" className="p-6 text-center">Keranjang belum bisa dimuat. <button className="underline" onClick={cart.retryLoad}>Coba lagi</button></p>;
  }
  if (mode === 'cart' && cart.loading) return <p role="status" className="p-6 text-center">Memuat keranjang…</p>;

  if (tooManyItems) {
    return <p role="alert" className="p-6 text-center">Pilih maksimal 100 baris produk per pesanan. <Link href="/cart" className="underline">Ubah keranjang</Link></p>;
  }

  if (catalog.loading) return <p role="status" className="p-6 text-center">Memuat harga dan stok terbaru…</p>;

  if (catalog.failed) {
    return <p role="alert" className="p-6 text-center">Harga dan stok belum bisa dimuat. <button className="underline" onClick={catalog.retry}>Coba lagi</button></p>;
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
          <div key={JSON.stringify([item.productId, item.sku])} className="flex gap-3 text-sm">
            <div className="flex-1">
              <p className="font-medium text-neutral-900">{item.name}</p>
              <p className="text-neutral-500">{item.color}, {item.size} · x{item.quantity}</p>
              {item.price > 0 && <p className="font-semibold">{formatRupiah(item.price)}</p>}
              {item.preorderDays > 0 && <p className="text-xs text-accent">Pre-Order · dikirim dalam {item.preorderDays} hari</p>}
              {item.issue && <p className="text-sm text-red-700">{item.issue}</p>}
              {!item.issue && item.priceChanged && <p className="text-xs text-neutral-600">Harga di keranjang telah diperbarui untuk pesanan ini.</p>}
            </div>
          </div>
        ))}
      </div>

      {orderPreorderDays > 0 && (
        <p className="rounded-md bg-accent-soft p-3 text-sm text-neutral-800">
          Pesanan ini berisi produk Pre-Order. Semua barang dikirim bersama, paling lambat {orderPreorderDays} hari setelah pembayaran diterima.
        </p>
      )}

      {!canOrder && (
        <p role="alert" className="text-sm text-red-700">
          Sesuaikan produk atau jumlah sebelum melanjutkan.{' '}
          <Link href={mode === 'cart' ? '/cart' : '/product/' + encodeURIComponent(productId)} className="underline">
            {mode === 'cart' ? 'Ubah keranjang' : 'Kembali ke produk'}
          </Link>
        </p>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-neutral-900">Ekspedisi</h2>
        <CourierSelector
          couriers={quote.status === 'ready' ? quote.options : []}
          loading={quote.status === 'loading'}
          selected={selectedCourier}
          onSelect={selected => setShipping(current => current.key === shippingKey && current.status === 'ready'
            ? { ...current, selected } : current)}
          onCheck={handleCheckShipping}
          canCheck={canOrder && !!user && !!selectedAddress?.district_id && !submitting}
          disabled={submitting}
          showCod={codSettings?.enabled}
        />
        {quote.status === 'ready' && quote.needsPoint && (
          <p className="text-xs text-neutral-600">Mau pengiriman instan? <Link href="/profile/addresses" className="text-accent underline">Tambahkan titik lokasi</Link> di alamat ini.</p>
        )}
        {(quote.status === 'idle' || quote.status === 'error') && quote.message && (
          <p role={quote.status === 'error' ? 'alert' : 'status'} className="text-sm text-neutral-600">{quote.message}</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-neutral-900">Voucher</h2>
        <VoucherPicker
          baseOf={baseOf}
          selected={selectedVoucher}
          vouchers={vouchers.filter(voucher => !isShippingVoucher(voucher))}
          onSelect={voucher => setVoucherCode(voucher?.code ?? null)}
          open={voucherSheetOpen}
          onOpenChange={setVoucherSheetOpen}
        />
        {shippingVouchers.length > 0 && (
          <VoucherPicker shipping
            baseOf={baseOf}
            shippingFee={shippingFee}
            selected={shippingVoucher}
            vouchers={shippingVouchers}
            onSelect={voucher => setShippingVoucherCode(voucher?.code ?? null)}
            open={shippingVoucherOpen}
            onOpenChange={setShippingVoucherOpen}
          />
        )}
        {voucherCode && !selectedVoucher && (
          <p role="status" className="text-sm text-neutral-600">Voucher tidak berlaku untuk pesanan ini.</p>
        )}
      </section>

      {usablePoints > 0 && loyalty && (
        <label className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 p-3 text-sm">
          <span>
            <span className="font-semibold text-neutral-900">Pakai {usablePoints.toLocaleString('id-ID')} poin</span>
            <span className="block text-xs text-neutral-600">Hemat {formatRupiah(usablePoints * loyalty.pointValue)} · saldo {pointBalance?.toLocaleString('id-ID')} poin</span>
          </span>
          <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} disabled={submitting} />
        </label>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-neutral-900">Metode Pembayaran</h2>
        <PaymentMethodPicker selected={paymentChannelId} onSelect={setPaymentChannelId} disabled={submitting}
          cod={codSettings?.enabled ? {
            blocked: codReason,
            note: `Bayar tunai ke kurir saat paket diterima.${codHandling ? ` Biaya penanganan ${formatRupiah(codHandling)}.` : ''}`,
          } : undefined} />
      </section>

      <PriceBreakdown
        subtotal={subtotal}
        shippingFee={selectedCourier?.price ?? null}
        discount={discount}
        shippingDiscount={shippingDiscount}
        bundleDiscount={bundleSaving}
        pointsDiscount={pointsDiscount}
        codFee={payingCod ? codHandling : 0}
      />
      {flashSkippedBundle && <p role="status" className="text-xs text-neutral-600">{FLASH_NOT_IN_BUNDLES}</p>}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <button
        onClick={handlePay}
        disabled={submitting || !canOrder || !user || !selectedCourier || !paymentChannelId}
        className="w-full rounded-md bg-neutral-900 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? 'Memproses...' : 'Buat Pesanan'}
      </button>

      <BottomSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) {
            setAddressError(false);
            setAddingNew(false);
          }
        }}
        title={addingNew ? 'Tambah Alamat Baru' : 'Pilih Alamat Pengiriman'}
      >
        {addingNew ? (
          <>
            <AddressForm onSave={handleSaveNewAddress} onCancel={() => {
              setAddressError(false);
              setAddingNew(false);
            }} saving={savingAddress} />
            {addressError && <p role="alert" className="text-sm text-red-600">Alamat belum tersimpan. Coba lagi.</p>}
          </>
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
