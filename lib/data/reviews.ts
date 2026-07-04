'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  type QueryDocumentSnapshot,
  startAfter,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Review } from '@/lib/types/review';

const PAGE_SIZE = 10;

async function fetchReviewPage(productId: string, after: QueryDocumentSnapshot | null) {
  const constraints = after
    ? [orderBy('createdAt', 'desc'), startAfter(after), limit(PAGE_SIZE)]
    : [orderBy('createdAt', 'desc'), limit(PAGE_SIZE)];
  const snap = await getDocs(query(collection(db, 'products', productId, 'reviews'), ...constraints));
  return {
    reviews: snap.docs.map((d) => d.data() as Review),
    cursor: snap.docs[snap.docs.length - 1] ?? null,
    hasMore: snap.docs.length === PAGE_SIZE,
  };
}

export function useProductReviews(productId: string) {
  const result = useInfiniteQuery({
    queryKey: ['reviews', productId],
    queryFn: ({ pageParam }) => fetchReviewPage(productId, pageParam),
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.cursor : undefined),
  });

  const reviews = result.data?.pages.flatMap((page) => page.reviews) ?? [];

  return {
    reviews,
    loading: result.isLoading,
    hasMore: !!result.hasNextPage,
    loadMore: () => result.fetchNextPage(),
  };
}

export async function hasReviewed(orderId: string, productId: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'products', productId, 'reviews', `${orderId}_${productId}`));
  return snap.exists();
}

export async function submitReview(input: {
  productId: string;
  orderId: string;
  userId: string;
  userName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  text: string;
}) {
  const reviewId = `${input.orderId}_${input.productId}`;
  await setDoc(doc(db, 'products', input.productId, 'reviews', reviewId), {
    id: reviewId,
    userId: input.userId,
    userName: input.userName,
    orderId: input.orderId,
    rating: input.rating,
    text: input.text,
    createdAt: Date.now(),
  });
}
