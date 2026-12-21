import type { ProductVariant } from '@/lib/types/product';

type ProductDraft = {
  name: string;
  category: string;
  price: number;
  compareAtPrice: number;
  weight: number;
  baseHpp?: number;
  maxPerOrder?: number;
  maxPerBuyer?: number;
  variants: ProductVariant[];
};

function nonnegativeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

export function validateProductForSale(draft: ProductDraft): string | null {
  if (!draft.name.trim() || !draft.category.trim()) return 'Isi nama dan kategori produk.';
  if (!nonnegativeInteger(draft.price) || draft.price === 0) return 'Harga jual harus berupa rupiah bulat di atas nol.';
  if (!Number.isSafeInteger(draft.weight) || draft.weight <= 0) return 'Berat produk harus berupa gram bulat di atas nol.';
  if (!nonnegativeInteger(draft.compareAtPrice) || (draft.compareAtPrice > 0 && draft.compareAtPrice <= draft.price)) {
    return 'Harga coret harus lebih tinggi dari harga jual.';
  }
  if (draft.baseHpp !== undefined && !nonnegativeInteger(draft.baseHpp)) return 'HPP harus berupa rupiah bulat atau nol.';
  if (draft.maxPerBuyer !== undefined && (!Number.isSafeInteger(draft.maxPerBuyer) || draft.maxPerBuyer < 1 || draft.maxPerBuyer > 99)) {
    return 'Batas beli per pembeli harus 1–99 atau dikosongkan.';
  }
  if (draft.maxPerOrder !== undefined && (!Number.isSafeInteger(draft.maxPerOrder) || draft.maxPerOrder < 1 || draft.maxPerOrder > 99)) {
    return 'Batas beli per pesanan harus bilangan bulat 1 sampai 99, atau kosong.';
  }
  if (draft.variants.length === 0) return 'Tambahkan paling sedikit satu varian.';
  const skus = new Set<string>();
  for (const variant of draft.variants) {
    if (!variant.sku.trim() || variant.sku !== variant.sku.trim() || skus.has(variant.sku)) {
      return 'Setiap varian harus punya SKU unik tanpa spasi di awal atau akhir.';
    }
    if (!variant.size.trim() || !variant.color.trim()) return 'Isi ukuran dan warna setiap varian.';
    if (!nonnegativeInteger(variant.stock)) return 'Stok varian harus bilangan bulat positif atau nol.';
    if (variant.price !== undefined && (!Number.isSafeInteger(variant.price) || variant.price < draft.price)) {
      return 'Harga varian harus rupiah bulat, tidak di bawah harga jual produk.';
    }
    skus.add(variant.sku);
  }
  return null;
}
