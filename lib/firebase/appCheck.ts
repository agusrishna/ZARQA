// The Firebase project enforces App Check for Auth, Firestore and Storage for
// every app it hosts, so a deployed ZARQA client without a token is refused
// (sign-up fails with auth/firebase-app-check-token-is-invalid). Emulators do
// not enforce App Check and local dev has no registered key.
export type AppCheckSettings = {
  environment?: string;
  useEmulator?: string;
  siteKey?: string;
};

export function appCheckSiteKey({ environment, useEmulator, siteKey }: AppCheckSettings): string | null {
  if (useEmulator === 'true') return null;
  const key = siteKey?.trim();
  if (key) return key;
  if (environment === 'staging') {
    throw new Error('Set NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY for the staging Web App.');
  }
  return null;
}
