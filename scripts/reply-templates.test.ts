import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEARNED_WORDS_MAX, applyTemplate, insertIntoDraft, keywords, parseTemplate, sortTemplates, suggestTemplates,
  validateTemplate, wordsToLearn, type ReplyContext, type ReplyTemplate,
} from '../lib/chat/replyTemplates';

const t = (id: string, title: string, text: string, learned: Partial<ReplyTemplate> = {}): ReplyTemplate =>
  ({ id, title, text, uses: 0, words: {}, statuses: {}, ...learned });
const ctx = (buyerText: string, status: ReplyContext['status'] = 'paid'): ReplyContext =>
  ({ orderId: 'ZQ-12', status, buyerText, waybill: 'JNE123', courier: 'jne' });

test('reads templates and their learned habits, skipping bad data', () => {
  assert.deepEqual(parseTemplate('a', { title: ' Resi ', text: ' Sudah dikirim. ', uses: 3, words: { resi: 2, 'bad key': 1, neg: -1 }, statuses: { shipped: 3 } }),
    t('a', 'Resi', 'Sudah dikirim.', { uses: 3, words: { resi: 2 }, statuses: { shipped: 3 } }));
  assert.deepEqual(parseTemplate('a', { title: 'x', text: 'y' }), t('a', 'x', 'y'));
  assert.equal(parseTemplate('a', { title: '', text: 'x' }), null);
  assert.equal(parseTemplate('a', { title: 'x'.repeat(41), text: 'x' }), null);
  assert.equal(parseTemplate('a', { title: 'x', text: 'x'.repeat(1001) }), null);
  assert.equal(parseTemplate('a', null), null);
});

test('keeps meaningful buyer words only', () => {
  assert.deepEqual(keywords('Halo kak, resi pesanan saya udah ada belum ya? Kapan dikirim??'), ['resi', 'pesanan', 'kapan', 'dikirim']);
  assert.deepEqual(keywords('ok kak makasih 123'), []);
  assert.equal(keywords('a1 b2 ccc ddd eee fff ggg hhh iii jjj kkk').length, 8);
});

test('a new template is found by its own words before it has history', () => {
  const list = [t('size', 'Panduan ukuran', 'Lihat panduan ukuran di halaman produk.'), t('ship', 'Info pengiriman', 'Pesanan {pesanan} sudah dikirim, resi {resi}.')];
  assert.equal(suggestTemplates(list, ctx('kak resi mana?'))[0].template.id, 'ship');
  assert.equal(suggestTemplates(list, ctx('ukuran L muat lingkar dada berapa'))[0].template.id, 'size');
});

test('learns which template staff send for which question and status', () => {
  const list = [
    t('thanks', 'Terima kasih', 'Terima kasih sudah berbelanja.', { uses: 20, words: { mantap: 5 }, statuses: { completed: 20 } }),
    t('late', 'Maaf terlambat', 'Mohon maaf, kami cek ke kurir.', { uses: 4, words: { lama: 4, sampai: 3, paket: 4 }, statuses: { shipped: 4 } }),
  ];
  const top = suggestTemplates(list, ctx('paket saya lama banget belum sampai', 'shipped'))[0];
  assert.equal(top.template.id, 'late');
  assert.match(top.reason, /^Sering dipakai untuk/);
  // With nothing to go on, the habit for the order status and overall use decide.
  assert.equal(suggestTemplates(list, ctx('', 'completed'))[0].template.id, 'thanks');
  assert.equal(suggestTemplates(list, ctx('', 'shipped'))[0].template.id, 'late');
});

test('shows at most three suggestions and handles no templates', () => {
  const list = Array.from({ length: 5 }, (_, i) => t(String(i), `T${i}`, 'isi'));
  assert.equal(suggestTemplates(list, ctx('apa')).length, 3);
  assert.deepEqual(suggestTemplates([], ctx('apa')), []);
});

test('fills placeholders from the order', () => {
  assert.equal(applyTemplate('Pesanan {pesanan} ({status}) via {kurir}, resi {resi}. {pesanan}', ctx('')),
    'Pesanan ZQ-12 (Dibayar) via JNE, resi JNE123. ZQ-12');
  assert.equal(applyTemplate('Resi {resi} lewat {kurir}', { orderId: 'x', status: 'paid', buyerText: '' }), 'Resi belum tersedia lewat kurir');
});

test('inserts into the draft without overflowing a message', () => {
  assert.equal(insertIntoDraft('', 'Halo', 1000), 'Halo');
  assert.equal(insertIntoDraft('Kak,  \n', 'Halo', 1000), 'Kak,\n\nHalo');
  assert.equal(insertIntoDraft('x'.repeat(998), 'Halo', 1000), null);
});

test('learning stops adding new words at the cap but keeps counting known ones', () => {
  assert.deepEqual(wordsToLearn(t('a', 'x', 'y'), 'resi kapan dikirim'), ['resi', 'kapan', 'dikirim']);
  const full = t('a', 'x', 'y', { words: Object.fromEntries(Array.from({ length: LEARNED_WORDS_MAX }, (_, i) => [`kata${i}`, 1])) });
  assert.deepEqual(wordsToLearn(full, 'kata5 resi kata7'), ['kata5', 'kata7']);
});

test('validates the form and sorts by use', () => {
  assert.equal(validateTemplate({ title: 'Resi', text: 'Sudah dikirim.' }), null);
  assert.match(validateTemplate({ title: '  ', text: 'x' })!, /Nama template/);
  assert.match(validateTemplate({ title: 'x', text: '' })!, /Isi template/);
  assert.deepEqual(sortTemplates([t('a', 'B', 'x'), t('b', 'A', 'x'), t('c', 'C', 'x', { uses: 2 })]).map((x) => x.id), ['c', 'b', 'a']);
});
