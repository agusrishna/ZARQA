'use client';

import { useEffect, useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { Card } from '@/components/seller/SellerUi';
import { LabelPreview, LabelSettings } from '@/components/seller/LabelSettings';
import { buildResiDocument, type ResiDesign } from '@/lib/seller/resiLabel';
import { SAMPLE_LABEL_ORDER, ZARQA_WATERMARK, loadResiDesign, orderToResiView, saveResiDesign } from '@/lib/seller/orderResiLabel';

export default function LabelSettingsPage() {
  const { hasRole, loading } = useRole();
  if (loading) return <p role="status" className="text-sm text-neutral-600">Memuat pengaturan…</p>;
  if (!hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance')) {
    return <p className="text-sm text-neutral-700">Pengaturan label hanya untuk staf yang menangani pesanan.</p>;
  }
  return <Settings />;
}

function Settings() {
  const [design, setDesign] = useState<ResiDesign>(() => loadResiDesign(window.localStorage));
  const [html, setHtml] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    buildResiDocument([orderToResiView(SAMPLE_LABEL_ORDER, null)], design,
      { origin: window.location.origin, title: 'Contoh resi ZARQA', watermark: ZARQA_WATERMARK })
      .then((next) => { if (active) { setHtml(next); setFailed(false); } }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [design]);

  function change(patch: Partial<ResiDesign>) {
    const next = { ...design, ...patch };
    setDesign(next);
    saveResiDesign(window.localStorage, next);
  }
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-3 lg:grid-cols-2">
      <Card label="Pengaturan cetak label">
        <h1 className="mb-3 text-base font-semibold text-neutral-900 max-lg:sr-only">Pengaturan cetak label</h1>
        <LabelSettings design={design} onChange={change} />
      </Card>
      <Card label="Contoh label">
        {failed && <p role="alert" className="text-sm text-red-700">Contoh label belum bisa dibuat.</p>}
        {html && <LabelPreview html={html} design={design} />}
        <p className="mt-2 text-xs text-neutral-600">Data pada contoh ini bukan pesanan asli.</p>
      </Card>
    </div>
  );
}
