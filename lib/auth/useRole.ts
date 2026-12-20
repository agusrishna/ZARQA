import { useAuth } from '@/lib/auth/AuthProvider';
import type { UserRole } from '@/lib/types/stats';

export function useRole(): { role: UserRole | null; roles: UserRole[]; hasRole: (...roles: UserRole[]) => boolean; isStaff: boolean; isOwner: boolean; loading: boolean } {
  const { role, roles, loading } = useAuth();
  const isOwner = roles.includes('owner');
  return {
    role,
    roles,
    hasRole: (...allowed) => isOwner || allowed.some((allowedRole) => roles.includes(allowedRole)),
    loading,
    isStaff: roles.length > 0,
    isOwner,
  };
}
