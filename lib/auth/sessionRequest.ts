const MAX_BODY_BYTES = 8192;

export class InvalidSessionRequest extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

function firstHeaderValue(request: Request, name: string): string | undefined {
  return request.headers.get(name)?.split(',', 1)[0].trim().toLowerCase() || undefined;
}

// Behind App Hosting (Cloud Run) the server sees an internal request URL, so
// the public host comes from the proxy headers. A cross-site page cannot make
// the browser send its own origin together with our Host, so comparing the
// Origin host with the Host the browser addressed still blocks CSRF.
export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const requestUrl = new URL(request.url);
    if (origin === requestUrl.origin) return true;
    const originUrl = new URL(origin);
    const publicHost = firstHeaderValue(request, 'x-forwarded-host') ?? firstHeaderValue(request, 'host');
    const publicProtocol = firstHeaderValue(request, 'x-forwarded-proto') ?? requestUrl.protocol.replace(':', '');
    const protocol = originUrl.protocol.replace(':', '');
    return Boolean(publicHost) && originUrl.host === publicHost &&
      originUrl.origin === origin && (protocol === publicProtocol || protocol === 'https');
  } catch {
    return false;
  }
}

export async function readSessionIdToken(request: Request): Promise<string> {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    throw new InvalidSessionRequest(415, 'JSON is required');
  }
  const reportedLength = request.headers.get('content-length');
  if (reportedLength && Number(reportedLength) > MAX_BODY_BYTES) {
    throw new InvalidSessionRequest(413, 'Request is too large');
  }
  if (!request.body) throw new InvalidSessionRequest(400, 'idToken is required');

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new InvalidSessionRequest(413, 'Request is too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new InvalidSessionRequest(400, 'Invalid JSON');
  }
  const idToken = payload && typeof payload === 'object' && 'idToken' in payload
    ? payload.idToken : null;
  if (typeof idToken !== 'string' || idToken.length === 0 || idToken.length > 7500) {
    throw new InvalidSessionRequest(400, 'idToken is required');
  }
  return idToken;
}
