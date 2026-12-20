export interface StorefrontHome {
  heroTitle: string;
  heroBody: string;
  heroCta: string;
  heroHref: '/kategori' | '/search';
}

export const DEFAULT_STOREFRONT_HOME: StorefrontHome = {
  heroTitle: 'Pilihan yang terasa tepat, setiap hari.',
  heroBody: 'Jelajahi busana ZARQA dengan detail ukuran yang jelas dan pengalaman belanja yang tenang.',
  heroCta: 'Jelajahi koleksi',
  heroHref: '/kategori',
};

export function parseStorefrontHome(value: unknown): StorefrontHome {
  if (!value || typeof value !== 'object') return DEFAULT_STOREFRONT_HOME;
  const data = value as Record<string, unknown>;
  return {
    heroTitle: typeof data.heroTitle === 'string' && data.heroTitle.trim() && data.heroTitle.length <= 80
      ? data.heroTitle.trim() : DEFAULT_STOREFRONT_HOME.heroTitle,
    heroBody: typeof data.heroBody === 'string' && data.heroBody.trim() && data.heroBody.length <= 180
      ? data.heroBody.trim() : DEFAULT_STOREFRONT_HOME.heroBody,
    heroCta: typeof data.heroCta === 'string' && data.heroCta.trim() && data.heroCta.length <= 36
      ? data.heroCta.trim() : DEFAULT_STOREFRONT_HOME.heroCta,
    heroHref: data.heroHref === '/search' ? '/search' : '/kategori',
  };
}
