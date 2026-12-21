'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, deleteField, doc, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product, ProductVariant } from '@/lib/types/product';
import { useRole } from '@/lib/auth/useRole';
import { SIZE_GUIDE_MAX_LENGTH } from '@/lib/product/sizeGuide';
import { reconcileVariants } from '@/lib/seller/reconcileVariants';
import { validateProductForSale } from '@/lib/seller/validateProduct';

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export function ProductForm({ initial }: { initial?: Product & { base_hpp?: number } }) {
  const router = useRouter();
  const { isOwner } = useRole();

  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [sizeGuide, setSizeGuide] = useState(initial?.sizeGuide ?? '');
  const [price, setPrice] = useState(initial?.price ?? 0);
  const [compareAtPrice, setCompareAtPrice] = useState(initial?.compareAtPrice ?? 0);
  const [maxPerOrder, setMaxPerOrder] = useState(initial?.maxPerOrder ?? 0);
  const [maxPerBuyer, setMaxPerBuyer] = useState(initial?.maxPerBuyer ?? 0);
  const [baseHpp, setBaseHpp] = useState(initial?.base_hpp ?? 0);
  const [weight, setWeight] = useState(initial?.weight_grams ?? 0);
  const [imageUrl, setImageUrl] = useState(initial?.images?.[0] ?? '');
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [variants, setVariants] = useState<ProductVariant[]>(
    initial?.variants ?? [{ sku: '', size: '', color: '', stock: 0, reserved: 0 }]
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateVariant(index: number, patch: Partial<ProductVariant>) {
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateProductForSale({
      name, category, price, compareAtPrice, weight,
      ...(maxPerOrder ? { maxPerOrder } : {}),
      ...(maxPerBuyer ? { maxPerBuyer } : {}),
      ...(isOwner ? { baseHpp } : {}), variants,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const guide = sizeGuide.trim();
      const payload = {
        name,
        slug: slugify(name),
        description,
        // An emptied guide is removed so the store page explains how to measure.
        ...(guide ? { sizeGuide: guide } : initial ? { sizeGuide: deleteField() } : {}),
        category,
        price: Number(price),
        ...(compareAtPrice ? { compareAtPrice: Number(compareAtPrice) } : {}),
        // An emptied cap is removed so the product has no limit.
        ...(maxPerOrder ? { maxPerOrder: Number(maxPerOrder) } : initial?.maxPerOrder ? { maxPerOrder: deleteField() } : {}),
        ...(maxPerBuyer ? { maxPerBuyer: Number(maxPerBuyer) } : initial?.maxPerBuyer ? { maxPerBuyer: deleteField() } : {}),
        weight_grams: Number(weight),
        variants: variants.map((v) => {
          const { price: variantPrice, ...rest } = v;
          return { ...rest, stock: Number(v.stock), reserved: Number(v.reserved),
            ...(variantPrice !== undefined ? { price: Number(variantPrice) } : {}) };
        }),
        images: imageUrl ? [imageUrl] : [],
        isActive,
        soldCount: initial?.soldCount ?? 0,
        updatedAt: serverTimestamp(),
        ...(initial ? {} : { createdAt: serverTimestamp() }),
      };

      let productId = initial?.id;
      if (initial) {
        const productRef = doc(db, 'products', initial.id);
        await runTransaction(db, async (transaction) => {
          const latest = await transaction.get(productRef);
          if (!latest.exists()) throw new Error('Produk sudah dihapus. Muat ulang daftar produk.');
          const currentVariants = latest.data().variants;
          if (!Array.isArray(currentVariants)) throw new Error('Data varian produk tidak valid.');
          transaction.update(productRef, {
            ...payload,
            variants: reconcileVariants(initial.variants, payload.variants, currentVariants as ProductVariant[]),
          });
          if (isOwner) {
            transaction.set(doc(db, 'products', initial.id, 'costs', 'current'), {
              base_hpp: Number(baseHpp), updatedAt: serverTimestamp(),
            });
          }
        });
      } else {
        const ref = doc(collection(db, 'products'));
        productId = ref.id;
        const batch = writeBatch(db);
        batch.set(ref, { ...payload, id: ref.id, variants: reconcileVariants([], payload.variants, []) });
        if (isOwner) {
          batch.set(doc(db, 'products', productId, 'costs', 'current'), {
            base_hpp: Number(baseHpp), updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      router.push('/seller/products');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan produk.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-xl space-y-3">
      <input required placeholder="Nama Produk" className="w-full rounded-md border border-neutral-300 p-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
      <input required placeholder="Kategori" className="w-full rounded-md border border-neutral-300 p-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value)} />
      <textarea placeholder="Deskripsi" className="w-full rounded-md border border-neutral-300 p-2 text-sm" value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="block space-y-1 text-sm">
        <span className="font-semibold text-neutral-900">Panduan ukuran</span>
        <textarea
          aria-describedby="size-guide-help"
          rows={5}
          maxLength={SIZE_GUIDE_MAX_LENGTH}
          placeholder={'Contoh:\nS: lebar dada 48 cm, panjang 68 cm\nM: lebar dada 50 cm, panjang 70 cm'}
          className="w-full rounded-md border border-neutral-300 p-2 text-sm"
          value={sizeGuide}
          onChange={(e) => setSizeGuide(e.target.value)}
        />
        <span id="size-guide-help" className="block text-xs text-neutral-500">
          Tampil di halaman produk. Kosongkan agar pembeli melihat cara mengukur. {sizeGuide.length}/{SIZE_GUIDE_MAX_LENGTH}
        </span>
      </label>
      <input placeholder="URL Gambar" className="w-full rounded-md border border-neutral-300 p-2 text-sm" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <input required type="number" min="1" step="1" placeholder="Harga Jual" className="rounded-md border border-neutral-300 p-2 text-sm" value={price} onChange={(e) => setPrice(Number(e.target.value))} />
        <input required type="number" min="1" step="1" placeholder="Berat (gram)" className="rounded-md border border-neutral-300 p-2 text-sm" value={weight} onChange={(e) => setWeight(Number(e.target.value))} />
      </div>
      <label className="block text-xs text-neutral-600">
        Batas beli per pesanan (opsional)
        <input type="number" min="0" max="99" step="1" placeholder="Tanpa batas" className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm text-neutral-900" value={maxPerOrder || ''} onChange={(e) => setMaxPerOrder(Number(e.target.value))} />
        <span className="mt-1 block">Jumlah maksimal produk ini (semua varian) dalam satu pesanan. Cocok untuk flash sale atau stok terbatas.</span>
      </label>
      <label className="block text-xs text-neutral-600">
        Batas beli per pembeli (opsional)
        <input type="number" min="0" max="99" step="1" placeholder="Tanpa batas" className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm text-neutral-900" value={maxPerBuyer || ''} onChange={(e) => setMaxPerBuyer(Number(e.target.value))} />
        <span className="mt-1 block">Jumlah maksimal yang boleh dimiliki satu akun dari semua pesanannya, kecuali pesanan yang dibatalkan. Kosongkan bila tidak perlu.</span>
      </label>
      <input type="number" min="0" step="1" placeholder="Harga Coret (opsional)" className="w-full rounded-md border border-neutral-300 p-2 text-sm" value={compareAtPrice || ''} onChange={(e) => setCompareAtPrice(Number(e.target.value))} />

      {isOwner && (
        <input
          type="number"
          min="0"
          step="1"
          placeholder="HPP (Harga Pokok Penjualan) — hanya Owner"
          className="w-full rounded-md border border-amber-300 bg-amber-50 p-2 text-sm"
          value={baseHpp}
          onChange={(e) => setBaseHpp(Number(e.target.value))}
        />
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
        Aktif (tampil di katalog)
      </label>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-neutral-900">Varian</p>
        <p className="text-xs text-neutral-500">Harga varian diisi hanya bila berbeda, misalnya ukuran besar. Tidak boleh di bawah harga jual, yang menjadi harga mulai dari.</p>
        {variants.map((v, i) => (
          <div key={i} className="grid grid-cols-5 gap-2">
            <input required placeholder="SKU" readOnly={Boolean(initial && i < initial.variants.length)} className="rounded-md border border-neutral-300 p-2 text-xs read-only:bg-neutral-100" value={v.sku} onChange={(e) => updateVariant(i, { sku: e.target.value })} />
            <input required placeholder="Ukuran" className="rounded-md border border-neutral-300 p-2 text-xs" value={v.size} onChange={(e) => updateVariant(i, { size: e.target.value })} />
            <input required placeholder="Warna" className="rounded-md border border-neutral-300 p-2 text-xs" value={v.color} onChange={(e) => updateVariant(i, { color: e.target.value })} />
            <input type="number" min="0" step="1" placeholder="Stok" className="rounded-md border border-neutral-300 p-2 text-xs" value={v.stock} onChange={(e) => updateVariant(i, { stock: Number(e.target.value) })} />
            <input type="number" min="1" step="1" placeholder="Harga varian" aria-label={`Harga varian ${v.sku || i + 1}, kosongkan untuk harga produk`} className="rounded-md border border-neutral-300 p-2 text-xs" value={v.price ?? ''} onChange={(e) => updateVariant(i, { price: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </div>
        ))}
        <button
          type="button"
          onClick={() => setVariants((prev) => [...prev, { sku: '', size: '', color: '', stock: 0, reserved: 0 }])}
          className="text-xs underline"
        >
          + Tambah Varian
        </button>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <button type="submit" disabled={saving} className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
        {saving ? 'Menyimpan...' : 'Simpan Produk'}
      </button>
    </form>
  );
}
