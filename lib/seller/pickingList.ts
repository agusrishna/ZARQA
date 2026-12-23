import { canShip } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';
import { COURIERS } from '@/lib/seller/shippingSettings';
import { escapeHtml, formatPrintedAt } from '@/lib/seller/resiLabel';

export interface PickLine {
  key: string;
  name: string;
  sku: string;
  color: string;
  size: string;
  image: string;
  quantity: number;
  orders: number;
}

const tidy = (value: string | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const sizeRank = (size: string) => {
  const rank = SIZES.indexOf(size.toUpperCase().replace(/^FIT\s+/, ''));
  return rank === -1 ? SIZES.length : rank;
};

/** "ZARQA - Lylia Abaya | Gamis Remaja …" → "Lylia Abaya". */
export function pickName(name: string): string {
  const short = tidy(tidy(name).replace(/^ZARQA\s*[-–—:]\s*/i, '').split('|')[0]);
  return short || tidy(name);
}

export function courierName(order: Pick<Order, 'shipping'>): string {
  const code = tidy(order.shipping.courier);
  return COURIERS.find((courier) => courier.code === code)?.name ?? code.toUpperCase();
}

/** Only accepted orders that have not left the warehouse need picking. */
export function canPick(order: Pick<Order, 'status' | 'payment'>): boolean {
  return canShip(order) && ['paid', 'processing'].includes(order.status);
}

/** Couriers together, so parcels come out of the printer in handover piles. */
export function byCourier<T extends Pick<Order, 'shipping'>>(orders: T[]): T[] {
  return orders.map((order, index) => ({ order, index }))
    .sort((a, b) => courierName(a.order).localeCompare(courierName(b.order), 'id') || a.index - b.index)
    .map(({ order }) => order);
}

/** One line per variant over all orders, in the order a picker walks the shelves. */
export function pickLines(orders: Pick<Order, 'id' | 'items'>[]): PickLine[] {
  const lines = new Map<string, PickLine & { seen: Set<string> }>();
  for (const order of orders) {
    for (const item of order.items) {
      const key = [item.productId, item.sku, item.color, item.size].map(tidy).join('|').toUpperCase();
      const line = lines.get(key) ?? {
        key, name: pickName(item.name), sku: tidy(item.sku), color: tidy(item.color), size: tidy(item.size), image: item.image ?? '',
        quantity: 0, orders: 0, seen: new Set<string>(),
      };
      line.quantity += item.quantity;
      line.seen.add(order.id);
      line.orders = line.seen.size;
      lines.set(key, line);
    }
  }
  return [...lines.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'id') || a.color.localeCompare(b.color, 'id') || sizeRank(a.size) - sizeRank(b.size)
      || a.size.localeCompare(b.size, 'id', { numeric: true }) || a.sku.localeCompare(b.sku))
    .map(({ key, name, sku, color, size, image, quantity, orders: count }) => ({ key, name, sku, color, size, image, quantity, orders: count }));
}

const e = escapeHtml;
const variant = (color: string, size: string) => [color, size].map(tidy).filter(Boolean).join(', ') || '–';
const box = '<span class="box" aria-hidden="true"></span>';

const css = `
@page{size:A4 portrait;margin:11mm 10mm}
*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{background:#fff;color:#000;font:9.5pt/1.35 'Plus Jakarta Sans Variable',sans-serif}
@media screen{body{max-width:190mm;margin:0 auto;padding:6mm}}
header{display:flex;justify-content:space-between;align-items:flex-end;gap:6mm;padding-bottom:3mm;border-bottom:.5mm solid #000}
.brand{font-family:'Instrument Serif',serif;font-size:17pt;letter-spacing:.18em;line-height:1}
h1{font-size:15pt;line-height:1.15;margin-top:1.5mm}
.when{text-align:right;font-size:8.5pt}
.sum{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm;margin:4mm 0;padding-right:.4mm}
.sum div{border:.3mm solid #000;border-radius:1.5mm;padding:2mm 3mm}
.sum b{display:block;font-size:14pt;line-height:1.1}
.sum span{font-size:8pt}
.couriers{margin-bottom:4mm;font-size:9pt}
h2{font-size:11.5pt;margin:6mm 0 2mm;break-after:avoid}
table{width:100%;border-collapse:collapse;table-layout:fixed}
thead{display:table-header-group}
th,td{padding:0;text-align:left;font-weight:inherit}
/* Safari on iPhone splits table rows between pages but keeps a block whole, so each row is one block in one cell. */
tr,.row{break-inside:avoid;page-break-inside:avoid}
.row{display:grid;align-items:center;border-bottom:.25mm solid #888}
.row>*{padding:1.6mm 2mm;min-width:0;overflow-wrap:anywhere}
.picks .row{grid-template-columns:9mm 16mm minmax(0,1fr) 42mm 18mm 17mm 14mm}
.parcels .row{grid-template-columns:9mm 61mm 36mm minmax(0,1fr) 14mm}
th .row{background:#000;color:#fff;border:0;font-size:8pt;font-weight:700}
.n{text-align:center}
.qty{text-align:center;font-family:'JetBrains Mono Variable',monospace;font-size:13pt;font-weight:800}
.photo{width:12mm;height:12mm;object-fit:cover;border-radius:1mm;display:block}
.name{font-weight:700}
.small{font-size:7.5pt;color:#333}
.mono{font-family:'JetBrains Mono Variable',monospace;font-size:7.5pt}
.oid{font-size:7pt;white-space:nowrap}
.var{font-weight:700;font-size:10.5pt}
.box{display:inline-block;width:5mm;height:5mm;border:.4mm solid #000;border-radius:.8mm;vertical-align:middle}
.tag{border:.3mm solid #000;border-radius:.8mm;padding:0 1mm;font-size:7pt;font-weight:700}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin-top:9mm;break-inside:avoid;font-size:8.5pt}
.sign div{border-bottom:.3mm solid #000;height:14mm}
`;

