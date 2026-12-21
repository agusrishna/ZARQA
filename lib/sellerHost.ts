// seller.<domain> opens the Seller Center. The App Hosting proxy may pass the
// public host only in x-forwarded-host, so both headers are matched. Only the
// root path moves; /login, assets and /seller itself work on either host.
export const SELLER_HOST_PATTERN = 'seller\\..+';

export function sellerHostRedirects() {
  return (['host', 'x-forwarded-host'] as const).map((key) => ({
    source: '/',
    has: key === 'host'
      ? [{ type: 'host' as const, value: SELLER_HOST_PATTERN }]
      : [{ type: 'header' as const, key, value: SELLER_HOST_PATTERN }],
    destination: '/seller',
    permanent: false,
  }));
}
