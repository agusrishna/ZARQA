'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { ProductForm, ProductTools } from '@/components/seller/ProductForm';
import { ErrorNote, Loading } from '@/components/seller/SellerUi';
import type { Product } from '@/lib/types/product';

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { isOwner } = useRole();
  const [product, setProduct] = useState<(Product & { base_hpp?: number }) | null>(null);
  // Bumped after a stock count so the form shows the counted stock, not what it loaded.
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);
  const dirty = useRef(false);
  const onDirty = useCallback((value: boolean) => { dirty.current = value; }, []);

  useEffect(() => {
    (async () => {
      const snap = await getDoc(doc(db, 'products', id));
      if (!snap.exists()) { setFailed(true); return; }
      const data = { id: snap.id, ...(snap.data() as Omit<Product, 'id'>) };

      let base_hpp = 0;
      if (isOwner) {
        const costSnap = await getDoc(doc(db, 'products', id, 'costs', 'current'));
        if (costSnap.exists()) base_hpp = costSnap.data().base_hpp ?? 0;
      }

      setProduct({ ...data, base_hpp });
    })().catch(() => setFailed(true));
  }, [id, isOwner, loaded]);

  if (!product) return failed ? <ErrorNote>Produk tidak ditemukan atau belum dapat dimuat.</ErrorNote> : <Loading>Memuat produk…</Loading>;

  return (
    <div>
      <h1 className="sr-only">Ubah produk</h1>
      <ProductForm key={loaded} initial={product} onDirty={onDirty} />
      {/* Unsaved edits stay; saving keeps the counted stock anyway unless it was edited here. */}
      <ProductTools product={product} onChanged={() => { if (!dirty.current) setLoaded((n) => n + 1); }} />
    </div>
  );
}
