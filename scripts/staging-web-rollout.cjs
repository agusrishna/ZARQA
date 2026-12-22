// Roll out only the verified ZARQA commit through App Hosting's API. CI uploads
// the checked-out commit as an archive, so neither CI nor the staging runtime
// account needs a GitHub token from Developer Connect.
const {execFileSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {applicationDefault} = require('firebase-admin/app');
const {stagingProject} = require('./staging-preflight.cjs');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

const PROJECT = 'zarqa-erp-system';
const LOCATION = 'asia-southeast1';
const BACKEND = 'zarqa-staging';
const PARENT = `projects/${PROJECT}/locations/${LOCATION}/backends/${BACKEND}`;
const API = 'https://firebaseapphosting.googleapis.com/v1/';
// Private bucket, deleted after 14 days. CI may only create objects; the
// staging runtime account may only read them.
const SOURCE_BUCKET = 'zarqa-erp-system-staging-web-source';

function target(sha, env) {
  const project = stagingProject(JSON.parse(readFileSync(resolve(__dirname, '..', '.firebaserc'))), env, {ci: true});
  if (project !== PROJECT || env.FIREBASE_STAGING_WEB_BACKEND !== BACKEND ||
      env.GITHUB_REPOSITORY !== 'agusrishna/ZARQA' || env.GITHUB_REF !== 'refs/heads/main' ||
      !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Refusing non-ZARQA staging rollout target or commit.');
  }
  const id = `ci-${sha.slice(0, 24)}`;
  const object = `ci/${sha}.tar.gz`;
  return {
    build: `${PARENT}/builds/${id}`,
    rollout: `${PARENT}/rollouts/${id}`,
    id,
    object,
    archive: `gs://${SOURCE_BUCKET}/${object}`,
  };
}

// Roll the backend back to the build of an earlier release. Only a commit whose
// own rollout succeeded qualifies, and nothing is rebuilt. Each run gets its
// own rollout id, so the same release can be restored more than once.
function rollbackTarget(sha, env) {
  const {build, rollout: release} = target(sha, env);
  if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) {
    throw new Error('Rollback runs only in GitHub Actions.');
  }
  const id = `rb-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`;
  return {build, release, id, rollout: `${PARENT}/rollouts/${id}`};
}

function requireHealthyRelease(build, release, expectedBuild) {
  if (build?.state !== 'READY') throw new Error('No READY staging build exists for that commit.');
  if (release?.state !== 'SUCCEEDED' || release.build !== expectedBuild) {
    throw new Error('That commit was never rolled out successfully to staging.');
  }
}

async function token() {
  return (await applicationDefault().getAccessToken()).access_token;
}

// Upload the tracked files of this exact commit. An existing object for the
// same commit is kept: CI cannot overwrite it, and it holds the same source.
async function uploadSource(sha, object) {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  if (head !== sha) throw new Error('Checked-out commit does not match the rollout commit.');
  const archive = execFileSync('git', ['archive', '--format=tar.gz', sha], {maxBuffer: 512 * 1024 * 1024});
  const url = `https://storage.googleapis.com/upload/storage/v1/b/${SOURCE_BUCKET}/o?uploadType=media` +
    `&ifGenerationMatch=0&name=${encodeURIComponent(object)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/gzip'},
    body: archive,
    signal: AbortSignal.timeout(120000),
    redirect: 'error',
  });
  if (response.status === 412) return;
  if (!response.ok) throw new Error(`Source upload failed: HTTP ${response.status}`);
  console.log(`Uploaded ${archive.length} bytes of source for ${sha.slice(0, 7)}.`);
}

async function request(path, method = 'GET', body) {
  if (!path.startsWith(PARENT + '/')) throw new Error('Refusing cross-backend App Hosting request.');
  const response = await fetch(API + path, {
    method,
    headers: {Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json'},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  });
  if (response.status === 404 && method === 'GET') return null;
  const value = await response.json();
  if (!response.ok) throw new Error(`App Hosting ${method} ${path.split('/').at(-2)} failed: HTTP ${response.status}: ${value.error?.message ?? 'unknown error'}`);
  return value;
}

async function waitForResource(path) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const result = await request(path);
    if (result) return result;
    await delay(3000);
  }
  throw new Error('App Hosting resource did not appear after creation.');
}

async function waitForRollout(rollout, build, id, first) {
  if (first.build !== build) throw new Error('Existing staging rollout points at another build.');
  for (let attempt = 0; attempt < 140; attempt++) {
    const current = attempt === 0 ? first : await request(rollout);
    if (current.state === 'SUCCEEDED') {
      console.log(`Staging rollout ${id} succeeded.`);
      return;
    }
    if (['FAILED', 'CANCELLED', 'SKIPPED'].includes(current.state)) {
      throw new Error(`Staging rollout ${id} ${current.state}: ${current.error?.message ?? 'see App Hosting build logs'}`);
    }
    await delay(15000);
  }
  throw new Error(`Staging rollout ${id} timed out.`);
}

async function rollback(sha) {
  const {build, release, id, rollout} = rollbackTarget(sha, process.env);
  requireHealthyRelease(await request(build), await request(release), build);
  await request(`${PARENT}/rollouts?rolloutId=${id}&requestId=${randomUUID()}`, 'POST', {build});
  console.log(`Created staging rollback ${id} to ${sha.slice(0, 7)}.`);
  await waitForRollout(rollout, build, id, await waitForResource(rollout));
}

async function main() {
  if (process.argv[2] === 'rollback') return rollback(process.argv[3] ?? '');
  const sha = process.argv[2];
  const {build, rollout, id, object, archive} = target(sha, process.env);
  let existingBuild = await request(build);
  if (!existingBuild) {
    await uploadSource(sha, object);
    await request(`${PARENT}/builds?buildId=${id}&requestId=${randomUUID()}`, 'POST', {
      source: {archive: {userStorageUri: archive, description: `ZARQA main ${sha}`}},
    });
    existingBuild = await waitForResource(build);
    console.log(`Created staging build ${id}.`);
  }
  if (existingBuild.source?.archive?.userStorageUri !== archive || existingBuild.state === 'FAILED') {
    throw new Error('Existing staging build is for another commit or has failed.');
  }

  let existingRollout = await request(rollout);
  if (!existingRollout) {
    await request(`${PARENT}/rollouts?rolloutId=${id}&requestId=${randomUUID()}`, 'POST', {build});
    existingRollout = await waitForResource(rollout);
    console.log(`Created staging rollout ${id}.`);
  }
  await waitForRollout(rollout, build, id, existingRollout);
}

module.exports = {target, rollbackTarget, requireHealthyRelease};
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
