export const MAX_TOP_PICKS = 8;
export const TOP_PICKS_TITLE_MAX = 40;

export interface TopPicks { title: string; productIds: string[] }

export const DEFAULT_TOP_PICKS: TopPicks = { title: 'Pilihan ZARQA', productIds: [] };

export function parseTopPicks(value: unknown): TopPicks {
  const data = (value ?? {}) as Record<string, unknown>;
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const ids = Array.isArray(data.productIds) ? data.productIds.filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)) : [];
  return {
    title: title && title.length <= TOP_PICKS_TITLE_MAX ? title : DEFAULT_TOP_PICKS.title,
    productIds: [...new Set(ids)].slice(0, MAX_TOP_PICKS),
  };
}

/** Adds at the end or removes; a full list stays as it is. */
export function togglePick(ids: string[], id: string) {
  if (ids.includes(id)) return ids.filter((other) => other !== id);
  return ids.length >= MAX_TOP_PICKS ? ids : [...ids, id];
}

export function movePickUp(ids: string[], id: string) {
  const at = ids.indexOf(id);
  if (at < 1) return ids;
  const next = [...ids];
  [next[at - 1], next[at]] = [next[at], next[at - 1]];
  return next;
}
