import Link from 'next/link';
import type { PickupBatchOutcome } from '@/lib/shipping/pickupBatch';
import { refusalFromIssue } from '@/lib/shipping/pickupRefusal';

const issueMessages: Record<string, string> = {
  review: 'Jawaban Biteship belum jelas. Tunggu satu menit, lalu tekan Atur Pengiriman lagi untuk memastikan.',
  requesting: 'Permintaan sedang diproses; periksa detail pesanan.',
  not_ready: 'Status pesanan berubah; muat ulang antrean.',
  invalid_pickup_data: 'Periksa data alamat dan kurir.',
  unavailable: 'Status belum dapat diverifikasi; periksa detail pesanan.',
};

function orderLink(id: string) {
  return <Link href={`/seller/orders/${encodeURIComponent(id)}`} className="font-mono underline underline-offset-2">{id}</Link>;
}

export function PickupBatchFeedback({ outcome }: { outcome: PickupBatchOutcome }) {
  return (
    <section aria-labelledby="pickup-batch-title" className="space-y-2 rounded-lg border border-neutral-200 bg-white p-4 text-sm">
      <h2 id="pickup-batch-title" className="font-semibold text-neutral-900">Hasil permintaan pickup</h2>
      <p role="status" className="text-neutral-700">
        {outcome.results.length} tercatat · {outcome.issues.length} perlu ditinjau · {outcome.unconfirmed.length} belum pasti · {outcome.notAttempted.length} belum dikirim, dari {outcome.requested} pesanan.
      </p>
      {outcome.interrupted && (
        <p className="text-amber-900">Koneksi terputus saat batch berjalan. Periksa pesanan yang statusnya belum pasti sebelum mengirim permintaan baru.</p>
      )}
      {outcome.results.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900">Tercatat</h3>
          <ul className="list-inside list-disc text-neutral-700">
            {outcome.results.map((item) => <li key={item.orderId}>{orderLink(item.orderId)}{item.waybill_number ? ` · Resi ${item.waybill_number}` : ''}</li>)}
          </ul>
        </div>
      )}
      {outcome.issues.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900">Perlu ditinjau</h3>
          <ul className="list-inside list-disc text-neutral-700">
            {outcome.issues.map((item) => <li key={item.orderId}>{orderLink(item.orderId)} · {refusalFromIssue(item.code) ?? issueMessages[item.code] ?? 'Periksa status pesanan sebelum mencoba lagi.'}</li>)}
          </ul>
        </div>
      )}
      {outcome.unconfirmed.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900">Status belum pasti</h3>
          <p className="text-neutral-600">Permintaan mungkin sudah diterima. Periksa detail dan dashboard kurir sebelum mengulang.</p>
          <ul className="list-inside list-disc text-neutral-700">
            {outcome.unconfirmed.map((id) => <li key={id}>{orderLink(id)}</li>)}
          </ul>
        </div>
      )}
      {outcome.notAttempted.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900">Belum dikirim</h3>
          <ul className="list-inside list-disc text-neutral-700">
            {outcome.notAttempted.map((id) => <li key={id}>{orderLink(id)}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
