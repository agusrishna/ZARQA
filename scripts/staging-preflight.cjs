// Validate every deployment target before contacting or changing Firebase.
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

const STAGING_DATABASE = 'zarqa-staging';
const STAGING_BUCKET = 'zarqa-erp-system-staging';

function stagingProject(config, env, {ci = false, deployConfig, indexConfig, productionConfig} = {}) {
  const project = config.projects?.staging;
  if (typeof project !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || project.startsWith('demo-')) {
    throw new Error('Alias staging harus berisi ID proyek Firebase yang valid.');
  }
  if (project !== config.projects?.default) {
    throw new Error('Staging saat ini dikonfigurasi di proyek Firebase yang sama dengan produksi.');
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
  return project;
}

module.exports = {stagingProject};
if (require.main === module) {
  try {
    const root = resolve(__dirname, '..');
    const readJson = name => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
    const project = stagingProject(readJson('.firebaserc'), process.env, {
      ci: process.argv.includes('--ci'),
      deployConfig: readJson('firebase.staging.json'),
      indexConfig: readJson('firebase.staging-indexes.json'),
      productionConfig: readJson('firebase.json'),
    });
    console.log('Target staging terverifikasi:', project, STAGING_DATABASE, STAGING_BUCKET);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
