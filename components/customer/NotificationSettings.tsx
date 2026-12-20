'use client';

import { useState } from 'react';
import { NOTICE_KIND_OPTIONS, saveMutedNoticeKinds, savePromotionsOptIn, useMutedNoticeKinds, usePromotionsOptIn } from '@/lib/data/notifications';

export function NotificationSettings({ uid }: { uid: string }) {
  const { muted, error } = useMutedNoticeKinds(uid);
  const promotions = usePromotionsOptIn(uid);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  async function toggle(kind: string, enabled: boolean) {
    if (!muted) return;
    const next = enabled ? muted.filter((item) => item !== kind) : [...new Set([...muted, kind])];
    setSaving(true);
    setSaveError('');
    try {
      await saveMutedNoticeKinds(uid, next);
    } catch {
      setSaveError('Pengaturan belum tersimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  async function togglePromotions(enabled: boolean) {
    setSaving(true);
    setSaveError('');
    try {
      await savePromotionsOptIn(uid, enabled);
    } catch {
      setSaveError('Pengaturan belum tersimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-lg border border-neutral-200 bg-white p-3 text-sm">
      <summary className="cursor-pointer font-medium text-neutral-900">Pengaturan notifikasi</summary>
      {error ? (
        <p role="alert" className="mt-2 text-red-700">{error}</p>
      ) : !muted ? (
        <p role="status" className="mt-2 text-neutral-500">Memuat pengaturan…</p>
      ) : (
        <fieldset className="mt-2 grid gap-2" disabled={saving}>
          <legend className="sr-only">Jenis notifikasi yang ingin diterima</legend>
          {NOTICE_KIND_OPTIONS.map((option) => (
            <label key={option.kind} className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={!muted.includes(option.kind)}
                onChange={(event) => toggle(option.kind, event.target.checked)} />
              <span>
                <span className="font-medium text-neutral-900">{option.label}</span>
                <span className="block text-xs text-neutral-500">{option.hint}</span>
              </span>
            </label>
          ))}
          <label className="flex items-start gap-2 border-t border-neutral-200 pt-2">
            <input type="checkbox" className="mt-1" checked={promotions === true} disabled={promotions === undefined}
              onChange={(event) => togglePromotions(event.target.checked)} />
            <span>
              <span className="font-medium text-neutral-900">Promosi dan kabar koleksi</span>
              <span className="block text-xs text-neutral-500">Pengumuman dari ZARQA, paling banyak sekali sehari. Matikan kapan saja.</span>
            </span>
          </label>
          <p className="text-xs text-neutral-500">Berlaku untuk notifikasi baru. Status pesanan tetap terlihat di halaman pesanan.</p>
        </fieldset>
      )}
      {saveError && <p role="alert" className="mt-2 text-red-700">{saveError}</p>}
    </details>
  );
}
