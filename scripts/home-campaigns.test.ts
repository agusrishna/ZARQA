import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeCampaign, campaignStatus, formatWib, fromWibInput, parseCampaign, sortForManagement, toWibInput,
  validateCampaign, type HomeCampaign,
} from '../lib/storefront/campaigns';

const base = { title: 'Lebaran', body: 'Koleksi baru', cta: 'Lihat', href: '/kategori/gamis' };
const c = (id: string, startsAt: number, endsAt: number): HomeCampaign => ({ id, ...base, startsAt, endsAt });

test('reads campaigns from Firestore timestamps and rejects bad ones', () => {
  assert.deepEqual(parseCampaign('a', { ...base, startsAt: { seconds: 100 }, endsAt: { seconds: 200 } }), c('a', 100, 200));
  assert.equal(parseCampaign('a', { ...base, href: 'https://evil.example', startsAt: 100, endsAt: 200 }), null);
  assert.equal(parseCampaign('a', { ...base, href: '//evil.example', startsAt: 100, endsAt: 200 }), null);
  assert.equal(parseCampaign('a', { ...base, startsAt: 200, endsAt: 100 }), null);
  assert.equal(parseCampaign('a', { ...base, title: 'x'.repeat(81), startsAt: 100, endsAt: 200 }), null);
  assert.equal(parseCampaign('a', null), null);
});

test('accepts only same-site category and search links', () => {
  for (const href of ['/kategori', '/kategori/kemeja-pria', '/search', '/search?q=kemeja+linen'])
    assert.notEqual(parseCampaign('a', { ...base, href, startsAt: 1, endsAt: 2 }), null, href);
  for (const href of ['/kategori/../admin', '/seller', '/search?q=<x>', '/kategori/', 'javascript:alert(1)'])
    assert.equal(parseCampaign('a', { ...base, href, startsAt: 1, endsAt: 2 }), null, href);
});

test('status flips exactly at start and end', () => {
  const x = c('x', 100, 200);
  assert.equal(campaignStatus(x, 99), 'scheduled');
  assert.equal(campaignStatus(x, 100), 'live');
  assert.equal(campaignStatus(x, 199), 'live');
  assert.equal(campaignStatus(x, 200), 'ended');
});

test('a campaign keeps its own page, picture and products, and drops unsafe ones', () => {
  const page = { ...base, href: '/promo/a', startsAt: 1, endsAt: 2, story: ' Halo ', productIds: ['p1', 3, 'x/y'] };
  const parsed = parseCampaign('a', { ...page, image: 'https://firebasestorage.googleapis.com/x.jpg' });
  assert.deepEqual([parsed?.href, parsed?.image, parsed?.story, parsed?.productIds], ['/promo/a', 'https://firebasestorage.googleapis.com/x.jpg', 'Halo', ['p1']]);
  assert.equal(parseCampaign('b', page), null);
  assert.equal(parseCampaign('a', { ...page, image: 'https://evil.example/x.jpg' })?.image, undefined);
  const input = { ...base, href: '/promo/a', startsAt: 1000, endsAt: 2000 };
  assert.match(validateCampaign(input, 0, 'a')!, /tulisan atau produk/);
  assert.equal(validateCampaign({ ...input, story: 'Isi' }, 0, 'a'), null);
  assert.match(validateCampaign({ ...input, story: 'Isi' }, 0, 'b')!, /Tujuan tombol/);
});

test('the most recently started live campaign wins', () => {
  const list = [c('long', 100, 1000), c('flash', 300, 400), c('later', 500, 600)];
  assert.equal(activeCampaign(list, 50), null);
  assert.equal(activeCampaign(list, 150)?.id, 'long');
  assert.equal(activeCampaign(list, 350)?.id, 'flash');
  assert.equal(activeCampaign(list, 450)?.id, 'long');
  assert.equal(activeCampaign(list, 1000), null);
});

test('management list shows live, then upcoming, then ended', () => {
  const list = [c('old', 10, 20), c('next', 300, 400), c('now', 100, 250), c('older', 1, 5), c('soon', 200, 260)];
  assert.deepEqual(sortForManagement(list, 150).map((x) => x.id), ['now', 'soon', 'next', 'old', 'older']);
});

test('validates the form', () => {
  const now = 1_000_000;
  const ok = { ...base, startsAt: now - 60, endsAt: now + 3600 };
  assert.equal(validateCampaign(ok, now), null);
  assert.match(validateCampaign({ ...ok, endsAt: ok.startsAt }, now)!, /setelah waktu mulai/);
  assert.match(validateCampaign({ ...ok, startsAt: now - 7200, endsAt: now - 60 }, now)!, /sudah lewat/);
  assert.match(validateCampaign({ ...ok, endsAt: ok.startsAt + 91 * 86400 }, now)!, /90 hari/);
  assert.match(validateCampaign({ ...ok, href: '/seller' }, now)!, /kategori atau pencarian/);
  assert.match(validateCampaign({ ...ok, startsAt: Number.NaN }, now)!, /waktu mulai/);
});

test('datetime inputs are WIB whatever the browser zone', () => {
  // 1 Jan 2027 00:00 WIB is 31 Dec 2026 17:00 UTC.
  assert.equal(fromWibInput('2027-01-01T00:00'), Date.UTC(2026, 11, 31, 17) / 1000);
  assert.equal(toWibInput(Date.UTC(2026, 11, 31, 17) / 1000), '2027-01-01T00:00');
  assert.ok(Number.isNaN(fromWibInput('2027-01-01')));
  assert.match(formatWib(Date.UTC(2026, 11, 31, 17) / 1000), /2027.*00[.:]00 WIB$/);
});
