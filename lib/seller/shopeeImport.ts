import type { Product } from '@/lib/types/product';
import { PRODUCT_CSV_HEADER } from '@/lib/seller/productCsv';

// Turns Shopee Seller Centre "Mass Update" exports into ZARQA product CSV
// rows, which then go through the usual CSV preview and import.
//
// Shopee splits a product over several files. Each file names its kind in
// row 2, column A (sales_info, shipping_info, basic_info, media_info,
// dts_info) and its columns in row 1 with keys that do not depend on the
// export language (et_title_product_id, ...). Rows with a numeric product id
// are data; the rest are headings and notes.
//
// sales_info gives variants, prices and stock; shipping_info gives weight.
// basic_info adds the description, media_info the category and images.

export type ShopeeKind = 'sales_info' | 'shipping_info' | 'basic_info' | 'media_info' | 'dts_info';
export const SHOPEE_KINDS: ShopeeKind[] = ['sales_info', 'shipping_info', 'basic_info', 'media_info', 'dts_info'];
const REQUIRED_KINDS: ShopeeKind[] = ['sales_info', 'shipping_info'];

export class ShopeeImportError extends Error {}

export interface ShopeeSheet { fileName: string; rows: string[][] }

export interface ShopeeConversion {
  csv: string;
  products: number;
  variants: number;
  // Products matched by name to a ZARQA product, which the import updates.
  matched: number;
  kinds: ShopeeKind[];
  warnings: string[];
}

type Existing = Pick<Product, 'id' | 'name' | 'images' | 'colorImages'>;

type Record = Map<string, string>;

export function shopeeKind(rows: string[][]): ShopeeKind | null {
  const kind = rows[1]?.[0]?.trim();
  return SHOPEE_KINDS.includes(kind as ShopeeKind) && rows[0]?.includes('et_title_product_id') ? kind as ShopeeKind : null;
}

function records(rows: string[][]): Record[] {
  const keys = rows[0];
  const productIndex = keys.indexOf('et_title_product_id');
  return rows.slice(2)
    .filter((row) => /^\d+$/.test((row[productIndex] ?? '').trim()))
    .map((row) => new Map(keys.map((key, i) => [key, (row[i] ?? '').trim()])));
}

function skuPart(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

// "Abaya Cloak" from "100506 - Muslim Fashion/Women Muslim Wear/Dresses/Abaya Cloak".
export function shopeeCategory(text: string | undefined): string {
  const path = (text ?? '').replace(/^\s*\d+\s*-\s*/, '');
  return path.split('/').map((part) => part.trim()).filter(Boolean).at(-1) ?? '';
}

// Shopee variation names are "<option 1>,<option 2>". media_info lists the
// first tier's options, which may themselves contain commas.
export function splitVariation(name: string, firstTierOptions: string[]): [string, string] {
  const known = [...firstTierOptions].sort((a, b) => b.length - a.length)
    .find((option) => name === option || name.startsWith(`${option},`));
  if (known) return [known, name.slice(known.length + 1).trim()];
  const comma = name.indexOf(',');
  return comma < 0 ? [name.trim(), ''] : [name.slice(0, comma).trim(), name.slice(comma + 1).trim()];
}

function wholeNumber(text: string | undefined): number {
  const value = Number((text ?? '').replace(/\.0+$/, ''));
  return Number.isSafeInteger(value) && value >= 0 ? value : NaN;
}

function textCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// Shopee image CDNs; the server fetches only from these.
const SHOPEE_IMAGE_HOSTS = [/^cf\.shopee\.(co\.id|com\.my|ph|sg|co\.th|vn|tw|com\.br)$/, /^(down-[a-z0-9]+\.)?img\.susercontent\.com$/];

export function isShopeeImage(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && SHOPEE_IMAGE_HOSTS.some((host) => host.test(parsed.hostname));
  } catch {
    return false;
  }
}

