'use client';

import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { app, db } from '@/lib/firebase/client';
import { deviceId, pushSupport, type PushAudience } from './support';

const REFRESH_MS = 7 * 86_400_000;
const AUDIENCES: PushAudience[] = ['buyer', 'staff'];
const key = (audience: PushAudience) => `zarqa-push-${audience}`;
interface Saved { id: string; uid: string; at: number }

function saved(audience: PushAudience): Saved | null {
  try { return JSON.parse(localStorage.getItem(key(audience)) ?? 'null'); } catch { return null; }
}

export function readSupport() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return pushSupport({
    worker: 'serviceWorker' in navigator, push: 'PushManager' in window, permission: 'Notification' in window ? Notification.permission : undefined,
    ios, installed: window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  });
}

export const isDeviceOn = (uid: string, audience: PushAudience) => saved(audience)?.uid === uid && readSupport() === 'ready' && Notification.permission === 'granted';

async function register(uid: string, audience: PushAudience) {
  const { getMessaging, getToken } = await import('firebase/messaging');
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: await navigator.serviceWorker.ready });
  const id = await deviceId(token, audience);
  await setDoc(doc(db, 'zarqa_push_devices', id), { uid, token, staff: audience === 'staff', updatedAt: serverTimestamp() });
  const old = saved(audience);
  if (old && old.uid === uid && old.id !== id) await deleteDoc(doc(db, 'zarqa_push_devices', old.id)).catch(() => undefined);
  localStorage.setItem(key(audience), JSON.stringify({ id, uid, at: Date.now() } satisfies Saved));
}

/** Call from a tap: browsers ask for permission only then. False when the user said no. */
export async function turnOnDevice(uid: string, audience: PushAudience) {
  if (await Notification.requestPermission() !== 'granted') return false;
  await register(uid, audience);
  return true;
}

export async function turnOffDevice(audience: PushAudience) {
  const device = saved(audience);
  if (device) await deleteDoc(doc(db, 'zarqa_push_devices', device.id));
  localStorage.removeItem(key(audience));
}

/** Browsers replace tokens now and then, so a device in use registers again weekly. */
export async function refreshDevice(uid: string, audience: PushAudience) {
  if (isDeviceOn(uid, audience) && Date.now() - (saved(audience)?.at ?? 0) > REFRESH_MS) await register(uid, audience);
}

/** Before signing out, so the next person on this device gets no notices. Never blocks signing out. */
export async function forgetDevice() {
  await Promise.all(AUDIENCES.map((audience) => turnOffDevice(audience).catch(() => undefined)));
}
