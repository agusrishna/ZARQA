// Validate every deployment target before contacting or changing Firebase.
const {readdirSync, readFileSync, writeFileSync} = require('node:fs');
const {resolve} = require('node:path');

const STAGING_DATABASE = 'zarqa-staging';
const STAGING_BUCKET = 'zarqa-erp-system-staging';
const STAGING_FUNCTIONS_CODEBASE = 'zarqa-staging';
const STAGING_FUNCTIONS_PREFIX = 'zarqa-staging';

function stagingProject(config, env, {ci = false, deployConfig, indexConfig, rulesConfig, functionsConfig, productionConfig} = {}) {
  const project = config.projects?.staging;
  if (typeof project !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || project.startsWith('demo-')) {
    throw new Error('Alias staging harus berisi ID proyek Firebase yang valid.');
  }
  if (project !== config.projects?.default) {
    throw new Error('Staging saat ini dikonfigurasi di proyek Firebase yang sama dengan produksi.');
  }
  if (project !== 'zarqa-erp-system') {
    throw new Error('Proyek staging ZARQA harus zarqa-erp-system.');
  }
  if (ci && env.FIREBASE_STAGING_PROJECT !== project) {
    throw new Error('FIREBASE_STAGING_PROJECT di CI harus sama dengan alias staging.');
  }
  if (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== project) {
    throw new Error('Konfigurasi web menunjuk ke proyek Firebase yang berbeda.');
  }
  if (env.NEXT_PUBLIC_USE_EMULATOR === 'true') {
    throw new Error('Konfigurasi ini masih menunjuk ke emulator.');
  }
  if (deployConfig) {
    if (deployConfig.firestore?.database !== STAGING_DATABASE ||
        deployConfig.firestore?.location !== 'asia-southeast2' ||
        deployConfig.firestore?.database === productionConfig?.firestore?.database ||
        !deployConfig.firestore?.rules || !deployConfig.firestore?.indexes ||
        deployConfig.functions || deployConfig.database || deployConfig.hosting) {
      throw new Error('firebase.staging.json harus menargetkan hanya Firestore bernama dan Storage staging.');
    }
    if (deployConfig.storage?.target !== 'staging' || !deployConfig.storage?.rules ||
        deployConfig.storage?.target === productionConfig?.storage?.target) {
      throw new Error('Storage staging harus memakai target khusus.');
    }
    const buckets = config.targets?.[project]?.storage?.staging;
    if (!Array.isArray(buckets) || buckets.length !== 1 || buckets[0] !== STAGING_BUCKET) {
      throw new Error('Target Storage staging harus menunjuk ke bucket staging yang disetujui.');
    }
  }
  if (indexConfig) {
    const firestore = indexConfig.firestore;
    if (Object.keys(indexConfig).length !== 1 ||
        !firestore || Object.keys(firestore).sort().join(',') !== 'database,indexes,location' ||
        firestore.database !== STAGING_DATABASE ||
        firestore.location !== 'asia-southeast2' ||
        firestore.indexes !== 'firestore.indexes.json' ||
        firestore.database === productionConfig?.firestore?.database) {
      throw new Error('firebase.staging-indexes.json harus menargetkan hanya indeks database staging.');
    }
  }
  if (rulesConfig) {
    const firestore = rulesConfig.firestore;
    const storage = rulesConfig.storage;
    if (Object.keys(rulesConfig).sort().join(',') !== 'firestore,storage' ||
        !firestore || Object.keys(firestore).sort().join(',') !== 'database,location,rules' ||
        firestore.database !== STAGING_DATABASE ||
        firestore.database === productionConfig?.firestore?.database ||
        firestore.location !== 'asia-southeast2' ||
        firestore.rules !== 'firestore.rules' ||
        !Array.isArray(storage) || storage.length !== 1 || !storage[0] ||
        Object.keys(storage[0]).sort().join(',') !== 'rules,target' ||
        storage[0].target !== 'staging' || storage[0].rules !== 'storage.rules') {
      throw new Error('firebase.staging-rules.json harus menargetkan hanya rules Firestore dan Storage staging.');
    }
  }
  if (functionsConfig) {
    const fns = functionsConfig.functions;
    const entry = Array.isArray(fns) && fns.length === 1 ? fns[0] : null;
    const requiredIgnores = ['venv', 'tests', '.env.local'];
    const prodCodebases = new Set((productionConfig?.functions ?? []).map(item => item?.codebase ?? 'default'));
    if (Object.keys(functionsConfig).join(',') !== 'functions' ||
        !entry ||
        Object.keys(entry).sort().join(',') !== 'codebase,ignore,prefix,runtime,source' ||
        entry.source !== 'functions' ||
        entry.codebase !== STAGING_FUNCTIONS_CODEBASE ||
        prodCodebases.has(entry.codebase) ||
        entry.prefix !== STAGING_FUNCTIONS_PREFIX ||
        entry.runtime !== 'python312' ||
        !Array.isArray(entry.ignore) ||
        !requiredIgnores.every(item => entry.ignore.includes(item))) {
      throw new Error('firebase.staging-functions.json harus memakai codebase dan prefix staging yang terisolasi.');
    }
  }
  return project;
}

