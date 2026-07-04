import { NextResponse, type NextRequest } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';

export const config = {
  matcher: ['/seller/:path*'],
  runtime: 'nodejs',
};

const STAFF_ROLES = new Set(['owner', 'warehouse_manager']);

export async function middleware(req: NextRequest) {
  const sessionCookie = req.cookies.get('__session')?.value;

  if (!sessionCookie) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  try {
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    const role = decoded.role as string | undefined;

    if (!role || !STAFF_ROLES.has(role)) {
      return NextResponse.redirect(new URL('/', req.url));
    }

    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL('/login', req.url));
  }
}
