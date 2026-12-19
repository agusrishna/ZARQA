import {
  documentId, endBefore, limit, limitToLast, orderBy, query, startAfter, Timestamp,
  type CollectionReference, type QueryConstraint, type QueryDocumentSnapshot,
} from 'firebase/firestore';

const pageSize = 20;
type Cursor = [Timestamp | number | null, string];

function parseCursor(raw?: string | null): Cursor | null {
  if (!raw || raw.length > 2048) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 4) return null;
    const [kind, value, nanos, id] = parsed;
    if (typeof id !== 'string' || !id || id.includes('/') || id === '.' || id === '..') return null;
    if (kind === 'number' && typeof value === 'number' && Number.isFinite(value)) return [value, id];
    if (kind === 'timestamp' && Number.isInteger(value) && Number.isInteger(nanos)) {
      return [new Timestamp(value, nanos), id];
    }
    if (kind === 'null' && value === null) return [null, id];
  } catch {
    // An invalid or obsolete cursor opens the first page.
  }
  return null;
}

function encodeCursor(snapshot: QueryDocumentSnapshot | undefined): string {
  if (!snapshot) return '';
  const value = snapshot.get('createdAt');
  if (value instanceof Timestamp) return JSON.stringify(['timestamp', value.seconds, value.nanoseconds, snapshot.id]);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(['number', value, null, snapshot.id]);
  if (value === null) return JSON.stringify(['null', null, null, snapshot.id]);
  return '';
}

export function prepareOrderPage(
  source: CollectionReference, filters: QueryConstraint[],
  cursors: {after?: string | null; before?: string | null},
) {
  const before = parseCursor(cursors.before);
  const after = before ? null : parseCursor(cursors.after);
  const boundaries = before ? [endBefore(...before), limitToLast(pageSize+1)] :
    [...(after ? [startAfter(...after)] : []), limit(pageSize+1)];
  return {
    query: query(source, ...filters, orderBy('createdAt','desc'), orderBy(documentId(),'desc'), ...boundaries),
    before: Boolean(before), after: Boolean(after),
  };
}

export function orderPageResult(docs: QueryDocumentSnapshot[], page: {before: boolean; after: boolean}) {
  const extra = docs.length > pageSize;
  const visible = page.before ? docs.slice(-pageSize) : docs.slice(0,pageSize);
  return {
    visible,
    previous: (page.before ? extra : page.after) ? encodeCursor(visible[0]) : '',
    next: page.before || extra ? encodeCursor(visible.at(-1)) : '',
  };
}
