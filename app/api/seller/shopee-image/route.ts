import { NextResponse, type NextRequest } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';
import { effectiveRoles } from '@/lib/auth/roleClaim';
import { PRODUCT_IMAGE_ROLES, ShopeeImageError, fetchShopeeImage } from '@/lib/seller/shopeeImageFetch';

// GET /api/seller/shopee-image?url=<Shopee CDN image>
// Shopee's CDN does not allow the browser to read images from another site,
// so the Seller Center fetches them here and uploads them to Storage itself.
export async function GET(req: NextRequest) {
  const sessionCookie = req.cookies.get('__session')?.value;
  if (!sessionCookie) return NextResponse.json({ error: 'Masuk dulu.' }, { status: 401 });
  try {
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    const roles = effectiveRoles(decoded, process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT);
    if (!roles.some((role) => PRODUCT_IMAGE_ROLES.has(role))) {
      return NextResponse.json({ error: 'Tidak boleh mengubah gambar produk.' }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: 'Sesi berakhir. Masuk lagi.' }, { status: 401 });
  }

  try {
    const { bytes, contentType } = await fetchShopeeImage(req.nextUrl.searchParams.get('url') ?? '');
    return new NextResponse(bytes as BodyInit, {
      headers: { 'content-type': contentType, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
    });
  } catch (error) {
    if (error instanceof ShopeeImageError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: 'Gambar Shopee tidak dapat diambil.' }, { status: 502 });
  }
}
