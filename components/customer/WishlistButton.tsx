'use client';

import { Heart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useIsWishlisted } from '@/lib/data/wishlist';
import { cn } from '@/lib/cn';

export function WishlistButton({ productId, className }: { productId: string; className?: string }) {
  const router = useRouter();
  const { wishlisted, toggle, signedIn } = useIsWishlisted(productId);

  function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!signedIn) {
      router.push('/login');
      return;
    }
    toggle();
  }

  return (
    <button onClick={handleClick} aria-label="Simpan ke wishlist" className={cn(wishlisted ? 'text-accent' : 'text-neutral-400', className)}>
      <Heart size={16} className={wishlisted ? 'fill-accent' : ''} />
    </button>
  );
}
