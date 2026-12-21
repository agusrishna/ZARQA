import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../lib/types/product';
import {
  IMPORT_MAX_ROWS, PRODUCT_CSV_HEADER, importedImages, mergedVariants, parseCsv, parseProductCsv, planImport, productsToCsv,
} from '../lib/seller/productCsv';

const product: Product = {
  id: 'p1', name: 'Kemeja Linen', slug: 'kemeja-linen', description: '-Adem, "nyaman"\nbaris dua', category: 'kemeja',
  price: 189000, compareAtPrice: 229000, weight_grams: 300, isActive: true, soldCount: 4,
  images: ['https://img/1.jpg', 'https://img/2.jpg'], createdAt: 0, updatedAt: 0,
  variants: [
    { sku: 'KL-M', size: 'M', color: 'Putih', stock: 5, reserved: 2 },
    { sku: 'KL-L', size: 'L', color: 'Putih', stock: 3, reserved: 0 },
  ],
};
const header = PRODUCT_CSV_HEADER.join(',');
// Files made before variant_price and extra_image_urls existed.
const legacyHeader = PRODUCT_CSV_HEADER.slice(0, 13).join(',');

test('export round-trips through import, formula guard included', () => {
  const csv = productsToCsv([product]);
  assert.ok(csv.startsWith('\uFEFF' + header + '\r\n'));
  assert.match(csv, /"'-Adem, ""nyaman""\nbaris dua"/);
  const { groups, errors } = parseProductCsv(csv);
  assert.deepEqual(errors, []);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].description, product.description);
  assert.deepEqual(groups[0].lines, [2, 3]);
  assert.deepEqual(planImport(groups, new Map([['p1', product]])).map((p) => p.action), ['unchanged']);
});

test('csv reader handles quotes, CRLF and blank lines', () => {
  assert.deepEqual(parseCsv('a,"b,c","d""e"\r\n\r\n1,2,3'), [['a', 'b,c', 'd"e'], ['1', '2', '3']]);
});

test('updates list the changes and keep variants missing from the file', () => {
  const csv = [legacyHeader,
    'p1,Kemeja Linen,kemeja,199.000,229000,300,ya,x,https://img/new.jpg,KL-M,M,Putih,8',
    'p1,Kemeja Linen,kemeja,199.000,229000,300,ya,x,https://img/new.jpg,KL-XL,XL,Hitam,4'].join('\n');
  const { groups, errors } = parseProductCsv(csv);
  assert.deepEqual(errors, []);
  const [plan] = planImport(groups, new Map([['p1', product]]));
  assert.equal(plan.action, 'update');
  assert.deepEqual(plan.changes, ['harga', 'deskripsi', 'gambar utama', 'stok KL-M 5→8', 'varian baru KL-XL']);
  assert.deepEqual(mergedVariants(product, groups[0]).map((v) => [v.sku, v.stock, v.reserved]),
    [['KL-M', 8, 2], ['KL-L', 3, 0], ['KL-XL', 4, 0]]);
  assert.deepEqual(importedImages(groups[0], product), ['https://img/new.jpg', 'https://img/2.jpg']);
});

test('stock below reserved, unknown ids and bad rows are reported per line', () => {
  const csv = [header,
    'p1,Kemeja Linen,kemeja,189000,229000,300,ya,,https://img/1.jpg,KL-M,M,Putih,1',
    'nope,Topi,aksesoris,50000,,100,ya,,,T-1,All,Hitam,2',
    ',Kaos,kaos,1.5,,200,ya,,,K-1,M,Hitam,2',
    ',Celana,celana,150000,,400,mungkin,,,C-1,30,Hitam,2',
    ',Rok,rok,120000,,300,ya,,,R-1,M,Hitam,2',
    ',Rok,rok,125000,,300,ya,,,R-2,L,Hitam,2'].join('\n');
  const { groups, errors } = parseProductCsv(csv);
  assert.deepEqual(errors.map((e) => e.line), [4, 5, 7]);
  assert.match(errors[2].message, /berbeda dengan baris 6/);
  const plans = planImport(groups, new Map([['p1', product]]));
  assert.deepEqual(plans.map((p) => p.action), ['error', 'error']);
  assert.match(plans[0].message!, /kurang dari 2 unit/);
  assert.match(plans[1].message!, /tidak ditemukan/);
});

test('new products group by name and are validated as a whole', () => {
  const csv = [header,
    ',Jaket Denim,jaket,350000,,700,tidak,,,JD-M,M,Biru,3',
    ',jaket denim,jaket,350000,,700,tidak,,,JD-L,L,Biru,1',
    ',Syal,aksesoris,90000,80000,100,ya,,,S-1,All,Merah,1'].join('\n');
  const { groups, errors } = parseProductCsv(csv);
  // Same name in another case is the same product but the name field differs.
  assert.equal(errors.length, 2);
  assert.match(errors[0].message, /berbeda dengan baris 2/);
  assert.match(errors[1].message, /Harga coret/);
  assert.equal(groups.length, 0);
  const ok = parseProductCsv([header, ',Jaket Denim,jaket,350000,,700,tidak,,,JD-M,M,Biru,3', ',Jaket Denim,jaket,350000,,700,tidak,,,JD-L,L,Biru,1'].join('\n'));
  assert.deepEqual(planImport(ok.groups, new Map()).map((p) => [p.action, p.changes]), [['create', ['2 varian baru']]]);
});

test('missing columns and oversized files are refused up front', () => {
  assert.match(parseProductCsv('name,price\nA,1').errors[0].message, /Kolom wajib tidak ada: category/);
  const big = [header, ...Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => `,P${i},x,1000,,1,ya,,,S${i},M,H,1`)].join('\n');
  assert.match(parseProductCsv(big).errors[0].message, /Maksimal 1000 baris/);
});

test('variant prices and extra images are read, diffed and merged', () => {
  const base: Product = { ...product, description: 'x', variants: [{ ...product.variants[0], price: 210000 }, product.variants[1]] };
  const csv = [header,
    'p1,Kemeja Linen,kemeja,189000,229000,300,ya,x,https://img/1.jpg,KL-M,M,Putih,5,,https://img/3.jpg  https://img/4.jpg',
    'p1,Kemeja Linen,kemeja,189000,229000,300,ya,x,https://img/1.jpg,KL-L,L,Putih,3,215000,https://img/3.jpg https://img/4.jpg'].join('\n');
  const { groups, errors } = parseProductCsv(csv);
  assert.deepEqual(errors, []);
  assert.deepEqual(groups[0].extraImages, ['https://img/3.jpg', 'https://img/4.jpg']);
  const [plan] = planImport(groups, new Map([['p1', base]]));
  assert.deepEqual(plan.changes, ['gambar lain', 'harga KL-M', 'harga KL-L']);
  assert.deepEqual(mergedVariants(base, groups[0]).map((v) => [v.sku, v.price]), [['KL-M', undefined], ['KL-L', 215000]]);
  assert.deepEqual(importedImages(groups[0], base), ['https://img/1.jpg', 'https://img/3.jpg', 'https://img/4.jpg']);
  const low = csv.replace(',215000,', ',150000,');
  assert.match(parseProductCsv(low).errors[0].message, /Harga varian/);
});
