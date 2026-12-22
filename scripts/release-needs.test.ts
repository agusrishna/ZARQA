import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { whatsappLink } from '../lib/legal/business';
import { noIndexHeaders, siteUrl } from '../lib/site';

function withEnv(values: Record<string, string>, run: () => void) {
  const before = { ...process.env };
  delete process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT;
  Object.assign(process.env, values);
  try { run(); } finally { process.env = before; }
}

test('only a site with a public address may be indexed', () => {
  withEnv({}, () => {
    assert.equal(siteUrl(), null);
    assert.equal(noIndexHeaders()[0].headers[0].value, 'noindex, nofollow');
  });
  withEnv({ NEXT_PUBLIC_SITE_URL: 'https://zarqa.example/toko' }, () => {
    assert.equal(siteUrl(), 'https://zarqa.example');
    assert.deepEqual(noIndexHeaders(), []);
  });
});

test('staging is never indexed, even with an address', () => {
  withEnv({ NEXT_PUBLIC_SITE_URL: 'https://zarqa.example', NEXT_PUBLIC_ZARQA_ENVIRONMENT: 'staging' }, () => {
    assert.equal(siteUrl(), null);
    assert.equal(noIndexHeaders().length, 1);
  });
});

test('a public address must use https', () => {
  withEnv({ NEXT_PUBLIC_SITE_URL: 'http://zarqa.example' }, () => assert.throws(() => siteUrl()));
});

test('the WhatsApp link holds digits only', () => {
  assert.equal(whatsappLink('+62 838-0000-0000'), 'https://wa.me/6283800000000');
});

test('firebase.json refuses every project but production', () => {
  const run = (project: string) => spawnSync(process.execPath, ['scripts/refuse-shared-deploy.cjs'], { env: { ...process.env, GCLOUD_PROJECT: project } }).status;
  assert.equal(run('zarqa-webshop'), 0);
  assert.equal(run('zarqa-erp-system'), 1);
  assert.equal(run(''), 1);
  const config = JSON.parse(readFileSync('firebase.json', 'utf8'));
  for (const part of [config.firestore, config.storage, ...config.functions]) {
    assert.deepEqual(part.predeploy, ['node scripts/refuse-shared-deploy.cjs']);
  }
});
