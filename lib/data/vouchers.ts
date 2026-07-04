'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Voucher } from '@/lib/types/voucher';

export function useActiveVouchers() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'vouchers'), where('isActive', '==', true));
    return onSnapshot(q, (snap) => {
      setVouchers(
        snap.docs
          .map((d) => d.data() as Voucher)
          .filter((v) => v.expiresAt > Date.now())
      );
      setLoading(false);
    });
  }, []);

  return { vouchers, loading };
}

export function calcVoucherDiscount(voucher: Voucher, subtotal: number): number {
  if (subtotal < voucher.minSpend) return 0;
  const raw =
    voucher.discountType === 'percentage' ? (subtotal * voucher.discountValue) / 100 : voucher.discountValue;
  const capped = voucher.maxDiscount ? Math.min(raw, voucher.maxDiscount) : raw;
  return Math.min(Math.round(capped), subtotal);
}
