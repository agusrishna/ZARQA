import Link from 'next/link';
import { BUSINESS, LEGAL_DRAFT, LEGAL_UPDATED, whatsappLink } from '@/lib/legal/business';

export interface LegalSection { title: string; text?: string; points?: string[] }

export function LegalPage({ title, intro, sections, other }: {
  title: string; intro: string; sections: LegalSection[]; other: { href: string; label: string };
}) {
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-6 text-sm leading-relaxed text-neutral-700 sm:px-8">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold text-neutral-900">{title}</h1>
        <p className="text-xs text-neutral-500">Diperbarui {LEGAL_UPDATED}</p>
        {LEGAL_DRAFT && (
          <p role="note" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
            Draf. Halaman ini belum berlaku sampai disetujui ZARQA.
          </p>
        )}
        <p>{intro}</p>
      </header>
      {sections.map((section, i) => (
        <section key={section.title} className="space-y-2">
          <h2 className="text-base font-semibold text-neutral-900">{i + 1}. {section.title}</h2>
          {section.text && <p>{section.text}</p>}
          {section.points && <ul className="list-disc space-y-1.5 pl-5">{section.points.map((point) => <li key={point}>{point}</li>)}</ul>}
        </section>
      ))}
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-neutral-900">{sections.length + 1}. Hubungi kami</h2>
        <address className="not-italic">
          {BUSINESS.name}<br />{BUSINESS.address}<br />
          WhatsApp: <a href={whatsappLink()} className="text-accent underline">{BUSINESS.whatsapp}</a>
          {BUSINESS.email && <><br />Email: <a href={`mailto:${BUSINESS.email}`} className="text-accent underline">{BUSINESS.email}</a></>}
        </address>
      </section>
      <p>Baca juga <Link href={other.href} className="text-accent underline">{other.label}</Link>.</p>
    </article>
  );
}
