import { readFileSync } from 'node:fs';
import type { NextConfig } from "next";

function stagingEnvironment(): NextConfig['env'] {
  const { projects } = JSON.parse(readFileSync('.firebaserc', 'utf8'));
  const web = JSON.parse(process.env.FIREBASE_WEBAPP_CONFIG ?? '{}');
  const admin = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}');
  if (!projects?.staging || projects.staging === projects.default || projects.staging.startsWith('demo-') ||
      web.projectId !== projects.staging || admin.projectId !== projects.staging) {
    throw new Error('App Hosting and Firebase must agree on a separate staging project.');
  }
  if (![web.apiKey, web.appId, web.authDomain, web.storageBucket].every(value => typeof value === 'string' && value.length > 0)) {
    throw new Error('Link the App Hosting staging backend to a Firebase Web App.');
  }
  return {
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: web.projectId,
    NEXT_PUBLIC_FIREBASE_API_KEY: web.apiKey,
    NEXT_PUBLIC_FIREBASE_APP_ID: web.appId,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: web.authDomain,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: web.storageBucket,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: web.messagingSenderId ?? '',
    NEXT_PUBLIC_USE_EMULATOR: 'false',
    NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION: 'false',
  };
}

const nextConfig: NextConfig = {
  ...(process.env.ZARQA_APP_ENVIRONMENT === 'staging' ? { env: stagingEnvironment() } : {}),

  images: {
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "storage.googleapis.com" },
    ],
  },
};

export default nextConfig;
