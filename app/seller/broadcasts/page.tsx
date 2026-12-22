'use client';

import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { BROADCAST_LIMITS, nextAllowedAt, validateBroadcast } from '@/lib/content/broadcasts';

interface Row { id: string; title: string; status: string; recipients?: number; reason?: string; createdAt?: number }

const STATUS: Record<string, string> = { queued: 'Antre', sending: 'Mengirim', sent: 'Terkirim', rejected: 'Ditolak' };
const broadcastsRef = collection(db, 'zarqa_broadcasts');
const nowMs = () => Date.now();
const timeFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

export default function SellerBroadcastsPage() {
  const { user } = useAuth();
  const { isOwner, loading: roleLoading } = useRole();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [draft, setDraft] = useState({ title: '', body: '', link: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [now, setNow] = useState(nowMs);

  useEffect(() => {
    if (roleLoading || !isOwner) return;
    getDoc(doc(db, 'zarqa_settings', 'broadcast_state')).then((s) => setLastSentAt(s.data()?.lastSentAt?.toMillis?.() ?? null)).catch(() => {});
    return onSnapshot(query(broadcastsRef, orderBy('createdAt', 'desc'), limit(30)), (snap) => {
      setRows(snap.docs.map((d) => ({
        id: d.id, title: String(d.data().title ?? ''), status: String(d.data().status ?? ''),
        recipients: d.data().recipients, reason: d.data().reason, createdAt: d.data().createdAt?.toMillis?.(),
      })));
    }, () => setRows([]));
  }, [isOwner, roleLoading]);

  if (roleLoading) return <p role="status">Memuat…</p>;
  if (!isOwner) return <p className="text-sm text-neutral-700">Siaran hanya dapat dikirim owner.</p>;

  const nextAt = nextAllowedAt(lastSentAt);
  const waiting = nextAt > now;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const next = { title: draft.title.trim(), body: draft.body.trim(), link: draft.link.trim() };
    const problem = validateBroadcast(next);
    if (problem) return setMessage({ ok: false, text: problem });
    if (!window.confirm('Kirim siaran ini ke semua pembeli yang setuju menerima promosi? Siaran tidak dapat ditarik kembali.')) return;
    setBusy(true);
    setMessage(null);
    try {
      await addDoc(broadcastsRef, { ...next, status: 'queued', createdBy: user?.uid, createdAt: serverTimestamp() });
      setDraft({ title: '', body: '', link: '' });
      setNow(nowMs());
      setMessage({ ok: true, text: 'Siaran masuk antrean dan segera dikirim.' });
    } catch {
      setMessage({ ok: false, text: 'Siaran belum terkirim. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto grid grid-cols-1 max-w-3xl gap-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Siaran ke pembeli</h1>
        <p className="text-sm text-neutral-600">Pengumuman masuk ke kotak notifikasi pembeli yang menyalakan &quot;Promosi dan kabar koleksi&quot;. Paling banyak satu siaran per 24 jam. Belum lewat email atau WhatsApp.</p>
      </div>
      <form onSubmit={send} className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-4">
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Judul</span>
          <input value={draft.title} maxLength={BROADCAST_LIMITS.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="rounded-md border border-neutral-300 p-2" /></label>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Pesan ({draft.body.length}/{BROADCAST_LIMITS.body})</span>
          <textarea value={draft.body} maxLength={BROADCAST_LIMITS.body} rows={3} onChange={(e) => setDraft({ ...draft, body: e.target.value })} className="rounded-md border border-neutral-300 p-2" /></label>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Tautan halaman ZARQA (opsional), misalnya /kategori atau /artikel/koleksi-baru</span>
          <input value={draft.link} maxLength={BROADCAST_LIMITS.link} onChange={(e) => setDraft({ ...draft, link: e.target.value.toLowerCase() })} className="rounded-md border border-neutral-300 p-2" /></label>
        {waiting && <p className="text-sm text-amber-800">Siaran berikutnya bisa dikirim mulai {timeFormat.format(nextAt)} WIB.</p>}
        {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
        <button type="submit" disabled={busy || waiting} className="justify-self-start rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Kirim siaran</button>
      </form>
      {rows === null && <p role="status" className="text-sm text-neutral-500">Memuat riwayat…</p>}
      {rows && rows.length === 0 && <p className="text-sm text-neutral-600">Belum ada siaran.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
              <span>
                <span className="font-medium text-neutral-900">{row.title}</span>
                {row.createdAt && <span className="block text-xs text-neutral-500">{timeFormat.format(row.createdAt)} WIB</span>}
                {row.reason && <span className="block text-xs text-red-700">{row.reason}</span>}
              </span>
              <span className="text-right">
                {STATUS[row.status] ?? row.status}
                {row.status === 'sent' && <span className="block text-xs text-neutral-500">{(row.recipients ?? 0).toLocaleString('id-ID')} pembeli</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
