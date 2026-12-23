import type { Product, ProductVariant } from '@/lib/types/product';
import { validateProductForSale } from '@/lib/seller/validateProduct';

// One row per variant. Rows with the same product_id form one product; rows
// with an empty product_id and the same name form one new product.
export const PRODUCT_CSV_HEADER = [
  'product_id', 'name', 'category', 'price', 'compare_at_price', 'weight_grams', 'is_active',
  'description', 'image_url', 'sku', 'size', 'color', 'stock', 'variant_price', 'extra_image_urls', 'color_image_url',
] as const;
// Optional: a file without them keeps variant prices and other images as they are.
// variant_price is empty when the variant costs the product price.
// extra_image_urls lists the images after the main one, separated by spaces.
export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_PRODUCTS = 200;
export const EXPORT_MAX_PRODUCTS = 2000;

type Column = typeof PRODUCT_CSV_HEADER[number];
const REQUIRED: Column[] = ['name', 'category', 'price', 'weight_grams', 'sku', 'size', 'color', 'stock'];

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// Quote every text cell and defuse spreadsheet formulas (=, +, -, @, tab, CR).
function textCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function intCell(value: number | undefined) {
  return Number.isSafeInteger(value) ? String(value) : '';
}

export function productsToCsv(products: Product[]) {
  const lines = [PRODUCT_CSV_HEADER.join(',')];
  for (const p of products) {
    for (const v of p.variants) {
      lines.push([
        textCell(p.id), textCell(p.name), textCell(p.category), intCell(p.price), intCell(p.compareAtPrice),
        intCell(p.weight_grams), p.isActive ? 'ya' : 'tidak', textCell(p.description ?? ''), textCell(p.images?.[0] ?? ''),
        textCell(v.sku), textCell(v.size), textCell(v.color), intCell(v.stock),
        intCell(v.price), textCell((p.images ?? []).slice(1).join(' ')),
        textCell(p.colorImages?.[v.color] ?? ''),
      ].join(','));
    }
  }
  // BOM so spreadsheet apps read UTF-8; CRLF per RFC 4180.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function productCsvName(now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `zarqa-produk-${wib}.csv`;
}

// RFC 4180 reader: quoted cells, doubled quotes, commas and line breaks inside quotes.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// Undo the export's formula guard.
function plain(value: string) {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

export interface ImportGroup {
  key: string;
  productId?: string;
  lines: number[];
  name: string;
  category: string;
  price: number;
  compareAtPrice: number;
  weight: number;
  isActive: boolean;
  description: string;
  imageUrl: string;
  // null when the file has no extra_image_urls column.
  extraImages: string[] | null;
  // null when the file has no color_image_url column; colours without one keep their photo.
  colorImages: Record<string, string> | null;
  // The file has a variant_price column, so an empty cell clears a variant price.
  variantPrices: boolean;
  variants: ProductVariant[];
}

export interface ParseResult {
  groups: ImportGroup[];
  errors: { line: number; message: string }[];
}

function parseInt0(value: string): number {
  // Accepts 125000 and 125.000, not 1.5.
  const trimmed = value.trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(trimmed)) return Number(trimmed.replace(/\./g, ''));
  return /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
}

const colorPhoto = (color: string, url: string): Record<string, string> => (url ? { [color]: url } : {});

function parseActive(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (['', 'ya', 'yes', 'true', '1', 'aktif'].includes(v)) return true;
  if (['tidak', 'no', 'false', '0', 'nonaktif'].includes(v)) return false;
  return null;
}

