import type { MetadataRoute } from 'next';

// Lets the shop sit on the Home Screen, which iPhone needs before it allows push notices.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ZARQA', short_name: 'ZARQA', description: 'Toko busana ZARQA', lang: 'id',
    start_url: '/', scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#155448',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
