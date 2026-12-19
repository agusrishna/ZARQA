const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {stagingProject} = require('./staging-preflight.cjs');

const root = resolve(__dirname, '..');
const readJson = name => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const config = readJson('.firebaserc');
const deployConfig = readJson('firebase.staging.json');
const indexConfig = readJson('firebase.staging-indexes.json');
const productionConfig = readJson('firebase.json');
const env = {FIREBASE_STAGING_PROJECT: 'zarqa-erp-system'};
const options = {ci: true, deployConfig, indexConfig, productionConfig};

test('accepts explicit staging resources inside the production Firebase project', () => {
  assert.equal(stagingProject(config, env, options), 'zarqa-erp-system');
});

test('rejects default Firestore and unscoped Storage deployment', () => {
  assert.throws(() => stagingProject(config, env, {
    ...options, deployConfig: {...deployConfig, firestore: {...deployConfig.firestore, database: '(default)'}},
  }));
  assert.throws(() => stagingProject(config, env, {
    ...options, deployConfig: {...deployConfig, storage: {rules: 'storage.rules'}},
  }));
});

test('rejects Functions or other project-wide deployables in staging config', () => {
  assert.throws(() => stagingProject(config, env, {
    ...options, deployConfig: {...deployConfig, functions: {source: 'functions'}},
  }));
});

test('rejects a staging Storage target mapped to another bucket', () => {
  const changed = structuredClone(config);
  changed.targets['zarqa-erp-system'].storage.staging = ['zarqa-erp-system.firebasestorage.app'];
  assert.throws(() => stagingProject(changed, env, options));
});

test('rejects rules, storage, and another database in the indexes deployment config', () => {
  assert.throws(() => stagingProject(config, env, {
    ...options, indexConfig: {...indexConfig, storage: {rules: 'storage.rules'}},
  }));
  assert.throws(() => stagingProject(config, env, {
    ...options, indexConfig: {firestore: {...indexConfig.firestore, rules: 'firestore.rules'}},
  }));
  assert.throws(() => stagingProject(config, env, {
    ...options, indexConfig: {firestore: {...indexConfig.firestore, database: '(default)'}},
  }));
});
