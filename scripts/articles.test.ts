import assert from 'node:assert/strict';
import test from 'node:test';
import { isLive, parseBody, readingMinutes, slugify, validateArticleDraft, type ArticleDraft } from '../lib/content/articles';

const ok: ArticleDraft = { slug: 'cara-merawat-gamis', title: 'Cara merawat gamis', excerpt: '', body: 'Isi', coverImage: '', productIds: [], status: 'draft', publishAt: 1 };

test('slugify', () => {
  assert.equal(slugify('  Cara Merawat Gamis Ceruti!  '), 'cara-merawat-gamis-ceruti');
  assert.equal(slugify('Café & Kerudung'), 'cafe-kerudung');
});

test('validation', () => {
  assert.equal(validateArticleDraft(ok), null);
  assert.match(validateArticleDraft({ ...ok, slug: 'Bad Slug' })!, /Alamat/);
  assert.match(validateArticleDraft({ ...ok, body: ' ' })!, /Isi artikel/);
  assert.match(validateArticleDraft({ ...ok, coverImage: 'http://x' })!, /Storage/);
  assert.match(validateArticleDraft({ ...ok, coverImage: 'https://evil.example/a.jpg' })!, /Storage/);
  assert.equal(validateArticleDraft({ ...ok, coverImage: 'https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg' }), null);
  assert.match(validateArticleDraft({ ...ok, productIds: ['1', '2', '3', '4', '5', '6', '7'] })!, /6 produk/);
});

test('body blocks', () => {
  assert.deepEqual(parseBody('## Cuci\nGunakan air dingin\nagar awet.\n\n- Jangan diperas\n- Jemur terbalik\n\n<script>x</script>'), [
    { kind: 'heading', text: 'Cuci' },
    { kind: 'paragraph', text: 'Gunakan air dingin agar awet.' },
    { kind: 'list', items: ['Jangan diperas', 'Jemur terbalik'] },
    { kind: 'paragraph', text: '<script>x</script>' },
  ]);
  assert.deepEqual(parseBody('Satu\ndua'), [{ kind: 'paragraph', text: 'Satu dua' }]);
});

test('reading time and live state', () => {
  assert.equal(readingMinutes('kata '.repeat(450)), 2);
  assert.equal(isLive({ status: 'published', publishAt: 10 }, 20), true);
  assert.equal(isLive({ status: 'published', publishAt: 30 }, 20), false);
  assert.equal(isLive({ status: 'draft', publishAt: 10 }, 20), false);
});
