import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { DEFAULT_STOREFRONT_HOME, parseStorefrontHome, type StorefrontHome } from '@/lib/storefront/home';

export async function getStorefrontHome(): Promise<StorefrontHome> {
  try {
    const snapshot = await adminDb.collection('zarqa_storefront').doc('home').get();
    return snapshot.exists ? parseStorefrontHome(snapshot.data()) : DEFAULT_STOREFRONT_HOME;
  } catch {
    return DEFAULT_STOREFRONT_HOME;
  }
}
