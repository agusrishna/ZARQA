import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SELLER_HOST_PATTERN, sellerHostRedirects } from '../lib/sellerHost';

test('seller.<domain> root goes to the Seller Center, other hosts stay', () => {
  const pattern = new RegExp(`^${SELLER_HOST_PATTERN}$`);
  assert.ok(pattern.test('seller.zarqa.co.id'));
  assert.ok(!pattern.test('zarqa.co.id'));
  assert.ok(!pattern.test('zarqa-staging--zarqa-erp-system.asia-southeast1.hosted.app'));
  const redirects = sellerHostRedirects();
  assert.deepEqual(redirects.map((r) => [r.source, r.destination, r.permanent]), [['/', '/seller', false], ['/', '/seller', false]]);
  assert.deepEqual(redirects.map((r) => r.has[0].type), ['host', 'header']);
});
