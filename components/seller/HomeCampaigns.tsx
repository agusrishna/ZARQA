'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  Timestamp, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  MAX_CAMPAIGNS_SHOWN, STORY_MAX, campaignStatus, promoPath, formatWib, fromWibInput, parseCampaign, sortForManagement, toWibInput,
  validateCampaign, type HomeCampaign,
} from '@/lib/storefront/campaigns';

import { uploadProductPhoto } from '@/lib/data/productMedia';
import { PhotoError } from '@/lib/photos/prepare';
import { CampaignProducts } from '@/components/seller/CampaignProducts';
import { Thumb } from '@/components/seller/SellerUi';

const campaignsRef = collection(db, 'zarqa_storefront', 'home', 'campaigns');
const STATUS_LABEL = { live: 'Sedang tayang', scheduled: 'Terjadwal', ended: 'Selesai' } as const;
const STATUS_STYLE = {
  live: 'bg-accent text-white',
  scheduled: 'bg-neutral-200 text-neutral-900',
  ended: 'bg-neutral-100 text-neutral-500',
} as const;

const now = () => Math.floor(Date.now() / 1000);

function emptyForm() {
  const start = Math.ceil(now() / 3600) * 3600;
  return { id: doc(campaignsRef).id, image: '', ownPage: false, story: '', productIds: [] as string[], title: '', body: '', cta: 'Lihat koleksi', href: '/kategori', start: toWibInput(start), end: toWibInput(start + 7 * 86400) };
}

