import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFirstSheet } from '../lib/seller/xlsx';
import { isShopeeImage, shopeeCategory, shopeeToCsv, splitVariation, ShopeeImportError } from '../lib/seller/shopeeImport';
import { parseProductCsv } from '../lib/seller/productCsv';

const NOTE = ['', '', ''];
const sheet = (kind: string, keys: string[], rows: string[][]) =>
  ({ fileName: `${kind}.xlsx`, rows: [keys, [kind, 'hash', '0', '1', '{}'], keys.map(() => 'Header'), NOTE, NOTE, NOTE, ...rows] });

const sales = sheet('sales_info', ['et_title_product_id', 'et_title_product_name', 'et_title_variation_id', 'et_title_variation_name',
  'et_title_parent_sku', 'et_title_variation_sku', 'et_title_variation_price', 'et_title_variation_stock'], [
  ['11', 'ZARQA - Marina Abaya | Gamis', '1', 'Hitam,XS', 'Marina Abaya', 'Marina Abaya', '168000', '5'],
  ['11', 'ZARQA - Marina Abaya | Gamis', '2', 'Hitam,XXL', '', 'Marina Abaya', '194000', '2'],
  ['11', 'ZARQA - Marina Abaya | Gamis', '3', 'Broken White, Ivory,XS', '', 'Marina Abaya', '168000', '0'],
  ['22', 'ZARQA - Daily Pashmina', '4', 'Rosepink', '', '', '99000', '7'],
]);
const shipping = sheet('shipping_info', ['et_title_product_id', 'et_title_parent_sku', 'et_title_product_name', 'et_title_variation_id',
  'et_title_variation_name', 'et_title_product_weight'], [
  ['11', '', '', '1', '', '600'], ['11', '', '', '2', '', '650'], ['11', '', '', '3', '', '600'], ['22', '', '', '4', '', '200'],
]);
const basic = sheet('basic_info', ['et_title_product_id', 'et_title_parent_sku', 'et_title_product_name', 'et_title_product_description'], [
  ['11', 'Marina Abaya', 'ZARQA - Marina Abaya | Gamis', 'Gamis – bordir'],
]);
const media = sheet('media_info', ['et_title_product_id', 'et_title_parent_sku', 'et_title_product_name', 'et_title_product_category',
  'ps_item_cover_image', 'ps_item_image.1', 'et_title_variation_1', 'et_title_option_1_for_variation_1', 'et_title_option_2_for_variation_1'], [
  ['11', '', '', '100506 - Muslim Fashion/Women Muslim Wear/Dresses/Abaya Cloak', 'https://cf.shopee.co.id/file/a', 'https://evil.example/b',
    'Warna', 'Hitam', 'Broken White, Ivory'],
]);

test('helpers read Shopee categories, variation names and image hosts', () => {
  assert.equal(shopeeCategory('100495 - Muslim Fashion/Women Muslim Wear/Veils/Pashmina'), 'Pashmina');
  assert.deepEqual(splitVariation('Broken White, Ivory,XS', ['Hitam', 'Broken White, Ivory']), ['Broken White, Ivory', 'XS']);
  assert.deepEqual(splitVariation('Hitam,Fit M', []), ['Hitam', 'Fit M']);
  assert.ok(isShopeeImage('https://cf.shopee.co.id/file/x'));
  assert.ok(isShopeeImage('https://down-id.img.susercontent.com/file/x'));
  assert.ok(!isShopeeImage('http://cf.shopee.co.id/file/x'));
  assert.ok(!isShopeeImage('https://cf.shopee.co.id.evil.example/x'));
});

test('Shopee exports become importable ZARQA rows with variant prices', () => {
  const out = shopeeToCsv([media, sales, basic, shipping]);
  assert.equal(out.variants, 4);
  assert.match(out.warnings.join(' '), /Daily Pashmina: tanpa media_info/);
  assert.match(out.warnings.join(' '), /terberat, 650 g/);
  const { groups, errors } = parseProductCsv(out.csv);
  assert.deepEqual(errors, []);
  const [marina, pashmina] = groups;
  assert.equal(marina.category, 'Abaya Cloak');
  assert.equal(marina.description, 'Gamis – bordir');
  assert.equal(marina.price, 168000);
  assert.equal(marina.weight, 650);
  assert.equal(marina.imageUrl, 'https://cf.shopee.co.id/file/a');
  assert.deepEqual(marina.extraImages, []);
  assert.deepEqual(marina.variants.map((v) => [v.sku, v.color, v.size, v.stock, v.price]), [
    ['MARINA-ABAYA-HITAM-XS', 'Hitam', 'XS', 5, undefined],
    ['MARINA-ABAYA-HITAM-XXL', 'Hitam', 'XXL', 2, 194000],
    ['MARINA-ABAYA-BROKEN-WHITE-IVORY-XS', 'Broken White, Ivory', 'XS', 0, undefined],
  ]);
  assert.equal(pashmina.category, 'Lainnya');
  assert.deepEqual(pashmina.variants.map((v) => [v.sku, v.color, v.size]), [['DAILY-PASHMINA-ROSEPINK-ALL-SIZE', 'Rosepink', 'All Size']]);
});

