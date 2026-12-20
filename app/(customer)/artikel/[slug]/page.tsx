import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getArticle } from '@/lib/data/articles';
import { parseBody, readingMinutes } from '@/lib/content/articles';
import { formatRupiah } from '@/lib/format';

export const revalidate = 0;

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = await getArticle((await params).slug);
  if (!article) return { title: 'Artikel tidak ditemukan' };
  return { title: `${article.title} | Jurnal ZARQA`, description: article.excerpt || undefined };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const article = await getArticle((await params).slug);
  if (!article) notFound();
  const blocks = parseBody(article.body);
  return (
    <article className="mx-auto max-w-3xl space-y-5 px-4 py-7 sm:px-8">
      <Link href="/artikel" className="text-sm text-accent underline">← Jurnal ZARQA</Link>
      <header className="space-y-2">
        <h1 className="font-serif text-3xl text-neutral-900 sm:text-4xl">{article.title}</h1>
        <p className="text-sm text-neutral-600">{dateFormat.format(article.publishAt)} · {readingMinutes(article.body)} menit baca</p>
      </header>
      {article.coverImage && <Image src={article.coverImage} alt="" width={960} height={540} className="aspect-video w-full rounded-xl object-cover" priority />}
      <div className="space-y-4 text-[15px] leading-7 text-neutral-800">
        {blocks.map((block, i) => {
          if (block.kind === 'heading') return <h2 key={i} className="pt-2 font-serif text-2xl text-neutral-900">{block.text}</h2>;
          if (block.kind === 'list') return <ul key={i} className="list-disc space-y-1 pl-6">{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul>;
          return <p key={i}>{block.text}</p>;
        })}
      </div>
      {article.products.length > 0 && (
        <section aria-label="Produk dalam artikel" className="space-y-3 border-t border-neutral-200 pt-5">
          <h2 className="font-semibold text-neutral-900">Produk dalam artikel ini</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {article.products.map((p) => (
              <li key={p.id}>
                <Link href={`/product/${p.id}`} className="block rounded-lg border border-neutral-200 p-2 text-sm hover:shadow">
                  {p.image && <Image src={p.image} alt="" width={240} height={300} className="aspect-[4/5] w-full rounded object-cover" />}
                  <span className="mt-2 block truncate font-medium text-neutral-900">{p.name}</span>
                  <span className="text-neutral-700">{formatRupiah(p.price)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
