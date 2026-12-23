import Image from 'next/image';
import { notFound } from 'next/navigation';
import { CalendarClock, Zap } from 'lucide-react';
import { getBundlesForProduct, getRelatedProducts, getProductById, getTopPicks } from '@/lib/data/products';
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
import { formatWibTime, payRange, priceTag } from '@/lib/product/flashSale';
import { attributeRows } from '@/lib/product/attributes';
import { preorderDays } from '@/lib/product/preorder';
import { sizeGuideText } from '@/lib/product/sizeGuide';

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProductById(id);

  if (!product || !product.isActive) notFound();

  const [related, bundles, picks] = await Promise.all([getRelatedProducts(product), getBundlesForProduct(product.id), getTopPicks(product.id)]);
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const tag = priceTag(product, now);
  const discount = tag.discountPct;
  // Sizes may cost more; the variant sheet shows the exact price.
  const range = payRange(product, now);
  const priceText = range.max > range.min
    ? `${formatRupiah(range.min)} – ${formatRupiah(range.max)}` : formatRupiah(tag.price);

  const preorder = preorderDays(product);
  const specs = attributeRows(product.attributes);

  return (
    <div className="mx-auto max-w-3xl pb-24">
      <ProductGallery images={product.images} name={product.name} videoUrl={product.videoUrl} />

      {tag.flash && (
        <p className="flex items-center justify-between gap-3 bg-accent px-4 py-2.5 text-sm text-white">
          <span className="flex shrink-0 items-center gap-1 font-extrabold"><Zap size={16} className="fill-highlight text-highlight" aria-hidden="true" />FLASH SALE</span>
          <span className="text-right text-xs">{product.flashSale?.variantPrices && Object.keys(product.flashSale.variantPrices).length < product.variants.length ? 'Varian tertentu · ' : ''}Sampai {formatWibTime(tag.flash.endsAtMs)}</span>
        </p>
      )}
      <div className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <p className="text-2xl font-bold text-accent">{priceText}</p>
            {tag.strike && (
              <p className="text-sm text-neutral-400 line-through">{formatRupiah(tag.strike)}</p>
            )}
            {discount !== null && <Badge variant="urgent">-{discount}%</Badge>}
          </div>
          <WishlistButton productId={product.id} className="text-neutral-400" />
        </div>
        <h1 className="text-base text-neutral-900">{product.name}</h1>
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <StarRating value={product.ratingAvg} count={product.ratingCount} />
          <span>{formatSoldCount(product.soldCount)}</span>
          <span>·</span>
          <span>{product.subcategory ? `${product.category} › ${product.subcategory}` : product.category}</span>
        </div>
        {product.condition === 'used' && <p className="rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-800"><strong className="font-semibold">Kondisi: Bekas.</strong> Baca deskripsi dan lihat foto sebelum membeli.</p>}
        {preorder > 0 && (
          <p className="flex items-center gap-2 rounded-md bg-accent-soft px-3 py-2 text-sm text-neutral-800">
            <CalendarClock size={18} className="shrink-0 text-accent" aria-hidden="true" />
            <span><strong className="font-semibold text-accent">Pre-Order</strong> · dikirim paling lambat {preorder} hari setelah pembayaran</span>
          </p>
        )}
      </div>

      <ShopInfoBlock />

      <div className="space-y-2 p-4">
        {specs.length > 0 && (
          <>
            <h2 className="text-sm font-semibold text-neutral-900">Spesifikasi</h2>
            <dl className="grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-2 pb-3 text-sm">
              {specs.map((row) => (
                <div key={row.label} className="contents"><dt className="text-neutral-500">{row.label}</dt><dd className="break-words text-neutral-900">{row.value}</dd></div>
              ))}
            </dl>
          </>
        )}
        <h2 className="text-sm font-semibold text-neutral-900">Deskripsi</h2>
        <p className="whitespace-pre-line text-sm text-neutral-700">{product.description}</p>
        <p className="text-xs text-neutral-400">Berat: {product.weight_grams}g</p>
        <details className="rounded-md border border-neutral-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-neutral-900">Panduan ukuran</summary>
          {product.sizeChartUrl && (
            <Image src={product.sizeChartUrl} alt={`Tabel ukuran ${product.name}`} width={1600} height={1600} unoptimized className="mt-2 h-auto w-full rounded" />
          )}
          {(product.sizeGuide || !product.sizeChartUrl) && (
            <p className="mt-2 whitespace-pre-line text-sm text-neutral-700">{sizeGuideText(product.sizeGuide, product.category)}</p>
          )}
        </details>
      </div>

      <div className="border-t border-neutral-200">
        <ReviewSummary product={product} />
        <ReviewList productId={product.id} />
      </div>

      {bundles.map((bundle) => <BundleOffer key={bundle.id} bundle={bundle} currentId={product.id} />)}
      <RelatedProducts products={picks.products} title={picks.title} />
      <RelatedProducts products={related.filter((other) => !picks.products.some((pick) => pick.id === other.id))} />

      <StickyBuyBar product={product} />
    </div>
  );
}
