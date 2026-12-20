import { NextResponse, type NextRequest } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';

export const config = {
  matcher: ['/seller/:path*'],
};

const STAFF_ROLES = new Set(['owner', 'warehouse_manager']);

export async function proxy(req: NextRequest) {
  const sessionCookie = req.cookies.get('__session')?.value;

  if (!sessionCookie) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  try {
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    const role = decoded.zarqa_role as string | undefined;

    if (!role || !STAFF_ROLES.has(role)) {
      return NextResponse.redirect(new URL('/', req.url));
    }

    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL('/login', req.url));
  }
}
