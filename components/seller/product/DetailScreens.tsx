'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, X } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { uploadProductPhoto } from '@/lib/data/productMedia';
import { useRole } from '@/lib/auth/useRole';
import { ATTRIBUTES, ATTRIBUTE_MAX_LENGTH, cleanAttributes } from '@/lib/product/attributes';
import { PREORDER_DEFAULT_DAYS, PREORDER_MAX_DAYS, PREORDER_MIN_DAYS } from '@/lib/product/preorder';
import { fromWibInput, toWibInput } from '@/lib/storefront/campaigns';
import { SIZE_GUIDE_MAX_LENGTH } from '@/lib/product/sizeGuide';
import { PhotoError } from '@/lib/photos/prepare';
import { sizesOf, type ProductDraft } from '@/lib/seller/productDraft';
import { COURIERS, DEFAULT_COURIERS } from '@/lib/seller/shippingSettings';
import { FieldRow, FormScreen, NumberInput, SwitchRow, inlineInput } from '@/components/seller/product/FormUi';
import { Thumb } from '@/components/seller/SellerUi';
import { cn } from '@/lib/cn';

export interface ScreenProps { draft: ProductDraft; change: (patch: Partial<ProductDraft>) => void; onClose: () => void }

export function CategoryScreen({ draft, change, onClose }: ScreenProps) {
  const { data: products, isError } = useActiveProductsQuery();
  const [search, setSearch] = useState('');
  const term = search.trim();
  const names = [...new Set([draft.category, ...(products ?? []).map((product) => product.category)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const found = names.filter((name) => name.toLowerCase().includes(term.toLowerCase()));
  const pick = (category: string) => { change({ category, ...(category === draft.category ? {} : { subcategory: '' }) }); onClose(); };
  const row = 'block min-h-[52px] w-full border-b border-neutral-100 px-4 text-left text-[15px]';
  return (
    <FormScreen title="Pilih Kategori" onClose={onClose} done={null}>
      <div className="bg-white">
        <div className="p-3"><input type="search" value={search} maxLength={60} onChange={(e) => setSearch(e.target.value)} placeholder="Cari atau tulis kategori baru" aria-label="Cari kategori" className="min-h-11 w-full rounded-lg bg-neutral-100 px-3 text-base text-neutral-900" /></div>
        {!products && <p role="status" className="px-4 pb-3 text-sm text-neutral-600">{isError ? 'Kategori toko belum dapat dimuat. Kamu tetap bisa menulis kategori.' : 'Memuat kategori…'}</p>}
        {found.map((name) => <button key={name} type="button" aria-pressed={draft.category === name} onClick={() => pick(name)} className={cn(row, draft.category === name ? 'text-accent' : 'text-neutral-900')}>{name}</button>)}
        {term && !names.some((name) => name.toLowerCase() === term.toLowerCase()) && <button type="button" onClick={() => pick(term)} className={cn(row, 'text-accent')}>+ Buat kategori “{term}”</button>}
      </div>
      <p className="p-4 text-xs text-neutral-600">Kategori toko mengikuti kategori yang dipakai produk aktif.</p>
    </FormScreen>
  );
}

export function SubcategoryScreen({ draft, change, onClose }: ScreenProps) {
  const { data: products } = useActiveProductsQuery();
  const [text, setText] = useState('');
  const term = text.trim();
  const names = [...new Set([draft.subcategory, ...(products ?? []).filter((p) => p.category === draft.category).map((p) => p.subcategory ?? '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const pick = (subcategory: string) => { change({ subcategory }); onClose(); };
  const row = 'block min-h-[52px] w-full border-b border-neutral-100 px-4 text-left text-[15px]';
  return (
    <FormScreen title="Sub-kategori" onClose={onClose} done={null}>
      <div className="bg-white">
        <div className="p-3"><input type="search" value={text} maxLength={40} onChange={(e) => setText(e.target.value)} placeholder="Cari atau tulis sub-kategori baru" aria-label="Cari sub-kategori" className="min-h-11 w-full rounded-lg bg-neutral-100 px-3 text-base text-neutral-900" /></div>
        <button type="button" aria-pressed={!draft.subcategory} onClick={() => pick('')} className={cn(row, draft.subcategory ? 'text-neutral-900' : 'text-accent')}>Tanpa sub-kategori</button>
        {names.filter((name) => name.toLowerCase().includes(term.toLowerCase())).map((name) => <button key={name} type="button" aria-pressed={draft.subcategory === name} onClick={() => pick(name)} className={cn(row, draft.subcategory === name ? 'text-accent' : 'text-neutral-900')}>{name}</button>)}
        {term && !names.some((name) => name.toLowerCase() === term.toLowerCase()) && <button type="button" onClick={() => pick(term)} className={cn(row, 'text-accent')}>+ Buat sub-kategori “{term}”</button>}
      </div>
      <p className="p-4 text-xs text-neutral-600">{draft.category ? `Bagian dari kategori ${draft.category}.` : 'Pilih kategori dulu.'}</p>
    </FormScreen>
  );
}

function Progress({ done, total, title, detail }: { done: number; total: number; title: string; detail?: string }) {
  return (
    <div className="px-4 py-3 text-sm text-neutral-600">
      <p className="flex items-center gap-2">
        <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-full" style={{ background: `conic-gradient(var(--accent) ${(done / total) * 360}deg, #d4d4d4 0)` }}><span className="size-3 rounded-full bg-neutral-100" /></span>
        {done}/{total} <span className="ml-1">{title}</span>
      </p>
      {detail && <p className="mt-1 text-xs">{detail}</p>}
    </div>
  );
}

const KEY_FIELDS = 2;

export function AttributesScreen({ draft, change, onClose }: ScreenProps) {
  const filled = cleanAttributes(draft.attributes);
  const groups = [
    { title: 'Atribut utama', detail: 'Pembeli paling sering mencari merek dan bahan.', fields: ATTRIBUTES.slice(0, KEY_FIELDS) },
    { title: 'Atribut lainnya', fields: ATTRIBUTES.slice(KEY_FIELDS) },
  ];
  const set = (id: string, value: string) => change({ attributes: { ...draft.attributes, [id]: value } });
  return (
    <FormScreen title="Semua Atribut" onClose={onClose} done={`Selesai (${Object.keys(filled).length}/${ATTRIBUTES.length})`}>
      {groups.map(({ title, detail, fields }) => (
        <div key={title}>
          <Progress done={fields.filter(({ id }) => filled[id]).length} total={fields.length} title={title} detail={detail} />
          <div className="divide-y divide-neutral-100 bg-white">
            {fields.map(({ id, label, options, placeholder }) => {
              const value = draft.attributes[id] ?? '';
              return (
                <FieldRow key={id} title={label} icon={<MessageSquareText size={20} strokeWidth={1.6} />}>
                  {options ? (
                    <select value={value} onChange={(e) => set(id, e.target.value)} className={cn(inlineInput, '[text-align-last:right]', !value && 'text-neutral-400')}>
                      <option value="">Pilih</option>
                      {[...new Set([...options, ...(value ? [value] : [])])].map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : <input value={value} maxLength={ATTRIBUTE_MAX_LENGTH} placeholder={placeholder} onChange={(e) => set(id, e.target.value)} className={inlineInput} />}
                </FieldRow>
              );
            })}
          </div>
        </div>
      ))}
      <p className="p-4 text-xs text-neutral-600">Atribut yang diisi tampil sebagai spesifikasi di halaman produk. Isi hanya yang benar.</p>
    </FormScreen>
  );
}

export function SizeChartScreen({ draft, change, onClose, productId }: ScreenProps & { productId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function upload(file: File) {
    setState({ busy: true });
    try {
      change({ sizeChartUrl: await uploadProductPhoto(productId, file) });
      setState({});
    } catch (err) {
      setState({ error: err instanceof PhotoError ? err.message : 'Foto belum terunggah. Coba lagi.' });
    }
  }
  return (
    <FormScreen title="Tabel Ukuran" onClose={onClose}>
      <div className="grid grid-cols-1 gap-3 bg-white p-4">
        <h3 className="text-[15px] text-neutral-900">Foto tabel ukuran</h3>
        {draft.sizeChartUrl ? (
          <div className="relative w-fit"><Thumb src={draft.sizeChartUrl} alt="Tabel ukuran" size={140} />
            <button type="button" aria-label="Hapus foto tabel ukuran" onClick={() => change({ sizeChartUrl: '' })} className="absolute -right-2 -top-2 flex size-8 items-center justify-center rounded-full border-2 border-white bg-neutral-500 text-white"><X size={15} aria-hidden="true" /></button></div>
        ) : <button type="button" disabled={state.busy} onClick={() => input.current?.click()} className="flex size-[92px] items-center justify-center rounded border border-dashed border-accent text-sm text-accent disabled:opacity-50">{state.busy ? 'Mengunggah…' : '+ Tambah Foto'}</button>}
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        <p className="text-sm text-neutral-600">Format JPG atau PNG. Foto besar dikecilkan otomatis.</p>
        <input ref={input} type="file" accept="image/*" hidden aria-label="Pilih foto tabel ukuran" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file); }} />
      </div>
      <label className="mt-2.5 grid gap-2 bg-white p-4 text-[15px] text-neutral-900">
        <span className="flex justify-between">Panduan ukuran<span className="text-sm text-neutral-500">{draft.sizeGuide.length}/{SIZE_GUIDE_MAX_LENGTH}</span></span>
        <textarea rows={7} maxLength={SIZE_GUIDE_MAX_LENGTH} value={draft.sizeGuide} onChange={(e) => change({ sizeGuide: e.target.value })}
          placeholder={'Contoh:\nS: lebar dada 48 cm, panjang 135 cm\nM: lebar dada 50 cm, panjang 137 cm'} className="w-full rounded border border-neutral-300 p-3 text-base" />
        <span className="text-xs text-neutral-600">Kalau keduanya kosong, pembeli melihat cara mengukur.</span>
      </label>
    </FormScreen>
  );
}

export function ShippingScreen({ draft, change, onClose }: ScreenProps) {
  const { isOwner } = useRole();
  const [couriers, setCouriers] = useState<string[] | null>();
  useEffect(() => {
    let live = true;
    getDoc(doc(db, 'zarqa_settings', 'shipping')).then(
      (snap) => { if (live) { const list = snap.get('couriers'); setCouriers(Array.isArray(list) && list.length ? list : DEFAULT_COURIERS); } },
      () => { if (live) setCouriers(null); });
    return () => { live = false; };
  }, []);
  const sizes = sizesOf(draft.variants);
  const perSize = draft.variants.some((variant) => variant.weight_grams !== undefined);
  const setSizeWeight = (size: string | null, weight: number | undefined) => change({
    variants: draft.variants.map((variant) => (size === null || variant.size === size ? { ...variant, weight_grams: weight } : variant)),
  });
  return (
    <FormScreen title="Ongkos Kirim" onClose={onClose}>
      <div className="divide-y divide-neutral-100 bg-white">
        <h3 className="px-3 py-4 text-[15px] font-semibold text-neutral-900">Berat paket</h3>
        <SwitchRow title="Berat berbeda untuk tiap ukuran" checked={perSize} onChange={(on) => setSizeWeight(null, on ? draft.weight : undefined)} />
        <FieldRow title={perSize ? 'Berat umum' : 'Berat'} required><NumberInput value={draft.weight} onChange={(weight) => change({ weight })} placeholder="0" className={inlineInput} /> g</FieldRow>
        {perSize && sizes.map((size) => (
          <FieldRow key={size} title={size}>
            <NumberInput value={draft.variants.find((variant) => variant.size === size)?.weight_grams ?? NaN} onChange={(weight) => setSizeWeight(size, weight)} placeholder="0" className={inlineInput} /> g
          </FieldRow>
        ))}
      </div>
      <div className="mt-2.5 divide-y divide-neutral-100 bg-white">
        <h3 className="px-3 pb-3 pt-4 text-[15px] font-semibold text-neutral-900">Ukuran paket<span className="block pt-1 text-xs font-normal text-neutral-600">Opsional. Ukuran satu produk setelah dikemas, supaya ongkir barang besar lebih tepat.</span></h3>
        {([['length', 'Panjang'], ['width', 'Lebar'], ['height', 'Tinggi']] as const).map(([side, label]) => (
          <FieldRow key={side} title={label}><NumberInput value={draft.size[side]} onChange={(value) => change({ size: { ...draft.size, [side]: value } })} placeholder="0" className={inlineInput} /> cm</FieldRow>
        ))}
      </div>
      <div className="mt-2.5 divide-y divide-neutral-100 bg-white">
        <h3 className="px-3 py-4 text-[15px] font-semibold text-neutral-900">Kurir toko</h3>
        {couriers === undefined && <p role="status" className="p-3 text-sm text-neutral-600">Memuat kurir…</p>}
        {couriers === null && <p role="alert" className="p-3 text-sm text-red-700">Daftar kurir belum dapat dimuat.</p>}
        {couriers && COURIERS.filter(({ code }) => couriers.includes(code)).map(({ code, name }) => <p key={code} className="flex justify-between px-3 py-3.5 text-[15px] text-neutral-700">{name}<span className="text-accent">Aktif</span></p>)}
        {isOwner && <p className="px-3 py-3.5 text-sm"><Link href="/seller/settings/shipping" target="_blank" className="text-accent underline">Ubah kurir dan gudang</Link></p>}
      </div>
      <p className="p-4 text-xs text-neutral-600">Tarif dihitung kurir saat checkout dari berat, ukuran paket, dan alamat pembeli. Kurir berlaku untuk semua produk.</p>
    </FormScreen>
  );
}

export function ScheduleScreen({ draft, change, onClose }: ScreenProps) {
  const on = draft.publishAt > 0;
  // The first suggestion is the next full hour, a day from now.
  const start = () => (Math.ceil(Date.now() / 3600_000) + 24) * 3600_000;
  return (
    <FormScreen title="Jadwal Tayang" onClose={onClose}>
      <div className="divide-y divide-neutral-100 bg-white">
        <SwitchRow title="Tayangkan otomatis" detail="Produk disimpan dulu dan belum terlihat pembeli." checked={on} onChange={(next) => change({ publishAt: next ? start() : 0 })} />
        {on && <FieldRow title="Waktu tayang (WIB)" required><input type="datetime-local" value={toWibInput(draft.publishAt / 1000)} onChange={(e) => { const at = fromWibInput(e.target.value); if (Number.isFinite(at)) change({ publishAt: at * 1000 }); }} className={inlineInput} /></FieldRow>}
      </div>
      <p className="p-4 text-xs text-neutral-600">Produk muncul di toko paling lama 15 menit setelah waktu ini. Kamu tetap bisa menampilkannya lebih awal.</p>
    </FormScreen>
  );
}

const PRESETS = [7, 14, 21, 30];

export function PreorderScreen({ draft, change, onClose }: ScreenProps) {
  const on = draft.preorderDays !== 0;
  return (
    <FormScreen title="Pre-Order" onClose={onClose}>
      <div className="divide-y divide-neutral-100 bg-white">
        <SwitchRow title="Produk Pre-Order" detail="Nyalakan kalau produk dibuat setelah dipesan." checked={on} onChange={(next) => change({ preorderDays: next ? PREORDER_DEFAULT_DAYS : 0 })} />
        {on && <FieldRow title="Dikirim dalam" required><NumberInput value={draft.preorderDays} onChange={(days) => change({ preorderDays: days || NaN })} aria-label="Masa Pre-Order dalam hari" className={inlineInput} /> hari</FieldRow>}
        {on && (
          <div role="group" aria-label="Pilihan masa Pre-Order" className="flex gap-2 p-3">
            {PRESETS.map((days) => <button key={days} type="button" aria-pressed={draft.preorderDays === days} onClick={() => change({ preorderDays: days })}
              className={cn('min-h-10 flex-1 rounded border text-sm', draft.preorderDays === days ? 'border-accent bg-accent-soft text-accent' : 'border-neutral-300 text-neutral-800')}>{days} hari</button>)}
          </div>
        )}
      </div>
      <ul className="grid list-disc gap-1.5 p-4 pl-8 text-sm text-neutral-700">
        <li>Isi {PREORDER_MIN_DAYS} sampai {PREORDER_MAX_DAYS} hari, dihitung sejak pembayaran diterima.</li>
        <li>Pembeli melihat tanda Pre-Order dan lama pengiriman sebelum membayar.</li>
        <li>Stok menjadi kuota. Isi jumlah yang sanggup kamu buat.</li>
        <li>Pesanan campur mengikuti masa Pre-Order paling lama karena dikirim dalam satu paket.</li>
        <li>Perubahan hanya berlaku untuk pesanan baru.</li>
      </ul>
    </FormScreen>
  );
}
