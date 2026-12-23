'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Download, X } from 'lucide-react';

/** Chrome's install offer; not part of the standard DOM types. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const KEY = 'zarqa-pasang-ditutup';
const QUIET_MS = 30 * 24 * 60 * 60 * 1000;
// Only the two home screens, where the card covers nothing someone is in the middle of.
const PAGES = ['/', '/seller/dashboard'];

const recentlyClosed = () => { try { return Date.now() - Number(window.localStorage.getItem(KEY) ?? 0) < QUIET_MS; } catch { return true; } };

/** Registers the service worker and offers to put the app on the Home Screen. */
export function PwaSetup() {
  const pathname = usePathname();
  const [offer, setOffer] = useState<InstallPromptEvent | 'ios' | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      // Without it the app simply works as a normal website.
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
    }
    if (recentlyClosed() || window.matchMedia('(display-mode: standalone)').matches) return;
    const keep = (event: Event) => { event.preventDefault(); setOffer(event as InstallPromptEvent); };
    const done = () => setOffer(null);
    window.addEventListener('beforeinstallprompt', keep);
    window.addEventListener('appinstalled', done);
    // iPhone has no install event; Safari users are told where the button is.
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios|instagram|fban|line\//i.test(navigator.userAgent);
    const later = ios ? window.setTimeout(() => setOffer('ios'), 4000) : undefined;
    return () => {
      window.removeEventListener('beforeinstallprompt', keep);
      window.removeEventListener('appinstalled', done);
      window.clearTimeout(later);
    };
  }, []);

  if (!offer || !PAGES.includes(pathname)) return null;

  function close() {
    try { window.localStorage.setItem(KEY, String(Date.now())); } catch { /* private window */ }
    setOffer(null);
  }

  async function install(event: InstallPromptEvent) {
    await event.prompt();
    if ((await event.userChoice).outcome === 'accepted') setOffer(null); else close();
  }

  return (
    <aside aria-label="Pasang aplikasi" className="page-in fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-lg print:hidden">
      <Download size={22} aria-hidden="true" className="shrink-0 text-accent" />
      <p className="min-w-0 flex-1 text-sm text-neutral-900">
        {offer === 'ios' ? 'Pasang ZARQA: tekan tombol Bagikan, lalu "Tambah ke Layar Utama".' : 'Pasang ZARQA di layar utama supaya lebih cepat dibuka.'}
      </p>
      {offer !== 'ios' && <button type="button" onClick={() => void install(offer)} className="min-h-11 shrink-0 rounded-lg bg-accent px-4 text-sm font-semibold text-white">Pasang</button>}
      <button type="button" onClick={close} aria-label="Tutup ajakan pasang" className="flex size-11 shrink-0 items-center justify-center text-neutral-600"><X size={18} aria-hidden="true" /></button>
    </aside>
  );
}
