'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { aiErrorText } from '@/lib/data/aiAssist';
import { applyPromo, dismissPromo, planPromo, savePromoAiSettings, usePromoAiSettings, usePromoPlans } from '@/lib/data/promoPlans';
import { PLAN_STATE_LABEL, PROMO_AI_LIMITS, ROUNDS, checkPromoAi, planPrices, planState, type PromoAiNumber, type PromoAiSettings, type PromoPlan, type PromoRound } from '@/lib/seller/promoPlans';
import { formatWib } from '@/lib/storefront/campaigns';
import { FieldRow, FormCard, NumberInput, SwitchRow, inlineInput } from '@/components/seller/product/FormUi';
import { EmptyState, ErrorNote, Loading, Thumb } from '@/components/seller/SellerUi';

export default function PromoAiPage() {
  const { isOwner, loading } = useRole();
  const { settings, error } = usePromoAiSettings(isOwner);
  const { plans, error: plansError } = usePromoPlans(isOwner);
  const [now] = useState(() => Date.now());
  if (loading) return <Loading />;
  if (!isOwner) return <p className="text-sm text-neutral-700">Promo otomatis hanya untuk owner.</p>;
  const drafts = plans?.filter((plan) => planState(plan, now) === 'draft') ?? [];
  const others = plans?.filter((plan) => planState(plan, now) !== 'draft') ?? [];

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Promo otomatis</h1>
      <p className="px-1 text-sm text-neutral-700">AI memilih produk dan nama promo dari stok, penjualan, dan hasil promo sebelumnya. Harganya dihitung sistem, tidak pernah lewat batas yang kamu tentukan. Produk tanpa HPP tidak ikut.</p>
      {drafts.map((plan) => <Draft key={plan.id} plan={plan} />)}
      {error ? <ErrorNote>{error}</ErrorNote> : !settings ? <Loading /> : <Settings initial={settings} />}
      <section aria-label="Riwayat promo" className="grid gap-2">
        <h2 className="px-1 text-sm font-semibold text-neutral-900">Jadwal dan hasil</h2>
        {plansError ? <ErrorNote>{plansError}</ErrorNote> : !plans ? <Loading /> : others.length === 0
          ? <EmptyState title="Belum ada promo otomatis">Promo yang disetujui dan hasilnya muncul di sini.</EmptyState>
          : <ul className="grid gap-2">{others.map((plan) => <Row key={plan.id} plan={plan} now={now} />)}</ul>}
      </section>
    </div>
  );
}

