const assert = require('node:assert/strict');
const test = require('node:test');
const {stagingBackendUrl, pendingIndexes} = require('./staging-web.cjs');

const project = 'zarqa-test-staging';
const backendId = 'storefront';
const host = 'https://storefront--zarqa-test-staging.us-central1.hosted.app';
const backend = {
  name: 'projects/zarqa-test-staging/locations/us-central1/backends/storefront',
  environment: 'staging',
  codebase: {repository: 'projects/zarqa-test-staging/locations/us-central1/connections/apphosting-github-conn-c445pxo/gitRepositoryLinks/agusrishna-ZARQA', rootDirectory: '/'},
  appId: 'web-app',
  uri: host,
};
const payload = (...result) => ({status: 'success', result});

test('accepts the unique, connected staging storefront URL', () => {
  assert.equal(stagingBackendUrl(payload(backend), project, backendId), host);
});

test('rejects ambiguous, inactive, cross-project and incomplete web targets', () => {
  for (const targets of [
    [],
    [backend, backend],
    [{...backend, deleteTime: '2026-01-01'}],
    [{...backend, environment: 'production'}],
    [{...backend, uri: 'https://storefront--zarqa-test-prod.us-central1.hosted.app'}],
    [{...backend, name: backend.name.replace('zarqa-test-staging', 'other-project')}],
    [{...backend, codebase: {...backend.codebase, repository: backend.codebase.repository + '-List-Order'}}],
    [{...backend, appId: undefined}],
    [{...backend, codebase: {...backend.codebase, rootDirectory: 'other-app'}}],
    [{...backend, overrideEnv: [{variable: 'ZARQA_APP_ENVIRONMENT', value: 'production'}]}],
  ]) {
    assert.throws(() => stagingBackendUrl(payload(...targets), project, backendId));
  }
});

test('waits for the exact composite index fields, scope, and order', () => {
  const fields = [
    {fieldPath: 'isActive', order: 'ASCENDING'},
    {fieldPath: 'category', order: 'ASCENDING'},
    {fieldPath: 'createdAt', order: 'DESCENDING'},
  ];
  const configured = [{collectionGroup: 'products', queryScope: 'COLLECTION', fields}];
  const deployed = {
    name: 'projects/123/databases/(default)/collectionGroups/products/indexes/123',
    queryScope: 'COLLECTION',
    fields: [...fields, {fieldPath: '__name__', order: 'DESCENDING'}],
    state: 'READY',
  };
  assert.deepEqual(pendingIndexes(configured, [deployed]), []);
  for (const candidates of [
    [],
    [{...deployed, state: 'CREATING'}],
    [{...deployed, name: deployed.name.replace('/products/', '/orders/')}],
    [{...deployed, queryScope: 'COLLECTION_GROUP'}],
    [{...deployed, fields: [...fields, {fieldPath: '__name__', order: 'ASCENDING'}]}],
  ]) {
    assert.deepEqual(pendingIndexes(configured, candidates), configured);
  }
});
