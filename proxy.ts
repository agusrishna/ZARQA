import { NextResponse, type NextRequest } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';
import { effectiveRoles } from '@/lib/auth/roleClaim';

export const config = {
  matcher: ['/seller/:path*'],
};

export async function proxy(req: NextRequest) {
  const sessionCookie = req.cookies.get('__session')?.value;

  if (!sessionCookie) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  try {
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    const roles = effectiveRoles(decoded, process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT);
    if (roles.length === 0) {
      return NextResponse.redirect(new URL('/', req.url));
    }

    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL('/login', req.url));
  }
}
