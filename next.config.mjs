/** @type {import('next').NextConfig} */

// Browser security headers for every response. Images come from many shop CDNs
// (https:), the Eat map loads style, tiles and fonts from OpenFreeMap and runs
// its worker from this site, and the browser talks to Supabase for avatars/MFA.
// Next inlines small scripts, so script-src keeps 'unsafe-inline'.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://tiles.openfreemap.org",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests'
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(), geolocation=(self), payment=(), usb=(), browsing-topics=()'
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }
];

const nextConfig = {
  // Keep `next build` from corrupting an active local preview. Next normally
  // writes both dev and production artifacts into `.next`.
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  poweredByHeader: false,
  async redirects() {
    return [{ source: '/favicon.ico', destination: '/favicon.svg', permanent: true }];
  },
  async headers() {
    const publicAssetCache = [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }];
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/s/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }]
      },
      // Static public non-user assets only. Private pages and APIs stay private/no-store.
      { source: '/mascot/:path*', headers: publicAssetCache },
      { source: '/catalogue/:path*', headers: publicAssetCache },
      { source: '/diecast/:path*', headers: publicAssetCache },
      { source: '/eat/logos/:path*', headers: publicAssetCache },
      { source: '/about/:path*', headers: publicAssetCache },
      { source: '/install/:path*', headers: publicAssetCache },
      { source: '/illustrations/:path*', headers: publicAssetCache },
      { source: '/themes/:path*', headers: publicAssetCache },
      { source: '/retailers/:path*', headers: publicAssetCache },
      {
        source: '/eat/stores-perth.json',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }]
      },
      {
        source: '/robots.txt',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }]
      }
    ];
  }
};

export default nextConfig;
