import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { getPublishedArticles } from '@/lib/data/articles';

export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Jurnal ZARQA',
  description: 'Tips gaya, perawatan kain, dan cerita koleksi ZARQA.',
};

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

export default async function ArticlesPage() {
  const articles = await getPublishedArticles();
  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-7 sm:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">Jurnal ZARQA</p>
        <h1 className="mt-1 font-serif text-3xl text-neutral-900">Tips dan cerita koleksi</h1>
      </div>
      {articles.length === 0 ? (
        <p className="text-sm text-neutral-700">Belum ada artikel. Kunjungi lagi nanti.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2">
          {articles.map((a) => (
            <li key={a.slug}>
              <Link href={`/artikel/${a.slug}`} className="group block overflow-hidden rounded-xl border border-neutral-200 bg-white">
                {a.coverImage && <Image src={a.coverImage} alt="" width={640} height={360} className="aspect-video w-full object-cover" />}
                <div className="space-y-1 p-4">
                  <p className="text-xs text-neutral-600">{dateFormat.format(a.publishAt)}</p>
                  <h2 className="font-serif text-xl text-neutral-900 group-hover:underline">{a.title}</h2>
                  {a.excerpt && <p className="text-sm text-neutral-700">{a.excerpt}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
