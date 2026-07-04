import { useAuth } from '@/lib/auth/AuthProvider';
import type { UserRole } from '@/lib/types/stats';

export function useRole(): { role: UserRole | null; isStaff: boolean; isOwner: boolean; loading: boolean } {
  const { role, loading } = useAuth();
  return {
    role,
    loading,
    isStaff: role === 'owner' || role === 'warehouse_manager',
    isOwner: role === 'owner',
  };
}
