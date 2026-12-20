'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, BellRing } from 'lucide-react';
import { setStockAlert, useStockAlerts } from '@/lib/data/stockAlerts';

// Lets a buyer ask to be told when a sold-out size of the chosen colour is back.
export function RestockAlerts({ uid, productId, soldOut }: { uid?: string; productId: string; soldOut: Array<{ sku: string; size: string }> }) {
  const waiting = useStockAlerts(uid, productId);
  const [error, setError] = useState('');
  if (soldOut.length === 0) return null;
  if (!uid) {
    return <p className="mb-4 text-xs text-neutral-600">Ukuran habis? <Link href="/login" className="text-accent underline">Masuk</Link> untuk dikabari saat tersedia lagi.</p>;
  }
  async function toggle(sku: string, on: boolean) {
    setError('');
    try { await setStockAlert(uid as string, productId, sku, on); } catch { setError('Pengingat belum tersimpan. Coba lagi.'); }
  }
  return (
    <div className="mb-4">
      <p className="mb-1 text-xs text-neutral-600">Ukuran habis. Kabari saya saat tersedia:</p>
      <div className="flex flex-wrap gap-2">
        {soldOut.map(({ sku, size }) => {
          const on = waiting.includes(sku);
          return (
            <button key={sku} type="button" aria-pressed={on} onClick={() => toggle(sku, !on)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${on ? 'border-accent bg-accent/10 text-accent' : 'border-neutral-300 text-neutral-700'}`}>
              {on ? <BellRing size={12} aria-hidden="true" /> : <Bell size={12} aria-hidden="true" />} {size}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
