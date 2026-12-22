// firebase.json describes production. It names no database or bucket, so a
// deploy to the shared project would overwrite the Rules of other apps.
const PRODUCTION_PROJECT = 'zarqa-webshop';

if (process.env.GCLOUD_PROJECT !== PRODUCTION_PROJECT) {
  console.error(`Refused: firebase.json may only be deployed to ${PRODUCTION_PROJECT}, not ${process.env.GCLOUD_PROJECT || 'an unnamed project'}. Staging uses the firebase.staging-*.json files.`);
  process.exit(1);
}
