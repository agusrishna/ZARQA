'use client';

import { Star } from 'lucide-react';
import { useProductReviews } from '@/lib/data/reviews';

export function ReviewList({ productId }: { productId: string }) {
  const { reviews, loading, hasMore, loadMore } = useProductReviews(productId);

  if (loading) return null;

  if (reviews.length === 0) {
    return <p className="px-4 py-6 text-center text-sm text-neutral-400">Belum ada ulasan.</p>;
  }

  return (
    <div className="divide-y divide-neutral-100">
      {reviews.map((review) => (
        <div key={review.id} className="space-y-1 px-4 py-3">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-neutral-900">{review.userName}</p>
            <div className="flex">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  size={12}
                  className={i < review.rating ? 'fill-neutral-900 text-neutral-900' : 'text-neutral-200'}
                />
              ))}
            </div>
          </div>
          <p className="text-sm text-neutral-700">{review.text}</p>
        </div>
      ))}
      {hasMore && (
        <button onClick={loadMore} className="w-full py-3 text-center text-xs font-medium text-neutral-600">
          Muat lebih banyak
        </button>
      )}
    </div>
  );
}
