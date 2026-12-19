const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {
  stagingProject, checkFunctionsDotenv, stagingFunctionsEnvText, stagingOrigin, verifyDeployedFunctions,
  STAGING_RUNTIME_SERVICE_ACCOUNT, STAGING_PROVIDER_SECRETS,
} = require('./staging-preflight.cjs');

const root = resolve(__dirname, '..');
const readJson = name => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const config = readJson('.firebaserc');
const deployConfig = readJson('firebase.staging.json');
const indexConfig = readJson('firebase.staging-indexes.json');
const rulesConfig = readJson('firebase.staging-rules.json');
const functionsConfig = readJson('firebase.staging-functions.json');
const productionConfig = readJson('firebase.json');
const env = {FIREBASE_STAGING_PROJECT: 'zarqa-erp-system'};
const options = {ci: true, deployConfig, indexConfig, rulesConfig, functionsConfig, productionConfig};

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

test('rejects another database, bucket target, indexes, and project-wide resources in the rules config', () => {
  for (const changed of [
    {...rulesConfig, firestore: {...rulesConfig.firestore, database: '(default)'}},
    {...rulesConfig, storage: [{...rulesConfig.storage[0], target: 'production'}]},
    {...rulesConfig, firestore: {...rulesConfig.firestore, indexes: 'firestore.indexes.json'}},
    {...rulesConfig, functions: {source: 'functions'}},
  ]) {
    assert.throws(() => stagingProject(config, env, {...options, rulesConfig: changed}));
  }
});

test('rejects unisolated staging Functions codebase, prefix, or ignore list', () => {
  const base = functionsConfig.functions[0];
  for (const changed of [
    {...functionsConfig, firestore: {rules: 'firestore.rules'}},
    {functions: [{...base, codebase: 'default'}]},
    {functions: [{...base, prefix: undefined}]},
    {functions: [{...base, prefix: 'zarqa'}]},
    {functions: [{...base, ignore: ['venv', 'tests']}]},
    {functions: [base, {...base, codebase: 'other'}]},
  ]) {
    assert.throws(() => stagingProject(config, env, {...options, functionsConfig: changed}));
  }
});

test('rejects changing both Firebase aliases away from the approved project', () => {
  const changed = structuredClone(config);
  changed.projects.default = 'other-firebase-project';
  changed.projects.staging = 'other-firebase-project';
  changed.targets['other-firebase-project'] = changed.targets['zarqa-erp-system'];
  assert.throws(() => stagingProject(changed, {...env, FIREBASE_STAGING_PROJECT: 'other-firebase-project'}, options));
});

test('rejects Functions dotenv files that production deploys would also load', () => {
  assert.doesNotThrow(() => checkFunctionsDotenv(['.env.local', '.env.local.example', 'main.py'], 'zarqa-erp-system'));
  for (const name of ['.env', '.env.zarqa-erp-system', '.env.default', '.env.staging']) {
    assert.throws(() => checkFunctionsDotenv([name], 'zarqa-erp-system'));
  }
});

test('writes only the approved staging runtime variables', () => {
  assert.equal(stagingFunctionsEnvText(), [
    'ZARQA_APP_ENVIRONMENT=staging',
    'ZARQA_FIRESTORE_DATABASE=zarqa-staging',
    'MIDTRANS_IS_PRODUCTION=false',
    'BITESHIP_AUTO_RECONCILE=false',
    '',
  ].join('\n'));
});

const deployed = (id, extra = {}) => ({
  name: `projects/zarqa-erp-system/locations/us-central1/functions/zarqa-staging-${id}`,
  environment: 'GEN_2',
  labels: {'deployment-tool': 'cli-firebase', 'firebase-functions-codebase': 'zarqa-staging'},
  serviceConfig: {
    serviceAccountEmail: STAGING_RUNTIME_SERVICE_ACCOUNT,
    environmentVariables: {
      ZARQA_APP_ENVIRONMENT: 'staging', ZARQA_FIRESTORE_DATABASE: 'zarqa-staging',
      MIDTRANS_IS_PRODUCTION: 'false', BITESHIP_AUTO_RECONCILE: 'false', GCLOUD_PROJECT: 'zarqa-erp-system',
    },
    secretEnvironmentVariables: STAGING_PROVIDER_SECRETS.map(secret => ({
      key: secret, projectId: '1035955203879', secret, version: 'latest',
    })),
  },
  ...extra,
});
const firestoreTrigger = database => ({
  eventTrigger: {
    eventType: 'google.cloud.firestore.document.v1.updated',
    eventFilters: [{attribute: 'database', value: database}, {attribute: 'namespace', value: '(default)'}],
  },
});
const healthyDeploy = () => [
  deployed('healthcheck'),
  deployed('on_order_paid_aggregate', firestoreTrigger('zarqa-staging')),
  deployed('on_review_created', firestoreTrigger('zarqa-staging')),
  {name: 'projects/zarqa-erp-system/locations/us-central1/functions/other_app_fn', labels: {}},
];

test('accepts an isolated staging Functions deployment and ignores other apps', () => {
  assert.deepEqual(verifyDeployedFunctions(healthyDeploy()),
    ['healthcheck', 'on_order_paid_aggregate', 'on_review_created']);
});

