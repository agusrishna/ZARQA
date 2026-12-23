'use client';

import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { FormScreen, NumberInput, Required, boxInput } from '@/components/seller/product/FormUi';
import type { ScreenProps } from '@/components/seller/product/DetailScreens';
import { addCombinations, colorsOf, sizesOf, type DraftVariant } from '@/lib/seller/productDraft';
import { cn } from '@/lib/cn';
import { Thumb } from '@/components/seller/SellerUi';
import { uploadProductPhoto } from '@/lib/data/productMedia';

/** Saves a new name on blur, so half-typed names never merge two options. */
function NameInput({ value, taken, onRename, label }: { value: string; taken: string[]; onRename: (name: string) => void; label: string }) {
  const [text, setText] = useState(value);
  const [clash, setClash] = useState(false);
  function commit() {
    const name = text.trim();
    if (!name || name === value) { setText(value); setClash(false); return; }
    if (taken.some((other) => other !== value && other.toLowerCase() === name.toLowerCase())) { setClash(true); return; }
    setClash(false);
    onRename(name);
  }
  return (
    <label className="grid gap-1 text-sm text-neutral-600">{label}
      <input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} onBlur={commit} className={boxInput} />
      {clash && <span role="alert" className="text-xs text-red-700">Nama ini sudah dipakai.</span>}
    </label>
  );
}