export function shopeeToCsv(sheets: ShopeeSheet[], existing: Existing[] = []): ShopeeConversion {
  const byKind = new Map<ShopeeKind, Record[]>();
  for (const sheet of sheets) {
    const kind = shopeeKind(sheet.rows);
    if (!kind) throw new ShopeeImportError(`${sheet.fileName} bukan file Mass Update Shopee.`);
    if (byKind.has(kind)) throw new ShopeeImportError(`File ${kind} diunggah lebih dari sekali.`);
    byKind.set(kind, records(sheet.rows));
  }
  const missing = REQUIRED_KINDS.filter((kind) => !byKind.has(kind));
  if (missing.length) throw new ShopeeImportError(`Tambahkan file Shopee: ${missing.join(' dan ')}.`);

  const index = (kind: ShopeeKind) => new Map((byKind.get(kind) ?? []).map((r) => [r.get('et_title_product_id')!, r]));
  const basic = index('basic_info');
  const media = index('media_info');
  const dts = index('dts_info');
  const weights = new Map((byKind.get('shipping_info') ?? [])
    .map((r) => [`${r.get('et_title_product_id')}:${r.get('et_title_variation_id') ?? ''}`, wholeNumber(r.get('et_title_product_weight'))]));
  const productWeights = new Map<string, number>();
  for (const r of byKind.get('shipping_info') ?? []) {
    const id = r.get('et_title_product_id')!;
    const weight = wholeNumber(r.get('et_title_product_weight'));
    if (!Number.isNaN(weight)) productWeights.set(id, Math.max(productWeights.get(id) ?? 0, weight));
  }

  const sales = new Map<string, Record[]>();
  for (const r of byKind.get('sales_info')!) {
    const id = r.get('et_title_product_id')!;
    sales.set(id, [...(sales.get(id) ?? []), r]);
  }

  const existingByName = new Map<string, Existing>();
  for (const product of existing) {
    const key = product.name.trim().toLowerCase();
    // Two ZARQA products with one name: leave it to the seller.
    existingByName.set(key, existingByName.has(key) ? { id: '', name: product.name, images: [] } : product);
  }

  const warnings: string[] = [];
  const lines = [PRODUCT_CSV_HEADER.join(',')];
  let variantCount = 0;
  let matched = 0;
  for (const [productId, rows] of sales) {
    const info = basic.get(productId);
    const mediaRow = media.get(productId);
    const name = (info?.get('et_title_product_name') || rows[0].get('et_title_product_name') || '').trim();
    const description = info?.get('et_title_product_description') ?? '';
    const category = shopeeCategory(mediaRow?.get('et_title_product_category') ?? dts.get(productId)?.get('et_title_product_category'));
    const parentSku = info?.get('et_title_parent_sku') || rows.find((r) => r.get('et_title_parent_sku'))?.get('et_title_parent_sku') || '';
    const tierName = (mediaRow?.get('et_title_variation_1') ?? '').toLowerCase();
    const firstIsSize = /ukuran|size/.test(tierName);
    const firstTierOptions = mediaRow
      ? [...mediaRow.entries()].filter(([key, value]) => /^et_title_option_\d+_for_variation_1$/.test(key) && value).map(([, value]) => value)
      : [];

    // Photos belong to the options of the first tier, so only colours there have one.
    const optionPhotos = new Map<string, string>();
    if (mediaRow && !firstIsSize) {
      for (const [key, option] of mediaRow) {
        const n = /^et_title_option_(\d+)_for_variation_1$/.exec(key)?.[1];
        const url = n ? mediaRow.get(`et_title_option_image_${n}_for_variation_1`) ?? '' : '';
        if (option && isShopeeImage(url)) optionPhotos.set(option, url);
      }
    }

    const prices = rows.map((r) => wholeNumber(r.get('et_title_variation_price')));
    if (prices.some((price) => Number.isNaN(price) || price <= 0)) {
      warnings.push(`${name}: harga Shopee tidak valid, produk dilewati.`);
      continue;
    }
    const productPrice = Math.min(...prices);
    const weight = productWeights.get(productId) ?? NaN;
    if (!(weight > 0)) {
      warnings.push(`${name}: berat tidak ada di shipping_info, produk dilewati.`);
      continue;
    }
    const variantWeights = new Set(rows.map((r) => weights.get(`${productId}:${r.get('et_title_variation_id')}`)));
    if (variantWeights.size > 1) warnings.push(`${name}: berat varian berbeda; dipakai yang terberat, ${weight} g.`);

    const shopeeSkus = rows.map((r) => r.get('et_title_variation_sku') ?? '');
    const useShopeeSkus = shopeeSkus.every(Boolean) && new Set(shopeeSkus).size === shopeeSkus.length;
    // Without a parent SKU: the name before "|", minus the shop name in front.
    const base = skuPart(parentSku) || skuPart(name.split('|')[0].replace(/^\s*zarqa\s*[-–]\s*/i, '')) || productId;
    const used = new Set<string>();

    const match = existingByName.get(name.toLowerCase());
    const matchedProduct = match?.id ? match : undefined;
    if (match && !match.id) warnings.push(`${name}: ada lebih dari satu produk ZARQA dengan nama ini; dibuat sebagai produk baru.`);
    if (matchedProduct) matched++;
    // An existing product keeps the images already copied to ZARQA.
    const shopeeImages = mediaRow
      ? ['ps_item_cover_image', ...Array.from({ length: 8 }, (_, i) => `ps_item_image.${i + 1}`)]
        .map((key) => mediaRow.get(key) ?? '').filter((url) => url && isShopeeImage(url))
      : [];
    const images = matchedProduct?.images?.length ? matchedProduct.images : [...new Set(shopeeImages)];
    if (!mediaRow) warnings.push(`${name}: tanpa media_info, produk tidak punya gambar dan kategori.`);

    for (const [i, r] of rows.entries()) {
      const variation = r.get('et_title_variation_name') ?? '';
      let [first, second] = variation ? splitVariation(variation, firstTierOptions) : ['', ''];
      if (firstIsSize) [first, second] = [second, first];
      const color = first || 'Standar';
      const size = second || 'All Size';
      let sku = useShopeeSkus ? shopeeSkus[i] : [base, skuPart(color), skuPart(size)].filter(Boolean).join('-');
      for (let n = 2; used.has(sku); n++) sku = `${useShopeeSkus ? shopeeSkus[i] : base}-${n}`;
      used.add(sku);
      const stock = wholeNumber(r.get('et_title_variation_stock'));
      lines.push([
        textCell(matchedProduct?.id ?? ''), textCell(name), textCell(category || 'Lainnya'), String(productPrice), '',
        String(weight), 'ya', textCell(description), textCell(images[0] ?? ''),
        textCell(sku), textCell(size), textCell(color), Number.isNaN(stock) ? '0' : String(stock),
        prices[i] > productPrice ? String(prices[i]) : '', textCell(images.slice(1).join(' ')),
        textCell(matchedProduct?.colorImages?.[color] ?? optionPhotos.get(color) ?? ''),
      ].join(','));
      variantCount++;
    }
  }

  return {
    csv: `\uFEFF${lines.join('\r\n')}\r\n`,
    products: sales.size - warnings.filter((w) => w.endsWith('produk dilewati.')).length,
    variants: variantCount,
    matched,
    kinds: [...byKind.keys()],
    warnings,
  };
}
