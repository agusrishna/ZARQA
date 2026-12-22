const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {webTarget} = require('./web-targets.cjs');

function stagingBackendUrl(payload, project, backendId) {
  if (!/^[a-z][a-z0-9-]*[a-z0-9]$/.test(backendId ?? '')) {
    throw new Error('Set FIREBASE_STAGING_WEB_BACKEND to the App Hosting backend ID.');
  }
  const matches = payload.result?.filter(backend => backend.name.split('/').at(-1) === backendId) ?? [];
  if (payload.status !== 'success' || matches.length !== 1) {
    throw new Error('Expected exactly one matching staging App Hosting backend.');
  }
  const [backend] = matches;
  const location = backend.name.split('/')[3];
  const expectedName = `projects/${project}/locations/${location}/backends/${backendId}`;
  const expectedRepository = `projects/${project}/locations/${location}/connections/apphosting-github-conn-c445pxo/gitRepositoryLinks/agusrishna-ZARQA`;
  if (backend.name !== expectedName || backend.codebase?.repository !== expectedRepository) {
    throw new Error('The staging backend must be linked to the ZARQA repository in this project.');
  }
  if (backend.environment !== 'staging' || !backend.appId || backend.deleteTime ||
      !backend.codebase?.repository || !['', '.', '/'].includes(backend.codebase.rootDirectory ?? '')) {
    throw new Error('Set the backend environment to staging and link the repository root and a Firebase Web App.');
  }
  const override = backend.overrideEnv?.find(entry => entry.variable === 'ZARQA_APP_ENVIRONMENT');
  if (override && override.value !== 'staging') {
    throw new Error('The App Hosting environment override must select staging.');
  }
  const expected = 'https://' + backendId + '--' + project + '.' + location + '.hosted.app';
  if (backend.uri !== expected && backend.uri !== expected.slice('https://'.length)) {
    throw new Error('The App Hosting URL does not match the configured staging project and backend.');
  }
  return expected;
}

// Production has no linked repository: a linked one could roll out on its own,
// past the checks in the workflow.
function productionBackendUrl(payload, {project, location, backend: id}) {
  const matches = payload.result?.filter(backend => backend.name.split('/').at(-1) === id) ?? [];
  if (payload.status !== 'success' || matches.length !== 1) {
    throw new Error('Expected exactly one matching production App Hosting backend.');
  }
  const [backend] = matches;
  if (backend.name !== `projects/${project}/locations/${location}/backends/${id}` || backend.deleteTime) {
    throw new Error('The production backend is not in the expected project and region.');
  }
  if (backend.codebase?.repository) throw new Error('Unlink the repository: only this workflow may release production.');
  if (backend.environment !== 'production' || !backend.appId ||
      !['', '.', '/'].includes(backend.codebase?.rootDirectory ?? '')) {
    throw new Error('Set the backend environment to production, link the Firebase Web App and use the repository root.');
  }
  const override = backend.overrideEnv?.find(entry => entry.variable === 'ZARQA_APP_ENVIRONMENT');
  if (override && override.value !== 'production') throw new Error('The App Hosting environment override must select production.');
  const expected = `https://${id}--${project}.${location}.hosted.app`;
  if (backend.uri !== expected && backend.uri !== expected.slice('https://'.length)) {
    throw new Error('The App Hosting URL does not match the production project and backend.');
  }
  return expected;
}

function fieldKey(fields) {
  const key = fields.map(field => {
    const mode = field.order ?? field.arrayConfig;
    return [field.fieldPath, mode];
  });
  if (key.at(-1)?.[0] !== '__name__') {
    const order = fields.at(-1)?.order ?? 'ASCENDING';
    key.push(['__name__', order]);
  }
  return JSON.stringify(key);
}

function pendingIndexes(configured, deployed) {
  const ready = new Set(deployed.filter(index => index.state === 'READY').map(index => {
    const collection = index.name.split('/')[5];
    return JSON.stringify([collection, index.queryScope, fieldKey(index.fields)]);
  }));
  return configured.filter(index => !ready.has(JSON.stringify([
    index.collectionGroup, index.queryScope, fieldKey(index.fields),
  ])));
}

async function listIndexes({project, database}, group, token) {
  const url = new URL('https://firestore.googleapis.com/v1/projects/' + project +
    '/databases/' + database + '/collectionGroups/' + encodeURIComponent(group) + '/indexes');
  const indexes = [];
  do {
    const response = await fetch(url, {
      headers: {Authorization: 'Bearer ' + token},
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Firestore index listing failed with HTTP ' + response.status);
    const page = await response.json();
    indexes.push(...(page.indexes ?? []));
    if (!page.nextPageToken) return indexes;
    url.searchParams.set('pageToken', page.nextPageToken);
  } while (true);
}

async function checkIndexes(web, configured) {
  const {applicationDefault} = require('firebase-admin/app');
  const credential = applicationDefault();
  const groups = [...new Set(configured.map(index => index.collectionGroup))];
  for (let attempt = 0; attempt < 5; attempt++) {
    const {access_token} = await credential.getAccessToken();
    const indexes = await Promise.all(groups.map(group => listIndexes(web, group, access_token)));
    const pending = pendingIndexes(configured, indexes.flat());
    if (pending.length === 0) {
      console.log('All configured Firestore composite indexes are READY.');
      return;
    }
    const names = pending.map(index => index.collectionGroup + ' (' + index.fields.map(field => field.fieldPath).join(', ') + ')');
    console.log('Indexes not ready: ' + names.join('; '));
    if (attempt < 4) await delay(15000);
  }
  throw new Error('Firestore indexes are still missing or building. Check them before retrying.');
}

async function main() {
  const root = resolve(__dirname, '..');
  const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
  const web = webTarget(process.env);
  const project = web.checkProject(process.env);
  const [mode, input] = process.argv.slice(2);
  if (mode === 'backend') {
    if (web.label === 'production') {
      console.log('ZARQA_WEB_URL=' + productionBackendUrl(readJson(input), web));
      return;
    }
    const url = stagingBackendUrl(readJson(input), project, process.env.FIREBASE_STAGING_WEB_BACKEND);
    console.log('ZARQA_STAGING_WEB_URL=' + url);
    return;
  }
  if (mode !== 'indexes') throw new Error('Expected backend or indexes mode.');
  await checkIndexes(web, readJson(resolve(root, 'firestore.indexes.json')).indexes);
}

module.exports = {stagingBackendUrl, productionBackendUrl, pendingIndexes};
if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
