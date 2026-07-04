import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';

export function StarRating({
  value,
  count,
  size = 12,
  className,
}: {
  value?: number;
  count?: number;
  size?: number;
  className?: string;
}) {
  if (!value || value <= 0) return null;

  return (
    <div className={cn('inline-flex items-center gap-0.5', className)}>
      <Star size={size} className="fill-neutral-900 text-neutral-900" />
      <span className="text-xs text-neutral-600">{value.toFixed(1)}</span>
      {typeof count === 'number' && <span className="text-xs text-neutral-400">({count})</span>}
    </div>
  );
}
