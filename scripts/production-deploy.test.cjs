const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const test = require('node:test');
const {
  SECRETS, DEPLOYMENT, FUNCTIONS_ENV, productionProject, functionsEnvText, verifyProductionFunctions,
} = require('./production-preflight.cjs');
const {productionBackendUrl} = require('./staging-web.cjs');
const {target, rollbackTarget} = require('./staging-web-rollout.cjs');
const {webTarget} = require('./web-targets.cjs');

const origin = {
  ZARQA_PRODUCTION_ORIGIN_CONTACT_NAME: 'Gudang Contoh',
  ZARQA_PRODUCTION_ORIGIN_CONTACT_PHONE: '0812-0000-0000',
  ZARQA_PRODUCTION_ORIGIN_ADDRESS: 'Jl. Contoh No. 5',
  ZARQA_PRODUCTION_ORIGIN_DISTRICT_ID: 'IDNP6IDNC148IDND836',
};

test('only the production project is accepted', () => {
  assert.equal(productionProject({FIREBASE_PRODUCTION_PROJECT: 'zarqa-webshop'}), 'zarqa-webshop');
  for (const value of ['zarqa-erp-system', '', undefined]) {
    assert.throws(() => productionProject({FIREBASE_PRODUCTION_PROJECT: value}));
  }
});

test('the runtime env is live and always has a warehouse', () => {
  const text = functionsEnvText(origin);
  assert.match(text, /^ZARQA_APP_ENVIRONMENT=production$/m);
  assert.match(text, /^MIDTRANS_IS_PRODUCTION=true$/m);
  assert.match(text, /^BITESHIP_ORIGIN_CONTACT_PHONE="081200000000"$/m);
  assert.throws(() => functionsEnvText({}), /wajib/);
  assert.throws(() => functionsEnvText({...origin, ZARQA_PRODUCTION_ORIGIN_ADDRESS: ''}));
});

const deployed = (id, extra = {}) => ({
  name: `projects/zarqa-webshop/locations/us-central1/functions/${id}`,
  labels: {'deployment-tool': 'cli-firebase'},
  serviceConfig: {
    serviceAccountEmail: DEPLOYMENT.serviceAccount,
    environmentVariables: {
      ...FUNCTIONS_ENV, BITESHIP_ORIGIN_CONTACT_NAME: 'a', BITESHIP_ORIGIN_CONTACT_PHONE: 'b',
      BITESHIP_ORIGIN_ADDRESS: 'c', BITESHIP_ORIGIN_DISTRICT_ID: 'IDNP6IDNC148IDND836',
    },
    secretEnvironmentVariables: SECRETS.map(secret => ({key: secret, secret})),
  },
  ...extra,
});
const trigger = database => ({eventTrigger: {
  eventType: 'google.cloud.firestore.document.v1.updated', eventFilters: [{attribute: 'database', value: database}],
}});
const healthy = () => [
  deployed('healthcheck'), deployed('on_order_paid_aggregate', trigger('(default)')), deployed('on_review_created', trigger('(default)')),
];

test('checks every deployed production function', () => {
  assert.deepEqual(verifyProductionFunctions(healthy()), ['healthcheck', 'on_order_paid_aggregate', 'on_review_created']);
  for (const mutate of [
    list => { list[0].serviceConfig.environmentVariables.MIDTRANS_IS_PRODUCTION = 'false'; },
    list => { delete list[0].serviceConfig.environmentVariables.ZARQA_APP_ENVIRONMENT; },
    list => { delete list[0].serviceConfig.environmentVariables.BITESHIP_ORIGIN_ADDRESS; },
    list => { for (const key of Object.keys(origin)) delete list[0].serviceConfig.environmentVariables[key.replace('ZARQA_PRODUCTION', 'BITESHIP')]; },
    list => { list[0].serviceConfig.environmentVariables.MIDTRANS_SERVER_KEY = 'plain'; },
    list => { list[0].serviceConfig.serviceAccountEmail = 'other@example.com'; },
    list => { list[0].serviceConfig.secretEnvironmentVariables.pop(); },
    list => { list[1].eventTrigger.eventFilters[0].value = 'zarqa-staging'; },
    list => { list.push(deployed('stray', {labels: {'firebase-functions-codebase': 'other'}})); },
    list => { list[0].name = list[0].name.replace('zarqa-webshop', 'zarqa-erp-system'); },
    list => list.splice(0, 1),
  ]) {
    const list = healthy();
    mutate(list);
    assert.throws(() => verifyProductionFunctions(list), mutate.toString());
  }
});

const env = {
  ZARQA_DEPLOY_TARGET: 'production', FIREBASE_PRODUCTION_PROJECT: 'zarqa-webshop', FIREBASE_PRODUCTION_WEB_BACKEND: 'zarqa-web',
  GITHUB_REPOSITORY: 'agusrishna/ZARQA', GITHUB_REF: 'refs/heads/main', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1',
};
const sha = 'a'.repeat(40);

test('a production rollout and rollback stay inside the production backend', () => {
  const parent = 'projects/zarqa-webshop/locations/asia-southeast1/backends/zarqa-web/';
  const value = target(sha, env);
  assert.ok(value.build.startsWith(parent) && value.rollout.startsWith(parent));
  assert.equal(value.archive, `gs://zarqa-webshop-web-source/ci/${sha}.tar.gz`);
  assert.ok(rollbackTarget(sha, env).rollout.startsWith(parent));
  for (const change of [
    {FIREBASE_PRODUCTION_PROJECT: 'zarqa-erp-system'}, {FIREBASE_PRODUCTION_WEB_BACKEND: 'zarqa-staging'},
    {ZARQA_DEPLOY_TARGET: 'staging'}, {ZARQA_DEPLOY_TARGET: 'prod'}, {ZARQA_DEPLOY_TARGET: 'toString'}, {GITHUB_REF: 'refs/heads/feature'},
  ]) assert.throws(() => target(sha, {...env, ...change}));
});

test('accepts only a production backend that cannot release on its own', () => {
  const web = webTarget(env);
  const backend = {
    name: 'projects/zarqa-webshop/locations/asia-southeast1/backends/zarqa-web', environment: 'production', appId: 'app',
    uri: 'https://zarqa-web--zarqa-webshop.asia-southeast1.hosted.app',
  };
  const url = (...result) => productionBackendUrl({status: 'success', result}, web);
  assert.equal(url(backend), backend.uri);
  for (const targets of [
    [], [backend, backend], [{...backend, environment: 'staging'}], [{...backend, appId: ''}],
    [{...backend, codebase: {repository: 'linked'}}], [{...backend, codebase: {rootDirectory: 'other'}}],
    [{...backend, uri: 'https://other.example'}], [{...backend, deleteTime: '2026-01-01'}],
    [{...backend, overrideEnv: [{variable: 'ZARQA_APP_ENVIRONMENT', value: 'staging'}]}],
  ]) assert.throws(() => url(...targets));
});

test('production Functions leave local files behind', () => {
  const [config] = JSON.parse(readFileSync(resolve(__dirname, '..', 'firebase.json'), 'utf8')).functions;
  assert.ok(['venv', 'tests', '.env.local'].every(name => config.ignore.includes(name)));
  assert.equal(config.codebase, 'default');
  assert.equal(config.prefix, undefined);
});