export function parseProductCsv(text: string): ParseResult {
  const table = parseCsv(text);
  const errors: ParseResult['errors'] = [];
  if (table.length === 0) return { groups: [], errors: [{ line: 1, message: 'File kosong.' }] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const index = new Map(header.map((h, i) => [h, i]));
  const missing = REQUIRED.filter((c) => !index.has(c));
  if (missing.length) return { groups: [], errors: [{ line: 1, message: `Kolom wajib tidak ada: ${missing.join(', ')}.` }] };
  if (table.length - 1 > IMPORT_MAX_ROWS) {
    return { groups: [], errors: [{ line: 1, message: `Maksimal ${IMPORT_MAX_ROWS} baris per impor. Pecah file menjadi beberapa bagian.` }] };
  }

  const groups = new Map<string, ImportGroup>();
  const bad = new Set<string>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (c: Column) => plain(cells[index.get(c) ?? -1] ?? '').trim();
    const name = get('name');
    const productId = get('product_id');
    const key = productId ? `id:${productId}` : `new:${name.toLowerCase()}`;
    const price = parseInt0(get('price'));
    const compare = get('compare_at_price') ? parseInt0(get('compare_at_price')) : 0;
    const weight = parseInt0(get('weight_grams'));
    const stock = parseInt0(get('stock'));
    const variantPrice = get('variant_price') ? parseInt0(get('variant_price')) : undefined;
    const active = parseActive(get('is_active'));
    const fail = (message: string) => { errors.push({ line, message }); bad.add(key); };
    if (!name) return fail('Nama produk kosong.');
    if ([price, compare, weight].some(Number.isNaN)) return fail('Harga, harga coret, dan berat harus angka bulat.');
    if (Number.isNaN(stock)) return fail('Stok harus angka bulat nol atau lebih.');
    if (Number.isNaN(variantPrice)) return fail('Harga varian harus angka bulat atau kosong.');
    if (active === null) return fail('is_active harus "ya" atau "tidak".');

    const variant: ProductVariant = {
      sku: get('sku'), size: get('size'), color: get('color'), stock, reserved: 0,
      ...(variantPrice !== undefined ? { price: variantPrice } : {}),
    };
    const extra = index.has('extra_image_urls') ? get('extra_image_urls').split(/\s+/).filter(Boolean).join(' ') : null;
    const fields = {
      name, category: get('category'), price, compareAtPrice: compare, weight, isActive: active,
      description: get('description'), imageUrl: get('image_url'), extra,
    };
    const existing = groups.get(key);
    if (!existing) {
      const { extra: extraText, ...rest } = fields;
      groups.set(key, {
        key, ...(productId ? { productId } : {}), lines: [line], ...rest,
        extraImages: extraText === null ? null : extraText.split(' ').filter(Boolean),
        variantPrices: index.has('variant_price'), variants: [variant],
        colorImages: index.has('color_image_url') ? colorPhoto(variant.color, get('color_image_url')) : null,
      });
      return;
    }
    const current = { ...existing, extra: existing.extraImages === null ? null : existing.extraImages.join(' ') };
    const differs = (Object.keys(fields) as (keyof typeof fields)[]).find((f) => current[f] !== fields[f]);
    if (differs) return fail(`Data produk berbeda dengan baris ${existing.lines[0]} untuk produk yang sama (${differs}).`);
    existing.lines.push(line);
    if (existing.colorImages) Object.assign(existing.colorImages, colorPhoto(variant.color, get('color_image_url')));
    existing.variants.push(variant);
  });

  const valid: ImportGroup[] = [];
  for (const group of groups.values()) {
    if (bad.has(group.key)) continue;
    const problem = validateProductForSale({
      name: group.name, category: group.category, price: group.price, compareAtPrice: group.compareAtPrice,
      weight: group.weight, variants: group.variants,
    });
    if (problem) group.lines.forEach((line) => errors.push({ line, message: problem }));
    else valid.push(group);
  }
  if (valid.length > IMPORT_MAX_PRODUCTS) {
    return { groups: [], errors: [{ line: 1, message: `Maksimal ${IMPORT_MAX_PRODUCTS} produk per impor.` }] };
  }
  errors.sort((a, b) => a.line - b.line);
  return { groups: valid, errors };
}

