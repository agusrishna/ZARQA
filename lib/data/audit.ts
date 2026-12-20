'use client';

import { useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export const AUDIT_PAGE = 50;

export interface AuditEntry {
  id: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  changes: { field: string; before: string; after: string }[];
  createdMs?: number;
}

export function useAuditLog(target: string | null, pages: number, refresh: number) {
  const key = `${target ?? 'all'}:${pages}:${refresh}`;
  const [state, setState] = useState<{ key?: string; entries?: AuditEntry[]; more?: boolean; error?: string }>({});
  useEffect(() => {
    let active = true;
    const size = pages * AUDIT_PAGE;
    const base = collection(db, 'zarqa_audit');
    const q = target
      ? query(base, where('targetType', '==', target), orderBy('createdAt', 'desc'), limit(size + 1))
      : query(base, orderBy('createdAt', 'desc'), limit(size + 1));
    getDocs(q).then((snap) => {
      if (!active) return;
      setState({
        key,
        more: snap.docs.length > size,
        entries: snap.docs.slice(0, size).map((d) => {
          const data = d.data();
          return {
            id: d.id,
            actorUid: String(data.actorUid ?? ''),
            action: String(data.action ?? ''),
            targetType: String(data.targetType ?? ''),
            targetId: String(data.targetId ?? ''),
            summary: String(data.summary ?? ''),
            changes: Array.isArray(data.changes) ? data.changes : [],
            createdMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : undefined,
          };
        }),
      });
    }).catch(() => { if (active) setState({ key, error: 'Log audit belum dapat dimuat.' }); });
    return () => { active = false; };
  }, [key, target, pages]);
  return state.key === key ? state : {};
}
