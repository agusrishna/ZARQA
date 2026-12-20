'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { auth } from '@/lib/firebase/client';
import type { UserRole } from '@/lib/types/stats';
import { roleClaimForEnvironment } from '@/lib/auth/roleClaim';

interface AuthState {
  user: User | null;
  role: UserRole | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ user: null, role: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, role: null, loading: true });

  useEffect(() => {
    return onIdTokenChanged(auth, async (user) => {
      if (!user) {
        setState({ user: null, role: null, loading: false });
        return;
      }
      const tokenResult = await user.getIdTokenResult();
      const roleClaim = roleClaimForEnvironment(process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT);
      const role = (tokenResult.claims[roleClaim] as UserRole | undefined) ?? null;

      // Keep the server-verified session cookie (used by middleware/layouts)
      // in sync with the client's current ID token.
      const idToken = await user.getIdToken();
      fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }).catch(() => {});

      setState({ user, role, loading: false });
    });
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
