/**
 * Firestore security rules smoke test against the running emulator.
 * Run with: npx tsx scripts/test_rules.ts   (emulators must already be running)
 */
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { Timestamp, addDoc, collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, increment, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

const PROJECT_ID = 'zarqa-rules-test';

let failures = 0;

function check(name: string, ok: boolean) {
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}`);
  if (!ok) failures++;
}

async function main() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });

  await testEnv.clearFirestore();

  // Seed a product + its cost subdoc, and an order, as an unauthenticated
  // context bypassing rules (withSecurityRulesDisabled = admin-equivalent).
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc('products/p1').set({ name: 'Test Product', price: 100000, isActive: true });
    await db.doc('products/p1/costs/current').set({ base_hpp: 40000 });
    await db.doc('orders/o1').set({ userId: 'customer-uid', financials: { total: 100000 } });
    await db.doc('zarqa_customers/customer-uid').set({ uid: 'customer-uid', name: 'Budi', phone: '0812', totalSpent: 100000 });
    await db.doc('zarqa_customers/customer-uid/applied/o1-paid').set({ createdAt: new Date() });
    await db.doc('orders/o1/internal/financials').set({ net_profit: 60000 });
    await db.doc('orders/o1/messages/m1').set({ sender: 'buyer', authorId: 'customer-uid', text: 'Halo', createdAt: new Date() });
    await db.doc('order_chats/o1').set({ orderId: 'o1', lastSender: 'buyer' });
    await db.doc('order_chats/o2').set({ orderId: 'o2', userId: 'customer-uid', lastSender: 'staff', lastMessageAt: new Date() });
    await db.doc('order_chats/o3').set({ orderId: 'o3', userId: 'someone-else', lastSender: 'staff', lastMessageAt: new Date() });
    await db.doc('payment_reconciliation/o1').set({ orderId: 'o1', reason: 'late_payment' });
    await db.doc('users/customer-uid/notifications/o1-paid').set({ orderId: 'o1', title: 'Pembayaran diterima', read: false });
  });

  const anon = testEnv.unauthenticatedContext().firestore();
  const customer = testEnv.authenticatedContext('customer-uid', { zarqa_role: 'customer' }).firestore();
  const otherCustomer = testEnv.authenticatedContext('other-uid', { zarqa_role: 'customer' }).firestore();
  const warehouse = testEnv.authenticatedContext('wh-uid', { zarqa_role: 'warehouse_manager' }).firestore();
  const owner = testEnv.authenticatedContext('owner-uid', { zarqa_role: 'owner' }).firestore();
  const otherAppOwner = testEnv.authenticatedContext('other-app-owner', { role: 'owner' }).firestore();
  const supportMarketing = testEnv.authenticatedContext('support-marketing', { zarqa_roles: ['customer_support', 'marketing'] }).firestore();
  const supportOnly = testEnv.authenticatedContext('support-only', { zarqa_roles: ['customer_support'] }).firestore();
  const warehouseStaff = testEnv.authenticatedContext('warehouse-staff', { zarqa_roles: ['warehouse_staff'] }).firestore();
  const marketingOnly = testEnv.authenticatedContext('marketing-only', { zarqa_roles: ['marketing'] }).firestore();

  const profile = 'zarqa_customers/customer-uid';
  check('owner CAN read customer profile', await assertSucceeds(getDoc(doc(owner, profile))).then(() => true, () => false));
  check('support CAN read customer profile', await assertSucceeds(getDoc(doc(supportOnly, profile))).then(() => true, () => false));
  check('marketing CANNOT read customer profile', await assertFails(getDoc(doc(marketingOnly, profile))).then(() => true, () => false));
  check('warehouse CANNOT read customer profile', await assertFails(getDoc(doc(warehouse, profile))).then(() => true, () => false));
  check('buyer CANNOT read customer profile', await assertFails(getDoc(doc(customer, profile))).then(() => true, () => false));
  check('staff CANNOT read applied markers', await assertFails(getDoc(doc(owner, `${profile}/applied/o1-paid`))).then(() => true, () => false));
  check('staff CANNOT write customer profile', await assertFails(setDoc(doc(owner, profile), { name: 'x' })).then(() => true, () => false));

  check('anon can read public product', await assertSucceeds(getDoc(doc(anon, 'products/p1'))).then(() => true, () => false));
  check('anon CANNOT read product costs', await assertFails(getDoc(doc(anon, 'products/p1/costs/current'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read product costs', await assertFails(getDoc(doc(warehouse, 'products/p1/costs/current'))).then(() => true, () => false));
  check('support CANNOT read product costs', await assertFails(getDoc(doc(supportOnly, 'products/p1/costs/current'))).then(() => true, () => false));
  check('owner CAN read product costs', await assertSucceeds(getDoc(doc(owner, 'products/p1/costs/current'))).then(() => true, () => false));
  check('marketing CAN read product costs for voucher margins', await assertSucceeds(getDoc(doc(marketingOnly, 'products/p1/costs/current'))).then(() => true, () => false));
  check('other app role CANNOT read product costs', await assertFails(getDoc(doc(otherAppOwner, 'products/p1/costs/current'))).then(() => true, () => false));
  check('warehouse_manager CAN set a size guide', await assertSucceeds(updateDoc(doc(warehouse, 'products/p1'), { sizeGuide: 'S: lebar dada 48 cm' })).then(() => true, () => false));
  check('staff CANNOT store a size guide over 2000 characters', await assertFails(updateDoc(doc(owner, 'products/p1'), { sizeGuide: 'x'.repeat(2001) })).then(() => true, () => false));
  check('warehouse_manager CAN set pre-order days, a minimum, and details', await assertSucceeds(updateDoc(doc(warehouse, 'products/p1'), { preorderDays: 7, minPerOrder: 2, attributes: { material: 'Sabrina' }, sizeChartUrl: 'https://example.com/a.jpg' })).then(() => true, () => false));
  for (const preorderDays of [2, 31, 7.5, '7']) check(`staff CANNOT set pre-order days to ${JSON.stringify(preorderDays)}`, await assertFails(updateDoc(doc(owner, 'products/p1'), { preorderDays })).then(() => true, () => false));
  const size = { length: 30, width: 20, height: 5 };
  check('warehouse_manager CAN set a parcel size and a schedule', await assertSucceeds(updateDoc(doc(warehouse, 'products/p1'), { dimensions_cm: size, publishAt: Timestamp.now() })).then(() => true, () => false));
  for (const dimensions_cm of [{ length: 30 }, { ...size, height: 0 }, { ...size, width: 201 }, { ...size, extra: 1 }]) check(`staff CANNOT store the parcel size ${JSON.stringify(dimensions_cm)}`, await assertFails(updateDoc(doc(owner, 'products/p1'), { dimensions_cm })).then(() => true, () => false));
  check('staff CANNOT store a text schedule', await assertFails(updateDoc(doc(owner, 'products/p1'), { publishAt: 'besok' })).then(() => true, () => false));
  check('staff CANNOT set a minimum above the maximum', await assertFails(updateDoc(doc(owner, 'products/p1'), { minPerOrder: 5, maxPerOrder: 4 })).then(() => true, () => false));
  check('staff CANNOT store details that are not a map', await assertFails(updateDoc(doc(owner, 'products/p1'), { attributes: 'Sabrina' })).then(() => true, () => false));
  check('staff CANNOT store a non-text size guide', await assertFails(updateDoc(doc(owner, 'products/p1'), { sizeGuide: { S: 48 } })).then(() => true, () => false));
  check('customer CAN opt in to promotions', await assertSucceeds(setDoc(doc(customer, 'users/customer-uid/preferences/promotions'), { zarqaPromotions: true, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT opt in someone else', await assertFails(setDoc(doc(customer, 'users/other-uid/preferences/promotions'), { zarqaPromotions: true, updatedAt: serverTimestamp() })).then(() => true, () => false));
  const broadcast = { title: 'Koleksi baru', body: 'Lihat sekarang', link: '/kategori', status: 'queued', createdBy: 'owner-uid', createdAt: serverTimestamp() };
  check('owner CAN queue a broadcast', await assertSucceeds(setDoc(doc(owner, 'zarqa_broadcasts/b1'), broadcast)).then(() => true, () => false));
  check('owner CANNOT mark a broadcast sent', await assertFails(setDoc(doc(owner, 'zarqa_broadcasts/b2'), { ...broadcast, status: 'sent' })).then(() => true, () => false));
  check('owner CANNOT link a broadcast off-site', await assertFails(setDoc(doc(owner, 'zarqa_broadcasts/b2'), { ...broadcast, link: '//evil' })).then(() => true, () => false));
  check('warehouse_manager CANNOT queue a broadcast', await assertFails(setDoc(doc(warehouse, 'zarqa_broadcasts/b3'), { ...broadcast, createdBy: 'wh-uid' })).then(() => true, () => false));
  check('customer CANNOT read broadcasts', await assertFails(getDoc(doc(customer, 'zarqa_broadcasts/b1'))).then(() => true, () => false));
  const article = { title: 'Cara merawat gamis', excerpt: '', body: 'Isi', coverImage: '', productIds: [], status: 'published', publishAt: Timestamp.fromMillis(Date.now() - 60_000), updatedAt: serverTimestamp() };
  check('owner CAN publish an article', await assertSucceeds(setDoc(doc(owner, 'zarqa_articles/cara-merawat'), article)).then(() => true, () => false));
  check('public CAN read a published article', await assertSucceeds(getDoc(doc(anon, 'zarqa_articles/cara-merawat'))).then(() => true, () => false));
  await assertSucceeds(setDoc(doc(owner, 'zarqa_articles/draf'), { ...article, status: 'draft' }));
  check('public CANNOT read a draft article', await assertFails(getDoc(doc(anon, 'zarqa_articles/draf'))).then(() => true, () => false));
  await assertSucceeds(setDoc(doc(owner, 'zarqa_articles/nanti'), { ...article, publishAt: Timestamp.fromMillis(Date.now() + 86_400_000) }));
  check('public CANNOT read a scheduled article early', await assertFails(getDoc(doc(anon, 'zarqa_articles/nanti'))).then(() => true, () => false));
  check('warehouse_manager CANNOT write articles', await assertFails(setDoc(doc(warehouse, 'zarqa_articles/x'), article)).then(() => true, () => false));
  check('owner CANNOT use an unsafe article address', await assertFails(setDoc(doc(owner, 'zarqa_articles/Bad_Slug'), article)).then(() => true, () => false));
  check('owner CANNOT add a non-https cover', await assertFails(setDoc(doc(owner, 'zarqa_articles/x'), { ...article, coverImage: 'javascript:alert(1)' })).then(() => true, () => false));
  check('customer CANNOT delete an article', await assertFails(deleteDoc(doc(customer, 'zarqa_articles/cara-merawat'))).then(() => true, () => false));
  check('owner CAN read attribution', await assertSucceeds(getDoc(doc(owner, 'zarqa_attribution_daily/2026-12-20'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read attribution', await assertFails(getDoc(doc(warehouse, 'zarqa_attribution_daily/2026-12-20'))).then(() => true, () => false));
  check('customer CANNOT read attribution', await assertFails(getDoc(doc(customer, 'zarqa_attribution_daily/2026-12-20'))).then(() => true, () => false));
  check('owner CANNOT edit attribution', await assertFails(setDoc(doc(owner, 'zarqa_attribution_daily/2026-12-20'), { orders: 9 })).then(() => true, () => false));
  check('warehouse_manager CAN read traffic', await assertSucceeds(getDoc(doc(warehouse, 'zarqa_traffic_daily/2026-12-20'))).then(() => true, () => false));
  check('warehouse_manager CAN read product traffic', await assertSucceeds(getDoc(doc(warehouse, 'zarqa_traffic_daily/2026-12-20/products/p1'))).then(() => true, () => false));
  check('customer CANNOT read traffic', await assertFails(getDoc(doc(customer, 'zarqa_traffic_daily/2026-12-20'))).then(() => true, () => false));
  check('anyone CANNOT inflate traffic', await assertFails(setDoc(doc(anon, 'zarqa_traffic_daily/2026-12-20'), { sessions: 999 })).then(() => true, () => false));
  check('owner CANNOT edit traffic', await assertFails(setDoc(doc(owner, 'zarqa_traffic_daily/2026-12-20'), { sessions: 1 })).then(() => true, () => false));
  check('owner CANNOT read visit sessions', await assertFails(getDoc(doc(owner, 'zarqa_visit_sessions/2026-12-20_abc'))).then(() => true, () => false));
  const flash = (extra: Record<string, unknown> = {}) => ({
    id: 'fs-rules-1', price: 80000, startsAt: Timestamp.fromMillis(Date.now()), endsAt: Timestamp.fromMillis(Date.now() + 3600_000), quota: 5, sold: 0, ...extra,
  });
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'products/flash1'), { name: 'Gamis', price: 100000, variants: [] });
  });
  check('owner CAN schedule a flash sale', await assertSucceeds(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash() })).then(() => true, () => false));
  check('warehouse_manager CANNOT change a flash sale', await assertFails(updateDoc(doc(warehouse, 'products/flash1'), { flashSale: flash({ price: 70000 }) })).then(() => true, () => false));
  check('warehouse_manager CAN edit a product with a flash sale', await assertSucceeds(updateDoc(doc(warehouse, 'products/flash1'), { name: 'Gamis Baru' })).then(() => true, () => false));
  check('staff CANNOT drop the price below the flash price', await assertFails(updateDoc(doc(owner, 'products/flash1'), { price: 80000 })).then(() => true, () => false));
  check('owner CANNOT set a flash price at or above the price', await assertFails(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash({ id: 'fs-rules-2', price: 100000 }) })).then(() => true, () => false));
  check('owner CANNOT run a flash sale over 7 days', await assertFails(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash({ id: 'fs-rules-2', endsAt: Timestamp.fromMillis(Date.now() + 8 * 86400_000) }) })).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await updateDoc(doc(admin.firestore(), 'products/flash1'), { 'flashSale.sold': 3 });
  });
  check('owner CANNOT reset used quota on the same sale', await assertFails(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash({ sold: 0 }) })).then(() => true, () => false));
  check('owner CANNOT set quota below used', await assertFails(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash({ sold: 3, quota: 2 }) })).then(() => true, () => false));
  check('owner CAN change price of the same sale', await assertSucceeds(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash({ sold: 3, price: 75000 }) })).then(() => true, () => false));
  check('owner CANNOT start a new sale with used quota', await assertFails(updateDoc(doc(owner, 'products/flash1'), { flashSale: flash({ id: 'fs-rules-3', sold: 3 }) })).then(() => true, () => false));
  const byVariant = (extra: Record<string, unknown> = {}) => flash({ id: 'fs-variant-1', price: 90000, variantPrices: { M: 90000, XL: 120000 }, variantQuotas: { M: 2, XL: 3 }, variantSold: {}, ...extra });
  const setFlash = (data: object) => updateDoc(doc(owner, 'products/flash1'), { flashSale: data });
  const passes = (work: Promise<unknown>) => assertSucceeds(work).then(() => true, () => false);
  const refused = (work: Promise<unknown>) => assertFails(work).then(() => true, () => false);
  check('owner CANNOT price a variant without a quota', await refused(setFlash(byVariant({ variantQuotas: { M: 5 } }))));
  check('owner CANNOT start a variant sale with used quota', await refused(setFlash(byVariant({ variantSold: { M: 1 } }))));
  check('owner CAN start a flash sale per variant', await passes(setFlash(byVariant())));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await updateDoc(doc(admin.firestore(), 'products/flash1'), { 'flashSale.sold': 1, 'flashSale.variantSold': { M: 1 } });
  });
  check('owner CANNOT reset what a variant sold', await refused(setFlash(byVariant({ sold: 1 }))));
  check('owner CANNOT turn a variant sale into a shared one', await refused(setFlash(flash({ id: 'fs-variant-1', sold: 1 }))));
  check('owner CAN change a running variant sale', await passes(setFlash(byVariant({ sold: 1, variantSold: { M: 1 }, variantPrices: { M: 85000 }, variantQuotas: { M: 5 }, price: 85000 }))));
  const promo = { id: 'pd-rules-1', name: 'Diskon', startsAt: Timestamp.fromMillis(Date.now()), endsAt: Timestamp.fromMillis(Date.now() + 86400_000), prices: { M: 95000 } };
  check('warehouse_manager CANNOT set a shop discount', await refused(updateDoc(doc(warehouse, 'products/flash1'), { promo })));
  check('owner CANNOT set a shop discount without variants', await refused(updateDoc(doc(owner, 'products/flash1'), { promo: { ...promo, prices: {} } })));
  check('owner CAN set a shop discount', await passes(updateDoc(doc(owner, 'products/flash1'), { promo })));
  check('warehouse_manager CAN edit a product with a shop discount', await passes(updateDoc(doc(warehouse, 'products/flash1'), { name: 'Gamis' })));
  check('owner CAN end a shop discount', await passes(updateDoc(doc(owner, 'products/flash1'), { promo: deleteField() })));
  check('owner CAN remove a flash sale', await assertSucceeds(updateDoc(doc(owner, 'products/flash1'), { flashSale: deleteField() })).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'zarqa_audit/a1'), { actorUid: 'wh-uid', action: 'updated', targetType: 'product', targetId: 'p1' });
  });
  check('owner CAN read the audit log', await assertSucceeds(getDoc(doc(owner, 'zarqa_audit/a1'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read the audit log', await assertFails(getDoc(doc(warehouse, 'zarqa_audit/a1'))).then(() => true, () => false));
  check('other app owner CANNOT read the audit log', await assertFails(getDoc(doc(otherAppOwner, 'zarqa_audit/a1'))).then(() => true, () => false));
  check('owner CANNOT write the audit log', await assertFails(setDoc(doc(owner, 'zarqa_audit/a2'), { action: 'fake' })).then(() => true, () => false));
  check('owner CANNOT delete audit entries', await assertFails(deleteDoc(doc(owner, 'zarqa_audit/a1'))).then(() => true, () => false));
  const shippingSettings = { originName: 'Gudang ZARQA', originPhone: '08123456789', originAddress: 'Jl. Mawar 1', originAreaId: 'IDNP6', originAreaLabel: 'Bogor', couriers: ['jne', 'sicepat'], updatedAt: serverTimestamp() };
  check('owner CAN save shipping settings', await assertSucceeds(setDoc(doc(owner, 'zarqa_settings/shipping'), shippingSettings)).then(() => true, () => false));
  check('warehouse_manager CAN read shipping settings', await assertSucceeds(getDoc(doc(warehouse, 'zarqa_settings/shipping'))).then(() => true, () => false));
  check('customer CANNOT read shipping settings', await assertFails(getDoc(doc(customer, 'zarqa_settings/shipping'))).then(() => true, () => false));
  check('warehouse_manager CANNOT change shipping settings', await assertFails(setDoc(doc(warehouse, 'zarqa_settings/shipping'), shippingSettings)).then(() => true, () => false));
  check('owner CANNOT enable an unknown courier', await assertFails(setDoc(doc(owner, 'zarqa_settings/shipping'), { ...shippingSettings, couriers: ['ups'] })).then(() => true, () => false));
  check('owner CANNOT disable every courier', await assertFails(setDoc(doc(owner, 'zarqa_settings/shipping'), { ...shippingSettings, couriers: [] })).then(() => true, () => false));
  check('owner CANNOT add extra settings fields', await assertFails(setDoc(doc(owner, 'zarqa_settings/shipping'), { ...shippingSettings, apiKey: 'x' })).then(() => true, () => false));
  const channels = { ...shippingSettings, services: ['gojek:instant', 'jne:reg'], couriers: ['jne', 'gojek'], codGroups: [], fastPaused: true, originLatitude: -6.24, originLongitude: 106.78, autoCallInstant: 30, autoCallSameday: 0 };
  const canSaveChannels = (data: object) => assertSucceeds(setDoc(doc(owner, 'zarqa_settings/shipping'), data)).then(() => true, () => false);
  const cannotSaveChannels = (data: object) => assertFails(setDoc(doc(owner, 'zarqa_settings/shipping'), data)).then(() => true, () => false);
  check('owner CAN choose services, COD groups, a pause, a point and automatic calls', await canSaveChannels(channels));
  check('owner CAN switch one service', await assertSucceeds(updateDoc(doc(owner, 'zarqa_settings/shipping'), { services: ['jne:reg'], couriers: ['jne'], updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('owner CANNOT offer an unknown service', await cannotSaveChannels({ ...channels, services: ['jne:fast'] }));
  check('owner CANNOT offer no service at all', await cannotSaveChannels({ ...channels, services: [] }));
  check('owner CANNOT allow COD for instant couriers', await cannotSaveChannels({ ...channels, codGroups: ['instant'] }));
  check('owner CANNOT put the warehouse outside Indonesia', await cannotSaveChannels({ ...channels, originLatitude: 51.5 }));
  check('owner CANNOT wait more than two hours for a driver', await cannotSaveChannels({ ...channels, autoCallInstant: 121 }));

  const balance = { date: '2026-12-21', amount: 1500000, updatedBy: 'owner1', updatedAt: serverTimestamp() };
  check('customer CANNOT read the shop balance', await assertFails(getDoc(doc(customer, 'zarqa_settings/balance'))).then(() => true, () => false));
  check('warehouse_manager CANNOT set the shop balance', await assertFails(setDoc(doc(warehouse, 'zarqa_settings/balance'), balance)).then(() => true, () => false));
  check('owner CAN set the shop balance', await assertSucceeds(setDoc(doc(owner, 'zarqa_settings/balance'), { ...balance, updatedBy: 'owner-uid' })).then(() => true, () => false));
  check('owner CANNOT sign the shop balance as someone else', await assertFails(setDoc(doc(owner, 'zarqa_settings/balance'), { ...balance, updatedBy: 'other' })).then(() => true, () => false));
  check('owner CANNOT set a negative shop balance', await assertFails(setDoc(doc(owner, 'zarqa_settings/balance'), { ...balance, updatedBy: 'owner-uid', amount: -1 })).then(() => true, () => false));
  check('owner CANNOT delete shipping settings', await assertFails(deleteDoc(doc(owner, 'zarqa_settings/shipping'))).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'products/p1/stock_history/e1-S'), { sku: 'S', stockBefore: 5, stockAfter: 3, source: 'zarqa_stock' });
    await setDoc(doc(admin.firestore(), 'zarqa_stock_alerts/p1'), { productId: 'p1', lowest: 1, variants: [] });
  });
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'products/p1/stock_counts/c1'), { productId: 'p1', lines: [], createdAt: Timestamp.now() });
  });
  check('warehouse_manager CAN list stock counts across products', await assertSucceeds(getDocs(query(collectionGroup(warehouse, 'stock_counts'), orderBy('createdAt', 'desc'), limit(5)))).then(() => true, () => false));
  check('customer CANNOT list stock counts across products', await assertFails(getDocs(query(collectionGroup(customer, 'stock_counts'), limit(5)))).then(() => true, () => false));
  check('warehouse_manager CANNOT write stock counts', await assertFails(setDoc(doc(warehouse, 'products/p1/stock_counts/c2'), { lines: [] })).then(() => true, () => false));
  check('warehouse_manager CAN read stock history', await assertSucceeds(getDoc(doc(warehouse, 'products/p1/stock_history/e1-S'))).then(() => true, () => false));
  check('customer CANNOT read stock history', await assertFails(getDoc(doc(customer, 'products/p1/stock_history/e1-S'))).then(() => true, () => false));
  check('anon CANNOT read stock history', await assertFails(getDoc(doc(anon, 'products/p1/stock_history/e1-S'))).then(() => true, () => false));
  check('staff CANNOT write stock history', await assertFails(setDoc(doc(owner, 'products/p1/stock_history/fake'), { sku: 'S' })).then(() => true, () => false));
  check('warehouse_manager CAN read stock alerts', await assertSucceeds(getDoc(doc(warehouse, 'zarqa_stock_alerts/p1'))).then(() => true, () => false));
  // Removing a role leaves a cutoff; tokens issued before it lose staff access at once.
  const setMarker = (data: object | null) => testEnv.withSecurityRulesDisabled(async (admin) => {
    const marker = doc(admin.firestore(), 'zarqa_access_revocations/wh-uid');
    await (data ? setDoc(marker, data) : deleteDoc(marker));
  });
  // Mock tokens default to iat 0, so these contexts set it explicitly.
  const cutoff = Math.floor(Date.now() / 1000);
  const staleWarehouse = testEnv.authenticatedContext('wh-uid', { zarqa_role: 'warehouse_manager', iat: cutoff - 60 }).firestore();
  const freshWarehouse = testEnv.authenticatedContext('wh-uid', { zarqa_role: 'warehouse_manager', iat: cutoff + 60 }).firestore();
  await setMarker({ uid: 'wh-uid', validAfter: cutoff });
  check('warehouse_manager with a revoked token CANNOT read stock alerts', await assertFails(getDoc(doc(staleWarehouse, 'zarqa_stock_alerts/p1'))).then(() => true, () => false));
  check('a revocation for one staff member does not block another', await assertSucceeds(getDoc(doc(owner, 'zarqa_stock_alerts/p1'))).then(() => true, () => false));
  check('warehouse_manager with a token newer than the cutoff CAN read stock alerts', await assertSucceeds(getDoc(doc(freshWarehouse, 'zarqa_stock_alerts/p1'))).then(() => true, () => false));
  check('staff CANNOT read session cutoffs', await assertFails(getDoc(doc(owner, 'zarqa_access_revocations/wh-uid'))).then(() => true, () => false));
  await setMarker(null);
  check('customer CANNOT read stock alerts', await assertFails(getDoc(doc(customer, 'zarqa_stock_alerts/p1'))).then(() => true, () => false));
  check('warehouse_manager CAN set the low-stock threshold', await assertSucceeds(setDoc(doc(warehouse, 'zarqa_settings/stock'), { lowStock: 5, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('owner CANNOT set a low-stock threshold above 50', await assertFails(setDoc(doc(owner, 'zarqa_settings/stock'), { lowStock: 51, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT read the low-stock threshold', await assertFails(getDoc(doc(customer, 'zarqa_settings/stock'))).then(() => true, () => false));
  check('staff CANNOT write stock alerts', await assertFails(setDoc(doc(owner, 'zarqa_stock_alerts/p1'), { lowest: 0 })).then(() => true, () => false));
  const bundle = { title: 'Gamis + kerudung', productIds: ['p1', 'p2'], discountPerSet: 20000, isActive: true, updatedAt: serverTimestamp() };
  check('owner CAN create a bundle', await assertSucceeds(setDoc(doc(owner, 'zarqa_bundles/b1'), bundle)).then(() => true, () => false));
  check('public CAN read bundles', await assertSucceeds(getDoc(doc(anon, 'zarqa_bundles/b1'))).then(() => true, () => false));
  check('warehouse_manager CANNOT change bundles', await assertFails(setDoc(doc(warehouse, 'zarqa_bundles/b1'), bundle)).then(() => true, () => false));
  check('owner CANNOT bundle one product', await assertFails(setDoc(doc(owner, 'zarqa_bundles/b2'), { ...bundle, productIds: ['p1'] })).then(() => true, () => false));
  check('owner CANNOT repeat a product in a bundle', await assertFails(setDoc(doc(owner, 'zarqa_bundles/b2'), { ...bundle, productIds: ['p1', 'p1'] })).then(() => true, () => false));
  check('owner CANNOT set a zero saving', await assertFails(setDoc(doc(owner, 'zarqa_bundles/b2'), { ...bundle, discountPerSet: 0 })).then(() => true, () => false));
  check('owner CAN limit a bundle to variants', await passes(setDoc(doc(owner, 'zarqa_bundles/b3'), { ...bundle, skus: { p1: ['M'] } })));
  check('owner CANNOT limit a product outside the bundle', await refused(setDoc(doc(owner, 'zarqa_bundles/b3'), { ...bundle, skus: { p9: ['M'] } })));
  const addon = { title: 'Kombo', kind: 'addon', productIds: ['p1', 'p2'], addonPrices: { p2: { K: 30000 } }, maxAddons: 2, isActive: true, updatedAt: serverTimestamp() };
  check('owner CAN create an add-on deal', await passes(setDoc(doc(owner, 'zarqa_bundles/a1'), addon)));
  check('owner CAN pause an add-on deal', await passes(updateDoc(doc(owner, 'zarqa_bundles/a1'), { isActive: false, updatedAt: serverTimestamp() })));
  check('owner CANNOT price the main product as an add-on', await refused(setDoc(doc(owner, 'zarqa_bundles/a2'), { ...addon, addonPrices: { p1: { S: 1 } } })));
  check('owner CANNOT unlock unlimited add-ons', await refused(setDoc(doc(owner, 'zarqa_bundles/a2'), { ...addon, maxAddons: 21 })));
  check('customer CANNOT delete a bundle', await assertFails(deleteDoc(doc(customer, 'zarqa_bundles/b1'))).then(() => true, () => false));
  check('owner CAN delete a bundle', await assertSucceeds(deleteDoc(doc(owner, 'zarqa_bundles/b1'))).then(() => true, () => false));

  check('customer CAN ask for a restock notice', await assertSucceeds(setDoc(doc(customer, 'users/customer-uid/stock_alerts/p1__SKU-RED-M'), { productId: 'p1', sku: 'SKU-RED-M', createdAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT mismatch a restock id', await assertFails(setDoc(doc(customer, 'users/customer-uid/stock_alerts/other'), { productId: 'p1', sku: 'SKU-RED-M', createdAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT ask for restock on a missing product', await assertFails(setDoc(doc(customer, 'users/customer-uid/stock_alerts/nope__X'), { productId: 'nope', sku: 'X', createdAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT read another buyer restock list', await assertFails(getDoc(doc(otherCustomer, 'users/customer-uid/stock_alerts/p1__SKU-RED-M'))).then(() => true, () => false));
  check('customer CAN mute product notices', await assertSucceeds(setDoc(doc(customer, 'users/customer-uid/preferences/notifications'), { muted: ['product'], updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('anyone CAN read loyalty rules', await assertSucceeds(getDoc(doc(anon, 'zarqa_settings/loyalty'))).then(() => true, () => false));
  check('owner CAN set loyalty rules', await assertSucceeds(setDoc(doc(owner, 'zarqa_settings/loyalty'), { enabled: true, earnPer: 1000, pointValue: 1, maxRedeemPercent: 50, expiryMonths: 12, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('owner CANNOT set a zero point value', await assertFails(setDoc(doc(owner, 'zarqa_settings/loyalty'), { enabled: true, earnPer: 1000, pointValue: 0, maxRedeemPercent: 50, expiryMonths: 12, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT set loyalty rules', await assertFails(setDoc(doc(customer, 'zarqa_settings/loyalty'), { enabled: true, earnPer: 100, pointValue: 10000, maxRedeemPercent: 100, expiryMonths: 60, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CAN read own points', await assertSucceeds(getDoc(doc(customer, 'zarqa_loyalty/customer-uid'))).then(() => true, () => false));
  check('customer CANNOT read other points', await assertFails(getDoc(doc(otherCustomer, 'zarqa_loyalty/customer-uid'))).then(() => true, () => false));
  check('customer CANNOT give self points', await assertFails(setDoc(doc(customer, 'zarqa_loyalty/customer-uid'), { balance: 999999 })).then(() => true, () => false));
  check('owner CAN set a purchase limit', await assertSucceeds(updateDoc(doc(owner, 'products/p1'), { maxPerOrder: 2 })).then(() => true, () => false));
  check('owner CANNOT set a zero purchase limit', await assertFails(updateDoc(doc(owner, 'products/p1'), { maxPerOrder: 0 })).then(() => true, () => false));
  check('owner CAN set a per-buyer limit', await assertSucceeds(updateDoc(doc(owner, 'products/p1'), { maxPerBuyer: 2 })).then(() => true, () => false));
  check('owner CANNOT set a per-buyer limit above 99', await assertFails(updateDoc(doc(owner, 'products/p1'), { maxPerBuyer: 100 })).then(() => true, () => false));
  check('owner CANNOT set a text purchase limit', await assertFails(updateDoc(doc(owner, 'products/p1'), { maxPerOrder: '2' })).then(() => true, () => false));
  check('customer CAN mute cart reminders', await assertSucceeds(setDoc(doc(customer, 'users/customer-uid/preferences/notifications'), { muted: ['cart'], updatedAt: serverTimestamp() })).then(() => true, () => false));

  check('customer CANNOT change a size guide', await assertFails(updateDoc(doc(customer, 'products/p1'), { sizeGuide: 'palsu' })).then(() => true, () => false));

  const template = 'zarqa_reply_templates/t1';
  const templateContent = { title: 'Info resi', text: 'Resi pesanan {pesanan}: {resi}.', uses: 0, words: {}, statuses: {}, updatedAt: serverTimestamp() };
  check('warehouse_manager CAN create a reply template', await assertSucceeds(setDoc(doc(warehouse, template), templateContent)).then(() => true, () => false));
  check('owner CAN read reply templates', await assertSucceeds(getDoc(doc(owner, template))).then(() => true, () => false));
  check('customer CANNOT read reply templates', await assertFails(getDoc(doc(customer, template))).then(() => true, () => false));
  check('other app owner CANNOT read reply templates', await assertFails(getDoc(doc(otherAppOwner, template))).then(() => true, () => false));
  check('staff CANNOT create a template with fake history', await assertFails(setDoc(doc(owner, 'zarqa_reply_templates/t2'), { ...templateContent, uses: 50 })).then(() => true, () => false));
  check('staff CANNOT create an oversized template', await assertFails(setDoc(doc(owner, 'zarqa_reply_templates/t2'), { ...templateContent, text: 'x'.repeat(1001) })).then(() => true, () => false));
  check('staff CAN teach a template one use', await assertSucceeds(updateDoc(doc(owner, template), { uses: increment(1), 'words.resi': increment(1), 'statuses.shipped': increment(1) })).then(() => true, () => false));
  check('staff CANNOT add several uses at once', await assertFails(updateDoc(doc(owner, template), { uses: increment(5) })).then(() => true, () => false));
  check('staff CANNOT edit text while learning', await assertFails(updateDoc(doc(owner, template), { uses: increment(1), text: 'Ubah' })).then(() => true, () => false));
  check('staff CAN edit template text', await assertSucceeds(updateDoc(doc(warehouse, template), { title: 'Resi', text: 'Resi: {resi}', updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('staff CANNOT reset learned history while editing', await assertFails(updateDoc(doc(owner, template), { title: 'Resi', uses: 0, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('customer CANNOT teach a template', await assertFails(updateDoc(doc(customer, template), { uses: increment(1) })).then(() => true, () => false));
  check('customer CANNOT delete a template', await assertFails(deleteDoc(doc(customer, template))).then(() => true, () => false));
  check('staff CAN delete a template', await assertSucceeds(deleteDoc(doc(warehouse, template))).then(() => true, () => false));

  const campaign = 'zarqa_storefront/home/campaigns/c1';
  const nowMs = Date.now();
  const campaignContent = {
    title: 'Pekan Gamis', body: 'Koleksi gamis pilihan.', cta: 'Lihat gamis', href: '/kategori/gamis',
    startsAt: Timestamp.fromMillis(nowMs - 3600_000), endsAt: Timestamp.fromMillis(nowMs + 86400_000), updatedAt: serverTimestamp(),
  };
  check('owner CAN schedule a home campaign', await assertSucceeds(setDoc(doc(owner, campaign), campaignContent)).then(() => true, () => false));
  check('public CAN read home campaigns', await assertSucceeds(getDoc(doc(anon, campaign))).then(() => true, () => false));
  check('customer CANNOT schedule a campaign', await assertFails(setDoc(doc(customer, 'zarqa_storefront/home/campaigns/c2'), campaignContent)).then(() => true, () => false));
  check('other app owner CANNOT schedule a campaign', await assertFails(setDoc(doc(otherAppOwner, 'zarqa_storefront/home/campaigns/c2'), campaignContent)).then(() => true, () => false));
  check('owner CANNOT link a campaign off-site', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, href: 'https://example.com' })).then(() => true, () => false));
  check('owner CANNOT link a campaign to seller pages', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, href: '/seller' })).then(() => true, () => false));
  check('owner CAN link a campaign to a search', await assertSucceeds(setDoc(doc(owner, campaign), { ...campaignContent, href: '/search?q=kemeja+linen' })).then(() => true, () => false));
  check('owner CANNOT end a campaign before it starts', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, endsAt: Timestamp.fromMillis(nowMs - 7200_000) })).then(() => true, () => false));
  check('owner CANNOT schedule a campaign that already ended', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, startsAt: Timestamp.fromMillis(nowMs - 7200_000), endsAt: Timestamp.fromMillis(nowMs - 3600_000) })).then(() => true, () => false));
  check('owner CANNOT run a campaign over 90 days', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, endsAt: Timestamp.fromMillis(nowMs + 91 * 86400_000) })).then(() => true, () => false));
  check('owner CANNOT add extra campaign fields', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, html: '<script>' })).then(() => true, () => false));
  check('owner CAN add a picture and an own page', await assertSucceeds(setDoc(doc(owner, campaign), { ...campaignContent, href: '/promo/c1', image: 'https://firebasestorage.googleapis.com/x.jpg', story: 'Isi', productIds: ['p1'] })).then(() => true, () => false));
  check('owner CANNOT link to another campaign page', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, href: '/promo/c2' })).then(() => true, () => false));
  check('campaign page CANNOT hold over 12 products', await assertFails(setDoc(doc(owner, campaign), { ...campaignContent, productIds: Array.from({ length: 13 }, (_, i) => `p${i}`) })).then(() => true, () => false));
  check('customer CANNOT delete a campaign', await assertFails(deleteDoc(doc(customer, campaign))).then(() => true, () => false));
  check('owner CAN delete a campaign', await assertSucceeds(deleteDoc(doc(owner, campaign))).then(() => true, () => false));

  const staffNotice = 'zarqa_staff_notices/ORD-1-paid';
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), staffNotice), { orderId: 'ORD-1', kind: 'order', title: 'Pesanan baru dibayar', body: 'x', link: '/seller/orders/ORD-1', source: 'zarqa_staff' });
  });
  check('warehouse_manager CAN read staff notices', await assertSucceeds(getDoc(doc(warehouse, staffNotice))).then(() => true, () => false));
  check('customer CANNOT read staff notices', await assertFails(getDoc(doc(customer, staffNotice))).then(() => true, () => false));
  check('other app owner CANNOT read staff notices', await assertFails(getDoc(doc(otherAppOwner, staffNotice))).then(() => true, () => false));
  check('staff CANNOT write staff notices', await assertFails(setDoc(doc(owner, 'zarqa_staff_notices/fake'), { title: 'x' })).then(() => true, () => false));
  check('staff CANNOT delete staff notices', await assertFails(deleteDoc(doc(owner, staffNotice))).then(() => true, () => false));
  check('staff CAN mark their notices seen', await assertSucceeds(setDoc(doc(owner, 'users/owner-uid/preferences/staff_inbox'), { seenAt: serverTimestamp() })).then(() => true, () => false));
  check('staff CANNOT mark another staff member seen', await assertFails(setDoc(doc(owner, 'users/wh-uid/preferences/staff_inbox'), { seenAt: serverTimestamp() })).then(() => true, () => false));
  check('staff CANNOT backdate seen time', await assertFails(setDoc(doc(owner, 'users/owner-uid/preferences/staff_inbox'), { seenAt: new Date(0) })).then(() => true, () => false));
  check('customer CANNOT write a staff seen time', await assertFails(setDoc(doc(customer, 'users/customer-uid/preferences/staff_inbox'), { seenAt: serverTimestamp() })).then(() => true, () => false));

  const storefront = 'zarqa_storefront/home';
  const homeContent = { heroTitle: 'Koleksi ZARQA', heroBody: 'Pilih busana yang tepat.', heroCta: 'Lihat koleksi', heroHref: '/kategori', updatedAt: serverTimestamp() };
  check('public CAN read ZARQA storefront', await assertSucceeds(getDoc(doc(anon, storefront))).then(() => true, () => false));
  check('owner CAN publish ZARQA storefront', await assertSucceeds(setDoc(doc(owner, storefront), homeContent)).then(() => true, () => false));
  check('customer CANNOT change storefront', await assertFails(setDoc(doc(customer, storefront), homeContent)).then(() => true, () => false));
  check('other app owner CANNOT change storefront', await assertFails(setDoc(doc(otherAppOwner, storefront), homeContent)).then(() => true, () => false));
  check('owner CANNOT publish external CTA', await assertFails(setDoc(doc(owner, storefront), { ...homeContent, heroHref: 'https://example.com' })).then(() => true, () => false));
  check('owner CANNOT publish oversized title', await assertFails(setDoc(doc(owner, storefront), { ...homeContent, heroTitle: 'x'.repeat(81) })).then(() => true, () => false));
  check('owner CANNOT delete storefront', await assertFails(deleteDoc(doc(owner, storefront))).then(() => true, () => false));

  check('warehouse_manager CAN read order', await assertSucceeds(getDoc(doc(warehouse, 'orders/o1'))).then(() => true, () => false));
  check('warehouse staff CAN read order', await assertSucceeds(getDoc(doc(warehouseStaff, 'orders/o1'))).then(() => true, () => false));
  check('marketing-only CANNOT read order', await assertFails(getDoc(doc(marketingOnly, 'orders/o1'))).then(() => true, () => false));
  check('support + marketing CAN read order chat', await assertSucceeds(getDoc(doc(supportMarketing, 'order_chats/o1'))).then(() => true, () => false));
  check('warehouse staff CANNOT read order chat', await assertFails(getDoc(doc(warehouseStaff, 'order_chats/o1'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read order internal financials', await assertFails(getDoc(doc(warehouse, 'orders/o1/internal/financials'))).then(() => true, () => false));
  check('owner CAN read order internal financials', await assertSucceeds(getDoc(doc(owner, 'orders/o1/internal/financials'))).then(() => true, () => false));

  check('order owner CAN read own order', await assertSucceeds(getDoc(doc(customer, 'orders/o1'))).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'orders/reviewed'), { userId: 'customer-uid', status: 'completed', productIds: ['p1'] });
  });
  const review = { userId: 'customer-uid', userName: 'Pembeli', orderId: 'reviewed', rating: 5, text: 'Bagus' };
  check('buyer CAN review a completed order', await assertSucceeds(setDoc(doc(customer, 'products/p1/reviews/reviewed_p1'), review)).then(() => true, () => false));
  check('buyer CANNOT review the same product and order again', await assertFails(setDoc(doc(customer, 'products/p1/reviews/again'), review)).then(() => true, () => false));
  check('buyer CANNOT review another buyer\'s order', await assertFails(setDoc(doc(otherCustomer, 'products/p1/reviews/reviewed_p1'), { ...review, userId: 'other-uid' })).then(() => true, () => false));
  check('other customer CANNOT read someone else\'s order', await assertFails(getDoc(doc(otherCustomer, 'orders/o1'))).then(() => true, () => false));

  check('customer CANNOT create an order directly', await assertFails(setDoc(doc(customer, 'orders/o2'), { userId: 'customer-uid' })).then(() => true, () => false));
  check('customer CANNOT update an order directly', await assertFails(updateDoc(doc(customer, 'orders/o1'), { status: 'paid' })).then(() => true, () => false));

  check('owner CAN read payment reconciliation', await assertSucceeds(getDoc(doc(owner, 'payment_reconciliation/o1'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read payment reconciliation', await assertFails(getDoc(doc(warehouse, 'payment_reconciliation/o1'))).then(() => true, () => false));
  check('order owner CANNOT read payment reconciliation', await assertFails(getDoc(doc(customer, 'payment_reconciliation/o1'))).then(() => true, () => false));
  check('owner CANNOT write payment reconciliation', await assertFails(setDoc(doc(owner, 'payment_reconciliation/o1'), { reason: 'resolved' })).then(() => true, () => false));

  check('customer CANNOT set their own role via profile write', await assertFails(setDoc(doc(customer, 'users/customer-uid'), { role: 'owner' })).then(() => true, () => false));
  check('customer CANNOT set their own roles via profile write', await assertFails(setDoc(doc(customer, 'users/customer-uid'), { roles: ['owner'] })).then(() => true, () => false));
  check('customer CAN create their own profile without role', await assertSucceeds(setDoc(doc(customer, 'users/customer-uid'), { displayName: 'Budi' })).then(() => true, () => false));

  const voucher = doc(owner, 'vouchers/QUOTA');
  check('owner can create a voucher with empty counters', await assertSucceeds(setDoc(voucher, {
    code: 'QUOTA', isActive: true, usageLimit: 2, reservedCount: 0, redeemedCount: 0,
  })).then(() => true, () => false));
  check('owner CAN limit a voucher to variants', await passes(setDoc(doc(owner, 'vouchers/SCOPED'), { code: 'SCOPED', scope: [{ productId: 'p1', name: 'Gamis', skus: ['M'] }] })));
  check('owner CANNOT save an empty voucher scope', await refused(setDoc(doc(owner, 'vouchers/SCOPED2'), { code: 'SCOPED2', scope: [] })));
  check('staff cannot forge voucher redemption', await assertFails(updateDoc(voucher, { redeemedCount: 1 })).then(() => true, () => false));
  check('owner can deactivate a voucher', await assertSucceeds(updateDoc(voucher, { isActive: false })).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc('vouchers/USED').set({ code: 'USED', reservedCount: 0, redeemedCount: 1 });
    await ctx.firestore().doc('vouchers/RESERVED').set({ code: 'RESERVED', reservedCount: 1, redeemedCount: 0 });
  });
  check('owner cannot delete a used voucher', await assertFails(deleteDoc(doc(owner, 'vouchers/USED'))).then(() => true, () => false));
  check('owner cannot delete a reserved voucher', await assertFails(deleteDoc(doc(owner, 'vouchers/RESERVED'))).then(() => true, () => false));

  const notice = 'users/customer-uid/notifications/o1-paid';
  check('customer CAN read own notification', await assertSucceeds(getDoc(doc(customer, notice))).then(() => true, () => false));
  check('other customer CANNOT read a notification', await assertFails(getDoc(doc(otherCustomer, notice))).then(() => true, () => false));
  check('staff CANNOT read a buyer notification', await assertFails(getDoc(doc(owner, notice))).then(() => true, () => false));
  check('customer CANNOT create a notification', await assertFails(setDoc(doc(customer, 'users/customer-uid/notifications/fake'), { title: 'x', read: false })).then(() => true, () => false));
  check('customer CANNOT change notification text', await assertFails(updateDoc(doc(customer, notice), { title: 'ubah' })).then(() => true, () => false));
  check('customer CANNOT mark a notification unread', await assertFails(updateDoc(doc(customer, notice), { read: false })).then(() => true, () => false));
  check('other customer CANNOT mark a notification read', await assertFails(updateDoc(doc(otherCustomer, notice), { read: true })).then(() => true, () => false));
  check('customer CAN mark own notification read', await assertSucceeds(updateDoc(doc(customer, notice), { read: true })).then(() => true, () => false));
  check('customer CANNOT delete a notification', await assertFails(deleteDoc(doc(customer, notice))).then(() => true, () => false));

  check('other app owner CANNOT read customer summaries', await assertFails(getDoc(doc(otherAppOwner, profile))).then(() => true, () => false));

  const message = (sender: string, authorId: string, text = 'Ukuran M masih ada?') => ({ sender, authorId, text, createdAt: serverTimestamp() });
  check('buyer CAN read own order messages', await assertSucceeds(getDoc(doc(customer, 'orders/o1/messages/m1'))).then(() => true, () => false));
  check('other customer CANNOT read order messages', await assertFails(getDoc(doc(otherCustomer, 'orders/o1/messages/m1'))).then(() => true, () => false));
  check('support + marketing CAN read order messages', await assertSucceeds(getDoc(doc(supportMarketing, 'orders/o1/messages/m1'))).then(() => true, () => false));
  check('warehouse manager CANNOT read order messages', await assertFails(getDoc(doc(warehouse, 'orders/o1/messages/m1'))).then(() => true, () => false));
  // A buyer message and its counter are written together.
  const buyerSend = (db: typeof customer, id: string, counter: Record<string, unknown> | null, body = message('buyer', 'customer-uid')) => {
    const batch = writeBatch(db);
    batch.set(doc(db, `orders/o1/messages/${id}`), body);
    if (counter) batch.set(doc(db, 'orders/o1/chat_limits/buyer'), { lastMessageId: id, ...counter });
    return batch.commit();
  };
  check('buyer CAN send a message on own order', await assertSucceeds(buyerSend(customer, 'b1', { windowStart: serverTimestamp(), count: 1 })).then(() => true, () => false));
  check('buyer CANNOT send without the counter', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), message('buyer', 'customer-uid'))).then(() => true, () => false));
  check('buyer CAN send within the hourly limit', await assertSucceeds(buyerSend(customer, 'b2', { windowStart: (await getDoc(doc(customer, 'orders/o1/chat_limits/buyer'))).data()?.windowStart, count: 2 })).then(() => true, () => false));
  check('buyer CANNOT skip the count', await assertFails(buyerSend(customer, 'b3', { windowStart: (await getDoc(doc(customer, 'orders/o1/chat_limits/buyer'))).data()?.windowStart, count: 2 })).then(() => true, () => false));
  check('buyer CANNOT restart the window early', await assertFails(buyerSend(customer, 'b3', { windowStart: serverTimestamp(), count: 1 })).then(() => true, () => false));
  check('buyer CANNOT edit the counter alone', await assertFails(setDoc(doc(customer, 'orders/o1/chat_limits/buyer'), { windowStart: serverTimestamp(), count: 1, lastMessageId: 'm1' })).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'orders/o1/chat_limits/buyer'), { windowStart: Timestamp.fromMillis(Date.now() - 5 * 60_000), count: 10, lastMessageId: 'b2' });
  });
  check('buyer CANNOT send an eleventh message in the hour', await assertFails(buyerSend(customer, 'b4', { windowStart: (await getDoc(doc(customer, 'orders/o1/chat_limits/buyer'))).data()?.windowStart, count: 11 })).then(() => true, () => false));
  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'orders/o1/chat_limits/buyer'), { windowStart: Timestamp.fromMillis(Date.now() - 61 * 60_000), count: 10, lastMessageId: 'b2' });
  });
  check('buyer CAN start a new window after an hour', await assertSucceeds(buyerSend(customer, 'b5', { windowStart: serverTimestamp(), count: 1 })).then(() => true, () => false));
  check('other customer CANNOT read the buyer counter', await assertFails(getDoc(doc(otherCustomer, 'orders/o1/chat_limits/buyer'))).then(() => true, () => false));
  check('staff CAN reply without a counter', await assertSucceeds(addDoc(collection(supportMarketing, 'orders/o1/messages'), message('staff', 'support-marketing'))).then(() => true, () => false));
  check('other customer CANNOT send on someone else order', await assertFails(addDoc(collection(otherCustomer, 'orders/o1/messages'), message('buyer', 'other-uid'))).then(() => true, () => false));
  check('buyer CANNOT pose as staff', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), message('staff', 'customer-uid'))).then(() => true, () => false));
  check('buyer CANNOT write under another author', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), message('buyer', 'owner-uid'))).then(() => true, () => false));
  check('buyer CANNOT send an empty message', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), message('buyer', 'customer-uid', '   '))).then(() => true, () => false));
  check('buyer CANNOT send over 1000 characters', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), message('buyer', 'customer-uid', 'x'.repeat(1001)))).then(() => true, () => false));
  check('buyer CANNOT backdate a message', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), { sender: 'buyer', authorId: 'customer-uid', text: 'x', createdAt: new Date(0) })).then(() => true, () => false));
  check('buyer CANNOT add extra fields', await assertFails(addDoc(collection(customer, 'orders/o1/messages'), { ...message('buyer', 'customer-uid'), pinned: true })).then(() => true, () => false));
  check('support + marketing CAN reply as staff', await assertSucceeds(addDoc(collection(supportMarketing, 'orders/o1/messages'), message('staff', 'support-marketing'))).then(() => true, () => false));
  check('staff CANNOT post as the buyer', await assertFails(addDoc(collection(owner, 'orders/o1/messages'), message('buyer', 'owner-uid'))).then(() => true, () => false));
  check('nobody CAN edit a message', await assertFails(updateDoc(doc(customer, 'orders/o1/messages/m1'), { text: 'ubah' })).then(() => true, () => false));
  check('nobody CAN delete a message', await assertFails(deleteDoc(doc(owner, 'orders/o1/messages/m1'))).then(() => true, () => false));
  check('support CAN read the chat inbox', await assertSucceeds(getDoc(doc(supportMarketing, 'order_chats/o1'))).then(() => true, () => false));
  check('buyer CANNOT read the chat inbox', await assertFails(getDoc(doc(customer, 'order_chats/o1'))).then(() => true, () => false));
  check('buyer CAN read their own conversation', await assertSucceeds(getDoc(doc(customer, 'order_chats/o2'))).then(() => true, () => false));
  check('buyer CAN list their own conversations', await assertSucceeds(getDocs(query(collection(customer, 'order_chats'), where('userId', '==', 'customer-uid')))).then(() => true, () => false));
  check('buyer CANNOT read another buyer conversation', await assertFails(getDoc(doc(customer, 'order_chats/o3'))).then(() => true, () => false));
  check('buyer CANNOT list every conversation', await assertFails(getDocs(collection(customer, 'order_chats'))).then(() => true, () => false));
  check('staff CANNOT write the chat inbox', await assertFails(setDoc(doc(owner, 'order_chats/o1'), { lastSender: 'staff' })).then(() => true, () => false));

  const prefs = 'users/customer-uid/preferences/notifications';
  check('buyer CAN mute notice kinds', await assertSucceeds(setDoc(doc(customer, prefs), { muted: ['shipping', 'chat'], updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('buyer CAN read own notice preferences', await assertSucceeds(getDoc(doc(customer, prefs))).then(() => true, () => false));
  check('buyer CAN unmute everything', await assertSucceeds(setDoc(doc(customer, prefs), { muted: [], updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('buyer CANNOT mute an unknown kind', await assertFails(setDoc(doc(customer, prefs), { muted: ['marketing'], updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('buyer CANNOT store extra preference fields', await assertFails(setDoc(doc(customer, prefs), { muted: [], email: true, updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('other customer CANNOT read notice preferences', await assertFails(getDoc(doc(otherCustomer, prefs))).then(() => true, () => false));
  check('other customer CANNOT change notice preferences', await assertFails(setDoc(doc(otherCustomer, prefs), { muted: ['payment'], updatedAt: serverTimestamp() })).then(() => true, () => false));
  check('buyer CANNOT write other preference docs', await assertFails(setDoc(doc(customer, 'users/customer-uid/preferences/privacy'), { muted: [], updatedAt: serverTimestamp() })).then(() => true, () => false));

  // Chat photos: the path is fixed by the order's buyer and the message id.
  const support = 'support-marketing';
  const photo = (buyerId: string, id: string) => ({ ...message('staff', support, 'Foto'), photo: `chat_photos/${buyerId}/o1/${id}.jpg` });
  check('staff CAN send a photo message', await assertSucceeds(setDoc(doc(supportMarketing, 'orders/o1/messages/ph1'), photo('customer-uid', 'ph1'))).then(() => true, () => false));
  check('photo CANNOT point at another message', await assertFails(setDoc(doc(supportMarketing, 'orders/o1/messages/ph2'), photo('customer-uid', 'ph1'))).then(() => true, () => false));
  check('photo CANNOT point at another buyer', await assertFails(setDoc(doc(supportMarketing, 'orders/o1/messages/ph3'), photo('other-uid', 'ph3'))).then(() => true, () => false));

  const picks = (productIds: unknown) => ({ title: 'Pilihan', productIds, updatedAt: serverTimestamp() });
  check('marketing CAN set top picks', await assertSucceeds(setDoc(doc(marketingOnly, 'zarqa_storefront/top_picks'), picks(['p1']))).then(() => true, () => false));
  check('support CANNOT set top picks', await assertFails(setDoc(doc(supportOnly, 'zarqa_storefront/top_picks'), picks(['p1']))).then(() => true, () => false));
  check('top picks CANNOT exceed eight products', await assertFails(setDoc(doc(owner, 'zarqa_storefront/top_picks'), picks(Array.from({ length: 9 }, (_, i) => `p${i}`)))).then(() => true, () => false));

  const finance = testEnv.authenticatedContext('finance-uid', { zarqa_roles: ['finance'] }).firestore();
  const payout = (createdBy: string, extra = {}) => ({ date: '2026-12-20', amount: 1500000, fee: 0, reference: 'R1', note: '', createdBy, createdAt: serverTimestamp(), ...extra });
  check('finance CAN record a payout', await assertSucceeds(setDoc(doc(finance, 'zarqa_payouts/x1'), payout('finance-uid'))).then(() => true, () => false));
  check('support CANNOT record a payout', await assertFails(setDoc(doc(supportOnly, 'zarqa_payouts/x2'), payout('support-only'))).then(() => true, () => false));
  check('support CANNOT read payouts', await assertFails(getDoc(doc(supportOnly, 'zarqa_payouts/x1'))).then(() => true, () => false));
  check('payout CANNOT be zero or name another author', await Promise.all([
    assertFails(setDoc(doc(finance, 'zarqa_payouts/x3'), payout('finance-uid', { amount: 0 }))),
    assertFails(setDoc(doc(finance, 'zarqa_payouts/x3'), payout('owner-uid'))),
  ]).then(() => true, () => false));
  check('payout CANNOT be edited or deleted', await Promise.all([
    assertFails(updateDoc(doc(finance, 'zarqa_payouts/x1'), { amount: 1 })),
    assertFails(updateDoc(doc(finance, 'zarqa_payouts/x1'), { amount: 1, voidedAt: serverTimestamp(), voidedBy: 'finance-uid' })),
    assertFails(deleteDoc(doc(owner, 'zarqa_payouts/x1'))),
  ]).then(() => true, () => false));
  check('payout CAN be cancelled once', await assertSucceeds(updateDoc(doc(owner, 'zarqa_payouts/x1'), { voidedAt: serverTimestamp(), voidedBy: 'owner-uid' })).then(() => true, () => false));
  check('payout CANNOT be cancelled twice', await assertFails(updateDoc(doc(finance, 'zarqa_payouts/x1'), { voidedAt: serverTimestamp(), voidedBy: 'finance-uid' })).then(() => true, () => false));

  const cost = (createdBy: string, extra = {}) => ({ kind: 'refund', date: '2026-12-20', amount: 25000, orderId: '', note: '', createdBy, createdAt: serverTimestamp(), ...extra });
  check('finance CAN record a refund', await assertSucceeds(setDoc(doc(finance, 'zarqa_finance_entries/x1'), cost('finance-uid'))).then(() => true, () => false));
  check('support CANNOT record or read finance entries', await Promise.all([
    assertFails(setDoc(doc(supportOnly, 'zarqa_finance_entries/x2'), cost('support-only'))),
    assertFails(getDoc(doc(supportOnly, 'zarqa_finance_entries/x1'))),
  ]).then(() => true, () => false));
  check('finance entry CANNOT be invalid, edited or deleted', await Promise.all([
    assertFails(setDoc(doc(finance, 'zarqa_finance_entries/x3'), cost('finance-uid', { kind: 'salary' }))),
    assertFails(setDoc(doc(finance, 'zarqa_finance_entries/x3'), cost('finance-uid', { amount: -1 }))),
    assertFails(setDoc(doc(finance, 'zarqa_finance_entries/x3'), cost('owner-uid'))),
    assertFails(updateDoc(doc(finance, 'zarqa_finance_entries/x1'), { amount: 1 })),
    assertFails(deleteDoc(doc(owner, 'zarqa_finance_entries/x1'))),
  ]).then(() => true, () => false));
  check('finance entry CAN be cancelled once', await assertSucceeds(updateDoc(doc(finance, 'zarqa_finance_entries/x1'), { voidedAt: serverTimestamp(), voidedBy: 'finance-uid' })).then(() => true, () => false));
  check('finance entry CANNOT be cancelled twice', await assertFails(updateDoc(doc(owner, 'zarqa_finance_entries/x1'), { voidedAt: serverTimestamp(), voidedBy: 'owner-uid' })).then(() => true, () => false));

  const fees = { rates: { qris: { flat: 0, percent: 70 } }, updatedAt: serverTimestamp() };
  check('only the owner sets Midtrans fee rates', await Promise.all([
    assertFails(setDoc(doc(finance, 'zarqa_settings/fees'), fees)),
    assertSucceeds(setDoc(doc(owner, 'zarqa_settings/fees'), fees)),
    assertSucceeds(getDoc(doc(finance, 'zarqa_settings/fees'))),
    assertFails(getDoc(doc(customer, 'zarqa_settings/fees'))),
  ]).then(() => true, () => false));
  const places = (list: unknown[]) => ({ list, updatedAt: serverTimestamp() });
  check('only the owner keeps up to five extra warehouses', await Promise.all([
    assertFails(setDoc(doc(finance, 'zarqa_settings/warehouses'), places([]))),
    assertFails(setDoc(doc(owner, 'zarqa_settings/warehouses'), places([1, 2, 3, 4, 5, 6]))),
    assertSucceeds(setDoc(doc(owner, 'zarqa_settings/warehouses'), places([{ id: 'w1' }]))),
    assertFails(getDoc(doc(customer, 'zarqa_settings/warehouses'))),
  ]).then(() => true, () => false));
  check('finance records a top-up but never an automatic entry', await Promise.all([
    assertSucceeds(setDoc(doc(finance, 'zarqa_finance_entries/top1'), cost('finance-uid', { kind: 'topup' }))),
    assertFails(setDoc(doc(finance, 'zarqa_finance_entries/top2'), cost('finance-uid', { auto: true }))),
  ]).then(() => true, () => false));

  // Questions to the shop: same promises as order messages.
  const shopChat = 'zarqa_shop_chats/customer-uid';
  const words = (sender: string, authorId: string, extra = {}) => ({ sender, authorId, text: 'Ukuran L ada?', createdAt: serverTimestamp(), ...extra });
  const ask = (id: string, count: Record<string, unknown>, extra = {}) => {
    const batch = writeBatch(customer);
    batch.set(doc(customer, `${shopChat}/messages/${id}`), words('buyer', 'customer-uid', extra));
    batch.set(doc(customer, `${shopChat}/chat_limits/buyer`), { lastMessageId: id, ...count });
    return batch.commit();
  };
  check('buyer CANNOT ask the shop without the counter', await assertFails(setDoc(doc(customer, `${shopChat}/messages/s0`), words('buyer', 'customer-uid'))).then(() => true, () => false));
  check('buyer CAN ask the shop', await assertSucceeds(ask('s1', { windowStart: serverTimestamp(), count: 1 })).then(() => true, () => false));
  check('buyer CANNOT restart the hourly count early', await assertFails(ask('s2', { windowStart: serverTimestamp(), count: 1 })).then(() => true, () => false));
  const started = (await getDoc(doc(customer, `${shopChat}/chat_limits/buyer`))).data()?.windowStart;
  check('buyer CAN send a second question with their own photo', await assertSucceeds(ask('s2', { windowStart: started, count: 2 }, { photo: 'chat_photos/customer-uid/shop-customer-uid/s2.jpg' })).then(() => true, () => false));
  check('buyer CANNOT point a photo at another path', await assertFails(ask('s3', { windowStart: started, count: 3 }, { photo: 'chat_photos/other-uid/shop-other-uid/s3.jpg' })).then(() => true, () => false));
  check('support CAN read and answer shop questions', await Promise.all([
    assertSucceeds(getDoc(doc(supportOnly, `${shopChat}/messages/s1`))),
    assertSucceeds(setDoc(doc(supportOnly, `${shopChat}/messages/r1`), words('staff', 'support-only'))),
  ]).then(() => true, () => false));
  check('shop questions stay private and unchanged', await Promise.all([
    assertFails(getDoc(doc(warehouseStaff, `${shopChat}/messages/s1`))),
    assertFails(getDoc(doc(anon, `${shopChat}/messages/s1`))),
    assertFails(setDoc(doc(customer, `${shopChat}/messages/f1`), words('staff', 'customer-uid'))),
    assertFails(setDoc(doc(customer, 'zarqa_shop_chats/other-uid/messages/f2'), words('buyer', 'customer-uid'))),
    assertFails(updateDoc(doc(customer, `${shopChat}/messages/s1`), { text: 'Ubah' })),
    assertFails(deleteDoc(doc(owner, `${shopChat}/messages/s1`))),
  ]).then(() => true, () => false));
  check('marketing CAN create a shipping voucher', await assertSucceeds(setDoc(doc(marketingOnly, 'vouchers/ONGKIRX'), { code: 'ONGKIRX', kind: 'shipping' })).then(() => true, () => false));
  check('voucher kind CANNOT be unknown or change later', await Promise.all([
    assertFails(setDoc(doc(marketingOnly, 'vouchers/ANEH'), { code: 'ANEH', kind: 'cashback' })),
    assertFails(updateDoc(doc(marketingOnly, 'vouchers/ONGKIRX'), { kind: 'goods' })),
  ]).then(() => true, () => false));

  await testEnv.withSecurityRulesDisabled(async (admin) => {
    await setDoc(doc(admin.firestore(), 'orders/refund-manual'), { userId: 'customer-uid', refund: { status: 'manual' } });
    await setDoc(doc(admin.firestore(), 'orders/refund-queued'), { userId: 'customer-uid', refund: { status: 'queued' } });
    await setDoc(doc(admin.firestore(), 'orders/refund-none'), { userId: 'customer-uid' });
  });
  const account = { bank: 'BCA', number: '1234567890', name: 'Contoh', updatedAt: serverTimestamp() };
  const accountOf = (order: string) => `orders/${order}/refund_account/account`;
  check('buyer CAN give and read an account for a manual refund', await Promise.all([
    assertSucceeds(setDoc(doc(customer, accountOf('refund-manual')), account)),
    assertSucceeds(getDoc(doc(customer, accountOf('refund-manual')))),
    assertSucceeds(getDoc(doc(owner, accountOf('refund-manual')))),
  ]).then(() => true, () => false));
  check('refund account CANNOT be set early, by others, or with a bad number', await Promise.all([
    assertFails(setDoc(doc(customer, accountOf('refund-queued')), account)),
    assertFails(setDoc(doc(customer, accountOf('refund-none')), account)),
    assertFails(setDoc(doc(otherCustomer, accountOf('refund-manual')), account)),
    assertFails(setDoc(doc(owner, accountOf('refund-manual')), account)),
    assertFails(setDoc(doc(customer, accountOf('refund-manual')), { ...account, number: '12ab' })),
  ]).then(() => true, () => false));
  check('refund account CANNOT be read by other buyers or the warehouse', await Promise.all([
    assertFails(getDoc(doc(otherCustomer, accountOf('refund-manual')))),
    assertFails(getDoc(doc(warehouse, accountOf('refund-manual')))),
  ]).then(() => true, () => false));
  // o1 belongs to customer-uid, o3 to nobody they know.
  const cardMessage = (type: string, id: string) => ({ ...words('staff', 'support-only'), card: { type, id } });
  check('a chat message CAN carry a card for this buyer only', await Promise.all([
    passes(setDoc(doc(supportOnly, `${shopChat}/messages/c1`), cardMessage('product', 'p1'))),
    passes(setDoc(doc(supportOnly, `${shopChat}/messages/c2`), cardMessage('order', 'o1'))),
    passes(setDoc(doc(supportOnly, `${shopChat}/messages/c3`), cardMessage('voucher', 'HEMAT10'))),
    refused(setDoc(doc(supportOnly, 'zarqa_shop_chats/other-uid/messages/c4'), cardMessage('order', 'o1'))),
    refused(setDoc(doc(supportOnly, `${shopChat}/messages/c5`), cardMessage('link', 'x'))),
    refused(setDoc(doc(supportOnly, `${shopChat}/messages/c6`), cardMessage('product', 'a/b'))),
    refused(setDoc(doc(supportOnly, `${shopChat}/messages/c7`), { ...words('staff', 'support-only'), auto: 'welcome' })),
  ]).then((all) => all.every(Boolean)));
  await testEnv.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(`${shopChat}/chat_limits/buyer`).set({ windowStart: Timestamp.fromMillis(Date.now() - 60_000), count: 30, lastMessageId: 's1' }));
  const windowStart = (await getDoc(doc(customer, `${shopChat}/chat_limits/buyer`))).data()?.windowStart;
  check('buyer CANNOT send a thirty-first message in the hour', await refused(ask('s31', { windowStart, count: 31 })));
  const chatSettings = { welcomeOn: true, welcomeText: 'Halo', awayOn: false, awayText: '', days: [1, 2], open: 480, close: 1020, faqOn: true, faq: [{ q: 'Bisa COD?', a: 'Bisa' }], updatedAt: serverTimestamp() };
  check('support CAN set up the chat, within limits', await Promise.all([
    passes(setDoc(doc(supportOnly, 'zarqa_settings/chat'), chatSettings)),
    passes(getDoc(doc(anon, 'zarqa_settings/chat'))),
    refused(setDoc(doc(warehouseStaff, 'zarqa_settings/chat'), chatSettings)),
    refused(setDoc(doc(customer, 'zarqa_settings/chat'), chatSettings)),
    refused(setDoc(doc(owner, 'zarqa_settings/chat'), { ...chatSettings, close: 480 })),
    refused(setDoc(doc(owner, 'zarqa_settings/chat'), { ...chatSettings, days: [7] })),
    refused(setDoc(doc(owner, 'zarqa_settings/chat'), { ...chatSettings, welcomeText: 'x'.repeat(501) })),
  ]).then((all) => all.every(Boolean)));
  check('only chat staff CAN read reply times and nobody writes them', await Promise.all([
    passes(getDoc(doc(supportOnly, 'zarqa_chat_daily/2026-12-22'))),
    refused(getDoc(doc(customer, 'zarqa_chat_daily/2026-12-22'))),
    refused(setDoc(doc(owner, 'zarqa_chat_daily/2026-12-22'), { asked: 1 })),
  ]).then((all) => all.every(Boolean)));
  const returns = { days: 7, autoApproveDays: 2, autoRefund: true, updatedAt: serverTimestamp() };
  check('only the owner CAN set return rules, within limits', await Promise.all([
    assertSucceeds(setDoc(doc(owner, 'zarqa_settings/returns'), returns)),
    assertSucceeds(getDoc(doc(anon, 'zarqa_settings/returns'))),
    assertFails(setDoc(doc(owner, 'zarqa_settings/returns'), { ...returns, days: 0 })),
    assertFails(setDoc(doc(warehouse, 'zarqa_settings/returns'), returns)),
  ]).then(() => true, () => false));
  const cod = { enabled: true, maxTotal: 5000000, feePermille: 0, blockAfter: 2, blockDays: 60, updatedAt: serverTimestamp() };
  check('only the owner CAN set COD rules, within limits', await Promise.all([
    assertSucceeds(setDoc(doc(owner, 'zarqa_settings/cod'), cod)),
    assertSucceeds(getDoc(doc(anon, 'zarqa_settings/cod'))),
    assertFails(setDoc(doc(owner, 'zarqa_settings/cod'), { ...cod, maxTotal: 15000001 })),
    assertFails(setDoc(doc(owner, 'zarqa_settings/cod'), { ...cod, feePermille: 101 })),
    assertFails(setDoc(doc(warehouse, 'zarqa_settings/cod'), cod)),
  ]).then(() => true, () => false));

  const deletion = 'zarqa_account_deletions/customer-uid';
  const signedIn = (uid: string, secondsAgo: number) => testEnv.authenticatedContext(uid, { auth_time: Math.floor(Date.now() / 1000) - secondsAgo }).firestore();
  const fresh = signedIn('customer-uid', 5);
  const asked = { status: 'pending', updatedAt: serverTimestamp() };
  check('only the buyer, just signed in, CAN ask to delete their account', await Promise.all([
    assertFails(setDoc(doc(signedIn('customer-uid', 3600), deletion), asked)),
    assertFails(setDoc(doc(signedIn('other-uid', 5), deletion), asked)),
    assertFails(setDoc(doc(anon, deletion), asked)),
    assertFails(setDoc(doc(testEnv.authenticatedContext('staff-uid', { auth_time: Math.floor(Date.now() / 1000) - 5, zarqa_roles: ['owner'] }).firestore(), 'zarqa_account_deletions/staff-uid'), asked)),
    assertFails(setDoc(doc(fresh, deletion), { ...asked, status: 'done' })),
  ]).then(() => assertSucceeds(setDoc(doc(fresh, deletion), asked))).then(() => true, () => false));
  check('a waiting request CAN be withdrawn, a running one CANNOT', await (async () => {
    await assertFails(getDoc(doc(otherCustomer, deletion)));
    await assertSucceeds(deleteDoc(doc(fresh, deletion)));
    await testEnv.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(deletion).set({ status: 'processing' }));
    await assertFails(deleteDoc(doc(fresh, deletion)));
    await assertFails(setDoc(doc(fresh, deletion), asked));
    await testEnv.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(deletion).set({ status: 'blocked', reason: 'order' }));
    await assertSucceeds(setDoc(doc(fresh, deletion), asked));
  })().then(() => true, () => false));

  const push = (uid: string, staff: boolean, token = 'token-token-token-token') => ({
    id: `zarqa_push_devices/${createHash('sha256').update(token).digest('hex')}-${staff ? 'staff' : 'buyer'}`, data: { uid, token, staff, updatedAt: serverTimestamp() } });
  const staffPhone = testEnv.authenticatedContext('support-push', { zarqa_roles: ['customer_support'] }).firestore();
  const ownerDb = testEnv.authenticatedContext('owner-push', { zarqa_roles: ['owner'] }).firestore();
  check('a device registers for its own user, and only staff for staff notices', await (async () => {
    const mine = push('customer-uid', false);
    await assertSucceeds(setDoc(doc(fresh, mine.id), mine.data));
    await assertFails(getDoc(doc(otherCustomer, mine.id)));
    await assertFails(deleteDoc(doc(otherCustomer, mine.id)));
    await assertFails(setDoc(doc(fresh, 'zarqa_push_devices/guess-buyer'), mine.data));
    await assertFails(setDoc(doc(fresh, push('other-uid', false).id), push('other-uid', false).data));
    await assertFails(setDoc(doc(fresh, push('customer-uid', true).id), push('customer-uid', true).data));
    await assertSucceeds(setDoc(doc(staffPhone, push('support-push', true).id), push('support-push', true).data));
    await assertSucceeds(deleteDoc(doc(fresh, mine.id)));
  })().then(() => true, (e) => { console.error(e); return false; }));
  check('only the owner sets promotion limits, and nobody writes a plan', await (async () => {
    const limits = { daily: true, weekly: false, monthly: false, auto: false, maxPercent: 20, minMargin: 15, maxProducts: 5, flashHour: 18, flashHours: 6, flashQuota: 5, updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(ownerDb, 'zarqa_settings/ai_promo'), limits));
    await assertFails(setDoc(doc(ownerDb, 'zarqa_settings/ai_promo'), { ...limits, maxPercent: 90 }));
    await assertFails(setDoc(doc(staffPhone, 'zarqa_settings/ai_promo'), limits));
    await assertSucceeds(getDoc(doc(ownerDb, 'zarqa_promo_plans/daily-2026-12-24')));
    await assertFails(getDoc(doc(staffPhone, 'zarqa_promo_plans/daily-2026-12-24')));
    await assertFails(setDoc(doc(ownerDb, 'zarqa_promo_plans/daily-2026-12-24'), { status: 'live' }));
  })().then(() => true, (e) => { console.error(e); return false; }));
  check('only the owner switches AI help, and only staff see it', await (async () => {
    const on = { enabled: true, updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(staffPhone, 'zarqa_settings/ai'), on));
    await assertSucceeds(setDoc(doc(ownerDb, 'zarqa_settings/ai'), on));
    await assertSucceeds(getDoc(doc(staffPhone, 'zarqa_settings/ai')));
    await assertFails(getDoc(doc(fresh, 'zarqa_settings/ai')));
    await assertFails(getDoc(doc(ownerDb, 'zarqa_ai_usage/2026-12-23')));
  })().then(() => true, (e) => { console.error(e); return false; }));

  await testEnv.cleanup();

  if (failures > 0) {
    console.error(`\n${failures} rule check(s) failed.`);
    process.exit(1);
  }
  console.log('\nAll Firestore rules checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
