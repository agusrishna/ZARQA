import { getActiveProducts } from '@/lib/data/products';

/**
 * The shop's active products for browsing and search. Read once a minute and
 * shared by every visitor, instead of once per visit from each browser.
 */
export const dynamic = 'force-dynamic';

const KEEP_MS = process.env.NEXT_PUBLIC_USE_EMULATOR === 'true' ? 0 : 60_000;
const DESCRIPTION_CHARS = 600; // Enough for search; the product page has all of it.
let cached: { at: number; body: Promise<string> } | null = null;

async function read() {
  const products = await getActiveProducts();
  // Times are seconds, as browsers read them from the database.
  return JSON.stringify(products.map((p) => ({
    ...p, description: (p.description ?? '').slice(0, DESCRIPTION_CHARS),
    createdAt: Math.floor(p.createdAt / 1000), updatedAt: Math.floor(p.updatedAt / 1000),
  })));
}

export async function GET() {
  const now = Date.now();
  if (!cached || now - cached.at >= KEEP_MS) cached = { at: now, body: read() };
  const current = cached;
  try {
    return new Response(await current.body, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': KEEP_MS ? 'public, max-age=0, s-maxage=60' : 'no-store' },
    });
  } catch (error) {
    if (cached === current) cached = null;
    console.error('catalog', error);
    return new Response('[]', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
