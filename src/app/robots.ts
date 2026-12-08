import type { MetadataRoute } from 'next';

// Without this file, /robots.txt fell through to the public-profile route
// (/[username]) and rendered a dynamic 404 page, database lookup included,
// every time a crawler asked for it. Personal site: keep crawlers out.
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: '/' }
  };
}
