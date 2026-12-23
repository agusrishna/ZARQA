'use client';

import { cleanColorImages } from '@/lib/product/colorImages';
import { colorsOf } from '@/lib/seller/productDraft';
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Timestamp, collection, deleteField, doc, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { BadgePercent, CalendarClock, CalendarPlus, ChevronRight, CircleAlert, ClipboardCheck, FolderTree, History, Layers, List, MessageSquareText, Ruler, ListTree, Recycle, ShoppingBag, Tag, Truck, Wallet, Zap } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import type { Product, ProductVariant } from '@/lib/types/product';
import { useRole } from '@/lib/auth/useRole';
import { formatRupiah } from '@/lib/format';
import { formatWib } from '@/lib/storefront/campaigns';
import { ATTRIBUTES, cleanAttributes } from '@/lib/product/attributes';
import { setProductActive } from '@/lib/data/sellerProducts';
import { reconcileVariants } from '@/lib/seller/reconcileVariants';
import { validateProductForSale } from '@/lib/seller/validateProduct';
import { DESCRIPTION_MAX, NAME_MAX, PARCEL_MAX_CM, draftFrom, listingGaps, parcelSize, splitPrices, stockOf, type ProductDraft } from '@/lib/seller/productDraft';
import { FieldRow, FormCard, FormScreen, NumberInput, OpenRow, Required, SwitchRow, inlineInput } from '@/components/seller/product/FormUi';
import { MediaCard } from '@/components/seller/product/MediaCard';
import { AttributesScreen, CategoryScreen, PreorderScreen, ScheduleScreen, ShippingScreen, SizeChartScreen, SubcategoryScreen } from '@/components/seller/product/DetailScreens';
import { VariationsScreen } from '@/components/seller/product/VariationsScreen';
import { ProductFlashSale } from '@/components/seller/promo/ProductFlashSale';
import { StockCount } from '@/components/seller/StockCount';
import { StockHistory } from '@/components/seller/StockHistory';

const isPast = (ms: number) => ms <= Date.now();

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

/** The open step lives in the address, so the phone's back button closes it. */
function useStep() {
  const step = useSearchParams().get('bagian');
  const open = useCallback((name: string) => { window.history.pushState({ productStep: true }, '', `?bagian=${name}`); }, []);
  const close = useCallback(() => {
    if (window.history.state?.productStep) window.history.back(); else window.history.replaceState(null, '', window.location.pathname);
  }, []);
  return { step, open, close };
}

