// A lost response must reuse the same order. Never persist address or phone in storage.
export async function submitCheckout<T, R>(
  uid: string, payload: T, send: (request: T & {requestId: string}) => Promise<R>
): Promise<R> {
  const bytes = new TextEncoder().encode(JSON.stringify([uid, payload]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const key = 'zarqa:checkout:' + Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
  const requestId = sessionStorage.getItem(key) ?? crypto.randomUUID();
  sessionStorage.setItem(key, requestId);
  const result = await send({ ...payload, requestId });
  sessionStorage.removeItem(key);
  return result;
}