// Firebase CLI loads functions/.env, .env.<projectId> and .env.<alias>. Staging
// deploys with alias `staging`, so only .env.staging may carry its runtime config;
// the other two would also be read by production deploys of this project.
const STAGING_FUNCTIONS_ENV_FILE = '.env.staging';
const STAGING_FUNCTIONS_ENV = Object.freeze({
  ZARQA_APP_ENVIRONMENT: 'staging',
  ZARQA_FIRESTORE_DATABASE: STAGING_DATABASE,
  MIDTRANS_IS_PRODUCTION: 'false',
  BITESHIP_AUTO_RECONCILE: 'false',
});
const STAGING_RUNTIME_SERVICE_ACCOUNT = 'zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com';
const STAGING_FIRESTORE_TRIGGERS = ['on_order_paid_aggregate', 'on_review_created'];
// Secret Manager names are project-wide, so staging uses its own and never the
// plain provider names another codebase in this project might bind.
const STAGING_PROVIDER_SECRETS = Object.freeze([
  'ZARQA_STAGING_BITESHIP_API_KEY',
  'ZARQA_STAGING_BITESHIP_WEBHOOK_SECRET',
  'ZARQA_STAGING_MIDTRANS_SERVER_KEY',
  'ZARQA_STAGING_MIDTRANS_SIGNATURE_SECRET_KEY',
]);
const PROVIDER_CREDENTIAL_ENV = ['MIDTRANS_SERVER_KEY', 'MIDTRANS_SIGNATURE_SECRET_KEY', 'BITESHIP_API_KEY', 'BITESHIP_WEBHOOK_SECRET', ...STAGING_PROVIDER_SECRETS];
const FORBIDDEN_STAGING_FUNCTIONS = ['set_user_role'];

function checkFunctionsDotenv(files, project) {
  const shared = files.filter(name => ['.env', `.env.${project}`, '.env.default', STAGING_FUNCTIONS_ENV_FILE].includes(name));
  if (shared.length) {
    throw new Error(`Folder functions tidak boleh berisi ${shared.join(', ')} sebelum deploy staging.`);
  }
}

// Warehouse origin for real Biteship pickups. The values are contact details, so
// they come from the GitHub `staging` environment, never from the repository,
// and are all-or-nothing: without them staging pickups fail closed.
const STAGING_ORIGIN_INPUTS = Object.freeze({
  BITESHIP_ORIGIN_CONTACT_NAME: 'ZARQA_STAGING_ORIGIN_CONTACT_NAME',
  BITESHIP_ORIGIN_CONTACT_PHONE: 'ZARQA_STAGING_ORIGIN_CONTACT_PHONE',
  BITESHIP_ORIGIN_ADDRESS: 'ZARQA_STAGING_ORIGIN_ADDRESS',
  BITESHIP_ORIGIN_DISTRICT_ID: 'ZARQA_STAGING_ORIGIN_DISTRICT_ID',
});
const BITESHIP_AREA_ID = /^IDNP\d+IDNC\d+IDND\d+(IDZ\d+)?$/;

