import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';
import { ORDER_TABS, orderNote, orderTabClauses, orderTabHref, parseOrderTab } from '../lib/seller/orderTabs';
import { change, niceMax, performancePeriod, previousPeriod, productSales, salesFigures, salesSeries, shopRating } from '../lib/seller/performance';
import { summarizePaidOrders } from '../lib/seller/financeSummary';
import { HELP_GROUPS, HELP_TOPICS, helpForGroup, searchHelp } from '../lib/seller/help';
import { sellerPage } from '../lib/seller/pageTitles';
import { RETURN_GROUPS } from '../lib/seller/returnGroups';
import { needsPreparationReview } from '../lib/seller/orderAttention';
import { returnLabels } from '../lib/types/returns';
import type { Order } from '../lib/types/order';

const at = (iso: string) => ({ seconds: Date.parse(iso) / 1000 }) as unknown as Order['payment']['paid_at'];
function order(over: { user?: string; paid?: string; total?: number; status?: Order['status']; pay?: Order['payment']['status']; provider?: string; items?: Partial<Order['items'][number]>[] }): Order {
  return {
    id: 'A', userId: over.user ?? 'u1', productIds: [], status: over.status ?? 'paid', createdAt: 0, updatedAt: 0,
    items: (over.items ?? [{ productId: 'p1', quantity: 2, price_at_purchase: 50_000 }]) as Order['items'],
    financials: { subtotal: 100_000, shipping_fee: 10_000, total: over.total ?? 110_000 },
    shipping: { courier: 'jne', courier_service: 'reg', status: 'pending', provider_status: over.provider, customer_name: 'Budi', phone: '1', address: {} as Order['shipping']['address'] },
    payment: { method: 'midtrans', status: over.pay ?? 'paid', paid_at: over.paid ? at(over.paid) : undefined },
  };
}
const read = (href: string) => parseOrderTab(new URL(href, 'http://x.test').searchParams);

test('order tabs survive the URL and fall back to orders to ship', () => {
  for (const tab of ORDER_TABS) for (const sub of [undefined, ...(tab.subs ?? []).map((s) => s.id)]) {
    const state = { tab: tab.id, sub, sort: 'oldest' as const };
    assert.deepEqual(read(orderTabHref(state)), state);
  }
  assert.deepEqual(read('/seller/orders?tab=nope&sub=refund'), { tab: 'to_ship', sub: undefined, sort: 'newest' });
});

test('every tab query has a composite index in both directions', () => {
  const { indexes } = JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as { indexes: Array<{ collectionGroup: string; fields: Array<{ fieldPath: string; order?: string }> }> };
  const keys = new Set(indexes.filter((i) => i.collectionGroup === 'orders').map((i) => i.fields.map((f) => `${f.fieldPath}:${f.order}`).join()));
  for (const tab of ORDER_TABS) for (const { id } of [{ id: undefined }, ...(tab.subs ?? [])]) {
    const clauses = orderTabClauses({ tab: tab.id, sub: id });
    if (!clauses.length) continue;
    for (const direction of ['ASCENDING', 'DESCENDING']) {
      assert.ok(keys.has([...clauses.map((c) => `${c.field}:ASCENDING`), `createdAt:${direction}`].join()), `${tab.id}/${id} ${direction}`);
    }
  }
});

test('order notes name the deadline and flag late, failed and refundable orders', () => {
  const paid = order({ paid: '2026-12-20T03:00:00Z' });
  const start = Date.parse('2026-12-20T03:00:00Z') / 1000;
  assert.equal(orderNote(paid, start + 3600).urgent, false);
  assert.match(orderNote(paid, start + 3600).text, /21 Des.*10\.00 WIB/);
  assert.equal(orderNote(paid, start + 86_400).urgent, true);
  assert.equal(needsPreparationReview(paid, start + 86_400), true);
  assert.equal(orderNote(order({ provider: 'returned', status: 'shipped' }), 0).urgent, true);
  assert.equal(orderNote(order({ provider: 'cancelled', status: 'processing' }), 0).urgent, true);
  const replaced = order({ provider: 'confirmed', status: 'processing' });
  replaced.shipping = { ...replaced.shipping, status: 'ready_to_ship', history: [{ status: 'ready_to_ship', provider_status: 'waybill_changed', at: 1 }] };
  assert.match(orderNote(replaced, 0).text, /label terbaru/);
  replaced.shipping.history!.push({ status: 'pending', provider_status: 'reship', at: 2 });
  assert.equal(orderNote(replaced, 0).urgent, false);
  assert.match(orderNote(order({ status: 'cancelled' }), 0).text, /Midtrans/);
  const refunded = { ...order({ status: 'cancelled' }), refund: { status: 'manual' as const, amount: 1, source: 'shipment' as const, requested_at: 1 } };
  assert.equal(orderNote(refunded, 0).urgent, true);
  assert.equal(orderNote({ ...refunded, refund: { ...refunded.refund, status: 'sent' } }, 0).urgent, false);
  assert.equal(orderNote(order({ status: 'cancelled', pay: 'expired' }), 0).urgent, false);
});

