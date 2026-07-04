'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';
import { availableStock } from '@/lib/types/product';

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
}

export default function SellerProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'products'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
    });
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-neutral-900">Produk</h1>
        <Link href="/seller/products/new" className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white">
          + Tambah Produk
        </Link>
      </div>
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="p-3">Nama</th>
              <th className="p-3">Harga</th>
              <th className="p-3">Stok Tersedia</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const stock = p.variants.reduce((sum, v) => sum + availableStock(v), 0);
              return (
                <tr key={p.id} className="border-t border-neutral-100">
                  <td className="p-3">{p.name}</td>
                  <td className="p-3">{formatRupiah(p.price)}</td>
                  <td className="p-3">{stock}</td>
                  <td className="p-3">{p.isActive ? 'Aktif' : 'Nonaktif'}</td>
                  <td className="p-3">
                    <Link href={`/seller/products/${p.id}/edit`} className="text-xs underline">
                      Edit
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
