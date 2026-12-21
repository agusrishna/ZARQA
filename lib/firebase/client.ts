'use client';

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator, type Functions } from 'firebase/functions';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { appCheckSiteKey } from './appCheck';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

if (process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT === 'staging' &&
    (firebaseConfig.projectId !== 'zarqa-erp-system' ||
     process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID !== 'zarqa-staging' ||
     firebaseConfig.storageBucket !== 'zarqa-erp-system-staging')) {
  throw new Error('Staging Firebase resources are not configured correctly.');
}

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

// App Check must start before Auth, Firestore, or Storage send a request, and
// only once per page (Fast Refresh re-runs this module). It needs a browser,
// so server rendering skips it; the Admin SDK on the server is exempt.
const siteKey = appCheckSiteKey({
  environment: process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT,
  useEmulator: process.env.NEXT_PUBLIC_USE_EMULATOR,
  siteKey: process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY,
});
const globalForAppCheck = globalThis as unknown as { __zarqaAppCheckStarted?: boolean };
if (siteKey && typeof window !== 'undefined' && !globalForAppCheck.__zarqaAppCheckStarted) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  globalForAppCheck.__zarqaAppCheckStarted = true;
}

const auth: Auth = getAuth(app);
const databaseId = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
const db: Firestore = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
const storage: FirebaseStorage = getStorage(app);
const functions: Functions = getFunctions(app, 'us-central1');

// Emulator connections must only ever run once, even across Fast Refresh
// reloads in dev — otherwise the SDK throws on the second connect() call.
const globalForEmulator = globalThis as unknown as { __zarqaEmulatorConnected?: boolean };

if (process.env.NEXT_PUBLIC_USE_EMULATOR === 'true' && !globalForEmulator.__zarqaEmulatorConnected) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  globalForEmulator.__zarqaEmulatorConnected = true;
}

export { app, auth, db, storage, functions };