function Draft({ plan }: { plan: PromoPlan }) {
  const [skip, setSkip] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = plan.items.length - skip.length;

  async function decide(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try { await action(); } catch (cause) { setError(aiErrorText(cause, 'Belum tersimpan. Coba lagi.')); } finally { setBusy(false); }
  }

  return (
    <section aria-label={`Rancangan ${plan.occasion}`} className="rounded-xl border border-accent bg-white p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-accent"><Sparkles size={14} aria-hidden="true" />{plan.occasion} · Perlu disetujui</p>
      <h2 className="mt-1 text-base font-semibold text-neutral-900">{plan.name}</h2>
      <p className="text-xs text-neutral-600">{formatWib(plan.startsAtMs / 1000)} sampai {formatWib(plan.endsAtMs / 1000)}</p>
      <p className="mt-2 text-sm text-neutral-700">{plan.reason}</p>
      <ul className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100">
        {plan.items.map((item) => {
          const on = !skip.includes(item.productId);
          const price = planPrices(item);
          return (
            <li key={item.productId}>
              <label className={`flex items-start gap-3 py-3 ${on ? '' : 'opacity-50'}`}>
                <input type="checkbox" checked={on} disabled={busy} onChange={() => setSkip(on ? [...skip, item.productId] : skip.filter((id) => id !== item.productId))} aria-label={`Ikutkan ${item.name}`} className="mt-4 size-5 accent-[#155448]" />
                <Thumb src={item.image} size={52} />
                <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 font-medium text-neutral-900">{item.name}</span>
                  <span className="block text-accent">{price.now} <s className="text-xs text-neutral-500">{price.before}</s></span>
                  <span className="block text-xs text-neutral-600">{Object.keys(item.prices).length} varian · {item.why}</span></span>
              </label>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy} onClick={() => void decide(() => dismissPromo(plan.id))} className="min-h-11 flex-1 rounded-lg border border-neutral-300 text-sm text-neutral-800 disabled:opacity-40">Tolak</button>
        <button type="button" disabled={busy || count === 0} onClick={() => void decide(() => applyPromo(plan.id, skip))} className="min-h-11 flex-[2] rounded-lg bg-accent text-sm font-medium text-white disabled:opacity-40">{busy ? 'Memproses…' : `Setujui ${count} produk`}</button>
      </div>
    </section>
  );
}

function Row({ plan, now }: { plan: PromoPlan; now: number }) {
  const state = planState(plan, now);
  const units = plan.measured ? plan.items.reduce((sum, item) => sum + (item.units ?? 0), 0) : null;
  const manage = (state === 'live' || state === 'scheduled') && (plan.kind === 'daily' ? '/seller/flash-sale' : '/seller/discounts');
  return (
    <li className="rounded-xl bg-white p-3 text-sm">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium text-neutral-900">{plan.name}</p>
        <p className="text-xs text-neutral-600">{plan.occasion} · {formatWib(plan.startsAtMs / 1000)} sampai {formatWib(plan.endsAtMs / 1000)}</p></div>
        <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${state === 'live' ? 'bg-accent text-white' : 'bg-neutral-100 text-neutral-700'}`}>{PLAN_STATE_LABEL[state]}</span></div>
      {state === 'skipped' ? <p className="mt-1 text-xs text-neutral-700">{plan.reason}</p>
        : <p className="mt-1 text-xs text-neutral-700">{plan.items.length} produk{units !== null && ` · ${units} terjual selama promo`}</p>}
      {manage && <Link href={manage} className="mt-1 inline-block text-xs font-medium text-accent">Ubah atau hentikan ›</Link>}
    </li>
  );
}

function Settings({ initial }: { initial: PromoAiSettings }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = (patch: Partial<PromoAiSettings>) => { setMessage(null); setForm((current) => ({ ...current, ...patch })); };
  const changed = (Object.keys(form) as Array<keyof PromoAiSettings>).some((key) => form[key] !== initial[key]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const problem = checkPromoAi(form);
    if (problem) { setMessage({ ok: false, text: problem }); return; }
    setBusy('save');
    try { await savePromoAiSettings(form); setMessage({ ok: true, text: 'Pengaturan promo otomatis tersimpan.' }); }
    catch { setMessage({ ok: false, text: 'Belum tersimpan. Periksa koneksi lalu coba lagi.' }); }
    finally { setBusy(''); }
  }

  async function plan(round: PromoRound) {
    setBusy(round);
    setMessage(null);
    try { await planPromo(round); window.scrollTo({ top: 0 }); }
    catch (cause) { setMessage({ ok: false, text: aiErrorText(cause, 'Rancangan belum bisa dibuat. Coba lagi.') }); }
    finally { setBusy(''); }
  }

  const number = (key: PromoAiNumber, title: string, unit: string, detail?: string) => (
    <FieldRow title={title} detail={detail}><NumberInput value={form[key]} onChange={(value) => edit({ [key]: value })} className={inlineInput} aria-label={`${title}, ${PROMO_AI_LIMITS[key][0]} sampai ${PROMO_AI_LIMITS[key][1]}`} /><span className="shrink-0 text-sm text-neutral-600">{unit}</span></FieldRow>
  );
  return (
    <form onSubmit={save} className="grid gap-3">
      <FormCard label="Putaran promo">{ROUNDS.map((round) => <SwitchRow key={round.id} title={round.title} detail={round.detail} checked={form[round.id]} onChange={(on) => edit({ [round.id]: on })} />)}
        <SwitchRow title="Langsung tayang" detail={form.auto ? 'Promo dijadwalkan tanpa menunggu persetujuanmu' : 'Mati: setiap rancangan menunggu persetujuanmu'} checked={form.auto} onChange={(auto) => edit({ auto })} />
      </FormCard>
      <FormCard label="Batas dari kamu">
        {number('maxPercent', 'Diskon paling besar', '%')}
        {number('minMargin', 'Untung paling kecil', '% dari HPP', 'Harga promo tidak akan di bawah HPP ditambah ini')}
        {number('maxProducts', 'Produk per promo', 'produk')}
      </FormCard>
      {form.daily && <FormCard label="Flash sale harian">
        {number('flashHour', 'Mulai pukul', '.00 WIB')}
        {number('flashHours', 'Lama', 'jam')}
        {number('flashQuota', 'Kuota per varian', 'unit')}
      </FormCard>}
      <p className="px-1 text-xs text-neutral-600">Rancangan dibuat mulai pukul 15.00 WIB sehari sebelum promo, dan kamu mendapat notifikasi. Yang tidak disetujui tidak tayang.</p>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-xl p-3 text-sm ${message.ok ? 'bg-accent-soft text-accent' : 'bg-red-50 text-red-800'}`}>{message.text}</p>}
      <button type="submit" disabled={busy !== '' || !changed} className="min-h-12 rounded-lg bg-accent text-base font-medium text-white disabled:opacity-40">{busy === 'save' ? 'Menyimpan…' : 'Simpan'}</button>
      <fieldset disabled={busy !== '' || changed} className="rounded-xl bg-white p-3"><legend className="sr-only">Buat rancangan sekarang</legend>
        <p className="text-sm text-neutral-900">Buat rancangan berikutnya sekarang</p>
        <p className="text-xs text-neutral-600">{changed ? 'Simpan pengaturannya dulu.' : 'Selalu menunggu persetujuanmu dulu.'}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">{ROUNDS.map((round) => <button key={round.id} type="button" onClick={() => void plan(round.id)} className="min-h-11 rounded-lg border border-accent text-sm text-accent disabled:opacity-40">{busy === round.id ? 'Menyusun…' : round.title}</button>)}</div>
      </fieldset>
    </form>
  );
}