test('periods follow WIB and compare with the same length before', () => {
  const now = new Date('2026-12-21T18:00:00Z'); // 01.00 WIB on the 22nd
  assert.deepEqual(performancePeriod('today', '', now), { from: '2026-12-22', to: '2026-12-22' });
  assert.deepEqual(performancePeriod('yesterday', '', now), { from: '2026-12-21', to: '2026-12-21' });
  assert.deepEqual(performancePeriod('7d', '', now), { from: '2026-12-16', to: '2026-12-22' });
  assert.deepEqual(previousPeriod({ from: '2026-12-16', to: '2026-12-22' }), { from: '2026-12-09', to: '2026-12-15' });
  assert.deepEqual(performancePeriod('day', '2027-01-01', now), { from: '2026-12-22', to: '2026-12-22' });
});

test('sales figures and series add up', () => {
  const orders = [order({ paid: '2026-12-21T17:30:00Z' }), order({ paid: '2026-12-21T18:10:00Z', total: 90_000 }), order({ user: 'u2', paid: '2026-12-21T18:20:00Z', total: 100_000 })];
  assert.deepEqual(salesFigures(orders), { sales: 300_000, orders: 3, units: 6, buyers: 2, perOrder: 100_000, perBuyer: 150_000 });
  const hours = salesSeries(orders, { from: '2026-12-22', to: '2026-12-22' }, new Date('2026-12-21T19:05:00Z'));
  assert.deepEqual(hours.map((h) => [h.label, h.figures.orders]), [['00.00', 1], ['01.00', 2], ['02.00', 0]]);
  const days = salesSeries(orders, { from: '2026-12-21', to: '2026-12-22' }, new Date('2026-12-21T19:05:00Z'));
  assert.deepEqual(days.map((d) => d.figures.orders), [0, 3]);
  assert.equal(change(150, 100), 50);
  assert.equal(change(5, 0), null);
  assert.deepEqual([0, 7, 23, 110_000].map(niceMax), [1, 10, 25, 200_000]);
});

test('product sales count an order once per product', () => {
  const rows = productSales([order({ items: [{ productId: 'a', name: 'A', quantity: 1, price_at_purchase: 10 }, { productId: 'a', name: 'A', quantity: 2, price_at_purchase: 10 }, { productId: 'b', name: 'B', quantity: 1, price_at_purchase: 100 }] })]);
  assert.deepEqual(rows.map((r) => [r.productId, r.units, r.sales, r.orders]), [['b', 1, 100, 1], ['a', 3, 30, 1]]);
  assert.deepEqual(shopRating([{ ratingAvg: 5, ratingCount: 1 }, { ratingAvg: 4, ratingCount: 3 }, {}]), { average: 4.3, count: 4 });
  assert.equal(shopRating([{}]), null);
});

test('the finance summary counts orders that lack optional discounts', () => {
  const summary = summarizePaidOrders([order({ paid: '2026-12-20T18:00:00Z' }), order({ paid: '2026-12-22T01:00:00Z', status: 'cancelled' })], { from: '2026-12-21', to: '2026-12-22' });
  assert.equal(summary.paid.orders, 2);
  assert.equal(summary.paid.total, 220_000);
  assert.equal(summary.paid.discount, 0);
  assert.equal(summary.cancelledAfterPayment.total, 110_000);
  assert.deepEqual(summary.daily.map((d) => d.orders), [1, 1]);
});

test('help topics are reachable, unique and searchable', () => {
  assert.equal(new Set(HELP_TOPICS.map((t) => t.id)).size, HELP_TOPICS.length);
  for (const group of HELP_GROUPS) assert.ok(helpForGroup(group.id).every(Boolean) && helpForGroup(group.id).length > 0);
  assert.equal(searchHelp('gimana cara cetak resi')[0].id, 'cetak-resi');
  assert.equal(searchHelp('pencairan dana')[0].id, 'pencairan');
  assert.deepEqual(searchHelp('yang dan'), []);
});

test('every seller page has a phone title and an existing parent', () => {
  const routes: string[] = [];
  const walk = (dir: string, route: string) => {
    for (const name of readdirSync(dir)) {
      if (statSync(`${dir}/${name}`).isDirectory()) walk(`${dir}/${name}`, `${route}/${name}`);
      else if (name === 'page.tsx') routes.push(route);
    }
  };
  walk('app/seller', '/seller');
  const tabs = ['/seller', '/seller/dashboard', '/seller/messages', '/seller/assistant', '/seller/marketing', '/seller/menu'];
  for (const route of routes.filter((r) => !tabs.includes(r))) {
    const page = sellerPage(route.replace(/\[[^\]]+\]/, 'x1'));
    assert.notEqual(page.title, 'Seller Center', route);
    assert.ok(routes.includes(page.parent), page.parent);
  }
});

test('return groups cover every status once', () => {
  const grouped = RETURN_GROUPS.filter((g) => g.id !== 'active').flatMap((g) => g.statuses);
  assert.deepEqual([...grouped].sort(), Object.keys(returnLabels).sort());
});
