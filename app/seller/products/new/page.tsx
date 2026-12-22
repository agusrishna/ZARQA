import { Suspense } from 'react';
import { ProductForm } from '@/components/seller/ProductForm';
import { Loading } from '@/components/seller/SellerUi';

export default function NewProductPage() {
  return (
    <>
      <h1 className="sr-only">Tambah produk</h1>
      <Suspense fallback={<Loading />}><ProductForm /></Suspense>
    </>
  );
}
