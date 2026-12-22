import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { MAX_CAMPAIGNS_SHOWN, activeCampaign, parseCampaign, type HomeCampaign } from '@/lib/storefront/campaigns';
import { DEFAULT_STOREFRONT_HOME, parseStorefrontHome, type StorefrontHome } from '@/lib/storefront/home';

export async function getStorefrontHome(): Promise<StorefrontHome> {
  try {
    const snapshot = await adminDb.collection('zarqa_storefront').doc('home').get();
    return snapshot.exists ? parseStorefrontHome(snapshot.data()) : DEFAULT_STOREFRONT_HOME;
  } catch {
    return DEFAULT_STOREFRONT_HOME;
  }
}

export async function getCampaign(id: string): Promise<HomeCampaign | null> {
  // The id comes from the address, so it is checked before it names a document.
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const snapshot = await adminDb.collection('zarqa_storefront').doc('home').collection('campaigns').doc(id).get();
  return snapshot.exists ? parseCampaign(id, snapshot.data()) : null;
}

// Campaigns that have not ended yet, soonest end first; the one that started last wins.
export async function getLiveCampaign(nowSeconds = Math.floor(Date.now() / 1000)): Promise<HomeCampaign | null> {
  try {
    const snapshot = await adminDb.collection('zarqa_storefront').doc('home').collection('campaigns')
      .where('endsAt', '>', Timestamp.fromMillis(nowSeconds * 1000))
      .orderBy('endsAt')
      .limit(MAX_CAMPAIGNS_SHOWN)
      .get();
    const campaigns = snapshot.docs
      .map((d) => parseCampaign(d.id, d.data()))
      .filter((c): c is HomeCampaign => c !== null);
    return activeCampaign(campaigns, nowSeconds);
  } catch {
    return null;
  }
}
