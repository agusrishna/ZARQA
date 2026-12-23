'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { FEE_TYPES, feeForm, parseFees, type FeeForm, type FeeRates as Rates } from '@/lib/seller/feeRates';
import { Card, CardTitle, ErrorNote, Loading } from '@/components/seller/SellerUi';

const ref = () => doc(db, 'zarqa_settings', 'fees');

export function FeeRates() {
  const { data, isError, refetch } = useQuery({ queryKey: ['fee-rates'], queryFn: async () => ((await getDoc(ref())).data()?.rates ?? {}) as Rates });
  if (isError) return <ErrorNote onRetry={() => { void refetch(); }}>Tarif biaya belum dapat dimuat.</ErrorNote>;
  if (!data) return <Loading>Memuat tarif…</Loading>;
  return <Form saved={data} />;
}

function Form({ saved }: { saved: Rates }) {
  const queries = useQueryClient();
  const [form, setForm] = useState<FeeForm>(() => feeForm(saved));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const field = 'mt-1 min-h-10 w-full min-w-0 rounded-md border border-neutral-300 px-2';

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = parseFees(form);
    if ('error' in parsed) return setMessage({ ok: false, text: parsed.error });
    setBusy(true);
    try {
      await setDoc(ref(), { rates: parsed.rates, updatedAt: serverTimestamp() });
      setMessage({ ok: true, text: 'Tarif disimpan. Berlaku untuk pembayaran berikutnya.' });
      void queries.invalidateQueries({ queryKey: ['fee-rates'] });
    } catch {
      setMessage({ ok: false, text: 'Tarif belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card label="Tarif biaya Midtrans">
      <CardTitle>Tarif biaya Midtrans</CardTitle>
      <p className="mt-1 text-xs text-neutral-600">Salin tarif dari dashboard Midtrans milikmu, termasuk PPN. Yang dikosongkan tidak dicatat otomatis.</p>
      <form onSubmit={save} className="mt-3 grid gap-2 text-sm text-neutral-700">
        {FEE_TYPES.map(({ id, label }) => (
          <fieldset key={id} className="grid grid-cols-[1fr_6rem_5rem] items-end gap-2">
            <legend className="sr-only">{label}</legend>
            <span aria-hidden className="pb-2">{label}</span>
            <label><span className="text-xs text-neutral-600">Rupiah</span><input inputMode="numeric" aria-label={`${label}, biaya tetap rupiah`} value={form[id].flat} onChange={(e) => { setForm({ ...form, [id]: { ...form[id], flat: e.target.value } }); setMessage(null); }} className={field} /></label>
            <label><span className="text-xs text-neutral-600">Persen</span><input inputMode="decimal" aria-label={`${label}, biaya persen`} value={form[id].percent} onChange={(e) => { setForm({ ...form, [id]: { ...form[id], percent: e.target.value } }); setMessage(null); }} className={field} /></label>
          </fieldset>
        ))}
        <button type="submit" disabled={busy} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50 sm:justify-self-start">{busy ? 'Menyimpan…' : 'Simpan tarif'}</button>
      </form>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${message.ok ? 'text-accent' : 'text-red-700'}`}>{message.text}</p>}
    </Card>
  );
}
