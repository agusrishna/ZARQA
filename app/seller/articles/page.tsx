'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { fromWibInput, toWibInput } from '@/lib/storefront/campaigns';
import { ARTICLE_LIMITS, isLive, slugify, validateArticleDraft, type ArticleDraft } from '@/lib/content/articles';

interface Row { slug: string; title: string; status: string; publishAt: number }
interface ProductOption { id: string; name: string }

const articlesRef = collection(db, 'zarqa_articles');
const nowMs = () => Date.now();
const empty = (): ArticleDraft => ({ slug: '', title: '', excerpt: '', body: '', coverImage: '', productIds: [], status: 'draft', publishAt: nowMs() });

export default function SellerArticlesPage() {
  const { isOwner, loading: roleLoading } = useRole();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [draft, setDraft] = useState<ArticleDraft | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [now] = useState(nowMs);

  useEffect(() => {
    if (roleLoading || !isOwner) return;
    const stop = onSnapshot(query(articlesRef, orderBy('updatedAt', 'desc'), limit(100)),
      (snap) => setRows(snap.docs.map((d) => ({ slug: d.id, title: String(d.data().title ?? ''), status: String(d.data().status ?? 'draft'), publishAt: d.data().publishAt?.toMillis?.() ?? 0 }))),
      () => setRows([]));
    getDocs(query(collection(db, 'products'), where('isActive', '==', true), limit(500)))
      .then((snap) => setProducts(snap.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? '') })).sort((a, b) => a.name.localeCompare(b.name, 'id'))))
      .catch(() => {});
    return stop;
  }, [isOwner, roleLoading]);

  if (roleLoading) return <p role="status">Memuat…</p>;
  if (!isOwner) return <p className="text-sm text-neutral-700">Artikel hanya dapat dikelola owner.</p>;

  async function open(slug: string) {
    setMessage(null);
    const snap = await getDoc(doc(articlesRef, slug));
    const d = snap.data();
    if (!d) return setMessage({ ok: false, text: 'Artikel tidak ditemukan.' });
    setDraft({
      slug, title: String(d.title ?? ''), excerpt: String(d.excerpt ?? ''), body: String(d.body ?? ''), coverImage: String(d.coverImage ?? ''),
      productIds: Array.isArray(d.productIds) ? d.productIds : [], status: d.status === 'published' ? 'published' : 'draft', publishAt: d.publishAt?.toMillis?.() ?? nowMs(),
    });
    setEditing(slug);
    setSlugTouched(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const next = { ...draft, title: draft.title.trim(), excerpt: draft.excerpt.trim(), coverImage: draft.coverImage.trim() };
    const problem = validateArticleDraft(next);
    if (problem) return setMessage({ ok: false, text: problem });
    setBusy(true);
    setMessage(null);
    try {
      const ref = doc(articlesRef, next.slug);
      if (!editing && (await getDoc(ref)).exists()) {
        setMessage({ ok: false, text: 'Alamat artikel sudah dipakai. Ganti alamatnya.' });
        return;
      }
      await setDoc(ref, {
        title: next.title, excerpt: next.excerpt, body: next.body, coverImage: next.coverImage, productIds: next.productIds,
        status: next.status, publishAt: Timestamp.fromMillis(next.publishAt), updatedAt: serverTimestamp(),
      });
      setEditing(next.slug);
      setMessage({ ok: true, text: next.status === 'published' ? 'Tersimpan dan dijadwalkan terbit.' : 'Draf tersimpan.' });
    } catch {
      setMessage({ ok: false, text: 'Artikel belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  async function remove(slug: string) {
    if (!window.confirm('Hapus artikel ini? Tindakan ini tidak dapat dibatalkan.')) return;
    try {
      await deleteDoc(doc(articlesRef, slug));
      if (editing === slug) { setDraft(null); setEditing(null); }
    } catch {
      setMessage({ ok: false, text: 'Artikel belum terhapus. Coba lagi.' });
    }
  }

  const set = (patch: Partial<ArticleDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <section className="mx-auto grid grid-cols-1 max-w-4xl gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Artikel</h1>
          <p className="text-sm text-neutral-600">Tulis tips dan cerita koleksi untuk halaman <Link href="/artikel" className="text-accent underline">Jurnal ZARQA</Link>.</p>
        </div>
        <button type="button" onClick={() => { setDraft(empty()); setEditing(null); setSlugTouched(false); setMessage(null); }}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white">Artikel baru</button>
      </div>

      {draft && (
        <form onSubmit={save} className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-4">
          <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Judul</span>
            <input value={draft.title} maxLength={ARTICLE_LIMITS.title} className="rounded-md border border-neutral-300 p-2"
              onChange={(e) => set({ title: e.target.value, ...(slugTouched || editing ? {} : { slug: slugify(e.target.value) }) })} /></label>
          <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Alamat (/artikel/…)</span>
            <input value={draft.slug} disabled={Boolean(editing)} maxLength={ARTICLE_LIMITS.slug} className="rounded-md border border-neutral-300 p-2 disabled:bg-neutral-100"
              onChange={(e) => { setSlugTouched(true); set({ slug: e.target.value.toLowerCase() }); }} /></label>
          <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Ringkasan (opsional)</span>
            <textarea value={draft.excerpt} maxLength={ARTICLE_LIMITS.excerpt} rows={2} className="rounded-md border border-neutral-300 p-2" onChange={(e) => set({ excerpt: e.target.value })} /></label>
          <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Isi. Baris kosong memisahkan paragraf, awali dengan &quot;## &quot; untuk subjudul dan &quot;- &quot; untuk daftar.</span>
            <textarea value={draft.body} maxLength={ARTICLE_LIMITS.body} rows={14} className="rounded-md border border-neutral-300 p-2 font-mono text-[13px]" onChange={(e) => set({ body: e.target.value })} /></label>
          <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Alamat gambar sampul dari Firebase Storage (opsional)</span>
            <input value={draft.coverImage} className="rounded-md border border-neutral-300 p-2" onChange={(e) => set({ coverImage: e.target.value })} /></label>
          <fieldset className="grid gap-1 text-sm">
            <legend className="text-xs text-neutral-600">Produk terkait ({draft.productIds.length}/{ARTICLE_LIMITS.products})</legend>
            <select value="" className="rounded-md border border-neutral-300 p-2" disabled={draft.productIds.length >= ARTICLE_LIMITS.products}
              onChange={(e) => e.target.value && set({ productIds: [...draft.productIds, e.target.value] })}>
              <option value="">Tambah produk…</option>
              {products.filter((p) => !draft.productIds.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <ul className="flex flex-wrap gap-1">
              {draft.productIds.map((id) => (
                <li key={id}><button type="button" onClick={() => set({ productIds: draft.productIds.filter((x) => x !== id) })}
                  className="rounded-full border border-neutral-300 px-2 py-0.5 text-xs">{products.find((p) => p.id === id)?.name ?? id} ✕</button></li>
              ))}
            </ul>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Status</span>
              <select value={draft.status} className="rounded-md border border-neutral-300 p-2" onChange={(e) => set({ status: e.target.value === 'published' ? 'published' : 'draft' })}>
                <option value="draft">Draf</option><option value="published">Terbit</option>
              </select></label>
            <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Waktu terbit (WIB)</span>
              <input type="datetime-local" value={toWibInput(Math.floor(draft.publishAt / 1000))} className="rounded-md border border-neutral-300 p-2"
                onChange={(e) => { const s = fromWibInput(e.target.value); if (Number.isFinite(s)) set({ publishAt: s * 1000 }); }} /></label>
          </div>
          {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Simpan</button>
            <button type="button" onClick={() => { setDraft(null); setEditing(null); }} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm">Tutup</button>
            {editing && draft.status === 'published' && <Link href={`/artikel/${editing}`} className="self-center text-sm text-accent underline">Lihat</Link>}
          </div>
        </form>
      )}
      {!draft && message && <p role={message.ok ? 'status' : 'alert'} className="text-sm text-red-700">{message.text}</p>}

      {rows === null && <p role="status" className="text-sm text-neutral-500">Memuat artikel…</p>}
      {rows && rows.length === 0 && <p className="text-sm text-neutral-600">Belum ada artikel.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {rows.map((row) => (
            <li key={row.slug} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span>
                <span className="font-medium text-neutral-900">{row.title || row.slug}</span>
                <span className="block text-xs text-neutral-500">
                  {row.status !== 'published' ? 'Draf' : isLive(row, now) ? 'Terbit' : `Terjadwal ${toWibInput(Math.floor(row.publishAt / 1000)).replace('T', ' ')} WIB`}
                </span>
              </span>
              <span className="flex gap-2">
                <button type="button" onClick={() => open(row.slug)} className="rounded-md border border-neutral-300 px-2 py-1 text-xs">Ubah</button>
                <button type="button" onClick={() => remove(row.slug)} className="rounded-md border border-neutral-300 px-2 py-1 text-xs">Hapus</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
