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
import { readFileSync } from 'fs';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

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
    await db.doc('orders/o1/internal/financials').set({ net_profit: 60000 });
    await db.doc('payment_reconciliation/o1').set({ orderId: 'o1', reason: 'late_payment' });
    await db.doc('users/customer-uid/notifications/o1-paid').set({ orderId: 'o1', title: 'Pembayaran diterima', read: false });
  });

  const anon = testEnv.unauthenticatedContext().firestore();
  const customer = testEnv.authenticatedContext('customer-uid', { zarqa_role: 'customer' }).firestore();
  const otherCustomer = testEnv.authenticatedContext('other-uid', { zarqa_role: 'customer' }).firestore();
  const warehouse = testEnv.authenticatedContext('wh-uid', { zarqa_role: 'warehouse_manager' }).firestore();
  const owner = testEnv.authenticatedContext('owner-uid', { zarqa_role: 'owner' }).firestore();
  const otherAppOwner = testEnv.authenticatedContext('other-app-owner', { role: 'owner' }).firestore();

  check('anon can read public product', await assertSucceeds(getDoc(doc(anon, 'products/p1'))).then(() => true, () => false));
  check('anon CANNOT read product costs', await assertFails(getDoc(doc(anon, 'products/p1/costs/current'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read product costs', await assertFails(getDoc(doc(warehouse, 'products/p1/costs/current'))).then(() => true, () => false));
  check('owner CAN read product costs', await assertSucceeds(getDoc(doc(owner, 'products/p1/costs/current'))).then(() => true, () => false));
  check('other app role CANNOT read product costs', await assertFails(getDoc(doc(otherAppOwner, 'products/p1/costs/current'))).then(() => true, () => false));
  check('warehouse_manager CAN set a size guide', await assertSucceeds(updateDoc(doc(warehouse, 'products/p1'), { sizeGuide: 'S: lebar dada 48 cm' })).then(() => true, () => false));
  check('staff CANNOT store a size guide over 2000 characters', await assertFails(updateDoc(doc(owner, 'products/p1'), { sizeGuide: 'x'.repeat(2001) })).then(() => true, () => false));
  check('staff CANNOT store a non-text size guide', await assertFails(updateDoc(doc(owner, 'products/p1'), { sizeGuide: { S: 48 } })).then(() => true, () => false));
  check('customer CANNOT change a size guide', await assertFails(updateDoc(doc(customer, 'products/p1'), { sizeGuide: 'palsu' })).then(() => true, () => false));

  check('warehouse_manager CAN read order', await assertSucceeds(getDoc(doc(warehouse, 'orders/o1'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read order internal financials', await assertFails(getDoc(doc(warehouse, 'orders/o1/internal/financials'))).then(() => true, () => false));
  check('owner CAN read order internal financials', await assertSucceeds(getDoc(doc(owner, 'orders/o1/internal/financials'))).then(() => true, () => false));

  check('order owner CAN read own order', await assertSucceeds(getDoc(doc(customer, 'orders/o1'))).then(() => true, () => false));
  check('other customer CANNOT read someone else\'s order', await assertFails(getDoc(doc(otherCustomer, 'orders/o1'))).then(() => true, () => false));

  check('customer CANNOT create an order directly', await assertFails(setDoc(doc(customer, 'orders/o2'), { userId: 'customer-uid' })).then(() => true, () => false));
  check('customer CANNOT update an order directly', await assertFails(updateDoc(doc(customer, 'orders/o1'), { status: 'paid' })).then(() => true, () => false));

  check('owner CAN read payment reconciliation', await assertSucceeds(getDoc(doc(owner, 'payment_reconciliation/o1'))).then(() => true, () => false));
  check('warehouse_manager CANNOT read payment reconciliation', await assertFails(getDoc(doc(warehouse, 'payment_reconciliation/o1'))).then(() => true, () => false));
  check('order owner CANNOT read payment reconciliation', await assertFails(getDoc(doc(customer, 'payment_reconciliation/o1'))).then(() => true, () => false));
  check('owner CANNOT write payment reconciliation', await assertFails(setDoc(doc(owner, 'payment_reconciliation/o1'), { reason: 'resolved' })).then(() => true, () => false));

  check('customer CANNOT set their own role via profile write', await assertFails(setDoc(doc(customer, 'users/customer-uid'), { role: 'owner' })).then(() => true, () => false));
  check('customer CAN create their own profile without role', await assertSucceeds(setDoc(doc(customer, 'users/customer-uid'), { displayName: 'Budi' })).then(() => true, () => false));

  const voucher = doc(owner, 'vouchers/QUOTA');
  check('owner can create a voucher with empty counters', await assertSucceeds(setDoc(voucher, {
    code: 'QUOTA', isActive: true, usageLimit: 2, reservedCount: 0, redeemedCount: 0,
  })).then(() => true, () => false));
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