export type PlanAction = 'create' | 'update' | 'unchanged' | 'error';

export interface PlanItem {
  group: ImportGroup;
  action: PlanAction;
  changes: string[];
  message?: string;
  // The product as read for the preview; updates are checked against it.
  base?: Product;
}

// Fields an import replaces on an existing product. Variants not in the file stay as they are.
export function mergedVariants(base: Product, group: ImportGroup): ProductVariant[] {
  const bySku = new Map(group.variants.map((v) => [v.sku, v]));
  const kept = base.variants.map((v) => {
    const incoming = bySku.get(v.sku);
    if (!incoming) return v;
    const merged: ProductVariant = { ...v, size: incoming.size, color: incoming.color, stock: incoming.stock };
    if (group.variantPrices) {
      delete merged.price;
      if (incoming.price !== undefined) merged.price = incoming.price;
    }
    return merged;
  });
  const known = new Set(base.variants.map((v) => v.sku));
  return [...kept, ...group.variants.filter((v) => !known.has(v.sku))];
}

export function planImport(groups: ImportGroup[], existing: Map<string, Product>): PlanItem[] {
  return groups.map((group) => {
    if (!group.productId) return { group, action: 'create', changes: [`${group.variants.length} varian baru`] };
    const base = existing.get(group.productId);
    if (!base) return { group, action: 'error', changes: [], message: `Produk ${group.productId} tidak ditemukan.` };
    const changes: string[] = [];
    if (base.name !== group.name) changes.push('nama');
    if (base.category !== group.category) changes.push('kategori');
    if (base.price !== group.price) changes.push('harga');
    if ((base.compareAtPrice ?? 0) !== group.compareAtPrice) changes.push('harga coret');
    if (base.weight_grams !== group.weight) changes.push('berat');
    if (base.isActive !== group.isActive) changes.push('status');
    if ((base.description ?? '') !== group.description) changes.push('deskripsi');
    if ((base.images?.[0] ?? '') !== group.imageUrl) changes.push('gambar utama');
    if (group.extraImages !== null && (base.images ?? []).slice(1).join(' ') !== group.extraImages.join(' ')) changes.push('gambar lain');
    if (Object.entries(group.colorImages ?? {}).some(([color, url]) => base.colorImages?.[color] !== url)) changes.push('foto warna');
    const known = new Map(base.variants.map((v) => [v.sku, v]));
    for (const v of group.variants) {
      const old = known.get(v.sku);
      if (!old) changes.push(`varian baru ${v.sku}`);
      else {
        if (old.stock !== v.stock) {
          if (v.stock < old.reserved) {
            return { group, action: 'error', changes: [], message: `Stok ${v.sku} tidak boleh kurang dari ${old.reserved} unit yang dipesan.`, base };
          }
          changes.push(`stok ${v.sku} ${old.stock}→${v.stock}`);
        }
        if (old.size !== v.size || old.color !== v.color) changes.push(`varian ${v.sku}`);
        if (group.variantPrices && old.price !== v.price) changes.push(`harga ${v.sku}`);
      }
    }
    return { group, action: changes.length ? 'update' : 'unchanged', changes, base };
  });
}

// The import sets the main image; other images of an existing product stay
// unless the file lists them.
export function importedImages(group: ImportGroup, base?: Product) {
  const rest = group.extraImages ?? base?.images?.slice(1) ?? [];
  return group.imageUrl ? [group.imageUrl, ...rest] : rest;
}

// Product fields written by an import, shared by create and update.
export function productFields(group: ImportGroup, base?: Product) {
  return {
    name: group.name,
    slug: slugify(group.name),
    description: group.description,
    category: group.category,
    price: group.price,
    weight_grams: group.weight,
    images: importedImages(group, base),
    ...(Object.keys(group.colorImages ?? {}).length ? { colorImages: { ...base?.colorImages, ...group.colorImages } } : {}),
    isActive: group.isActive,
  };
}
