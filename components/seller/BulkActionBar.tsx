'use client';

export function BulkActionBar({
  count,
  pickupCount,
  labelCount,
  pickCount,
  onMarkReady,
  onPrintAwb,
  onPrintPicks,
  processing,
}: {
  count: number;
  pickupCount: number;
  labelCount: number;
  pickCount: number;
  onMarkReady: () => void;
  onPrintAwb: () => void;
  onPrintPicks: () => void;
  processing: boolean;
}) {
  if (count === 0) return null;

  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-300 bg-neutral-900 px-4 py-2.5 text-sm text-white">
      <div>
        <p>{count} pesanan dipilih</p>
        <p className="text-xs text-neutral-200">Pickup untuk yang belum dikirim; label untuk yang sudah memiliki resi.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={onMarkReady}
          disabled={processing || pickupCount === 0}
          className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-neutral-900 disabled:opacity-50"
        >
          {processing ? 'Memproses...' : `Minta Pickup (${pickupCount})`}
        </button>
        <button
          onClick={onPrintAwb}
          disabled={processing || labelCount === 0}
          className="rounded-md border border-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
        >
          Cetak Label ({labelCount})
        </button>
        <button
          onClick={onPrintPicks}
          disabled={processing || pickCount === 0}
          className="rounded-md border border-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
        >
          Picking List ({pickCount})
        </button>
      </div>
    </div>
  );
}
