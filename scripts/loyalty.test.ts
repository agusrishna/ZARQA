import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanLoyaltySettings, earnedPoints, LOYALTY_DEFAULTS, redeemLimit, validateLoyaltySettings } from '../lib/loyalty/points';

const on = { ...LOYALTY_DEFAULTS, enabled: true };

// Same cases as functions/tests/test_loyalty.py.
test('settings defaults and limits', () => {
  assert.deepEqual(cleanLoyaltySettings(undefined), LOYALTY_DEFAULTS);
  assert.equal(cleanLoyaltySettings({ enabled: true, earnPer: 5, maxRedeemPercent: 101 }).earnPer, 1000);
  assert.equal(validateLoyaltySettings(on), null);
  assert.match(validateLoyaltySettings({ ...on, pointValue: 0 })!, /pointValue/);
});

test('redeem limit and earning', () => {
  assert.equal(redeemLimit(10_000, 200_000, on), 10_000);
  assert.equal(redeemLimit(500_000, 200_000, on), 100_000);
  assert.equal(redeemLimit(500_000, 200_000, { ...on, pointValue: 10 }), 10_000);
  assert.equal(redeemLimit(10_000, 200_000, LOYALTY_DEFAULTS), 0);
  assert.equal(earnedPoints(180_000, on), 180);
  assert.equal(earnedPoints(180_000, LOYALTY_DEFAULTS), 0);
});
