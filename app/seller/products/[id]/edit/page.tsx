'use client';

import { use, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { ProductForm } from '@/components/seller/ProductForm';
import { FlashSaleEditor } from '@/components/seller/FlashSaleEditor';
import { StockCount } from '@/components/seller/StockCount';
import { StockHistory } from '@/components/seller/StockHistory';
import type { Product } from '@/lib/types/product';

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { isOwner, hasRole } = useRole();
  const canCount = hasRole('warehouse_manager');
  const [product, setProduct] = useState<(Product & { base_hpp?: number }) | null>(null);
  // Bumped after a stock count so the form shows the counted stock, not what it loaded.
  const [loaded, setLoaded] = useState(0);

  useEffect(() => {
    (async () => {
      const snap = await getDoc(doc(db, 'products', id));
      if (!snap.exists()) return;
      const data = { id: snap.id, ...(snap.data() as Omit<Product, 'id'>) };

      let base_hpp = 0;
      if (isOwner) {
        const costSnap = await getDoc(doc(db, 'products', id, 'costs', 'current'));
        if (costSnap.exists()) base_hpp = costSnap.data().base_hpp ?? 0;
      }

      setProduct({ ...data, base_hpp });
    })();
  }, [id, isOwner, loaded]);

  if (!product) return <p className="text-neutral-500">Memuat produk...</p>;

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Edit Produk</h1>
      <ProductForm key={loaded} initial={product} />
      {isOwner && <FlashSaleEditor product={product} hpp={product.base_hpp ?? 0} />}
      {canCount && <StockCount productId={product.id} onCounted={() => setLoaded((n) => n + 1)} />}
      <StockHistory productId={product.id} />
    </div>
  );
}
