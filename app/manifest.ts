import type { MetadataRoute } from 'next'

// Zome installed on a phone's home screen: opens full screen, with the pink
// mark as its icon (Android shapes the maskable one to its circle or squircle).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Zome',
    short_name: 'Zome',
    description: 'Your Care Purse, ready when care is.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#F2F0E9',
    theme_color: '#F2F0E9',
    categories: ['finance', 'health'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Add money', short_name: 'Add money', url: '/?fund=1', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'Receipts', short_name: 'Receipts', url: '/receipts', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    ],
  }
}