export function ProductForm({ initial, onDirty }: { initial?: Product & { base_hpp?: number }; onDirty?: (dirty: boolean) => void }) {
  const router = useRouter();
  const { isOwner, hasRole } = useRole();
  const { step, open, close } = useStep();
  const [productId] = useState(() => initial?.id ?? doc(collection(db, 'products')).id);
  const [draft, setDraft] = useState<ProductDraft>(() => draftFrom(initial));
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const change = useCallback((patch: Partial<ProductDraft>) => { setDraft((current) => ({ ...current, ...patch })); setDirty(true); setError(null); }, []);
  const changeImages = useCallback((edit: (images: string[]) => string[]) => { setDraft((current) => ({ ...current, images: edit(current.images) })); setDirty(true); setError(null); }, []);

  useEffect(() => {
    onDirty?.(dirty);
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, onDirty]);

  const { price, variants } = splitPrices(draft.variants);
  const highest = Math.max(...draft.variants.map((variant) => variant.price));
  const filled = Object.keys(cleanAttributes(draft.attributes)).length;
  const gaps = listingGaps(draft);
  // What is already set behind the fold is named on the button, so nothing is hidden by surprise.
  const extras = [
    draft.used && 'Bekas', draft.preorderDays !== 0 && 'Pre-Order', draft.publishAt > 0 && 'Jadwal tayang',
    draft.compareAtPrice > 0 && 'Harga coret', (draft.minPerOrder > 1 || draft.maxPerOrder > 0 || draft.maxPerBuyer > 0) && 'Batas beli',
    isOwner && draft.baseHpp > 0 && 'HPP', filled > 0 && 'Atribut',
  ].filter(Boolean);

  async function save(isActive: boolean, publishAt = 0) {
    if (saving || uploading) return;
    const size = parcelSize(draft.size);
    const problem = (draft.images.length === 0 && 'Tambahkan paling sedikit satu foto produk.')
      || (draft.variants.length === 0 && 'Isi warna dan ukuran di bagian Variasi.')
      || validateProductForSale({
        name: draft.name, category: draft.category, price, compareAtPrice: draft.compareAtPrice || 0, weight: draft.weight,
        minPerOrder: draft.minPerOrder,
        ...(draft.maxPerOrder ? { maxPerOrder: draft.maxPerOrder } : {}), ...(draft.maxPerBuyer ? { maxPerBuyer: draft.maxPerBuyer } : {}),
        ...(draft.preorderDays !== 0 ? { preorderDays: draft.preorderDays } : {}),
        ...(isOwner ? { baseHpp: draft.baseHpp } : {}), variants,
      })
      || (size === 'invalid' && `Isi panjang, lebar, dan tinggi paket 1 sampai ${PARCEL_MAX_CM} cm, atau kosongkan ketiganya.`)
      || (publishAt > 0 && isPast(publishAt) && 'Waktu tayang sudah lewat. Pilih waktu yang akan datang.')
      || null;
    // The complaint may be about a folded field.
    if (problem) { setError(problem); setMore(true); return; }
    setSaving(true);
    setError(null);
    try {
      // An emptied optional field is removed from a stored product.
      const optional = <T,>(key: string, value: T | '' | 0 | null | undefined) => (value ? { [key]: value } : initial ? { [key]: deleteField() } : {});
      const attributes = cleanAttributes(draft.attributes);
      const payload = {
        name: draft.name.trim(), slug: slugify(draft.name), description: draft.description, category: draft.category.trim(),
        ...optional('subcategory', draft.subcategory.trim()),
        ...optional('condition', draft.used ? 'used' : null),
        price, weight_grams: draft.weight, images: draft.images, isActive, variants,
        ...optional('videoUrl', draft.videoUrl),
        ...optional('attributes', filled ? attributes : null),
        ...optional('sizeGuide', draft.sizeGuide.trim()),
        ...optional('sizeChartUrl', draft.sizeChartUrl),
        ...optional('colorImages', cleanColorImages(draft.colorImages, colorsOf(variants))),
        ...optional('compareAtPrice', draft.compareAtPrice),
        ...optional('minPerOrder', draft.minPerOrder > 1 ? draft.minPerOrder : null),
        ...optional('maxPerOrder', draft.maxPerOrder),
        ...optional('maxPerBuyer', draft.maxPerBuyer),
        ...optional('preorderDays', draft.preorderDays),
        ...optional('dimensions_cm', size),
        ...optional('publishAt', publishAt ? Timestamp.fromMillis(publishAt) : null),
        updatedAt: serverTimestamp(),
      };
      const productRef = doc(db, 'products', productId);
      const costRef = doc(db, 'products', productId, 'costs', 'current');
      const cost = { base_hpp: draft.baseHpp, updatedAt: serverTimestamp() };
      if (initial) {
        await runTransaction(db, async (transaction) => {
          const latest = await transaction.get(productRef);
          if (!latest.exists()) throw new Error('Produk sudah dihapus. Muat ulang daftar produk.');
          const current = latest.data().variants;
          if (!Array.isArray(current)) throw new Error('Data varian produk tidak valid.');
          // The rules refuse a price at or below any flash sale price on the product.
          const flash = latest.data().flashSale?.variantPrices ? undefined : latest.data().flashSale?.price;
          if (typeof flash === 'number' && price <= flash) throw new Error(`Harga harus di atas harga flash sale ${formatRupiah(flash)}. Ubah atau hapus flash sale dulu.`);
          transaction.update(productRef, { ...payload, variants: reconcileVariants(initial.variants, variants, current as ProductVariant[]) });
          if (isOwner && draft.baseHpp !== (initial.base_hpp ?? 0)) transaction.set(costRef, cost);
        });
      } else {
        const batch = writeBatch(db);
        batch.set(productRef, { ...payload, id: productId, soldCount: 0, createdAt: serverTimestamp(), variants: reconcileVariants([], variants, []) });
        if (isOwner) batch.set(costRef, cost);
        await batch.commit();
      }
      setDirty(false);
      router.push('/seller/products');
    } catch (err) {
      setError(err instanceof Error && !('code' in err) ? err.message : 'Produk belum tersimpan. Periksa koneksi lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  async function archive() {
    if (!initial || saving) return;
    if (!window.confirm(dirty ? 'Arsipkan produk? Perubahan yang belum diperbarui tidak ikut tersimpan.' : 'Arsipkan produk? Pembeli tidak bisa melihatnya sampai ditampilkan lagi.')) return;
    setSaving(true);
    try {
      await setProductActive(initial.id, false);
      setDirty(false);
      router.push('/seller/products');
    } catch {
      setError('Produk belum diarsipkan. Coba lagi.');
      setSaving(false);
    }
  }

  const icon = { size: 21, strokeWidth: 1.6 };
  const screen = { draft, change, onClose: close };
  const active = initial?.isActive ?? false;
  const scheduled = !active && draft.publishAt > 0;
  const second = !initial ? { label: 'Simpan & Arsipkan', run: () => save(false) } : active ? { label: 'Arsipkan', run: archive } : { label: scheduled ? 'Simpan tanpa jadwal' : 'Perbarui saja', run: () => save(false) };
  const first = scheduled ? 'Jadwalkan' : active ? 'Perbarui' : 'Tampilkan di toko';
  const submit = () => (scheduled ? save(false, draft.publishAt) : save(true));

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}
      // Enter finishes a field; only the button publishes the product.
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented && e.target instanceof HTMLInputElement) { e.preventDefault(); e.target.blur(); } }}
      className="-m-3 grid grid-cols-1 gap-2.5 px-2.5 pb-32 lg:mx-auto lg:my-0 lg:max-w-3xl">
      <button type="button" onClick={() => open('lengkapi')} className="-mx-2.5 flex min-h-12 items-center gap-2 border-b border-neutral-200 bg-white px-4 text-left text-[15px] text-neutral-900">
        <CircleAlert size={21} className={gaps.length ? 'text-amber-600' : 'text-accent'} aria-hidden="true" /><span className="flex-1">Perlu dilengkapi <span className="text-neutral-500">{gaps.length}</span></span><ChevronRight size={18} className="text-neutral-500" aria-hidden="true" />
      </button>

      <MediaCard productId={productId} images={draft.images} videoUrl={draft.videoUrl} onImages={changeImages} onVideo={(videoUrl) => change({ videoUrl })} onBusy={setUploading} />

      <label className="grid gap-1 rounded-xl bg-white p-3 text-[15px] text-neutral-900">
        <span className="flex justify-between"><span>Nama Produk<Required /></span><span className="text-sm text-neutral-500">{draft.name.length}/{NAME_MAX}</span></span>
        <input value={draft.name} maxLength={NAME_MAX} onChange={(e) => change({ name: e.target.value })} placeholder="Nama model, jenis, dan bahan" className="min-h-10 w-full bg-transparent text-base focus:outline-none" />
      </label>
      <label className="grid gap-1 rounded-xl bg-white p-3 text-[15px] text-neutral-900">
        <span className="flex justify-between"><span>Deskripsi Produk</span><span className="text-sm text-neutral-500">{draft.description.length}/{DESCRIPTION_MAX}</span></span>
        <textarea value={draft.description} rows={8} maxLength={Math.max(DESCRIPTION_MAX, initial?.description?.length ?? 0)} onChange={(e) => change({ description: e.target.value })} placeholder="Bahan, model, isi paket, dan cara perawatan" className="w-full resize-y bg-transparent text-base focus:outline-none" />
      </label>

      <FormCard><OpenRow icon={<List {...icon} />} title="Kategori" required value={draft.category || 'Pilih'} muted={!draft.category} onClick={() => open('kategori')} /></FormCard>

      <FormCard label="Penjualan">
        <OpenRow icon={<FolderTree {...icon} />} title="Variasi" required value={draft.variants.length ? draft.variants.map((v) => `${v.color}, ${v.size}`).join(', ') : 'Isi warna dan ukuran'} muted={!draft.variants.length} onClick={() => open('variasi')} />
        <OpenRow icon={<Tag {...icon} />} title="Harga" required value={Number.isFinite(price) ? (highest > price ? `${formatRupiah(price)} - ${formatRupiah(highest)}` : formatRupiah(price)) : 'Belum diisi'} muted={!Number.isFinite(price)} onClick={() => open('variasi')} />
        <OpenRow icon={<Layers {...icon} />} title="Stok" required value={variants.every((v) => Number.isFinite(v.stock)) ? stockOf({ variants }).toLocaleString('id-ID') : 'Belum lengkap'} onClick={() => open('variasi')} />
        <OpenRow icon={<Ruler {...icon} />} title="Tabel Ukuran" value={draft.sizeChartUrl || draft.sizeGuide.trim() ? 'Terisi' : 'Belum diisi'} muted onClick={() => open('ukuran')} />
      </FormCard>

      <FormCard label="Pengiriman">
        <OpenRow icon={<Truck {...icon} />} title="Ongkos Kirim" required value={Number.isFinite(draft.weight) ? `${draft.weight.toLocaleString('id-ID')} g${parcelSize(draft.size) && parcelSize(draft.size) !== 'invalid' ? `, ${draft.size.length}×${draft.size.width}×${draft.size.height} cm` : ''}` : 'Isi berat'} muted={!Number.isFinite(draft.weight)} onClick={() => open('ongkir')} />
      </FormCard>

      <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-14 items-center gap-3 rounded-xl bg-white px-3 text-left">
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium text-neutral-900">Pengaturan tambahan</span>
          <span className="block truncate text-xs text-neutral-600">{extras.length ? `Terisi: ${extras.join(', ')}` : 'Boleh dilewati: pre-order, barang bekas, HPP, batas beli, dan lainnya'}</span></span>
        <ChevronRight size={18} aria-hidden="true" className={more ? 'shrink-0 rotate-90 text-neutral-500' : 'shrink-0 text-neutral-500'} />
      </button>

      {more && (
        <>
          <FormCard><OpenRow icon={<ListTree {...icon} />} title="Sub-kategori" value={draft.subcategory || 'Tidak ada'} muted={!draft.subcategory} onClick={() => open('subkategori')} />
            <OpenRow icon={<MessageSquareText {...icon} />} title="Atribut" value={`Terisi ${filled}/${ATTRIBUTES.length}`} muted onClick={() => open('atribut')} /></FormCard>
          <FormCard><SwitchRow icon={<Recycle {...icon} />} title="Barang bekas" detail="Matikan untuk barang baru. Pembeli melihat label Bekas." checked={draft.used} onChange={(used) => change({ used })} /></FormCard>
          <FormCard label="Harga dan batas beli">
            <FieldRow icon={<BadgePercent {...icon} />} title="Harga coret"><NumberInput money value={draft.compareAtPrice || NaN} onChange={(value) => change({ compareAtPrice: value || 0 })} placeholder="Tidak ada" className={inlineInput} /></FieldRow>
            <FieldRow icon={<ShoppingBag {...icon} />} title="Minimal pembelian" detail="Per pesanan, semua variasi"><NumberInput value={draft.minPerOrder} onChange={(minPerOrder) => change({ minPerOrder })} placeholder="1" className={inlineInput} /></FieldRow>
            <FieldRow icon={<ShoppingBag {...icon} />} title="Maksimal per pesanan"><NumberInput value={draft.maxPerOrder || NaN} onChange={(value) => change({ maxPerOrder: value || 0 })} placeholder="Tanpa batas" className={inlineInput} /></FieldRow>
            <FieldRow icon={<ShoppingBag {...icon} />} title="Maksimal per pembeli"><NumberInput value={draft.maxPerBuyer || NaN} onChange={(value) => change({ maxPerBuyer: value || 0 })} placeholder="Tanpa batas" className={inlineInput} /></FieldRow>
            {isOwner && <FieldRow icon={<Wallet {...icon} />} title="HPP" detail="Modal per barang, hanya terlihat owner"><NumberInput money value={draft.baseHpp || NaN} onChange={(value) => change({ baseHpp: value || 0 })} placeholder="Belum diisi" className={inlineInput} /></FieldRow>}
          </FormCard>
          <FormCard label="Waktu">
            <OpenRow icon={<CalendarClock {...icon} />} title="Pre-Order" value={draft.preorderDays === 0 ? 'Tidak' : Number.isFinite(draft.preorderDays) ? `${draft.preorderDays} hari` : 'Isi jumlah hari'} onClick={() => open('preorder')} />
            {!active && <OpenRow icon={<CalendarPlus {...icon} />} title="Jadwal Tayang" value={draft.publishAt ? formatWib(draft.publishAt / 1000) : 'Langsung'} muted={!draft.publishAt} onClick={() => open('jadwal')} />}
          </FormCard>
          {initial && (
            <FormCard label="Promosi dan gudang">
              {isOwner && <OpenRow icon={<Zap {...icon} />} title="Flash Sale" value={initial.flashSale ? 'Diatur' : 'Tidak ada'} muted onClick={() => open('flash')} />}
              {hasRole('warehouse_manager') && <OpenRow icon={<ClipboardCheck {...icon} />} title="Stock Opname" onClick={() => open('opname')} />}
              <OpenRow icon={<History {...icon} />} title="Riwayat Stok" onClick={() => open('riwayat')} />
            </FormCard>
          )}
        </>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgb(0_0_0/0.06)]">
        <div className="mx-auto max-w-3xl">
          {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={saving || uploading} onClick={() => void second.run()} className="min-h-12 rounded-lg border border-accent text-base text-accent disabled:opacity-40">{second.label}</button>
            <button type="submit" disabled={saving || uploading} className="min-h-12 rounded-lg bg-accent text-base font-medium text-white disabled:opacity-40">{saving ? 'Menyimpan…' : uploading ? 'Mengunggah…' : first}</button>
          </div>
        </div>
      </div>

      {step === 'kategori' && <CategoryScreen {...screen} />}
      {step === 'subkategori' && <SubcategoryScreen {...screen} />}
      {step === 'atribut' && <AttributesScreen {...screen} />}
      {step === 'variasi' && <VariationsScreen {...screen} productId={productId} />}
      {step === 'ukuran' && <SizeChartScreen {...screen} productId={productId} />}
      {step === 'ongkir' && <ShippingScreen {...screen} />}
      {step === 'preorder' && <PreorderScreen {...screen} />}
      {step === 'jadwal' && !active && <ScheduleScreen {...screen} />}
      {step === 'lengkapi' && (
        <FormScreen title="Perlu Dilengkapi" onClose={close}>
          {gaps.length ? <ul className="divide-y divide-neutral-100 bg-white">{gaps.map((gap) => <li key={gap} className="px-4 py-4 text-[15px] text-neutral-900">{gap}</li>)}</ul>
            : <p className="bg-white p-4 text-[15px] text-neutral-900">Produk ini sudah lengkap.</p>}
          <p className="p-4 text-xs text-neutral-600">Produk tetap bisa disimpan. Bagian ini membantu pembeli lebih yakin.</p>
        </FormScreen>
      )}
    </form>
  );
}

/** Steps that save on their own, kept outside the product form because they have forms of their own. */
export function ProductTools({ product, onChanged }: { product: Product & { base_hpp?: number }; onChanged: () => void }) {
  const { isOwner, hasRole } = useRole();
  const { step, close } = useStep();
  const pad = (children: React.ReactNode) => <div className="p-3">{children}</div>;
  if (step === 'flash' && isOwner) return <FormScreen title="Flash Sale" onClose={close} done={null}>{pad(<ProductFlashSale product={product} onChanged={onChanged} />)}</FormScreen>;
  if (step === 'opname' && hasRole('warehouse_manager')) return <FormScreen title="Stock Opname" onClose={close} done={null}>{pad(<StockCount productId={product.id} onCounted={onChanged} />)}</FormScreen>;
  if (step === 'riwayat') return <FormScreen title="Riwayat Stok" onClose={close} done={null}>{pad(<StockHistory productId={product.id} />)}</FormScreen>;
  return null;
}
