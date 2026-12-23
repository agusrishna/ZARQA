'use client';

import { useSyncExternalStore } from 'react';

/**
 * The Seller Center opens in simple mode: rarely used shortcuts are left out.
 * Every page stays reachable by switching "Tampilkan semua menu" on in Saya.
 * Kept per device, not per account.
 */
const KEY = 'zarqa-seller-semua-menu';
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}

const showsAll = () => { try { return window.localStorage.getItem(KEY) === '1'; } catch { return false; } };

export function setShowAllMenus(all: boolean) {
  try { window.localStorage.setItem(KEY, all ? '1' : '0'); } catch { /* private window: the choice lasts until reload */ }
  listeners.forEach((listener) => listener());
}

export function useSimpleMode() {
  return !useSyncExternalStore(subscribe, showsAll, () => false);
}
