import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_PROMO_AI, PROMO_AI_LIMITS, checkPromoAi, parsePromoAi, planState, type PromoPlan } from '../lib/seller/promoPlans';

test('settings outside the limits fall back or are refused', () => {
  assert.deepEqual(parsePromoAi(undefined), DEFAULT_PROMO_AI);
  assert.equal(parsePromoAi({ daily: 'ya', maxPercent: 90 }).daily, false);
  assert.equal(parsePromoAi({ maxPercent: 90 }).maxPercent, 20);
  assert.equal(checkPromoAi(DEFAULT_PROMO_AI), null);
  assert.match(checkPromoAi({ ...DEFAULT_PROMO_AI, minMargin: NaN })!, /Untung paling kecil harus 0 sampai 100/);
});

test('the server and the rules use the same limits', () => {
  const python = readFileSync('functions/services/promo_planner.py', 'utf8');
  const rules = readFileSync('firestore.rules', 'utf8');
  for (const [key, [low, high]] of Object.entries(PROMO_AI_LIMITS)) {
    assert.ok(python.includes(`'${key}': (${low}, ${high})`), key);
    assert.ok(rules.includes(`whole('${key}', ${low}, ${high})`), key);
    assert.ok(python.includes(`'${key}': ${DEFAULT_PROMO_AI[key as 'maxPercent']}`), key);
  }
});

test('a plan nobody approved in time never counts as running', () => {
  const plan = { status: 'draft', startsAtMs: 10, endsAtMs: 20 } as PromoPlan;
  assert.deepEqual([5, 15, 20].map((now) => planState(plan, now)), ['draft', 'draft', 'expired']);
  assert.deepEqual([5, 15, 20].map((now) => planState({ ...plan, status: 'live' }, now)), ['scheduled', 'live', 'ended']);
});
