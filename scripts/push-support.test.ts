import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { deviceId, pushSupport } from '../lib/push/support';

const chrome = { worker: true, push: true, permission: 'default', ios: false, installed: false };

test('the switch shows only where the browser can deliver notices', () => {
  assert.equal(pushSupport(chrome), 'ready');
  assert.equal(pushSupport({ ...chrome, permission: 'denied' }), 'denied');
  assert.equal(pushSupport({ ...chrome, push: false }), 'unsupported');
  assert.equal(pushSupport({ worker: true, push: false, ios: true, installed: false }), 'install');
  assert.equal(pushSupport({ ...chrome, ios: true, installed: true }), 'ready');
});

test('a device id is the token hash the rules check', async () => {
  assert.equal(await deviceId('abc', 'staff'), `${createHash('sha256').update('abc').digest('hex')}-staff`);
});

function worker(tabs: unknown[] = []) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const shown: Array<{ title: string; options: { body: string; data: { link?: string } } }> = [];
  const opened: string[] = [];
  const self = {
    addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    location: { origin: 'https://toko.test' }, skipWaiting() {},
    registration: { showNotification: async (title: string, options: never) => { shown.push({ title, options }); } },
    clients: { claim() {}, matchAll: async () => tabs, openWindow: async (url: string) => { opened.push(url); } },
  };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL });
  const fire = async (name: string, event: object) => { let work: unknown; handlers[name]({ ...event, waitUntil: (p: unknown) => { work = p; } }); await work; };
  return { fire, shown, opened };
}

test('a push is always shown, even when it cannot be read', async () => {
  const { fire, shown } = worker();
  await fire('push', { data: { json: () => ({ data: { id: 'a', title: 'Pesanan baru', body: 'A1', link: '/seller/orders/A1' } }) } });
  await fire('push', { data: null });
  assert.equal(shown[0].title, 'Pesanan baru');
  assert.equal(shown[0].options.data.link, '/seller/orders/A1');
  assert.equal(shown[1].title, 'ZARQA');
});

test('tapping a notice opens this site only, in the open tab when there is one', async () => {
  const visited: string[] = [];
  const tab = { focus: async () => {}, navigate: async (url: string) => { visited.push(url); return tab; } };
  const click = (link: string) => ({ notification: { close() {}, data: { link } } });
  const withTab = worker([tab]);
  await withTab.fire('notificationclick', click('/orders/A1'));
  assert.deepEqual([visited, withTab.opened], [['https://toko.test/orders/A1'], []]);
  const none = worker();
  await none.fire('notificationclick', click('//jahat.test/x'));
  assert.deepEqual(none.opened, ['https://toko.test']);
});

test('offline: pages fall back to the offline screen, and data is never served from a cache', async () => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const self = { addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; }, location: { origin: 'https://toko.test', hostname: 'toko.test' } };
  const offline = { offline: true };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self, URL, Response,
    caches: { match: async () => offline, open: async () => ({ match: async () => undefined, put: async () => {}, keys: async () => [] }) },
    fetch: async () => { throw new Error('offline'); },
  });
  const ask = (url: string, mode = 'cors', method = 'GET') => {
    let answer: Promise<unknown> | undefined;
    handlers.fetch({ request: { url, mode, method }, respondWith: (value: Promise<unknown>) => { answer = value; } });
    return answer;
  };
  assert.equal(await ask('https://toko.test/cart', 'navigate'), offline);
  assert.equal(ask('https://toko.test/api/catalog'), undefined);
  assert.equal(ask('https://toko.test/api/x', 'cors', 'POST'), undefined);
  assert.equal(ask('https://firestore.googleapis.com/v1/x'), undefined);
});
