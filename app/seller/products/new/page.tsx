import { ProductForm } from '@/components/seller/ProductForm';

export default function NewProductPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Tambah Produk</h1>
      <ProductForm />
    </div>
  );
}
