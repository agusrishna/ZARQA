'use client';

export function BulkActionBar({
  count,
  onMarkReady,
  onPrintAwb,
  processing,
}: {
  count: number;
  onMarkReady: () => void;
  onPrintAwb: () => void;
  processing: boolean;
}) {
  if (count === 0) return null;

  return (
    <div className="sticky top-0 z-10 flex items-center justify-between rounded-lg border border-neutral-300 bg-neutral-900 px-4 py-2.5 text-sm text-white">
      <span>{count} pesanan dipilih</span>
      <div className="flex gap-2">
        <button
          onClick={onMarkReady}
          disabled={processing}
          className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-neutral-900 disabled:opacity-50"
        >
          {processing ? 'Memproses...' : 'Tandai Siap Kirim'}
        </button>
        <button
          onClick={onPrintAwb}
          disabled={processing}
          className="rounded-md border border-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
        >
          Cetak Label (AWB)
        </button>
      </div>
    </div>
  );
}
