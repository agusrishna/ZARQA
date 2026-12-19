const APPROVED_STAGING_FUNCTIONS_PREFIX = 'zarqa-staging';
const PREFIX_PATTERN = /^[a-z](?:[a-z0-9-]*[a-z0-9])?$/;

const rawPrefix = process.env.NEXT_PUBLIC_FUNCTIONS_PREFIX?.trim() ?? '';

if (process.env.NEXT_PUBLIC_ZARQA_ENVIRONMENT === 'staging' &&
    rawPrefix !== APPROVED_STAGING_FUNCTIONS_PREFIX) {
  throw new Error('Staging functions prefix must be zarqa-staging.');
}

if (rawPrefix && (rawPrefix.length > 30 || !PREFIX_PATTERN.test(rawPrefix))) {
  throw new Error('Invalid NEXT_PUBLIC_FUNCTIONS_PREFIX value.');
}

export function functionName(name: string): string {
  return rawPrefix ? `${rawPrefix}-${name}` : name;
}
