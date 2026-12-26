import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './passwordChange';
import { normalizeUsername, validateUsername } from './username';

export const USERNAME_INVALID_MESSAGE =
  'Use 3 to 30 letters, numbers or hyphens. Start and end with a letter or number.';
export const PASSWORD_SHORT_MESSAGE = 'Use at least 8 characters.';
export const PASSWORD_LONG_MESSAGE = 'Use no more than 72 characters.';

export function getUsernameValidityMessage(rawValue: string, allowAdmin: boolean): string {
  if (!rawValue) return '';
  if (rawValue !== rawValue.trim()) return USERNAME_INVALID_MESSAGE;
  const error = validateUsername(normalizeUsername(rawValue), allowAdmin);
  if (!error) return '';
  if (error === 'That username is reserved.') return error;
  return USERNAME_INVALID_MESSAGE;
}

export function getPasswordValidityMessage(
  rawValue: string,
  requireMinLength: boolean
): string {
  if (!rawValue) return '';
  if (requireMinLength && rawValue.length < PASSWORD_MIN_LENGTH) {
    return PASSWORD_SHORT_MESSAGE;
  }
  if (rawValue.length > PASSWORD_MAX_LENGTH) {
    return PASSWORD_LONG_MESSAGE;
  }
  return '';
}

export function readCapsLock(event: {
  getModifierState?: (key: 'CapsLock') => boolean;
}): boolean {
  return typeof event.getModifierState === 'function'
    ? event.getModifierState('CapsLock')
    : false;
}

export const EMAIL_MAX_LENGTH = 254;
export const EMAIL_INVALID_MESSAGE = 'Enter a valid email address.';

export function validateEmailAddress(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > EMAIL_MAX_LENGTH || /\s/.test(email)) {
    return EMAIL_INVALID_MESSAGE;
  }
  const parts = email.split('@');
  if (parts.length !== 2) return EMAIL_INVALID_MESSAGE;
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return EMAIL_INVALID_MESSAGE;
  }
  if (!domain || !domain.includes('.') || domain.includes('..')) {
    return EMAIL_INVALID_MESSAGE;
  }
  const labels = domain.split('.');
  if (labels.some((label) => !label || label.startsWith('-') || label.endsWith('-') || !/^[a-z0-9-]+$/.test(label))) {
    return EMAIL_INVALID_MESSAGE;
  }
  const tld = labels[labels.length - 1];
  if (!/^[a-z][a-z0-9-]{1,23}$/.test(tld)) {
    return EMAIL_INVALID_MESSAGE;
  }
  return null;
}

export function validateTimezone(raw: unknown): string {
  if (typeof raw !== 'string') return 'Australia/Sydney';
  const tz = raw.trim();
  if (!tz || tz.length > 64) return 'Australia/Sydney';
  try {
    new Intl.DateTimeFormat('en-AU', { timeZone: tz });
    return tz;
  } catch {
    return 'Australia/Sydney';
  }
}

export type PasswordStrength = {
  level: 'empty' | 'weak' | 'fair' | 'strong';
  label: string;
  score: 0 | 1 | 2 | 3;
};

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return { level: 'empty', label: '', score: 0 };
  }
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return { level: 'weak', label: 'Use 8–72 characters', score: 1 };
  }
  let classes = 0;
  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/\d/.test(password)) classes += 1;
  if (/[^A-Za-z0-9]/.test(password)) classes += 1;
  if (password.length >= 15 || (password.length >= 12 && classes >= 2)) {
    return { level: 'strong', label: 'Strong password', score: 3 };
  }
  return { level: 'fair', label: 'Good — 12+ characters is stronger', score: 2 };
}

/** Where to go after signing in: same-site paths only, never another site. */
export function safeNextPath(value: string | null | undefined): string {
  if (
    typeof value !== 'string' ||
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001f\u007f]/.test(value) ||
    value.includes('\\')
  ) {
    return '/';
  }
  try {
    const parsed = new URL(value, 'https://pt.invalid');
    if (
      parsed.origin !== 'https://pt.invalid' ||
      !parsed.pathname.startsWith('/') ||
      parsed.pathname.startsWith('//')
    ) {
      return '/';
    }
    const out = parsed.pathname + parsed.search + parsed.hash;
    if (!out.startsWith('/') || out.startsWith('//')) return '/';
    if (new URL(out, 'https://pt.invalid').origin !== 'https://pt.invalid') return '/';
    return out;
  } catch {
    return '/';
  }
}

export function buildAuthSwitchHref(
  target: '/login' | '/register',
  nextPath?: string | null
): string {
  if (!nextPath) return target;
  const safe = safeNextPath(nextPath);
  return safe && safe !== '/' ? `${target}?next=${encodeURIComponent(safe)}` : target;
}

const SKIP_SIGNIN_RETURN_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/unsubscribe'
]);

/** Build a /login link from the current page so sign-in returns there instead of /. */
export function buildSignInHref(
  pathname: string | null | undefined,
  search?: string | null
): string {
  const path = (pathname ?? '').trim();
  // Already on an auth page: keep a safe ?next= so the header Sign in link
  // does not drop the page the visitor was trying to open.
  if (path === '/login' || path === '/register') {
    const params = new URLSearchParams((search ?? '').replace(/^\?/, ''));
    const existing = params.get('next');
    return buildAuthSwitchHref('/login', existing);
  }
  if (!path || SKIP_SIGNIN_RETURN_PATHS.has(path) || path === '/preview' || path.startsWith('/preview/')) {
    return '/login';
  }
  const cleanSearch = (search ?? '').replace(/^\?/, '').trim();
  const full = cleanSearch ? `${path}?${cleanSearch}` : path;
  return buildAuthSwitchHref('/login', full);
}

/** Rebuild a page path with whitelisted query params for requireViewer(returnTo). */
export function returnPathWithParams(
  pathname: string,
  params: Record<string, string | string[] | undefined>,
  allowedKeys: readonly string[]
): string {
  const query = new URLSearchParams();
  for (const key of allowedKeys) {
    const raw = params[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === 'string' && value.trim() !== '') {
      query.set(key, value);
    }
  }
  const qs = query.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
