// Owner-written articles. The body is plain text: blank lines split
// paragraphs, "## " starts a heading and "- " a list item. No HTML is ever
// rendered from it.
export const ARTICLE_LIMITS = { title: 120, excerpt: 240, body: 20_000, products: 6, slug: 80 } as const;
// Same hosts as next.config images.remotePatterns, so next/image can load it.
export const COVER_PATTERN = /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com|picsum\.photos)\/[^\s]+$/;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type ArticleStatus = 'draft' | 'published';

export interface ArticleDraft {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverImage: string;
  productIds: string[];
  status: ArticleStatus;
  publishAt: number;
}

export function slugify(title: string) {
  return title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, ARTICLE_LIMITS.slug).replace(/-+$/, '');
}

export function validateArticleDraft(d: ArticleDraft): string | null {
  if (!SLUG_PATTERN.test(d.slug) || d.slug.length > ARTICLE_LIMITS.slug) return 'Alamat artikel hanya huruf kecil, angka, dan tanda hubung.';
  if (!d.title.trim() || d.title.trim().length > ARTICLE_LIMITS.title) return `Isi judul (maksimal ${ARTICLE_LIMITS.title} karakter).`;
  if (d.excerpt.trim().length > ARTICLE_LIMITS.excerpt) return `Ringkasan maksimal ${ARTICLE_LIMITS.excerpt} karakter.`;
  if (!d.body.trim() || d.body.length > ARTICLE_LIMITS.body) return 'Isi artikel wajib diisi (maksimal 20.000 karakter).';
  if (d.coverImage && !COVER_PATTERN.test(d.coverImage)) return 'Gambar sampul harus dari Firebase Storage (https).';
  if (d.productIds.length > ARTICLE_LIMITS.products) return `Paling banyak ${ARTICLE_LIMITS.products} produk.`;
  if (!Number.isFinite(d.publishAt) || d.publishAt <= 0) return 'Tentukan waktu terbit.';
  return null;
}

export type Block = { kind: 'heading'; text: string } | { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] };

export function parseBody(body: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of body.replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines.every((l) => l.startsWith('- '))) {
      blocks.push({ kind: 'list', items: lines.map((l) => l.slice(2).trim()) });
      continue;
    }
    let paragraph: string[] = [];
    const close = () => { if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') }); paragraph = []; };
    for (const line of lines) {
      if (line.startsWith('## ')) { close(); blocks.push({ kind: 'heading', text: line.slice(3).trim() }); }
      else paragraph.push(line);
    }
    close();
  }
  return blocks;
}

export function readingMinutes(body: string) {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function isLive(a: { status: string; publishAt: number }, now: number) {
  return a.status === 'published' && a.publishAt <= now;
}
