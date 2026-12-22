import assert from 'node:assert/strict';
import test from 'node:test';
import { answerRate, durationLabel } from '../lib/chat/answerRate';
import { DEFAULT_CHAT, checkChatSettings, hoursLabel, isShopOpen, parseChatSettings } from '../lib/chat/settings';

const shop = { ...DEFAULT_CHAT, days: [1, 2, 3, 4, 5], open: 480, close: 1020 };
const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour - 7); // Jakarta hour; 21 December 2026 is a Monday

test('opening hours follow Jakarta time', () => {
  assert.equal(isShopOpen(shop, at(21, 16)), true);
  assert.equal(isShopOpen(shop, at(21, 17)), false);
  assert.equal(isShopOpen(shop, at(20, 12)), false);
  assert.equal(hoursLabel(shop, at(21, 9)), 'Buka sampai 17.00');
  assert.equal(hoursLabel(shop, at(21, 7)), 'Tutup, buka hari ini 08.00');
  assert.equal(hoursLabel(shop, at(21, 18)), 'Tutup, buka besok 08.00');
  assert.equal(hoursLabel(shop, at(25, 18)), 'Tutup, buka Senin 08.00');
  assert.equal(hoursLabel(null, 0), 'Membalas pada jam kerja');
});

test('settings are read strictly and checked before saving', () => {
  assert.equal(parseChatSettings(undefined), null);
  assert.deepEqual(parseChatSettings({ days: [1, 9, 'x'], open: -1, faq: [{ q: 'a', a: 'b' }, null] }), { ...DEFAULT_CHAT, days: [1], faq: [{ q: 'a', a: 'b' }] });
  assert.equal(checkChatSettings(shop), null);
  assert.match(checkChatSettings({ ...shop, close: 480 })!, /setelah jam buka/);
  assert.match(checkChatSettings({ ...shop, days: [] })!, /satu hari/);
  assert.match(checkChatSettings({ ...shop, welcomeOn: true, welcomeText: ' ' })!, /Isi balasan/);
  assert.match(checkChatSettings({ ...shop, faqOn: true })!, /satu pertanyaan/);
  assert.match(checkChatSettings({ ...shop, faq: [{ q: 'Bisa COD?', a: 'Bisa' }, { q: 'Bisa COD? ', a: 'Ya' }] })!, /sama/);
});

test('the answer rate counts questions left waiting', () => {
  assert.deepEqual(answerRate([], 0), { percent: null, averageSeconds: null });
  assert.deepEqual(answerRate([{ asked: 3, answered: 2, seconds: 600 }, { asked: 1, answered: 1, seconds: 300 }], 1), { percent: 60, averageSeconds: 300 });
  assert.equal(durationLabel(20), '1 menit');
  assert.equal(durationLabel(5400), '1 jam 30 menit');
});
