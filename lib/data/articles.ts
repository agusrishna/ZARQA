import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { isLive } from '@/lib/content/articles';

export interface ArticleSummary {
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string;
  publishAt: number;
}

export interface ArticleProduct { id: string; name: string; price: number; image: string }

export interface Article extends ArticleSummary {
  body: string;
  products: ArticleProduct[];
}

function summary(id: string, data: FirebaseFirestore.DocumentData): ArticleSummary {
  return {
    slug: id,
    title: String(data.title ?? ''),
    excerpt: String(data.excerpt ?? ''),
    coverImage: typeof data.coverImage === 'string' ? data.coverImage : '',
    publishAt: data.publishAt?.toMillis?.() ?? 0,
  };
}

// Newest live articles. Uses the (status, publishAt) index.
export async function getPublishedArticles(max = 20): Promise<ArticleSummary[]> {
  const snap = await adminDb.collection('zarqa_articles')
    .where('status', '==', 'published').where('publishAt', '<=', new Date())
    .orderBy('publishAt', 'desc').limit(max).get();
  return snap.docs.map((doc) => summary(doc.id, doc.data()));
}

export async function getArticle(slug: string, now = Date.now()): Promise<Article | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const snap = await adminDb.collection('zarqa_articles').doc(slug).get();
  if (!snap.exists) return null;
  const data = snap.data()!;
  const base = summary(snap.id, data);
  if (!isLive({ status: String(data.status ?? 'draft'), publishAt: base.publishAt }, now)) return null;
  const ids: string[] = Array.isArray(data.productIds) ? data.productIds.filter((id: unknown) => typeof id === 'string').slice(0, 6) : [];
  const docs = ids.length ? await adminDb.getAll(...ids.map((id) => adminDb.collection('products').doc(id))) : [];
  const products = docs.filter((p) => p.exists && p.data()?.isActive).map((p) => ({
    id: p.id, name: String(p.data()?.name ?? ''), price: Number(p.data()?.price ?? 0), image: String(p.data()?.images?.[0] ?? ''),
  }));
  return { ...base, body: String(data.body ?? ''), products };
}
