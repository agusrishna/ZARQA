'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { BadgePercent, BarChart3, Boxes, Coins, Newspaper, Palette, Send, Sparkles, TicketPercent, Zap } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useSimpleMode } from '@/lib/seller/simpleMode';
import { useRole } from '@/lib/auth/useRole';
import { MAX_CAMPAIGNS_SHOWN, campaignStatus, formatWib, parseCampaign, sortForManagement, type CampaignStatus, type HomeCampaign } from '@/lib/storefront/campaigns';
import { Card, CardTitle, Loading, PillButton, PillRow, RowLink } from '@/components/seller/SellerUi';

const FILTERS: Array<{ id: CampaignStatus | 'all'; label: string }> = [
  { id: 'all', label: 'Semua' }, { id: 'live', label: 'Berlangsung' }, { id: 'scheduled', label: 'Terjadwal' }, { id: 'ended', label: 'Selesai' },
];
const STATUS = { live: 'Berlangsung', scheduled: 'Terjadwal', ended: 'Selesai' } as const;

export default function SellerMarketingPage() {
  const { hasRole, isOwner, loading } = useRole();
  const canDecorate = hasRole('catalog_manager', 'marketing');
  const simple = useSimpleMode();
  const [campaigns, setCampaigns] = useState<HomeCampaign[]>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<CampaignStatus | 'all'>('all');
  const [now] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => onSnapshot(query(collection(db, 'zarqa_storefront', 'home', 'campaigns'), orderBy('endsAt', 'desc'), limit(MAX_CAMPAIGNS_SHOWN)),
    (snapshot) => setCampaigns(snapshot.docs.map((d) => parseCampaign(d.id, d.data())).filter((c): c is HomeCampaign => c !== null)),
    () => setError('Daftar kampanye belum dapat dimuat.')), []);

  if (loading) return <Loading />;
  const promos = [
    { href: '/seller/discounts', label: 'Potongan harga', detail: 'Turunkan harga produk untuk beberapa hari', icon: BadgePercent, show: isOwner },
    { href: '/seller/vouchers', label: 'Voucher', detail: 'Kode potongan yang dipakai pembeli saat bayar', icon: TicketPercent, show: hasRole('marketing') },
    { href: '/seller/flash-sale', label: 'Flash sale', detail: 'Harga murah dengan hitung mundur dan jumlah terbatas', icon: Zap, show: isOwner },
  ].filter((promo) => promo.show);
  const tools = [
    { href: '/seller/promo-ai', label: 'Promo Otomatis', icon: Sparkles, show: isOwner },
    { href: '/seller/bundles', label: 'Paket & Kombo', icon: Boxes, show: isOwner },
    { href: '/seller/broadcasts', label: 'Siaran', icon: Send, show: isOwner },
    { href: '/seller/settings/loyalty', label: 'Poin ZARQA', icon: Coins, show: isOwner },
    { href: '/seller/articles', label: 'Artikel', icon: Newspaper, show: isOwner },
    { href: '/seller/storefront', label: 'Dekorasi Toko', icon: Palette, show: canDecorate },
    { href: '/seller/performance', label: 'Performa', icon: BarChart3, show: hasRole('operations', 'marketing', 'finance') },
  ].filter((tool) => tool.show);
  const live = campaigns?.filter((c) => campaignStatus(c, now) === 'live').length ?? 0;
  const rows = sortForManagement(campaigns ?? [], now).filter((c) => filter === 'all' || campaignStatus(c, now) === filter);

  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl gap-3">
      <h1 className="sr-only">Pusat Pemasaran</h1>
      <section aria-label="Ringkasan kampanye" className="flex min-h-32 items-end justify-between gap-4 rounded-xl bg-accent p-5 text-white [background-image:linear-gradient(150deg,rgba(255,255,255,.16),transparent_60%)]">
        <div><p className="text-xl font-semibold">{live ? `${live} kampanye sedang tayang` : 'Bikin tokomu lebih ramai'}</p>
          <p className="mt-1 text-sm text-white/85">{live ? 'Pembeli melihatnya di beranda toko.' : 'Jadwalkan kampanye untuk beranda toko.'}</p></div>
        {canDecorate && <Link href="/seller/storefront#kampanye" className="shrink-0 rounded-md bg-white px-4 py-2 text-sm font-semibold text-accent">{live ? 'Kelola' : 'Jadwalkan'}</Link>}
      </section>

      {promos.length > 0 && (
        <Card label="Buat promo">
          <CardTitle>Buat promo</CardTitle>
          <div className="mt-1">
            {promos.map(({ href, label, detail, icon: Icon }) => <RowLink key={href} href={href} icon={<Icon size={20} />} title={label} detail={detail} />)}
          </div>
        </Card>
      )}

      <details className="rounded-xl bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-neutral-900">Alat lainnya</summary>
        <ul className="mt-4 grid grid-cols-4 gap-x-2 gap-y-5 lg:grid-cols-8">
          {tools.map(({ href, label, icon: Icon }) => (
            <li key={href}><Link href={href} className="flex flex-col items-center gap-1.5 text-center text-xs text-neutral-800">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent"><Icon size={22} aria-hidden="true" /></span>{label}
            </Link></li>
          ))}
        </ul>
      </details>

      {isOwner && !simple && (
        <Card label="Hasil promosi">
          <CardTitle href="/seller/attribution" more="Buka">Hasil promosi</CardTitle>
          <p className="mt-1 text-sm text-neutral-700">Lihat kanal, kampanye, dan voucher yang menghasilkan pesanan dibayar.</p>
        </Card>
      )}

      <Card label="Kampanye">
        <CardTitle href={canDecorate ? '/seller/storefront#kampanye' : undefined} more="Kelola">Kampanye beranda</CardTitle>
        <div className="mt-3 px-3 -mx-3"><PillRow label="Status kampanye">{FILTERS.map((f) => <PillButton key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</PillButton>)}</PillRow></div>
        {error ? <p role="alert" className="py-4 text-sm text-red-800">{error}</p> : !campaigns ? <Loading /> : rows.length === 0 ? <p className="py-8 text-center text-sm text-neutral-600">Belum ada kampanye di sini.</p> : (
          <ul className="mt-1">
            {rows.map((campaign) => {
              const state = campaignStatus(campaign, now);
              return (
                <li key={campaign.id} className="flex items-center gap-3 border-b border-neutral-100 py-3 last:border-b-0">
                  <div className="min-w-0 flex-1 text-sm"><p className="font-medium text-neutral-900">{campaign.title}</p>
                    <p className="text-xs text-neutral-600">{formatWib(campaign.startsAt)} sampai {formatWib(campaign.endsAt)}</p></div>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${state === 'live' ? 'bg-accent text-white' : 'bg-neutral-100 text-neutral-700'}`}>{STATUS[state]}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
