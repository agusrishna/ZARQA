import assert from 'node:assert/strict';
import test from 'node:test';
import { eventKey, sessionSource, visitSession, vitalEvent } from '../lib/analytics/visitCore';
import { p75, sumVitals } from '../lib/seller/vitals';
import { formatRate, rate, sumTraffic, topProducts, trafficDay } from '../lib/seller/traffic';

test('session id is made once and reused', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const first = visitSession(storage);
  assert.match(first, /^[a-f0-9]{32}$/);
  assert.equal(visitSession(storage), first);
});

test('source keeps only the referring host and utm_source', () => {
  assert.deepEqual(sessionSource('https://www.google.com/search?q=gamis', '?utm_source=ig&x=1', 'zarqa.id'), { referrer: 'www.google.com', utmSource: 'ig' });
  assert.deepEqual(sessionSource('https://zarqa.id/kategori', '', 'zarqa.id'), { referrer: '', utmSource: '' });
  assert.deepEqual(sessionSource('not a url', '', 'zarqa.id'), { referrer: '', utmSource: '' });
  assert.equal(eventKey({ type: 'product_view', productId: 'P1' }), 'product_view:P1');
});

test('days add up and rates handle zero', () => {
  const a = trafficDay('2026-12-19', { sessions: 10, product_views: 6, cart_adds: 3, checkouts: 2, sources: { search: 4, direct: 6 } }, 1);
  const b = trafficDay('2026-12-20', { sessions: -1, sources: { search: 1, bad: 'x' } }, 0);
  assert.equal(b.sessions, 0);
  const total = sumTraffic([a, b]);
  assert.equal(total.sessions, 10);
  assert.deepEqual(total.sources, { search: 5, direct: 6 });
  assert.equal(rate(1, 10), 10);
  assert.equal(rate(1, 3), 33.3);
  assert.equal(formatRate(rate(1, 0)), '–');
});

test('page speed samples keep only the three core metrics', () => {
  assert.deepEqual(vitalEvent({ name: 'LCP', value: 1234.6 }, 390), { type: 'vital', name: 'LCP', value: 1235, device: 'mobile' });
  assert.deepEqual(vitalEvent({ name: 'CLS', value: 0.12345 }, 1280), { type: 'vital', name: 'CLS', value: 0.123, device: 'desktop' });
  assert.equal(vitalEvent({ name: 'TTFB', value: 5 }, 390), null);
  assert.equal(vitalEvent({ name: 'LCP', value: Number.NaN }, 390), null);
});

test('p75 is the range that holds the 75th percentile visit', () => {
  const total = sumVitals([{ mobile: { LCP: { b0: 2, b3: 1 } } }, undefined, { mobile: { LCP: { b3: 0, b8: 1, bad: 5, b99: 4 } } }]);
  assert.deepEqual(p75(total, 'mobile', 'LCP'), { samples: 4, limit: 2500, good: true });
  assert.equal(p75(total, 'desktop', 'LCP'), null);
  assert.deepEqual(p75(sumVitals([{ mobile: { LCP: { b8: 1 } } }]), 'mobile', 'LCP'), { samples: 1, limit: null, good: false });
});

test('top products merge days', () => {
  const top = topProducts([
    { productId: 'A', views: 3, cart_adds: 1 }, { productId: 'B', views: 4, cart_adds: 0 }, { productId: 'A', views: 2, cart_adds: 1 },
  ], 1);
  assert.deepEqual(top, [{ productId: 'A', views: 5, cart_adds: 2 }]);
});
