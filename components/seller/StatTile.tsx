function formatCompact(value: number, isCurrency: boolean): string {
  const formatter = new Intl.NumberFormat('id-ID', {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 1,
  });
  const formatted = formatter.format(value);
  return isCurrency ? `Rp${formatted}` : formatted;
}

export function StatTile({
  label,
  value,
  isCurrency = false,
}: {
  label: string;
  value: number;
  isCurrency?: boolean;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-neutral-900">{formatCompact(value, isCurrency)}</p>
    </div>
  );
}
