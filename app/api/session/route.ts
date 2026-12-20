import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';
import { InvalidSessionRequest, isSameOriginMutation, readSessionIdToken } from '@/lib/auth/sessionRequest';

const SESSION_COOKIE_NAME = '__session';
const EXPIRES_IN_MS = 5 * 24 * 60 * 60 * 1000; // 5 days

export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin is not allowed' }, { status: 403 });
  }
  let idToken: string;
  try {
    idToken = await readSessionIdToken(req);
  } catch (error) {
    if (error instanceof InvalidSessionRequest) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  try {
    // Verifies the token's signature before minting a session cookie, so a
    // forged/expired token can never establish a session.
    await adminAuth.verifyIdToken(idToken);
    const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn: EXPIRES_IN_MS });

    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
      maxAge: EXPIRES_IN_MS / 1000,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'Invalid ID token' }, { status: 401 });
  }
}

export async function DELETE(req: Request) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin is not allowed' }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