test('rejects deployed staging Functions that could reach shared resources', () => {
  const mutations = [
    list => list.push(deployed('set_user_role')),
    list => { list[0].serviceConfig.serviceAccountEmail = '1035955203879-compute@developer.gserviceaccount.com'; },
    list => { list[0].serviceConfig.environmentVariables.ZARQA_FIRESTORE_DATABASE = '(default)'; },
    list => { delete list[0].serviceConfig.environmentVariables.ZARQA_APP_ENVIRONMENT; },
    list => { list[1].eventTrigger.eventFilters[0].value = '(default)'; },
    list => { list[0].labels['firebase-functions-codebase'] = 'default'; },
    list => list.splice(1, 1),
    list => { list[0].serviceConfig.secretEnvironmentVariables.pop(); },
    list => { list[0].serviceConfig.secretEnvironmentVariables[0].secret = 'BITESHIP_API_KEY'; },
    list => {
      list[0].serviceConfig.secretEnvironmentVariables.push({key: 'MIDTRANS_SERVER_KEY', secret: 'MIDTRANS_SERVER_KEY'});
    },
    list => { list[0].serviceConfig.environmentVariables.MIDTRANS_SERVER_KEY = 'SB-Mid-server-plain'; },
    list => { list[0].serviceConfig.environmentVariables.ZARQA_STAGING_BITESHIP_API_KEY = 'biteship_test.plain'; },
  ];
  for (const mutate of mutations) {
    const list = healthyDeploy();
    mutate(list);
    assert.throws(() => verifyDeployedFunctions(list));
  }
});

// Fictional warehouse used only to exercise validation.
const originInput = {
  ZARQA_STAGING_ORIGIN_CONTACT_NAME: 'Gudang Uji #1',
  ZARQA_STAGING_ORIGIN_CONTACT_PHONE: '0812-0000-0000',
  ZARQA_STAGING_ORIGIN_ADDRESS: 'Jl. Contoh No. 5, RT 01/RW 02',
  ZARQA_STAGING_ORIGIN_DISTRICT_ID: 'IDNP6IDNC148IDND836IDZ12410',
};

test('accepts a complete warehouse origin and writes it quoted', () => {
  const origin = stagingOrigin(originInput);
  assert.equal(origin.BITESHIP_ORIGIN_CONTACT_PHONE, '081200000000');
  const text = stagingFunctionsEnvText(origin);
  assert.match(text, /^BITESHIP_ORIGIN_CONTACT_NAME="Gudang Uji #1"$/m);
  assert.match(text, /^BITESHIP_ORIGIN_ADDRESS="Jl\. Contoh No\. 5, RT 01\/RW 02"$/m);
  assert.match(text, /^BITESHIP_ORIGIN_DISTRICT_ID="IDNP6IDNC148IDND836IDZ12410"$/m);
});

test('omits the warehouse origin when none is configured', () => {
  assert.deepEqual(stagingOrigin({}), {});
  assert.deepEqual(stagingOrigin({ZARQA_STAGING_ORIGIN_ADDRESS: '  '}), {});
});

test('rejects partial or malformed warehouse origin without echoing values', () => {
  for (const changed of [
    {ZARQA_STAGING_ORIGIN_ADDRESS: ''},
    {ZARQA_STAGING_ORIGIN_CONTACT_PHONE: '021-5550000'},
    {ZARQA_STAGING_ORIGIN_DISTRICT_ID: 'LOCAL-AREA'},
    {ZARQA_STAGING_ORIGIN_DISTRICT_ID: 'DEMO-AREA'},
    {ZARQA_STAGING_ORIGIN_ADDRESS: 'Jl. "Kutip" No. 1, Kota'},
    {ZARQA_STAGING_ORIGIN_ADDRESS: 'Jl. Satu\nBaris Dua, Kota'},
    {ZARQA_STAGING_ORIGIN_CONTACT_NAME: 'A'},
  ]) {
    const input = {...originInput, ...changed};
    assert.throws(() => stagingOrigin(input), error => {
      for (const value of Object.values(input)) {
        if (value.length > 3) assert.ok(!error.message.includes(value), 'error must not echo the value');
      }
      return true;
    });
  }
});

test('rejects a deployed staging function with partial or fake warehouse origin', () => {
  const origin = stagingOrigin(originInput);
  const withOrigin = () => {
    const list = healthyDeploy();
    for (const fn of list.slice(0, 3)) Object.assign(fn.serviceConfig.environmentVariables, origin);
    return list;
  };
  assert.doesNotThrow(() => verifyDeployedFunctions(withOrigin()));
  const partial = withOrigin();
  delete partial[0].serviceConfig.environmentVariables.BITESHIP_ORIGIN_ADDRESS;
  assert.throws(() => verifyDeployedFunctions(partial));
  const fake = withOrigin();
  fake[1].serviceConfig.environmentVariables.BITESHIP_ORIGIN_DISTRICT_ID = 'LOCAL-AREA';
  assert.throws(() => verifyDeployedFunctions(fake));
});
