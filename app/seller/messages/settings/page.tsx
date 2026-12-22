'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { saveChatSettings, useChatSettings } from '@/lib/data/chatSettings';
import { saveAiEnabled, useAiEnabled } from '@/lib/data/aiAssist';
import { FieldRow, FormCard, SwitchRow, boxInput, inlineInput } from '@/components/seller/product/FormUi';
import { ErrorNote, Loading } from '@/components/seller/SellerUi';
import { CHAT_TEXT_MAX, DAY_NAMES, DEFAULT_CHAT, FAQ_MAX, FAQ_QUESTION_MAX, checkChatSettings, type ChatSettings } from '@/lib/chat/settings';

export default function ChatSettingsPage() {
  const { hasRole, isOwner, loading } = useRole();
  const { settings, error } = useChatSettings();
  if (loading || settings === undefined) return <Loading />;
  if (!hasRole('customer_support')) return <p className="text-neutral-700">Pengaturan chat hanya untuk owner dan staf layanan pelanggan.</p>;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  return <Form initial={settings ?? DEFAULT_CHAT} isOwner={isOwner} />;
}

const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const toMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

/** Saved at once, apart from the form: only the owner may switch it. */
function AiCard() {
  const { enabled } = useAiEnabled();
  const [error, setError] = useState('');
  return (
    <FormCard label="Bantuan AI">
      <SwitchRow title="Bantuan AI untuk staf" detail="Menyusun konsep balasan chat dan menjawab pertanyaan di Asisten Penjual. Langsung tersimpan." checked={enabled === true}
        onChange={(on) => { setError(''); saveAiEnabled(on).catch(() => setError('Belum tersimpan. Coba lagi.')); }} />
      <p className="px-3 pb-3 text-xs text-neutral-600">Staf selalu memeriksa konsepnya sebelum mengirim. Isi chat, data pesanan, dan produk diproses Google; nama, nomor, dan alamat akun pembeli tidak ikut dikirim.</p>
      {error && <p role="alert" className="px-3 pb-3 text-sm text-red-700">{error}</p>}
    </FormCard>
  );
}

function Form({ initial, isOwner }: { initial: ChatSettings; isOwner: boolean }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = (patch: Partial<ChatSettings>) => { setMessage(null); setForm((current) => ({ ...current, ...patch })); };
  const editFaq = (index: number, patch: { q?: string; a?: string }) => edit({ faq: form.faq.map((f, i) => (i === index ? { ...f, ...patch } : f)) });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const problem = checkChatSettings(form);
    if (problem) { setMessage({ ok: false, text: problem }); return; }
    setBusy(true);
    try {
      await saveChatSettings(form);
      setMessage({ ok: true, text: 'Pengaturan chat tersimpan.' });
    } catch {
      setMessage({ ok: false, text: 'Belum tersimpan. Periksa koneksi lalu coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  const area = (label: string, value: string, onChange: (value: string) => void) => (
    <label className="block px-3 py-3 text-xs text-neutral-600">{label}
      <textarea value={value} rows={3} maxLength={CHAT_TEXT_MAX} onChange={(e) => onChange(e.target.value)} className={`${boxInput} mt-1 py-2`} /></label>
  );
  return (
    <form onSubmit={save} className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Pengaturan chat</h1>
      <FormCard label="Jam kerja">
        <fieldset className="px-3 py-3"><legend className="float-left mb-2 w-full text-[15px] text-neutral-900">Hari kerja</legend>
          <div className="clear-both flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 0].map((day) => {
            const on = form.days.includes(day);
            return <button key={day} type="button" aria-pressed={on} onClick={() => edit({ days: on ? form.days.filter((d) => d !== day) : [...form.days, day] })}
              className={`min-h-9 rounded-full border px-3 text-sm ${on ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-neutral-300 text-neutral-700'}`}>{DAY_NAMES[day]}</button>;
          })}</div></fieldset>
        <FieldRow title="Buka (WIB)"><input type="time" required value={toTime(form.open)} onChange={(e) => edit({ open: toMinutes(e.target.value) })} className={inlineInput} /></FieldRow>
        <FieldRow title="Tutup (WIB)"><input type="time" required value={toTime(form.close)} onChange={(e) => edit({ close: toMinutes(e.target.value) })} className={inlineInput} /></FieldRow>
      </FormCard>
      <FormCard label="Balasan otomatis">
        <SwitchRow title="Balasan otomatis" detail="Terkirim sekali sehari saat pembeli mulai chat di jam kerja" checked={form.welcomeOn} onChange={(welcomeOn) => edit({ welcomeOn })} />
        {form.welcomeOn && area('Isi balasan', form.welcomeText, (welcomeText) => edit({ welcomeText }))}
        <SwitchRow title="Balasan di luar jam kerja" detail="Terkirim sekali setiap toko tutup" checked={form.awayOn} onChange={(awayOn) => edit({ awayOn })} />
        {form.awayOn && area('Isi balasan di luar jam kerja', form.awayText, (awayText) => edit({ awayText }))}
      </FormCard>
      <FormCard label="Pertanyaan umum">
        <SwitchRow title="Pertanyaan umum" detail="Pembeli mengetuk pertanyaan dan langsung mendapat jawaban" checked={form.faqOn} onChange={(faqOn) => edit({ faqOn })} />
        {form.faqOn && form.faq.map((entry, index) => (
          <div key={index} className="grid gap-2 px-3 py-3">
            <div className="flex gap-2"><input value={entry.q} maxLength={FAQ_QUESTION_MAX} aria-label={`Pertanyaan ${index + 1}`} placeholder="Apakah bisa COD?" onChange={(e) => editFaq(index, { q: e.target.value })} className={boxInput} />
              <button type="button" aria-label={`Hapus pertanyaan ${index + 1}`} onClick={() => edit({ faq: form.faq.filter((_, i) => i !== index) })} className="flex size-11 shrink-0 items-center justify-center text-neutral-600"><Trash2 size={18} aria-hidden="true" /></button></div>
            <textarea value={entry.a} rows={2} maxLength={CHAT_TEXT_MAX} aria-label={`Jawaban ${index + 1}`} placeholder="Tulis jawabannya" onChange={(e) => editFaq(index, { a: e.target.value })} className={`${boxInput} py-2`} />
          </div>
        ))}
        {form.faqOn && form.faq.length < FAQ_MAX && <button type="button" onClick={() => edit({ faq: [...form.faq, { q: '', a: '' }] })} className="flex min-h-12 w-full items-center justify-center gap-2 text-sm text-accent"><Plus size={16} aria-hidden="true" />Tambah pertanyaan ({form.faq.length}/{FAQ_MAX})</button>}
      </FormCard>
      {isOwner && <AiCard />}
      <p className="px-1 text-xs text-neutral-600">Balasan otomatis tidak dihitung sebagai chat yang sudah dibalas. Pesan pembeli tetap menunggu jawaban staf.</p>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-xl p-3 text-sm ${message.ok ? 'bg-accent-soft text-accent' : 'bg-red-50 text-red-800'}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="min-h-12 rounded-lg bg-accent text-base font-medium text-white disabled:opacity-40">{busy ? 'Menyimpan…' : 'Simpan'}</button>
    </form>
  );
}
