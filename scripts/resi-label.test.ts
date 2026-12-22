import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../lib/types/order';
import { DEFAULT_RESI_DESIGN, renderResiDocument, buildResiCodes } from '../lib/seller/resiLabel';
import { ZARQA_RESI_DESIGN, loadResiDesign, modelName, orderToResiView, saveResiDesign } from '../lib/seller/orderResiLabel';

const order = {
  id: 'ORD-TEST-1',
  items: [
    { productId: 'p1', sku: 'A', name: 'ZARQA - Marina Abaya | Gamis Simple', color: 'Hitam', size: 'XXL', quantity: 1, price_at_purchase: 1, image: '' },
    { productId: 'p1', sku: 'A', name: 'ZARQA - Marina Abaya | Gamis Simple', color: 'Hitam', size: 'XXL', quantity: 2, price_at_purchase: 1, image: '' },
    { productId: 'p2', sku: 'B', name: 'Lylia <Abaya>', color: 'Coklat', size: 'M', quantity: 1, price_at_purchase: 1, image: '' },
  ],
  shipping: {
    courier: 'sicepat', courier_service: 'reg', waybill_number: 'WYB-1797852851446',
    customer_name: 'Uji <b>Staging</b>', phone: '081200000000',
    address: { detail: 'Jl. Uji No. 1', district: 'Coblong', city: 'Bandung', province: 'Jawa Barat', postalCode: '40131' },
  },
} as unknown as Order;

test('short model names drop the store prefix and the marketing title', () => {
  assert.equal(modelName('ZARQA - Marina Abaya | Gamis Simple Wanita'), 'MARINA ABAYA');
  assert.equal(modelName('Pashmina Inner'), 'PASHMINA INNER');
});

test('an order becomes an Order List label view', () => {
  const view = orderToResiView(order, { originName: 'Gudang ZARQA', originPhone: '0811', originAreaLabel: 'Ciwidey' });
  assert.equal(view.kurirNama, 'SICEPAT');
  assert.equal(orderToResiView({ ...order, shipping: { ...order.shipping, courier: 'jnt' } } as Order, null).kurirNama, 'J&T EXPRESS');
  assert.equal(view.layanan, 'REG');
  assert.equal(view.cod, null);
  assert.equal(view.noResi, 'WYB-1797852851446');
  assert.equal(view.sortCode, '40131');
  assert.deepEqual(view.sortSide, ['BANDUNG', 'COBLONG']);
  assert.equal(view.items.length, 2);
  assert.equal(view.items[0].qty, 3);
  assert.equal(view.totalQty, 4);
  assert.equal(view.itemQr, 'MARINA ABAYA|HITAM|XXL|3\nLYLIA <ABAYA>|COKLAT|M|1');
  assert.deepEqual(view.pengirim, { nama: 'Gudang ZARQA', detail: ['0811', 'Ciwidey'] });
  assert.equal(orderToResiView(order, null).pengirim.nama, 'ZARQA');
});

test('buyer text is escaped in the printed document', () => {
  const view = orderToResiView(order, null);
  const html = renderResiDocument([{ view, codes: { awbBarcode: '', awbQr: '', orderBarcode: '', itemQr: '' } }], DEFAULT_RESI_DESIGN);
  assert.ok(html.includes('Uji &lt;b&gt;Staging&lt;/b&gt;'));
  assert.ok(!html.includes('<b>Staging</b>'));
  assert.ok(html.includes('WYB-1797852851446'));
});

test('barcodes and QR codes render as SVG', async () => {
  const codes = await buildResiCodes(orderToResiView(order, null), DEFAULT_RESI_DESIGN);
  assert.match(codes.awbBarcode, /^<svg /);
  assert.match(codes.awbQr, /^<svg /);
  assert.match(codes.itemQr, /^<svg /);
});

test('the order code stays inside the label border', async () => {
  const width = (svg: string) => Number(/ width="([\d.]+)mm"/.exec(svg)?.[1]);
  const long = await buildResiCodes(orderToResiView({ ...order, id: 'ORD-1497BE0BB058F470317B00A27D4C355A' } as Order, null), DEFAULT_RESI_DESIGN);
  // 36 characters do not fit as printable bars, so the number becomes a QR code.
  assert.match(long.orderBarcode, /data-modules/);
  assert.equal(width(long.orderBarcode), 14);
  const short = await buildResiCodes(orderToResiView(order, null), DEFAULT_RESI_DESIGN);
  assert.match(short.orderBarcode, /data-module-mm/);
  assert.ok(width(short.orderBarcode) <= 52);
});

test('the saved design is checked before use', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.deepEqual(loadResiDesign(storage), ZARQA_RESI_DESIGN);
  saveResiDesign(storage, { ...DEFAULT_RESI_DESIGN, template: 'bold', posisiIsi: 'atas', ukuran: '100x100' });
  const loaded = loadResiDesign(storage);
  assert.equal(loaded.template, 'bold');
  assert.equal(loaded.posisiIsi, 'atas');
  assert.equal(loaded.ukuran, '100x100');
  store.set('zarqa:resi-design', '{"template":"evil","fontScale":500}');
  assert.deepEqual(loadResiDesign(storage), ZARQA_RESI_DESIGN);
  store.set('zarqa:resi-design', '{broken');
  assert.deepEqual(loadResiDesign(storage), ZARQA_RESI_DESIGN);
});
