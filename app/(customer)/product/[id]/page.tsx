import { notFound } from 'next/navigation';
import { getBundlesForProduct, getRelatedProducts, getProductById } from '@/lib/data/products';
import { BundleOffer } from '@/components/customer/BundleOffer';
import { StickyBuyBar } from '@/components/customer/StickyBuyBar';
import { ProductGallery } from '@/components/customer/ProductGallery';
import { ShopInfoBlock } from '@/components/customer/ShopInfoBlock';
import { RelatedProducts } from '@/components/customer/RelatedProducts';
import { ReviewSummary } from '@/components/customer/ReviewSummary';
import { ReviewList } from '@/components/customer/ReviewList';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { Badge } from '@/components/ui/Badge';
import { StarRating } from '@/components/ui/StarRating';
import { formatRupiah, formatSoldCount } from '@/lib/format';
import { formatWibTime, priceTag } from '@/lib/product/flashSale';
import { priceRange } from '@/lib/product/variantPrice';
import { sizeGuideText } from '@/lib/product/sizeGuide';

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProductById(id);

  if (!product || !product.isActive) notFound();

  const [related, bundles] = await Promise.all([getRelatedProducts(product), getBundlesForProduct(product.id)]);
  // eslint-disable-next-line react-hooks/purity
  const tag = priceTag(product, Date.now());
  const discount = tag.discountPct;
  // Sizes may cost more; the variant sheet shows the exact price.
  const range = priceRange(product);
  const priceText = !tag.flash && range.max > range.min
    ? `${formatRupiah(range.min)} – ${formatRupiah(range.max)}` : formatRupiah(tag.price);

  return (
    <div className="pb-24">
      <ProductGallery images={product.images} name={product.name} />

      <div className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <p className="text-xl font-bold text-neutral-900">{priceText}</p>
            {tag.strike && (
              <p className="text-sm text-neutral-400 line-through">{formatRupiah(tag.strike)}</p>
            )}
            {discount !== null && <Badge variant="urgent">-{discount}%</Badge>}
          </div>
          <WishlistButton productId={product.id} className="text-neutral-400" />
        </div>
        {tag.flash && (
          <p className="inline-flex rounded-md bg-red-50 px-2 py-1 text-xs font-medium text-red-700">
            Flash sale sampai {formatWibTime(tag.flash.endsAtMs)} · sisa {tag.flash.remaining}
          </p>
        )}
        <h1 className="text-base text-neutral-900">{product.name}</h1>
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <StarRating value={product.ratingAvg} count={product.ratingCount} />
          <span>{formatSoldCount(product.soldCount)}</span>
          <span>·</span>
          <span>{product.category}</span>
        </div>
      </div>

      <ShopInfoBlock />

      <div className="space-y-2 p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Deskripsi</h2>
        <p className="whitespace-pre-line text-sm text-neutral-700">{product.description}</p>
        <p className="text-xs text-neutral-400">Berat: {product.weight_grams}g</p>
        <details className="rounded-md border border-neutral-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-neutral-900">Panduan ukuran</summary>
          <p className="mt-2 whitespace-pre-line text-sm text-neutral-700">{sizeGuideText(product.sizeGuide, product.category)}</p>
        </details>
      </div>

      <div className="border-t border-neutral-200">
        <ReviewSummary product={product} />
        <ReviewList productId={product.id} />
      </div>

      {bundles.map((bundle) => <BundleOffer key={bundle.id} bundle={bundle} currentId={product.id} />)}
      <RelatedProducts products={related} />

      <StickyBuyBar product={product} />
    </div>
  );
}
