'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { submitReview } from '@/lib/data/reviews';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

export function ReviewFormSheet({
  open,
  onOpenChange,
  orderId,
  productId,
  productName,
  onSubmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  productId: string;
  productName: string;
  onSubmitted: () => void;
}) {
  const { user } = useAuth();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!user) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitReview({
        productId,
        orderId,
        userId: user.uid,
        userName: user.displayName || 'Pengguna ZARQA',
        rating: rating as 1 | 2 | 3 | 4 | 5,
        text,
      });
      onOpenChange(false);
      onSubmitted();
    } catch {
      setError('Gagal mengirim ulasan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={`Nilai — ${productName}`}>
      <div className="space-y-3">
        <div className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setRating(n)}>
              <Star size={28} className={cn(n <= rating ? 'fill-neutral-900 text-neutral-900' : 'text-neutral-200')} />
            </button>
          ))}
        </div>
        <Textarea
          rows={4}
          placeholder="Bagaimana kualitas produk ini?"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button className="w-full" onClick={handleSubmit} disabled={submitting}>
          {submitting ? 'Mengirim...' : 'Kirim Ulasan'}
        </Button>
      </div>
    </BottomSheet>
  );
}
