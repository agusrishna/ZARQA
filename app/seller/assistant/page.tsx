'use client';

import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronRight, LifeBuoy, SendHorizontal } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { askGuide, useAiEnabled } from '@/lib/data/aiAssist';
import { HELP_GROUPS, HELP_TOPICS, helpForGroup, searchHelp, type HelpTopic } from '@/lib/seller/help';
import { PillButton, PillRow, TabButton } from '@/components/seller/SellerUi';

interface Entry { id: number; question: string; topic?: HelpTopic; matches?: HelpTopic[]; ai?: string }

const QUICK = ['Cetak resi', 'Stok menipis', 'Flash sale', 'Pencairan dana', 'Retur'];

function Assistant() {
  const { user } = useAuth();
  const topicId = useSearchParams().get('topik');
  const linked = HELP_TOPICS.find((t) => t.id === topicId);
  const [group, setGroup] = useState<string>('recommended');
  const [entries, setEntries] = useState<Entry[]>(() => (linked ? [{ id: 0, question: linked.question, topic: linked }] : []));
  const [text, setText] = useState('');
  const { enabled: aiOn } = useAiEnabled();
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (entries.length) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [entries]);

  const add = (entry: Omit<Entry, 'id'>) => setEntries((all) => [...all, { ...entry, id: all.length }]);

  async function ask(question: string) {
    const clean = question.trim();
    if (!clean) return;
    const matches = searchHelp(clean);
    if (aiOn && !busy) {
      setText('');
      setBusy(true);
      try {
        const { text: ai, topic } = await askGuide(clean);
        add({ question: clean, ai, topic: HELP_TOPICS.find((t) => t.id === topic) });
        return;
      } catch {
        // The written guides still answer.
      } finally {
        setBusy(false);
      }
    }
    add(matches.length === 1 ? { question: clean, topic: matches[0] } : { question: clean, matches });
    setText('');
  }

  const name = user?.displayName?.split(' ')[0];
  return (
    <div className="mx-auto max-w-2xl pb-28 lg:pb-24">
      <h1 className="sr-only">Asisten Penjual</h1>
      <div className="flex items-center gap-3 px-1 py-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-accent text-white"><LifeBuoy size={24} aria-hidden="true" /></span>
        <div><p className="text-lg font-semibold text-neutral-900">Halo{name ? `, ${name}` : ''}!</p><p className="text-sm text-neutral-600">Pilih pertanyaan atau cari panduan tokomu.</p></div>
      </div>

      <section aria-label="Pertanyaan umum" className="rounded-xl bg-white">
        <div role="tablist" className="flex overflow-x-auto border-b border-neutral-100 [scrollbar-width:none]">
          {HELP_GROUPS.map((g) => <TabButton key={g.id} active={group === g.id} onClick={() => setGroup(g.id)}>{g.label}</TabButton>)}
        </div>
        <ul className="px-4">
          {helpForGroup(group).map((topic) => (
            <li key={topic.id} className="border-b border-neutral-100 last:border-b-0">
              <button type="button" onClick={() => add({ question: topic.question, topic })} className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm text-neutral-900">
                {topic.question}<ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div aria-live="polite" className="mt-3 grid gap-3">
        {entries.map((entry) => (
          <div key={entry.id} className="grid gap-2">
            <p className="max-w-[85%] justify-self-end rounded-2xl rounded-br-sm bg-accent px-4 py-2 text-sm text-white">{entry.question}</p>
            <div className="max-w-[90%] rounded-2xl rounded-bl-sm bg-white px-4 py-3 text-sm text-neutral-800">
              {entry.ai ? (
                <><p className="whitespace-pre-line">{entry.ai}</p>
                  {entry.topic && <Link href={entry.topic.href} className="mt-2 inline-block font-semibold text-accent">{entry.topic.action} ›</Link>}
                  <p className="mt-2 text-xs text-neutral-600">Dijawab AI dari panduan ZARQA. Bisa keliru.</p></>
              ) : entry.topic ? (
                <><p>{entry.topic.answer}</p><Link href={entry.topic.href} className="mt-2 inline-block font-semibold text-accent">{entry.topic.action} ›</Link></>
              ) : entry.matches?.length ? (
                <><p>Mungkin ini yang kamu cari:</p>
                  <ul className="mt-1">{entry.matches.map((topic) => <li key={topic.id}><button type="button" onClick={() => add({ question: topic.question, topic })} className="py-1.5 text-left font-medium text-accent">{topic.question}</button></li>)}</ul></>
              ) : <p>Belum ada panduan untuk itu. Coba kata lain, misalnya “resi”, “voucher”, atau “stok”.</p>}
            </div>
          </div>
        ))}
        {busy && <p role="status" className="px-1 text-sm text-neutral-600">Mencari jawaban…</p>}
        <div ref={end} className="scroll-mb-40" />
      </div>

      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t border-neutral-200 bg-neutral-100 px-3 py-2 lg:bottom-0">
        <div className="mx-auto grid grid-cols-1 max-w-2xl gap-2">
          <PillRow label="Pencarian cepat">{QUICK.map((q) => <PillButton key={q} active={false} onClick={() => void ask(q)}>{q}</PillButton>)}</PillRow>
          <form onSubmit={(event) => { event.preventDefault(); void ask(text); }} className="flex items-center gap-2 rounded-full bg-white py-1 pl-4 pr-1">
            <label className="min-w-0 flex-1"><span className="sr-only">Cari panduan</span>
              <input value={text} onChange={(event) => setText(event.target.value)} maxLength={120} placeholder="Cari panduan, misalnya cetak resi" className="w-full bg-transparent py-2 text-base text-neutral-900 outline-none" />
            </label>
            <button type="submit" disabled={busy || !text.trim()} aria-label="Cari" className="flex size-10 items-center justify-center rounded-full bg-accent text-white disabled:opacity-40"><SendHorizontal size={18} aria-hidden="true" /></button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function SellerAssistantPage() {
  return <Suspense fallback={null}><Assistant /></Suspense>;
}
