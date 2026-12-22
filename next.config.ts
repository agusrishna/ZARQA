import { readFileSync } from 'node:fs';
import type { NextConfig } from "next";
import { LEGAL_DRAFT } from './lib/legal/business';
import { isProductionBuild, productionEnvironment } from './lib/productionEnvironment';
import { sellerHostRedirects } from './lib/sellerHost';
import { noIndexHeaders } from './lib/site';

const APPROVED_STAGING_PROJECT = 'zarqa-erp-system';
const APPROVED_STAGING_DATABASE = 'zarqa-staging';
const APPROVED_STAGING_BUCKET = 'zarqa-erp-system-staging';
const APPROVED_STAGING_FUNCTIONS_PREFIX = 'zarqa-staging';

function stagingEnvironment(): NextConfig['env'] {
  const { projects } = JSON.parse(readFileSync('.firebaserc', 'utf8'));
  const web = JSON.parse(process.env.FIREBASE_WEBAPP_CONFIG ?? '{}');
  const admin = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}');
  if (projects?.staging !== APPROVED_STAGING_PROJECT ||
      projects?.default !== projects.staging ||
      web.projectId !== APPROVED_STAGING_PROJECT ||
      admin.projectId !== APPROVED_STAGING_PROJECT) {
    throw new Error('App Hosting and Firebase must agree on the approved staging project.');
  }
  if (process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT !== 'staging' ||
      process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID !== APPROVED_STAGING_DATABASE ||
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET !== APPROVED_STAGING_BUCKET ||
      process.env.NEXT_PUBLIC_FUNCTIONS_PREFIX !== APPROVED_STAGING_FUNCTIONS_PREFIX) {
    throw new Error('Staging database, storage bucket, and functions prefix must be explicitly configured.');
  }
  // Without it snap.js is not loaded and buyers cannot open the payment window.
  const midtransClientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY?.trim();
  if (!midtransClientKey) {
    throw new Error('Set NEXT_PUBLIC_MIDTRANS_CLIENT_KEY (Midtrans Sandbox Client Key) for staging.');
  }
  const appCheckSiteKey = process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY?.trim();
  if (!appCheckSiteKey) {
    throw new Error('The project enforces App Check; set NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY for staging.');
  }
  if (![web.apiKey, web.appId, web.authDomain].every(value => typeof value === 'string' && value.length > 0)) {
    throw new Error('Link the App Hosting staging backend to a Firebase Web App.');
  }
  return {
    NEXT_PUBLIC_ZARQA_ENVIRONMENT: 'staging',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: web.projectId,
    NEXT_PUBLIC_FIREBASE_API_KEY: web.apiKey,
    NEXT_PUBLIC_FIREBASE_APP_ID: web.appId,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: web.authDomain,
    NEXT_PUBLIC_FIREBASE_DATABASE_ID: APPROVED_STAGING_DATABASE,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: APPROVED_STAGING_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: web.messagingSenderId ?? '',
    NEXT_PUBLIC_FUNCTIONS_PREFIX: APPROVED_STAGING_FUNCTIONS_PREFIX,
    NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: appCheckSiteKey,
    NEXT_PUBLIC_USE_EMULATOR: 'false',
    NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION: 'false',
    NEXT_PUBLIC_MIDTRANS_CLIENT_KEY: midtransClientKey,
  };
}

function deployedEnvironment(): NextConfig {
  if (isProductionBuild(process.env)) {
    const stagingSettings = readFileSync('apphosting.staging.yaml', 'utf8');
    return { env: productionEnvironment({ env: process.env, stagingSettings, legalDraft: LEGAL_DRAFT }) };
  }
  return process.env.ZARQA_APP_ENVIRONMENT === 'staging' ? { env: stagingEnvironment() } : {};
}

const nextConfig: NextConfig = {
  async redirects() {
    return sellerHostRedirects();
  },

  async headers() {
    return noIndexHeaders();
  },

  ...deployedEnvironment(),

  images: {
    // Photos uploaded to the local Storage emulator are not on an allowed host.
    unoptimized: process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_USE_EMULATOR === 'true',
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "storage.googleapis.com" },
    ],
  },
};

export default nextConfig;