export function HomeCampaigns() {
  const [campaigns, setCampaigns] = useState<HomeCampaign[]>([]);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [clock, setClock] = useState(now);

  useEffect(() => {
    const q = query(campaignsRef, orderBy('endsAt', 'desc'), limit(MAX_CAMPAIGNS_SHOWN));
    const stop = onSnapshot(q, (snapshot) => {
      setCampaigns(snapshot.docs.map((d) => parseCampaign(d.id, d.data())).filter((c): c is HomeCampaign => c !== null));
      setLoadError('');
    }, () => setLoadError('Daftar kampanye belum dapat dimuat. Coba muat ulang.'));
    // Status labels follow the clock without a reload.
    const tick = setInterval(() => setClock(now()), 60_000);
    return () => { stop(); clearInterval(tick); };
  }, []);

  async function upload(file: File) {
    setUploading(true);
    setError('');
    try {
      // Campaign pictures share the public product photo folder and its rules.
      const image = await uploadProductPhoto(`kampanye-${form.id}`, file);
      setForm((current) => ({ ...current, image }));
    } catch (cause) {
      setError(cause instanceof PhotoError ? cause.message : 'Gambar belum terunggah. Coba lagi.');
    } finally {
      setUploading(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = {
      title: form.title.trim(), body: form.body.trim(), cta: form.cta.trim(), href: form.ownPage ? promoPath(form.id) : form.href.trim(),
      ...(form.image ? { image: form.image } : {}),
      ...(form.ownPage && form.story.trim() ? { story: form.story.trim() } : {}),
      ...(form.ownPage && form.productIds.length ? { productIds: form.productIds } : {}),
      startsAt: fromWibInput(form.start), endsAt: fromWibInput(form.end),
    };
    const problem = validateCampaign(input, now(), form.id);
    setSuccess('');
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError('');
    try {
      await setDoc(doc(campaignsRef, form.id), {
        ...input,
        startsAt: Timestamp.fromMillis(input.startsAt * 1000),
        endsAt: Timestamp.fromMillis(input.endsAt * 1000),
        updatedAt: serverTimestamp(),
      });
      setForm(emptyForm());
      setSuccess('Kampanye tersimpan. Beranda menampilkannya saat jadwalnya tiba.');
    } catch {
      setError('Kampanye belum tersimpan. Periksa akses owner dan coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(campaign: HomeCampaign) {
    if (!window.confirm(`Hapus kampanye "${campaign.title}"? Tindakan ini tidak dapat dibatalkan.`)) return;
    setDeleting(campaign.id);
    setError('');
    setSuccess('');
    try {
      await deleteDoc(doc(campaignsRef, campaign.id));
      setSuccess('Kampanye dihapus.');
    } catch {
      setError('Kampanye belum terhapus. Coba lagi.');
    } finally {
      setDeleting(null);
    }
  }

  const sorted = sortForManagement(campaigns, clock);

  return (
    <section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 sm:p-6" aria-labelledby="campaigns-title">
      <div>
        <h2 id="campaigns-title" className="text-lg font-semibold text-neutral-900">Kampanye terjadwal</h2>
        <p className="text-sm text-neutral-700">
          Selama jadwalnya berjalan, kampanye menggantikan judul, deskripsi, dan tombol beranda. Jika jadwal bertumpuk,
          kampanye yang mulai paling akhir yang tampil. Waktu dalam WIB, paling lama 90 hari.
        </p>
      </div>

      {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
      {sorted.length > 0 ? (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200">
          {sorted.map((campaign) => {
            const status = campaignStatus(campaign, clock);
            return (
              <li key={campaign.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                {campaign.image && <Thumb src={campaign.image} size={56} />}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-neutral-900">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
                    {campaign.title}
                  </p>
                  <p className="mt-1 text-xs text-neutral-600">{formatWib(campaign.startsAt)} – {formatWib(campaign.endsAt)}</p>
                  <p className="mt-1 text-xs text-neutral-600">Tombol “{campaign.cta}” ke {campaign.href}</p>
                </div>
                <button type="button" onClick={() => remove(campaign)} disabled={deleting === campaign.id}
                  className="text-sm text-red-700 underline disabled:opacity-50">
                  {deleting === campaign.id ? 'Menghapus...' : 'Hapus'}
                </button>
              </li>
            );
          })}
        </ul>
      ) : !loadError && <p className="text-sm text-neutral-600">Belum ada kampanye. Beranda memakai tampilan di atas.</p>}

      <form onSubmit={save} className="space-y-3 border-t border-neutral-200 pt-4">
        <h3 className="font-medium text-neutral-900">Tambah kampanye</h3>
        <div className="flex items-center gap-3">
          {form.image && <Thumb src={form.image} alt="Gambar kampanye" size={72} />}
          <label className="cursor-pointer rounded-lg border border-accent px-4 py-2.5 text-sm text-accent focus-within:outline-2 focus-within:outline-accent">{uploading ? 'Mengunggah…' : form.image ? 'Ganti gambar' : 'Tambah gambar'}
            <input type="file" accept="image/*" disabled={uploading} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file); }} />
          </label>
          {form.image && <button type="button" onClick={() => setForm({ ...form, image: '' })} className="text-sm text-neutral-700 underline">Hapus gambar</button>}
        </div>
        <p className="text-xs text-neutral-600">Gambar melebar 2:1 paling pas. Tanpa gambar, banner memakai foto produk.</p>
        <label className="block text-sm font-medium text-neutral-900">Judul
          <input required maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
        </label>
        <label className="block text-sm font-medium text-neutral-900">Deskripsi
          <textarea required maxLength={180} rows={2} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })}
            className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-neutral-900">Teks tombol
            <input required maxLength={36} value={form.cta} onChange={(e) => setForm({ ...form, cta: e.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
          </label>
          <label className="block text-sm font-medium text-neutral-900">Tombol membuka
            <select value={form.ownPage ? 'page' : 'link'} onChange={(e) => setForm({ ...form, ownPage: e.target.value === 'page' })} className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2">
              <option value="link">Kategori atau pencarian</option><option value="page">Halaman promo sendiri</option>
            </select>
          </label>
        </div>
        {form.ownPage ? (
          <div className="grid grid-cols-1 gap-3 rounded-lg bg-neutral-50 p-3">
            <label className="block text-sm font-medium text-neutral-900">Isi halaman promo (opsional)
              <textarea maxLength={STORY_MAX} rows={4} value={form.story} onChange={(e) => setForm({ ...form, story: e.target.value })} placeholder="Ceritakan promo dan syaratnya" className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2" />
            </label>
            <CampaignProducts ids={form.productIds} onChange={(productIds) => setForm((current) => ({ ...current, productIds }))} />
          </div>
        ) : (
          <>
            <label className="block text-sm font-medium text-neutral-900">Alamat tujuan
              <input required maxLength={80} value={form.href} onChange={(e) => setForm({ ...form, href: e.target.value })}
                aria-describedby="campaign-href-help" className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-sm" />
            </label>
            <p id="campaign-href-help" className="text-xs text-neutral-600">
              Contoh: <code>/kategori</code>, <code>/kategori/gamis</code>, <code>/search?q=kemeja+linen</code>. Huruf kecil, tanpa spasi.
            </p>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-neutral-900">Mulai (WIB)
            <input required type="datetime-local" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
          </label>
          <label className="block text-sm font-medium text-neutral-900">Selesai (WIB)
            <input required type="datetime-local" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {success && <p role="status" className="text-sm text-accent">{success}</p>}
        <button disabled={saving || uploading} type="submit" className="rounded-lg bg-accent px-5 py-3 font-medium text-white disabled:opacity-50">
          {saving ? 'Menyimpan...' : 'Jadwalkan kampanye'}
        </button>
      </form>
    </section>
  );
}