// Waits for fonts and product photos (at most 5 s) so the print is complete.
const printScript = `
(function(){
  var photos=[].slice.call(document.images).map(function(i){return i.complete?0:new Promise(function(r){i.onload=r;i.onerror=function(){i.style.visibility='hidden';r();};});});
  var fonts=document.fonts&&document.fonts.load?Promise.all(['400 12px "Plus Jakarta Sans Variable"','700 12px "JetBrains Mono Variable"','400 12px "Instrument Serif"'].map(function(f){return document.fonts.load(f);})):0;
  var all=Promise.all(photos.concat([fonts])).catch(function(){});
  Promise.race([all,new Promise(function(r){setTimeout(r,5000);})]).then(function(){setTimeout(function(){window.focus();window.print();},50);});
})();`;

/** A4 picking list: totals per variant first, then the contents of every parcel. No phone numbers or addresses. */
export function renderPickingList(orders: Order[], opts: { fontCss?: string; printedAt: Date; autoPrint?: boolean }): string {
  const lines = pickLines(orders);
  const total = lines.reduce((sum, line) => sum + line.quantity, 0);
  const couriers = new Map<string, number>();
  for (const order of orders) couriers.set(courierName(order), (couriers.get(courierName(order)) ?? 0) + 1);
  const photo = (url: string) => (/^https:\/\//.test(url) ? `<img class="photo" src="${e(url)}" alt="" referrerpolicy="no-referrer">` : '');

  const row = (cells: string) => `<tr><td><div class="row">${cells}</div></td></tr>`;
  const picks = lines.map((line, index) => row(`<div class="n">${index + 1}</div><div>${photo(line.image)}</div>
<div><div class="name">${e(line.name)}</div><div class="mono">${e(line.sku)}</div></div>
<div class="var">${e(variant(line.color, line.size))}</div>
<div class="n">${line.orders}</div><div class="qty">${line.quantity}</div><div class="n">${box}</div>`)).join('');

  const parcels = orders.map((order, index) => row(`<div class="n">${index + 1}</div>
<div><div class="mono oid">${e(order.id)}</div><div class="name">${e(tidy(order.shipping.customer_name))}</div>${order.preorder ? '<span class="tag">PRE-ORDER</span>' : ''}</div>
<div><div>${e(`${courierName(order)} ${tidy(order.shipping.courier_service).toUpperCase()}`)}</div><div class="mono">${e(tidy(order.shipping.waybill_number) || 'Belum ada resi')}</div>${order.shipping.origin ? `<div><b>Ambil di ${e(order.shipping.origin.name)}</b></div>` : ''}</div>
<div>${order.items.map((item) => `<div><b>${item.quantity}×</b> ${e(pickName(item.name))} <span class="small">(${e(variant(item.color, item.size))})</span></div>`).join('')}</div>
<div class="n">${box}</div>`)).join('');

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Picking list ZARQA</title>
<style>${opts.fontCss ?? ''}${css}</style></head><body>
<header><div><div class="brand">ZARQA</div><h1>Picking list</h1></div><div class="when">${e(formatPrintedAt(opts.printedAt))}</div></header>
<section class="sum"><div><b>${orders.length}</b><span>pesanan</span></div><div><b>${lines.length}</b><span>varian</span></div><div><b>${total}</b><span>barang diambil</span></div><div><b>${couriers.size}</b><span>kurir</span></div></section>
<p class="couriers">${[...couriers].map(([name, count]) => `${e(name)}: <b>${count}</b>`).join(' · ')}</p>
<h2>Barang yang diambil</h2>
<table class="picks"><thead><tr><th><div class="row"><span class="n">No</span><span>Foto</span><span>Produk dan SKU</span><span>Varian</span><span class="n">Pesanan</span><span class="n">Jumlah</span><span class="n">Ambil</span></div></th></tr></thead><tbody>${picks}</tbody></table>
<h2>Isi tiap paket</h2>
<table class="parcels"><thead><tr><th><div class="row"><span class="n">No</span><span>Pesanan</span><span>Kurir dan resi</span><span>Isi</span><span class="n">Kemas</span></div></th></tr></thead><tbody>${parcels}</tbody></table>
<section class="sign"><div>Diambil oleh</div><div>Diperiksa oleh</div></section>
${opts.autoPrint ? `<script>${printScript}</script>` : ''}</body></html>`;
}
