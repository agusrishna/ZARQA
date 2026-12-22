// Roll out only the verified ZARQA commit through App Hosting's API. CI uploads
// the checked-out commit as an archive, so neither CI nor the staging runtime
// account needs a GitHub token from Developer Connect.
const {execFileSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {applicationDefault} = require('firebase-admin/app');
const {webTarget} = require('./web-targets.cjs');

const API = 'https://firebaseapphosting.googleapis.com/v1/';
const parentOf = ({project, location, backend}) => `projects/${project}/locations/${location}/backends/${backend}`;

function target(sha, env) {
  const web = webTarget(env);
  const parent = parentOf(web);
  if (web.checkProject(env) !== web.project || env[web.backendInput] !== web.backend ||
      env.GITHUB_REPOSITORY !== 'agusrishna/ZARQA' || env.GITHUB_REF !== 'refs/heads/main' ||
      !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Refusing non-ZARQA rollout target or commit.');
  }
  const id = `ci-${sha.slice(0, 24)}`;
  const object = `ci/${sha}.tar.gz`;
  return {
    parent,
    sourceBucket: web.sourceBucket,
    build: `${parent}/builds/${id}`,
    rollout: `${parent}/rollouts/${id}`,
    id,
    object,
    archive: `gs://${web.sourceBucket}/${object}`,
  };
}

// Roll the backend back to the build of an earlier release. Only a commit whose
// own rollout succeeded qualifies, and nothing is rebuilt. Each run gets its
// own rollout id, so the same release can be restored more than once.
function rollbackTarget(sha, env) {
  const {parent, build, rollout: release} = target(sha, env);
  if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) {
    throw new Error('Rollback runs only in GitHub Actions.');
  }
  const id = `rb-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`;
  return {parent, build, release, id, rollout: `${parent}/rollouts/${id}`};
}

function requireHealthyRelease(build, release, expectedBuild) {
  if (build?.state !== 'READY') throw new Error('No READY build exists for that commit.');
  if (release?.state !== 'SUCCEEDED' || release.build !== expectedBuild) {
    throw new Error('That commit was never rolled out successfully.');
  }
}

async function token() {
  return (await applicationDefault().getAccessToken()).access_token;
}

// Upload the tracked files of this exact commit. An existing object for the
// same commit is kept: CI cannot overwrite it, and it holds the same source.
async function uploadSource(sha, object, bucket) {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  if (head !== sha) throw new Error('Checked-out commit does not match the rollout commit.');
  const archive = execFileSync('git', ['archive', '--format=tar.gz', sha], {maxBuffer: 512 * 1024 * 1024});
  const url = `https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media` +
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
  if (!path.startsWith(parentOf(webTarget(process.env)) + '/')) throw new Error('Refusing cross-backend App Hosting request.');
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
  if (first.build !== build) throw new Error('Existing rollout points at another build.');
  for (let attempt = 0; attempt < 140; attempt++) {
    const current = attempt === 0 ? first : await request(rollout);
    if (current.state === 'SUCCEEDED') {
      console.log(`Rollout ${id} succeeded.`);
      return;
    }
    if (['FAILED', 'CANCELLED', 'SKIPPED'].includes(current.state)) {
      throw new Error(`Rollout ${id} ${current.state}: ${current.error?.message ?? 'see App Hosting build logs'}`);
    }
    await delay(15000);
  }
  throw new Error(`Rollout ${id} timed out.`);
}

async function rollback(sha) {
  const {parent, build, release, id, rollout} = rollbackTarget(sha, process.env);
  requireHealthyRelease(await request(build), await request(release), build);
  await request(`${parent}/rollouts?rolloutId=${id}&requestId=${randomUUID()}`, 'POST', {build});
  console.log(`Created rollback ${id} to ${sha.slice(0, 7)}.`);
  await waitForRollout(rollout, build, id, await waitForResource(rollout));
}

async function main() {
  if (process.argv[2] === 'rollback') return rollback(process.argv[3] ?? '');
  const sha = process.argv[2];
  const {parent, build, rollout, id, object, archive, sourceBucket} = target(sha, process.env);
  let existingBuild = await request(build);
  if (!existingBuild) {
    await uploadSource(sha, object, sourceBucket);
    await request(`${parent}/builds?buildId=${id}&requestId=${randomUUID()}`, 'POST', {
      source: {archive: {userStorageUri: archive, description: `ZARQA main ${sha}`}},
    });
    existingBuild = await waitForResource(build);
    console.log(`Created build ${id}.`);
  }
  if (existingBuild.source?.archive?.userStorageUri !== archive || existingBuild.state === 'FAILED') {
    throw new Error('Existing build is for another commit or has failed.');
  }

  let existingRollout = await request(rollout);
  if (!existingRollout) {
    await request(`${parent}/rollouts?rolloutId=${id}&requestId=${randomUUID()}`, 'POST', {build});
    existingRollout = await waitForResource(rollout);
    console.log(`Created rollout ${id}.`);
  }
  await waitForRollout(rollout, build, id, existingRollout);
}

module.exports = {target, rollbackTarget, requireHealthyRelease};
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
