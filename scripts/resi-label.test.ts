import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../lib/types/order';
import { DEFAULT_RESI_DESIGN, renderResiDocument, buildResiCodes, paperLabel } from '../lib/seller/resiLabel';
import { byCourier, canPick, pickLines, renderPickingList } from '../lib/seller/pickingList';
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

test('short paper uses the compact layout', async () => {
  const view = orderToResiView(order, null);
  const body = async (ukuran: '100x150' | '100x100' | '100x75') => {
    const design = { ...DEFAULT_RESI_DESIGN, ukuran };
    return renderResiDocument([{ view, codes: await buildResiCodes(view, design) }], design);
  };
  assert.match(await body('100x150'), /<body class="tpl-modern">/);
  assert.match(await body('100x100'), /<body class="tpl-modern compact">/);
  const mini = await body('100x75');
  assert.match(mini, /<body class="tpl-modern compact mini">/);
  assert.match(mini, /@page\{size:100mm 75mm/);
  assert.ok(!mini.includes('class="pack-qr"'));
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
  saveResiDesign(storage, { ...DEFAULT_RESI_DESIGN, ukuran: 'custom', customW: 78, customH: 100 });
  assert.equal(paperLabel(loadResiDesign(storage)), '78×100 mm');
  store.set('zarqa:resi-design', '{"ukuran":"custom","customW":9000,"customH":"x"}');
  assert.equal(paperLabel(loadResiDesign(storage)), '100×150 mm');
  store.set('zarqa:resi-design', '{"template":"evil","fontScale":500}');
  assert.deepEqual(loadResiDesign(storage), ZARQA_RESI_DESIGN);
  store.set('zarqa:resi-design', '{broken');
  assert.deepEqual(loadResiDesign(storage), ZARQA_RESI_DESIGN);
});

test('the picking list adds up variants over all orders', () => {
  const second = { ...order, id: 'ORD-TEST-2', status: 'paid', payment: { status: 'paid' }, items: [order.items[0]], shipping: { ...order.shipping, courier: 'jne', waybill_number: '' } } as unknown as Order;
  const lines = pickLines([order, second]);
  assert.deepEqual(lines.map((l) => [l.name, l.color, l.size, l.quantity, l.orders]), [
    ['Lylia <Abaya>', 'Coklat', 'M', 1, 1], ['Marina Abaya', 'Hitam', 'XXL', 4, 2],
  ]);
  assert.deepEqual(byCourier([order, second]).map((o) => o.id), ['ORD-TEST-2', 'ORD-TEST-1']);
  assert.equal(canPick(second), true);
  assert.equal(canPick({ ...second, status: 'shipped' } as Order), false);
  assert.equal(canPick({ ...second, payment: { status: 'pending' } } as Order), false);
  const html = renderPickingList([order, second], { printedAt: new Date(2026, 11, 22, 17, 30) });
  assert.match(html, /@page\{size:A4 portrait/);
  assert.ok(html.includes('Belum ada resi'));
  assert.ok(html.includes('Lylia &lt;Abaya&gt;') && !html.includes('<Abaya>'));
  // Pickers do not need the buyer's phone number or address.
  assert.ok(!html.includes('081200000000') && !html.includes('Jl. Uji No. 1'));
});
