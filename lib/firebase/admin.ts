import { initializeApp, getApps, applicationDefault, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? 'zarqa-erp-system';
if (process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT === 'staging' &&
    (projectId !== 'zarqa-erp-system' || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID !== 'zarqa-staging')) {
  throw new Error('Staging Firestore database is not configured correctly.');
}

if (process.env.NEXT_PUBLIC_USE_EMULATOR === 'true') {
  // firebase-admin picks these up automatically instead of hitting production.
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';

  // We're never running on GCE locally — skip google-auth-library's metadata
  // server probe so it doesn't emit a noisy MetadataLookupWarning when the
  // probe's network error isn't one of its recognized "definitely absent" codes.
  process.env.METADATA_SERVER_DETECTION ??= 'none';
}

function buildAdminApp(): App {
  if (getApps().length) return getApps()[0];

  // Real deploys need a service account (Application Default Credentials on
  // App Hosting/Cloud Run); the emulator only needs a project id.
  if (process.env.NEXT_PUBLIC_USE_EMULATOR === 'true' || !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return initializeApp({ projectId });
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
}

const adminApp = buildAdminApp();

export const adminAuth = getAuth(adminApp);
const databaseId = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
export const adminDb = databaseId ? getFirestore(adminApp, databaseId) : getFirestore(adminApp);
