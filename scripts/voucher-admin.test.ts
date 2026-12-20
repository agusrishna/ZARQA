import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { createVoucher, loadVoucherPage, VoucherCodeExistsError } from '../lib/data/voucher-admin';
import type { Voucher } from '../lib/types/voucher';

const sample = (code: string, createdAt: number): Voucher => ({
  code, createdAt, updatedAt: createdAt, discountType: 'fixed', discountValue: 1000,
  minSpend: 10000, isActive: true, expiresAt: 4102444800000,
});

test('voucher admin pages are bounded and duplicate codes preserve existing voucher', async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run this test inside Firestore Emulator');
  const env = await initializeTestEnvironment({
    projectId: 'demo-zarqa-voucher-admin',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      for (let i = 0; i < 27; i++) batch.set(doc(db, 'vouchers', `CODE${i}`), sample(`CODE${i}`, i));
      await batch.commit();
    });
    const owner = env.authenticatedContext('owner-uid', { zarqa_role: 'owner' }).firestore() as unknown as Firestore;
    const first = await loadVoucherPage(owner);
    assert.equal(first.vouchers.length, 25);
    assert.equal(first.hasNext, true);
    assert.equal(first.vouchers[0].code, 'CODE26');
    const second = await loadVoucherPage(owner, first.lastVisible);
    assert.deepEqual(second.vouchers.map((voucher) => voucher.code), ['CODE1', 'CODE0']);
    assert.equal(second.hasNext, false);

    await assert.rejects(createVoucher(owner, sample('CODE26', 100)), VoucherCodeExistsError);
    assert.equal((await getDoc(doc(owner, 'vouchers', 'CODE26'))).data()?.discountValue, 1000);
    await createVoucher(owner, sample('NEWCODE', 100));
    assert.equal((await getDoc(doc(owner, 'vouchers', 'NEWCODE'))).data()?.code, 'NEWCODE');
  } finally {
    await env.cleanup();
  }
});
