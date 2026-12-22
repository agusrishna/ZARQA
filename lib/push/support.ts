export type PushSupport = 'ready' | 'install' | 'denied' | 'unsupported';
export interface PushBrowser { worker: boolean; push: boolean; permission?: string; ios: boolean; installed: boolean }

/** iPhone and iPad allow push only for a site opened from the Home Screen. */
export function pushSupport({ worker, push, permission, ios, installed }: PushBrowser): PushSupport {
  if (ios && !installed) return 'install';
  if (!worker || !push || permission === undefined) return 'unsupported';
  return permission === 'denied' ? 'denied' : 'ready';
}

export type PushAudience = 'buyer' | 'staff';

/** The document id firestore.rules expects for a device. */
export async function deviceId(token: string, audience: PushAudience) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return `${[...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}-${audience}`;
}
