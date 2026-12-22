'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { createTemplate, deleteTemplate, updateTemplateText, useReplyTemplates } from '@/lib/data/replyTemplates';
import {
  PLACEHOLDERS, TEMPLATES_MAX, TEMPLATE_TEXT_MAX, TEMPLATE_TITLE_MAX, sortTemplates, validateTemplate, type ReplyTemplate,
} from '@/lib/chat/replyTemplates';

export default function ReplyTemplatesPage() {
  const { isStaff, loading } = useRole();
  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isStaff) return <p className="text-neutral-700">Halaman ini khusus staf.</p>;
  return <Templates />;
}

function TemplateForm({ initial, submitLabel, onSubmit, onCancel }: {
  initial: { title: string; text: string };
  submitLabel: string;
  onSubmit: (title: string, text: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [text, setText] = useState(initial.text);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = validateTemplate({ title, text });
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError('');
    try {
      await onSubmit(title, text);
      if (!onCancel) { setTitle(''); setText(''); }
    } catch {
      setError('Template belum tersimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-2">
      <label className="grid gap-1 text-sm font-medium text-neutral-900">Nama template
        <input required maxLength={TEMPLATE_TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)}
          className="rounded-md border border-neutral-300 px-3 py-2 font-normal" />
      </label>
      <label className="grid gap-1 text-sm font-medium text-neutral-900">Isi balasan
        <textarea required maxLength={TEMPLATE_TEXT_MAX} rows={4} value={text} onChange={(e) => setText(e.target.value)}
          className="rounded-md border border-neutral-300 px-3 py-2 font-normal" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving}
          className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40">
          {saving ? 'Menyimpan…' : submitLabel}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="text-sm underline">Batal</button>}
      </div>
    </form>
  );
}

function TemplateItem({ template }: { template: ReplyTemplate }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const topWords = Object.entries(template.words).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);

  async function remove() {
    if (!window.confirm(`Hapus template "${template.title}"? Kebiasaan yang sudah dipelajari ikut hilang.`)) return;
    setDeleting(true);
    try {
      await deleteTemplate(template.id);
    } catch {
      setError('Template belum terhapus. Coba lagi.');
      setDeleting(false);
    }
  }

  if (editing) {
    return (
      <li className="p-3">
        <TemplateForm initial={template} submitLabel="Simpan" onCancel={() => setEditing(false)}
          onSubmit={async (title, text) => { await updateTemplateText(template.id, title, text); setEditing(false); }} />
      </li>
    );
  }
  return (
    <li className="grid gap-1 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-medium text-neutral-900">{template.title}</p>
        <div className="flex gap-3 text-sm">
          <button type="button" onClick={() => setEditing(true)} className="underline">Ubah</button>
          <button type="button" onClick={remove} disabled={deleting} className="text-red-700 underline disabled:opacity-50">
            {deleting ? 'Menghapus…' : 'Hapus'}
          </button>
        </div>
      </div>
      <p className="whitespace-pre-wrap text-sm text-neutral-700">{template.text}</p>
      <p className="text-xs text-neutral-500">
        Dipakai {template.uses} kali{topWords.length > 0 && ` · sering untuk: ${topWords.join(', ')}`}
      </p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </li>
  );
}

function Templates() {
  const { templates, error } = useReplyTemplates(true);
  const full = (templates?.length ?? 0) >= TEMPLATES_MAX;

  return (
    <section className="mx-auto grid grid-cols-1 max-w-3xl gap-4">
      <div>
        <Link href="/seller/messages" className="text-sm text-accent underline">← Pesan pembeli</Link>
        <h1 className="mt-1 text-xl font-semibold text-neutral-900 max-lg:sr-only">Template balasan</h1>
        <p className="text-sm text-neutral-600">
          Saran di panel pesan belajar dari kebiasaan staf: template yang dikirim untuk pertanyaan dan status pesanan
          tertentu akan disarankan lagi untuk pertanyaan serupa. Isi otomatis: {PLACEHOLDERS.join(', ')}.
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!templates && !error && <p role="status" className="text-sm text-neutral-500">Memuat template…</p>}
      {templates && templates.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {sortTemplates(templates).map((template) => <TemplateItem key={template.id} template={template} />)}
        </ul>
      )}
      {templates && templates.length === 0 && <p className="text-sm text-neutral-600">Belum ada template.</p>}
      <div className="rounded-lg border border-neutral-200 bg-white p-3">
        <h2 className="mb-2 font-medium text-neutral-900">Tambah template</h2>
        {full
          ? <p className="text-sm text-neutral-600">Sudah {TEMPLATES_MAX} template. Hapus yang jarang dipakai untuk menambah yang baru.</p>
          : <TemplateForm initial={{ title: '', text: '' }} submitLabel="Tambah" onSubmit={async (title, text) => { await createTemplate(title, text); }} />}
      </div>
    </section>
  );
}
