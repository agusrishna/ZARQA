'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Timestamp, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { DEFAULT_STOREFRONT_HOME, parseStorefrontHome, type StorefrontHome } from '@/lib/storefront/home';
import { CalendarClock, LayoutTemplate, Shapes, Star } from 'lucide-react';
import { RowLink } from '@/components/seller/SellerUi';
import { TopPicksEditor } from '@/components/seller/TopPicksEditor';
import { HomeCampaigns } from '@/components/seller/HomeCampaigns';

const homeRef = doc(db, 'zarqa_storefront', 'home');

export default function SellerStorefrontPage() {
  const { hasRole, loading: roleLoading } = useRole();
  const isOwner = hasRole('catalog_manager', 'marketing');
  const [form, setForm] = useState<StorefrontHome>(DEFAULT_STOREFRONT_HOME);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (roleLoading || !isOwner) return;
    let active = true;
    getDoc(homeRef).then((snapshot) => {
      if (!active) return;
      setForm(snapshot.exists() ? parseStorefrontHome(snapshot.data()) : DEFAULT_STOREFRONT_HOME);
      const updatedAt = snapshot.data()?.updatedAt;
      setSavedAt(updatedAt instanceof Timestamp ? updatedAt.toDate() : null);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setError('Pengaturan beranda belum dapat dimuat. Coba muat ulang.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [isOwner, roleLoading]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      heroTitle: form.heroTitle.trim(), heroBody: form.heroBody.trim(),
      heroCta: form.heroCta.trim(), heroHref: form.heroHref,
    };
    if (!next.heroTitle || !next.heroBody || !next.heroCta) {
      setError('Judul, deskripsi, dan teks tombol wajib diisi.');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await setDoc(homeRef, { ...next, updatedAt: serverTimestamp() });
      setForm(next);
      setSavedAt(new Date());
      setSuccess('Beranda tersimpan. Muat ulang beranda pembeli untuk melihatnya.');
    } catch {
      setError('Beranda belum tersimpan. Periksa akses owner dan coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  if (roleLoading || (isOwner && loading)) return <p className="p-4">Memuat pengaturan beranda...</p>;
  if (!isOwner) return <p className="p-4">Pengaturan beranda hanya tersedia untuk owner ZARQA.</p>;

  return (
    <section className="mx-auto max-w-3xl space-y-5 pb-24">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-900 max-lg:sr-only">Dekorasi toko</h1>
        <p className="text-sm text-neutral-700">Atur pesan utama yang dilihat pembeli. Kategori dan pilihan produk mengikuti katalog aktif.</p>
      </div>
      <div className="rounded-xl bg-white px-4 py-1">
        <RowLink href="#beranda" icon={<LayoutTemplate size={20} />} title="Beranda toko" detail={savedAt ? `Terakhir disimpan ${savedAt.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}` : 'Masih memakai pesan bawaan'} />
        <RowLink href="#kampanye" icon={<CalendarClock size={20} />} title="Kampanye terjadwal" detail="Menggantikan pesan utama pada waktu yang kamu pilih" />
        <RowLink href="#top-picks" icon={<Star size={20} />} title="Top Picks" detail="Produk pilihan di setiap halaman produk" />
        <RowLink href="/seller/products" icon={<Shapes size={20} />} title="Kategori toko" detail="Mengikuti kategori pada produk aktif" />
      </div>
      <form id="beranda" onSubmit={save} className="scroll-mt-20 space-y-4 rounded-xl bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold text-neutral-900">Beranda toko</h2>
        <label className="block text-sm font-medium text-neutral-900">Judul utama
          <input required maxLength={80} value={form.heroTitle} onChange={(e) => setForm({ ...form, heroTitle: e.target.value })}
            className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
        </label>
        <label className="block text-sm font-medium text-neutral-900">Deskripsi
          <textarea required maxLength={180} rows={3} value={form.heroBody} onChange={(e) => setForm({ ...form, heroBody: e.target.value })}
            className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-neutral-900">Teks tombol
            <input required maxLength={36} value={form.heroCta} onChange={(e) => setForm({ ...form, heroCta: e.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
          </label>
          <label className="block text-sm font-medium text-neutral-900">Tujuan tombol
            <select value={form.heroHref} onChange={(e) => setForm({ ...form, heroHref: e.target.value as StorefrontHome['heroHref'] })}
              className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2">
              <option value="/kategori">Semua kategori</option>
              <option value="/search">Pencarian produk</option>
            </select>
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {success && <p role="status" className="text-sm text-accent">{success}</p>}
        <button disabled={saving} type="submit" className="rounded-lg bg-accent px-5 py-3 font-medium text-white disabled:opacity-50">
          {saving ? 'Menyimpan...' : 'Simpan beranda'}
        </button>
      </form>
      <div id="top-picks" className="scroll-mt-20"><TopPicksEditor /></div>
      <div id="kampanye" className="scroll-mt-20"><HomeCampaigns /></div>
      <Link href="/" className="inline-block text-sm text-accent underline">Lihat beranda pembeli</Link>
    </section>
  );
}
