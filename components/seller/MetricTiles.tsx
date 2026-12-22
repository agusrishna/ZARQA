import { cn } from '@/lib/cn';
import { changeText } from '@/components/seller/TodayCard';

// delta: undefined hides the comparison, null shows that there is nothing to compare with.
export interface Metric<K extends string> { key: K; label: string; value: string; delta?: number | null }

export function MetricTiles<K extends string>({ metrics, selected, onSelect }: { metrics: Metric<K>[]; selected: K; onSelect: (key: K) => void }) {
  return (
    <div role="group" aria-label="Pilih angka untuk grafik" className="my-3 grid grid-cols-3 gap-2">
      {metrics.map((metric) => (
        <button key={metric.key} type="button" aria-pressed={metric.key === selected} onClick={() => onSelect(metric.key)}
          className={cn('min-w-0 rounded-lg border p-2.5 text-left', metric.key === selected ? 'border-accent bg-accent-soft' : 'border-neutral-200 bg-white')}>
          <span className="line-clamp-2 min-h-8 text-xs leading-4 text-neutral-700">{metric.label}</span>
          <span className="mt-1 block truncate text-sm font-semibold text-neutral-900 sm:text-base">{metric.value}</span>
          {metric.delta !== undefined && <span className="block text-[11px] text-neutral-600">{changeText(metric.delta)}</span>}
        </button>
      ))}
    </div>
  );
}
