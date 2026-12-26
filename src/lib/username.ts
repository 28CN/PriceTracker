const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;

export const RESERVED_USERNAMES = new Set([
  'about',
  'account',
  'activity',
  'add',
  'admin',
  'api',
  'auth',
  'collection',
  'compare',
  'comparisons',
  'contact',
  'deals',
  'demo',
  'eat',
  'extension',
  'favicon',
  'forgot-password',
  'fuel',
  'help',
  'icon',
  'insights',
  'install',
  'login',
  'logout',
  'manage',
  'manifest',
  'me',
  'preview',
  'privacy',
  'profile',
  'register',
  'reset-password',
  'robots',
  'scan',
  'security',
  'settings',
  'signup',
  'sitemap',
  'support',
  'terms',
  'today',
  'track',
  'trip',
  'unsubscribe',
  'user',
  'users',
  'verify-email',
  'watch',
  'worth-a-look',
  'www'
]);

export function normalizeUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function syntheticAuthEmail(username: string): string {
  return `${username}@users.invalid`;
}

export function validateUsername(username: string, allowAdmin = false): string | null {
  if (!USERNAME_PATTERN.test(username) || (!allowAdmin && username.includes('--'))) {
    return 'Use 3–30 lowercase letters, numbers or single hyphens.';
  }
  if (RESERVED_USERNAMES.has(username) && !(allowAdmin && username === 'admin')) {
    return 'That username is reserved.';
  }
  return null;
}
