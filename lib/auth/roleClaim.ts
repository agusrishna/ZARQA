export function roleClaimForEnvironment(environment: string | undefined): 'zarqa_role' | 'zarqa_staging_role' {
  return environment === 'staging' ? 'zarqa_staging_role' : 'zarqa_role';
}

export function rolesClaimForEnvironment(environment: string | undefined): 'zarqa_roles' | 'zarqa_staging_roles' {
  return environment === 'staging' ? 'zarqa_staging_roles' : 'zarqa_roles';
}

import type { UserRole } from '@/lib/types/stats';

const STAFF_ROLES = new Set<string>([
  'owner', 'operations', 'warehouse_manager', 'warehouse_staff', 'customer_support',
  'catalog_manager', 'marketing', 'finance', 'returns_manager',
]);

export function effectiveRoles(claims: Record<string, unknown>, environment: string | undefined): UserRole[] {
  const value = claims[rolesClaimForEnvironment(environment)];
  if (Array.isArray(value)) return value.filter((role): role is UserRole => typeof role === 'string' && STAFF_ROLES.has(role));
  const legacy = claims[roleClaimForEnvironment(environment)];
  return typeof legacy === 'string' && STAFF_ROLES.has(legacy) ? [legacy as UserRole] : [];
}

// True when the profile Functions wrote lists other staff roles than the token carries,
// so the token should be refreshed. A profile without a roles list is not compared.
export function profileRolesChanged(profileRoles: unknown, tokenRoles: UserRole[]): boolean {
  if (!Array.isArray(profileRoles)) return false;
  const profile = profileRoles.filter((role): role is UserRole => typeof role === 'string' && STAFF_ROLES.has(role)).sort();
  const token = [...tokenRoles].sort();
  return profile.length !== token.length || profile.some((role, i) => role !== token[i]);
}
