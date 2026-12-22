// Validate the production target before contacting or changing Firebase, and
// check what was deployed. Production has its own project; see
// docs/PRODUCTION_RUNBOOK.md.
const {readdirSync, readFileSync, writeFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {stagingOrigin, verifyDeployedFunctions} = require('./staging-preflight.cjs');

const PROJECT = 'zarqa-webshop';
const ENV_FILE = `.env.${PROJECT}`;
const FUNCTIONS_ENV = Object.freeze({
  ZARQA_APP_ENVIRONMENT: 'production',
  MIDTRANS_IS_PRODUCTION: 'true',
  // Turn on after the courier quota has been reviewed.
  BITESHIP_AUTO_RECONCILE: 'false',
});
const SECRETS = Object.freeze([
  'BITESHIP_API_KEY', 'BITESHIP_WEBHOOK_SECRET', 'MIDTRANS_SERVER_KEY', 'MIDTRANS_SIGNATURE_SECRET_KEY',
]);
const ORIGIN_INPUTS = Object.freeze({
  BITESHIP_ORIGIN_CONTACT_NAME: 'ZARQA_PRODUCTION_ORIGIN_CONTACT_NAME',
  BITESHIP_ORIGIN_CONTACT_PHONE: 'ZARQA_PRODUCTION_ORIGIN_CONTACT_PHONE',
  BITESHIP_ORIGIN_ADDRESS: 'ZARQA_PRODUCTION_ORIGIN_ADDRESS',
  BITESHIP_ORIGIN_DISTRICT_ID: 'ZARQA_PRODUCTION_ORIGIN_DISTRICT_ID',
});
const DEPLOYMENT = Object.freeze({
  label: 'produksi',
  prefix: '',
  codebase: 'default',
  serviceAccount: `zarqa-functions@${PROJECT}.iam.gserviceaccount.com`,
  env: FUNCTIONS_ENV,
  secrets: SECRETS,
  database: '(default)',
  forbidden: [],
  originRequired: true,
});

function productionProject(env) {
  if (env.FIREBASE_PRODUCTION_PROJECT !== PROJECT) {
    throw new Error(`FIREBASE_PRODUCTION_PROJECT harus ${PROJECT}.`);
  }
  return PROJECT;
}

function functionsEnvText(env) {
  const origin = stagingOrigin(env, ORIGIN_INPUTS);
  if (!Object.keys(origin).length) {
    throw new Error(`Data gudang wajib diisi: ${Object.values(ORIGIN_INPUTS).join(', ')}.`);
  }
  return [
    ...Object.entries(FUNCTIONS_ENV).map(([key, value]) => `${key}=${value}`),
    ...Object.entries(origin).map(([key, value]) => `${key}="${value}"`),
  ].join('\n') + '\n';
}

function verifyProductionFunctions(list) {
  // The project holds nothing but ZARQA, so every function in it is checked.
  if (!Array.isArray(list) || list.some(fn => !String(fn?.name).startsWith(`projects/${PROJECT}/`))) {
    throw new Error(`Daftar Functions bukan dari ${PROJECT}.`);
  }
  return verifyDeployedFunctions(list, DEPLOYMENT);
}

module.exports = {
  PROJECT, SECRETS, DEPLOYMENT, FUNCTIONS_ENV, ORIGIN_INPUTS, productionProject, functionsEnvText, verifyProductionFunctions,
};
if (require.main === module) {
  try {
    const [mode, input] = process.argv.slice(2);
    productionProject(process.env);
    if (mode === 'write-functions-env') {
      const dir = resolve(__dirname, '..', 'functions');
      const extra = readdirSync(dir).filter(name => name.startsWith('.env') && name !== '.env.local.example');
      if (extra.length) throw new Error(`Folder functions tidak boleh berisi ${extra.join(', ')} sebelum deploy produksi.`);
      writeFileSync(resolve(dir, ENV_FILE), functionsEnvText(process.env), {flag: 'wx'});
      console.log(`Env runtime produksi ditulis ke functions/${ENV_FILE}.`);
    } else if (mode === 'functions-postcheck') {
      const names = verifyProductionFunctions(JSON.parse(readFileSync(input, 'utf8')));
      console.log(`Functions produksi terverifikasi (${names.length}):`, names.join(', '));
    } else if (mode === 'secrets') {
      console.log(SECRETS.join('\n'));
    } else if (!mode) {
      console.log('Target produksi terverifikasi:', PROJECT);
    } else {
      throw new Error('Mode tidak dikenal.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
