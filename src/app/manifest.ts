import type { MetadataRoute } from 'next';

// Installing the site (Android: Chrome menu, "Add to home screen") puts
// PriceTracker in the share sheet. A shared shop page opens /track.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'PriceTracker',
    short_name: 'PriceTracker',
    description: 'Track Australian shop prices for the products you care about',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#eef3f0',
    theme_color: '#eef3f0',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    shortcuts: [
      {
        name: 'At a shop',
        short_name: 'At a shop',
        url: '/today',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }]
      },
      {
        name: 'Compare',
        short_name: 'Compare',
        url: '/compare',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }]
      },
      {
        name: 'Add item',
        short_name: 'Add item',
        url: '/add',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }]
      },
      {
        name: 'Price watch',
        short_name: 'Watch',
        url: '/watch',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }]
      }
    ],
    share_target: {
      action: '/track',
      method: 'GET',
      params: { title: 'title', text: 'text', url: 'url' }
    }
  };
}