function Options({ title, names, isNew, onAdd, onRemove, placeholder }: { title: string; names: string[]; isNew: (name: string) => boolean; onAdd: (name: string) => void; onRemove: (name: string) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const name = text.trim();
  const exists = names.some((other) => other.toLowerCase() === name.toLowerCase());
  function add() { if (name && !exists) { onAdd(name); setText(''); } }
  return (
    <div className="grid gap-2 px-4 py-3">
      <h3 className="text-[15px] text-neutral-900">{title}<Required /></h3>
      {names.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {names.map((option) => (
            <li key={option} className="flex min-h-9 items-center rounded border border-neutral-300 px-3 text-sm text-neutral-900">{option}
              {isNew(option) && <button type="button" aria-label={`Hapus ${title.toLowerCase()} ${option}`} onClick={() => onRemove(option)} className="-mr-2 ml-1 p-1.5 text-neutral-500"><X size={14} aria-hidden="true" /></button>}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input value={text} maxLength={60} placeholder={placeholder} aria-label={`${title} baru`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} className={boxInput} />
        <button type="button" disabled={!name || exists} onClick={add} className="min-h-11 shrink-0 rounded border border-accent px-4 text-sm text-accent disabled:opacity-40">Tambah</button>
      </div>
    </div>
  );
}

/** One photo per colour: picked from the product photos, or a new one. */
function ColorPhoto({ color, value, photos, productId, onChange }: { color: string; value?: string; photos: string[]; productId: string; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setError('');
    try { onChange(await uploadProductPhoto(productId, file)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Foto gagal diunggah.'); }
    finally { setBusy(false); }
  }
  const choices = value && !photos.includes(value) ? [value, ...photos] : photos;
  return (
    <div className="grid gap-2 px-4 py-3">
      <h3 className="text-[15px] text-neutral-900">Foto warna {color}</h3>
      <div className="flex flex-wrap gap-2">
        {choices.map((url, i) => (
          <button key={url} type="button" aria-label={`Pakai foto ${i + 1} untuk warna ${color}`} aria-pressed={url === value} onClick={() => onChange(url === value ? '' : url)}
            className={cn('size-16 overflow-hidden rounded border-2', url === value ? 'border-accent' : 'border-transparent')}>
            <Thumb src={url} alt="" size={60} />
          </button>
        ))}
        <label className="flex size-16 cursor-pointer items-center justify-center rounded border border-dashed border-accent text-center text-xs text-accent">
          {busy ? 'Mengunggah…' : 'Foto baru'}
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function VariationsScreen({ draft, change, onClose, productId }: ScreenProps & { productId: string }) {
  const { variants } = draft;
  // An option without its partner yet; it becomes a variant once both exist.
  const [pending, setPending] = useState<{ colors: string[]; sizes: string[] }>({ colors: [], sizes: [] });
  const colors = [...new Set([...colorsOf(variants), ...pending.colors])];
  const sizes = [...new Set([...sizesOf(variants), ...pending.sizes])];
  const [tab, setTab] = useState(0);
  const [batch, setBatch] = useState<{ price: number; stock: number } | null>(null);
  const color = colors[Math.min(tab, colors.length - 1)];
  const shown = variants.filter((variant) => variant.color === color);
  const image = draft.colorImages[color] ?? draft.images[0];

  const update = (sku: string, patch: Partial<DraftVariant>) => change({ variants: variants.map((variant) => (variant.sku === sku ? { ...variant, ...patch } : variant)) });
  const allNew = (kind: 'color' | 'size', name: string) => variants.filter((variant) => variant[kind] === name).every((variant) => variant.isNew);

  function add(kind: 'color' | 'size', name: string) {
    const nextColors = kind === 'color' ? [name] : colors;
    const nextSizes = kind === 'size' ? [name] : sizes;
    if (nextColors.length && nextSizes.length) {
      change({ variants: addCombinations(draft, nextColors, nextSizes) });
      setPending({ colors: [], sizes: [] });
    } else setPending(kind === 'color' ? { ...pending, colors: [...pending.colors, name] } : { ...pending, sizes: [...pending.sizes, name] });
    if (kind === 'color') setTab(colors.length);
  }
  function remove(kind: 'color' | 'size', name: string) {
    change({ variants: variants.filter((variant) => variant[kind] !== name) });
    setPending({ colors: pending.colors.filter((other) => kind !== 'color' || other !== name), sizes: pending.sizes.filter((other) => kind !== 'size' || other !== name) });
    setTab(0);
  }
  function applyBatch() {
    if (!batch) return;
    change({ variants: variants.map((variant) => ({ ...variant, ...(batch.price > 0 ? { price: batch.price } : {}), ...(Number.isFinite(batch.stock) ? { stock: batch.stock } : {}) })) });
    setBatch(null);
  }

  return (
    <FormScreen title="Atur Variasi" onClose={onClose}>
      <div className="divide-y divide-neutral-100 bg-white">
        <Options title="Warna" names={colors} placeholder="Misalnya Hitam" isNew={(name) => allNew('color', name)} onAdd={(name) => add('color', name)} onRemove={(name) => remove('color', name)} />
        <Options title="Ukuran" names={sizes} placeholder="Misalnya S fit M" isNew={(name) => allNew('size', name)} onAdd={(name) => add('size', name)} onRemove={(name) => remove('size', name)} />
      </div>
      {variants.length > 0 && (
        <>
          <div className="mt-2.5 bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-3"><p className="text-sm text-neutral-600">Samakan harga dan stok semua variasi</p>
              <button type="button" aria-expanded={batch !== null} onClick={() => setBatch(batch ? null : { price: NaN, stock: NaN })} className="min-h-10 shrink-0 text-[15px] text-accent">Ubah Massal</button></div>
            {batch && (
              <div className="mt-2 grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-sm text-neutral-600">Harga (Rp)<NumberInput money value={batch.price} onChange={(price) => setBatch({ ...batch, price })} placeholder="Tidak diubah" className={boxInput} /></label>
                <label className="grid gap-1 text-sm text-neutral-600">Stok<NumberInput value={batch.stock} onChange={(stock) => setBatch({ ...batch, stock })} placeholder="Tidak diubah" className={boxInput} /></label>
                <button type="button" onClick={applyBatch} disabled={!(batch.price > 0) && !Number.isFinite(batch.stock)} className="col-span-2 min-h-11 rounded bg-accent text-sm font-medium text-white disabled:opacity-40">Terapkan ke {variants.length} variasi</button>
              </div>
            )}
          </div>
          <div role="tablist" aria-label="Warna" className="sticky top-0 z-10 mt-2.5 flex overflow-x-auto border-b border-neutral-200 bg-white [scrollbar-width:none]">
            {colors.map((name, i) => <button key={name} type="button" role="tab" aria-selected={name === color} onClick={() => setTab(i)} className={cn('shrink-0 border-b-2 px-4 py-3.5 text-[15px]', name === color ? 'border-accent text-accent' : 'border-transparent text-neutral-900')}>{name}</button>)}
          </div>
          <div className="divide-y divide-neutral-200 bg-white">
            <div className="px-4 py-3"><NameInput key={color} label="Nama warna" value={color} taken={colors} onRename={(name) => {
              const { [color]: photo, ...others } = draft.colorImages;
              change({ variants: variants.map((variant) => (variant.color === color ? { ...variant, color: name } : variant)), colorImages: photo ? { ...others, [name]: photo } : others });
            }} /></div>
            <ColorPhoto key={`foto-${color}`} color={color} value={draft.colorImages[color]} photos={draft.images} productId={productId}
              onChange={(url) => change({ colorImages: { ...draft.colorImages, [color]: url } })} />
            {shown.map((variant) => (
              <section key={variant.sku} aria-label={`${variant.color}, ${variant.size}`} className="grid grid-cols-2 gap-3 px-4 py-4">
                <div className="col-span-2 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a 28 px decoration of an image already on the page */}
                  {image && <img src={image} alt="" className="size-7 rounded-sm object-cover" />}
                  <h4 className="min-w-0 flex-1 text-[15px] text-neutral-900">{variant.color}, {variant.size}</h4>
                  {variant.isNew && <button type="button" aria-label={`Hapus variasi ${variant.color}, ${variant.size}`} onClick={() => change({ variants: variants.filter((other) => other.sku !== variant.sku) })} className="p-2 text-neutral-500"><Trash2 size={17} aria-hidden="true" /></button>}
                </div>
                <label className="grid gap-1 text-sm text-neutral-600">Harga (Rp)<NumberInput money value={variant.price} onChange={(price) => update(variant.sku, { price })} placeholder="0" className={boxInput} /></label>
                <label className="grid gap-1 text-sm text-neutral-600">Stok<NumberInput value={variant.stock} onChange={(stock) => update(variant.sku, { stock })} placeholder="0" className={boxInput} /></label>
                <NameInput key={variant.size} label="Nama ukuran" value={variant.size} taken={shown.map((other) => other.size)} onRename={(size) => update(variant.sku, { size })} />
                <SkuInput variant={variant} taken={variants.map((other) => other.sku)} onChange={(sku) => update(variant.sku, { sku })} />
                {variant.reserved > 0 && <p className="col-span-2 text-xs text-neutral-600">{variant.reserved} sedang dipesan, jadi stok tidak bisa di bawah {variant.reserved}.</p>}
              </section>
            ))}
          </div>
        </>
      )}
      <p className="p-4 text-xs text-neutral-600">Variasi yang sudah tersimpan tidak bisa dihapus karena dipakai pesanan. Isi stok 0 supaya tidak bisa dibeli.</p>
    </FormScreen>
  );
}

function SkuInput({ variant, taken, onChange }: { variant: DraftVariant; taken: string[]; onChange: (sku: string) => void }) {
  if (!variant.isNew) return <label className="grid gap-1 text-sm text-neutral-600">SKU<input value={variant.sku} readOnly className={boxInput} /></label>;
  return <NameInput label="SKU" value={variant.sku} taken={taken} onRename={onChange} />;
}
