export function roleClaimForEnvironment(environment: string | undefined): 'zarqa_role' | 'zarqa_staging_role' {
  return environment === 'staging' ? 'zarqa_staging_role' : 'zarqa_role';
}