// Error messages name the input only, never its value.
function stagingOrigin(env, inputs = STAGING_ORIGIN_INPUTS) {
  const values = Object.fromEntries(Object.entries(inputs)
    .map(([key, input]) => [key, String(env[input] ?? '').trim()]));
  const filled = Object.values(values).filter(Boolean).length;
  if (filled === 0) return {};
  if (filled !== Object.keys(values).length) {
    throw new Error(`Data gudang harus diisi lengkap: ${Object.values(inputs).join(', ')}.`);
  }
  for (const [key, value] of Object.entries(values)) {
    // Each value is written inside double quotes in .env.staging.
    if (/["\\\r\n]/.test(value) || value.length > 300) {
      throw new Error(`${STAGING_ORIGIN_INPUTS[key]} berisi tanda kutip, backslash, baris baru, atau lebih dari 300 karakter.`);
    }
  }
  values.BITESHIP_ORIGIN_CONTACT_PHONE = values.BITESHIP_ORIGIN_CONTACT_PHONE.replace(/[\s-]/g, '');
  if (values.BITESHIP_ORIGIN_CONTACT_NAME.length < 2) {
    throw new Error(`${STAGING_ORIGIN_INPUTS.BITESHIP_ORIGIN_CONTACT_NAME} terlalu pendek.`);
  }
  if (!/^(\+62|62|0)8\d{7,12}$/.test(values.BITESHIP_ORIGIN_CONTACT_PHONE)) {
    throw new Error(`${STAGING_ORIGIN_INPUTS.BITESHIP_ORIGIN_CONTACT_PHONE} harus nomor ponsel Indonesia.`);
  }
  if (values.BITESHIP_ORIGIN_ADDRESS.length < 10) {
    throw new Error(`${STAGING_ORIGIN_INPUTS.BITESHIP_ORIGIN_ADDRESS} terlalu pendek.`);
  }
  if (!BITESHIP_AREA_ID.test(values.BITESHIP_ORIGIN_DISTRICT_ID)) {
    throw new Error(`${STAGING_ORIGIN_INPUTS.BITESHIP_ORIGIN_DISTRICT_ID} harus ID area Biteship (IDNP…IDNC…IDND…).`);
  }
  return values;
}

function stagingFunctionsEnvText(origin = {}) {
  return [
    ...Object.entries(STAGING_FUNCTIONS_ENV).map(([key, value]) => `${key}=${value}`),
    ...Object.entries(origin).map(([key, value]) => `${key}="${value}"`),
  ].join('\n') + '\n';
}

function shortName(fullName) {
  return String(fullName ?? '').split('/').pop();
}

function eventFilter(fn, attribute) {
  const filters = fn.eventTrigger?.eventFilters;
  if (Array.isArray(filters)) return filters.find(item => item?.attribute === attribute)?.value;
  return filters?.[attribute];
}

const STAGING_DEPLOYMENT = Object.freeze({
  label: 'staging',
  prefix: `${STAGING_FUNCTIONS_PREFIX}-`,
  codebase: STAGING_FUNCTIONS_CODEBASE,
  serviceAccount: STAGING_RUNTIME_SERVICE_ACCOUNT,
  env: STAGING_FUNCTIONS_ENV,
  secrets: STAGING_PROVIDER_SECRETS,
  database: STAGING_DATABASE,
  forbidden: FORBIDDEN_STAGING_FUNCTIONS,
  originRequired: false,
});

// Checks `gcloud functions list --format=json` output after a deploy.
function verifyDeployedFunctions(list, target = STAGING_DEPLOYMENT) {
  if (!Array.isArray(list)) throw new Error('Daftar Functions dari gcloud tidak valid.');
  const {prefix, label} = target;
  // Firebase leaves the label off for the codebase named `default`.
  const codebase = fn => fn?.labels?.['firebase-functions-codebase'] ?? 'default';
  const staging = list.filter(fn => shortName(fn?.name).startsWith(prefix) || codebase(fn) === target.codebase);
  const names = new Set(staging.map(fn => shortName(fn.name).slice(prefix.length)));
  for (const required of ['healthcheck', ...STAGING_FIRESTORE_TRIGGERS]) {
    if (!names.has(required)) throw new Error(`Function ${label} ${required} tidak ditemukan.`);
  }
  for (const forbidden of target.forbidden) {
    if (names.has(forbidden)) throw new Error(`Function ${forbidden} tidak boleh ada di ${label}.`);
  }
  for (const fn of staging) {
    const name = shortName(fn.name);
    const env = fn.serviceConfig?.environmentVariables ?? {};
    if (!name.startsWith(prefix) || codebase(fn) !== target.codebase) {
      throw new Error(`${name} harus memakai prefix dan codebase ${label}.`);
    }
    if (fn.serviceConfig?.serviceAccountEmail !== target.serviceAccount) {
      throw new Error(`${name} harus berjalan sebagai ${target.serviceAccount}.`);
    }
    for (const [key, value] of Object.entries(target.env)) {
      if (env[key] !== value) throw new Error(`${name} harus memiliki ${key}=${value}.`);
    }
    const originKeys = Object.keys(STAGING_ORIGIN_INPUTS).filter(key => key in env);
    if ((originKeys.length || target.originRequired) && originKeys.length !== Object.keys(STAGING_ORIGIN_INPUTS).length) {
      throw new Error(`${name} memiliki data gudang yang tidak lengkap.`);
    }
    if (originKeys.length && !BITESHIP_AREA_ID.test(env.BITESHIP_ORIGIN_DISTRICT_ID)) {
      throw new Error(`${name} memakai area gudang yang bukan ID area Biteship.`);
    }
    const leaked = PROVIDER_CREDENTIAL_ENV.filter(key => key in env);
    if (leaked.length) throw new Error(`${name} tidak boleh menyimpan ${leaked.join(', ')} sebagai env biasa.`);
    const secrets = (fn.serviceConfig?.secretEnvironmentVariables ?? [])
      .map(item => (item?.key === item?.secret ? item.key : `${item?.key}->${item?.secret}`)).sort();
    if (secrets.join(',') !== target.secrets.join(',')) {
      throw new Error(`${name} harus mengikat tepat secret ${target.secrets.join(', ')}.`);
    }
    if (fn.eventTrigger && String(fn.eventTrigger.eventType ?? '').startsWith('google.cloud.firestore.') &&
        eventFilter(fn, 'database') !== target.database) {
      throw new Error(`Trigger ${name} harus menunjuk ke database ${target.database}.`);
    }
  }
  return [...names].sort();
}

module.exports = {
  stagingProject, checkFunctionsDotenv, stagingFunctionsEnvText, stagingOrigin, verifyDeployedFunctions,
  STAGING_ORIGIN_INPUTS, STAGING_FUNCTIONS_ENV, STAGING_FUNCTIONS_ENV_FILE, STAGING_RUNTIME_SERVICE_ACCOUNT, STAGING_PROVIDER_SECRETS,
};
if (require.main === module) {
  try {
    const root = resolve(__dirname, '..');
    const readJson = name => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
    const postcheck = process.argv.indexOf('--functions-postcheck');
    if (postcheck !== -1) {
      const names = verifyDeployedFunctions(JSON.parse(readFileSync(process.argv[postcheck + 1], 'utf8')));
      console.log(`Functions staging terverifikasi (${names.length}):`, names.join(', '));
      return;
    }
    const project = stagingProject(readJson('.firebaserc'), process.env, {
      ci: process.argv.includes('--ci'),
      deployConfig: readJson('firebase.staging.json'),
      indexConfig: readJson('firebase.staging-indexes.json'),
      rulesConfig: readJson('firebase.staging-rules.json'),
      functionsConfig: readJson('firebase.staging-functions.json'),
      productionConfig: readJson('firebase.json'),
    });
    console.log('Target staging terverifikasi:', project, STAGING_DATABASE, STAGING_BUCKET);
    if (process.argv.includes('--write-functions-env')) {
      const functionsDir = resolve(root, 'functions');
      checkFunctionsDotenv(readdirSync(functionsDir), project);
      const origin = stagingOrigin(process.env);
      writeFileSync(resolve(functionsDir, STAGING_FUNCTIONS_ENV_FILE), stagingFunctionsEnvText(origin), {flag: 'wx'});
      console.log(`Env runtime staging ditulis ke functions/${STAGING_FUNCTIONS_ENV_FILE}` +
        (Object.keys(origin).length ? ' dengan data gudang.' : ' tanpa data gudang; pickup nyata akan ditolak.'));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