test('a product with the same name updates it and keeps its ZARQA images', () => {
  const out = shopeeToCsv([sales, shipping, media], [{ id: 'z1', name: 'zarqa - marina abaya | gamis', images: ['https://firebasestorage.googleapis.com/x'] }]);
  assert.equal(out.matched, 1);
  const [marina] = parseProductCsv(out.csv).groups;
  assert.equal(marina.productId, 'z1');
  assert.equal(marina.imageUrl, 'https://firebasestorage.googleapis.com/x');
});

test('missing or foreign files are refused', () => {
  assert.throws(() => shopeeToCsv([sales]), /shipping_info/);
  assert.throws(() => shopeeToCsv([sales, shipping, { fileName: 'x.xlsx', rows: [['a']] }]), ShopeeImportError);
  assert.throws(() => shopeeToCsv([sales, sales, shipping]), /lebih dari sekali/);
});

// A stored (uncompressed) zip is enough to exercise the reader.
function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(text);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true); local.set(nameBytes, 30); local.set(data, 30 + nameBytes.length);
    const entry = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true); entry.set(nameBytes, 46);
    locals.push(local); central.push(entry); offset += local.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true);
  ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const part of [...locals, ...central, end]) { out.set(part, at); at += part.length; }
  return out;
}

test('xlsx reader handles shared, inline and rich strings, numbers and gaps', async () => {
  const bytes = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Gamis &amp; Abaya</t></si><si><r><t>ZARQA </t></r><r><t xml:space="preserve">– Marina</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>56918591980</v></c></row>'
      + '<row r="3"><c r="B3" t="s"><v>1</v></c><c r="C3" t="inlineStr"><is><t>a&lt;b&#x2013;</t></is></c></row></sheetData></worksheet>',
  });
  assert.deepEqual(await readFirstSheet(bytes), [['Gamis & Abaya', '', '56918591980'], [], ['', 'ZARQA – Marina', 'a<b–']]);
  await assert.rejects(readFirstSheet(new TextEncoder().encode('not a zip')), /bukan file Excel/);
});

test('the image proxy fetches only Shopee images, without redirects, under the size cap', async () => {
  const { fetchShopeeImage, SHOPEE_IMAGE_MAX_BYTES } = await import('../lib/seller/shopeeImageFetch');
  const calls: [string, RequestInit | undefined][] = [];
  const fake = (body: BodyInit | null, headers: Record<string, string>, status = 200) =>
    (async (url: string | URL | Request, init?: RequestInit) => { calls.push([String(url), init]); return new Response(body, { status, headers }); }) as typeof fetch;
  const ok = await fetchShopeeImage('https://cf.shopee.co.id/file/a', fake(new Uint8Array([1, 2, 3]), { 'content-type': 'image/jpeg' }));
  assert.deepEqual([...ok.bytes], [1, 2, 3]);
  assert.equal(ok.contentType, 'image/jpeg');
  assert.equal(calls[0][1]?.redirect, 'error');
  await assert.rejects(fetchShopeeImage('https://example.com/a.jpg', fake('x', {})), /Hanya gambar dari Shopee/);
  await assert.rejects(fetchShopeeImage('https://cf.shopee.co.id/file/a', fake('<html>', { 'content-type': 'text/html' })), /bukan gambar/);
  await assert.rejects(fetchShopeeImage('https://cf.shopee.co.id/file/a', fake(null, {}, 404)), /tidak ditemukan/);
  const big = new Uint8Array(SHOPEE_IMAGE_MAX_BYTES + 1);
  await assert.rejects(fetchShopeeImage('https://cf.shopee.co.id/file/a', fake(big, { 'content-type': 'image/png' })), /terlalu besar/);
});

test('colour photos come from the variation images of media_info', () => {
  const withPhotos = sheet('media_info', ['et_title_product_id', 'et_title_variation_1', 'et_title_option_1_for_variation_1', 'et_title_option_image_1_for_variation_1'],
    [['11', 'Warna', 'Hitam', 'https://cf.shopee.co.id/file/warna-hitam']]);
  const out = shopeeToCsv([sales, shipping, withPhotos]);
  assert.ok(out.csv.includes('"https://cf.shopee.co.id/file/warna-hitam"'));
});
