// Roll out only the verified ZARQA commit through App Hosting's API. The API
// uses the backend's GitHub connection without giving CI a repository token.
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

function target(sha, env) {
  const project = stagingProject(JSON.parse(readFileSync(resolve(__dirname, '..', '.firebaserc'))), env, {ci: true});
  if (project !== PROJECT || env.FIREBASE_STAGING_WEB_BACKEND !== BACKEND ||
      env.GITHUB_REPOSITORY !== 'agusrishna/ZARQA' || env.GITHUB_REF !== 'refs/heads/main' ||
      !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Refusing non-ZARQA staging rollout target or commit.');
  }
  const id = `ci-${sha.slice(0, 24)}`;
  return {build: `${PARENT}/builds/${id}`, rollout: `${PARENT}/rollouts/${id}`, id};
}

async function request(path, method = 'GET', body) {
  if (!path.startsWith(PARENT + '/')) throw new Error('Refusing cross-backend App Hosting request.');
  const {access_token} = await applicationDefault().getAccessToken();
  const response = await fetch(API + path, {
    method,
    headers: {Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json'},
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

async function main() {
  const sha = process.argv[2];
  const {build, rollout, id} = target(sha, process.env);
  let existingBuild = await request(build);
  if (!existingBuild) {
    await request(`${PARENT}/builds?buildId=${id}&requestId=${randomUUID()}`, 'POST', {
      source: {codebase: {commit: sha}},
    });
    existingBuild = await waitForResource(build);
    console.log(`Created staging build ${id}.`);
  }
  if (existingBuild.source?.codebase?.commit !== sha || existingBuild.state === 'FAILED') {
    throw new Error('Existing staging build is for another commit or has failed.');
  }

  let existingRollout = await request(rollout);
  if (!existingRollout) {
    await request(`${PARENT}/rollouts?rolloutId=${id}&requestId=${randomUUID()}`, 'POST', {build});
    existingRollout = await waitForResource(rollout);
    console.log(`Created staging rollout ${id}.`);
  }
  if (existingRollout.build !== build) throw new Error('Existing staging rollout points at another build.');
  for (let attempt = 0; attempt < 140; attempt++) {
    const current = attempt === 0 ? existingRollout : await request(rollout);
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

module.exports = {target};
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
