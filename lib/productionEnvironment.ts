const PROJECT = 'zarqa-webshop';

export type ProductionInput = {
  env: Record<string, string | undefined>;
  /** Text of apphosting.staging.yaml, whose public keys must not be reused. */
  stagingSettings: string;
  legalDraft: boolean;
};

/** App Hosting names the project it builds for. Production settings and that project only go together. */
export function isProductionBuild(env: ProductionInput['env']): boolean {
  // The running server keeps the values of its build; only builds are checked.
  if (env.K_SERVICE) return false;
  const projects = [env.FIREBASE_WEBAPP_CONFIG, env.FIREBASE_CONFIG].map((value) => JSON.parse(value || '{}').projectId);
  const production = env.ZARQA_APP_ENVIRONMENT === 'production';
  if (!production && projects.includes(PROJECT)) {
    throw new Error('Builds for zarqa-webshop must set ZARQA_APP_ENVIRONMENT=production.');
  }
  return production;
}

/** Public settings of the production web. Anything missing or meant for testing stops the build. */
export function productionEnvironment({ env, stagingSettings, legalDraft }: ProductionInput): Record<string, string> {
  const web = JSON.parse(env.FIREBASE_WEBAPP_CONFIG || '{}');
  const admin = JSON.parse(env.FIREBASE_CONFIG || '{}');
  if (web.projectId !== PROJECT || admin.projectId !== PROJECT) {
    throw new Error('Production must be built by App Hosting in zarqa-webshop.');
  }
  if (![web.apiKey, web.appId, web.authDomain, web.storageBucket].every((value) => typeof value === 'string' && value)) {
    throw new Error('Link the production backend to a Firebase Web App with a Storage bucket.');
  }
  if (env.NEXT_PUBLIC_USE_EMULATOR === 'true') throw new Error('Production cannot use the emulators.');
  if (env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || env.NEXT_PUBLIC_FUNCTIONS_PREFIX) {
    throw new Error('Production uses the default database and Functions without a prefix.');
  }

  const required = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`Set ${name} in apphosting.production.yaml.`);
    if (stagingSettings.includes(value)) throw new Error(`${name} is the staging value.`);
    return value;
  };
  const appCheckSiteKey = required('NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY');
  const midtransClientKey = required('NEXT_PUBLIC_MIDTRANS_CLIENT_KEY');
  if (!midtransClientKey.startsWith('Mid-client-')) throw new Error('NEXT_PUBLIC_MIDTRANS_CLIENT_KEY must be a live client key.');
  const site = new URL(required('NEXT_PUBLIC_SITE_URL'));
  if (site.protocol !== 'https:' || site.hostname === 'localhost') throw new Error('NEXT_PUBLIC_SITE_URL must be the https:// address of the shop.');
  if (legalDraft) throw new Error('Approve the privacy policy and terms first (LEGAL_DRAFT in lib/legal/business.ts).');

  return {
    NEXT_PUBLIC_ZARQA_ENVIRONMENT: 'production',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: web.projectId,
    NEXT_PUBLIC_FIREBASE_API_KEY: web.apiKey,
    NEXT_PUBLIC_FIREBASE_APP_ID: web.appId,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: web.authDomain,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: web.storageBucket,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: web.messagingSenderId ?? '',
    NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: appCheckSiteKey,
    NEXT_PUBLIC_USE_EMULATOR: 'false',
    NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION: 'true',
    NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: midtransClientKey,
    NEXT_PUBLIC_SITE_URL: site.origin,
  };
}
