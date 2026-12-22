import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isProductionBuild, productionEnvironment } from '../lib/productionEnvironment';

const stagingSettings = readFileSync('apphosting.staging.yaml', 'utf8');
const stagingValue = (name: string) => new RegExp(`${name}\\s+value: (\\S+)`).exec(stagingSettings)![1];
const web = { projectId: 'zarqa-webshop', apiKey: 'example', appId: 'app', authDomain: 'zarqa-webshop.firebaseapp.com', storageBucket: 'zarqa-webshop.firebasestorage.app' };
const env = {
  ZARQA_APP_ENVIRONMENT: 'production',
  FIREBASE_WEBAPP_CONFIG: JSON.stringify(web),
  FIREBASE_CONFIG: JSON.stringify({ projectId: 'zarqa-webshop' }),
  NEXT_PUBLIC_SITE_URL: 'https://toko.example/',
  NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: 'example-site-key',
  NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: 'Mid-client-example',
};
const build = (change: Record<string, string> = {}, legalDraft = false) =>
  productionEnvironment({ env: { ...env, ...change }, stagingSettings, legalDraft });

test('a complete production build charges real money and names the shop', () => {
  const result = build();
  assert.equal(result.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION, 'true');
  assert.equal(result.NEXT_PUBLIC_FIREBASE_PROJECT_ID, 'zarqa-webshop');
  assert.equal(result.NEXT_PUBLIC_SITE_URL, 'https://toko.example');
  assert.ok(!('NEXT_PUBLIC_FIREBASE_DATABASE_ID' in result));
});

test('anything missing or meant for testing stops the build', () => {
  const changes: Record<string, string>[] = [
    { FIREBASE_WEBAPP_CONFIG: JSON.stringify({ ...web, projectId: 'zarqa-erp-system' }) },
    { FIREBASE_WEBAPP_CONFIG: JSON.stringify({ ...web, storageBucket: '' }) },
    { FIREBASE_CONFIG: '' },
    { NEXT_PUBLIC_USE_EMULATOR: 'true' },
    { NEXT_PUBLIC_FIREBASE_DATABASE_ID: 'zarqa-staging' },
    { NEXT_PUBLIC_FUNCTIONS_PREFIX: 'zarqa-staging' },
    { NEXT_PUBLIC_SITE_URL: '' },
    { NEXT_PUBLIC_SITE_URL: 'http://toko.example' },
    { NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: '' },
    { NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: stagingValue('NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY') },
    { NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: '' },
    { NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: 'SB-Mid-client-example' },
    { NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: stagingValue('NEXT_PUBLIC_MIDTRANS_CLIENT_KEY') },
  ];
  for (const change of changes) assert.throws(() => build(change), JSON.stringify(change));
  assert.throws(() => build({}, true), /privacy policy/);
});

test('the production project never builds without production settings', () => {
  assert.equal(isProductionBuild(env), true);
  assert.equal(isProductionBuild({}), false);
  assert.equal(isProductionBuild({ ...env, ZARQA_APP_ENVIRONMENT: '', K_SERVICE: 'zarqa-web' }), false);
  assert.throws(() => isProductionBuild({ ...env, ZARQA_APP_ENVIRONMENT: '' }));
  assert.throws(() => isProductionBuild({ ...env, ZARQA_APP_ENVIRONMENT: 'staging' }));
});
