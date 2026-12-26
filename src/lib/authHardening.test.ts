import { describe, expect, it } from 'vitest';

import {
  buildAuthSwitchHref,
  EMAIL_INVALID_MESSAGE,
  evaluatePasswordStrength,
  validateEmailAddress,
  validateTimezone
} from './authValidation';
import { validateUsername } from './username';

describe('validateEmailAddress', () => {
  it('accepts valid email addresses', () => {
    expect(validateEmailAddress('shopper@example.com')).toBeNull();
    expect(validateEmailAddress('user.name+deals@sub.domain.au')).toBeNull();
  });

  it('rejects empty, malformed, and overly long emails', () => {
    expect(validateEmailAddress('')).toBe(EMAIL_INVALID_MESSAGE);
    expect(validateEmailAddress('not-an-email')).toBe(EMAIL_INVALID_MESSAGE);
    expect(validateEmailAddress('user@domain')).toBe(EMAIL_INVALID_MESSAGE);
    expect(validateEmailAddress('bad email@example.com')).toBe(EMAIL_INVALID_MESSAGE);
    expect(validateEmailAddress(`${'a'.repeat(245)}@example.com`)).toBe(EMAIL_INVALID_MESSAGE);
  });
});

describe('validateTimezone', () => {
  it('keeps valid IANA timezones and falls back for invalid inputs', () => {
    expect(validateTimezone('Australia/Perth')).toBe('Australia/Perth');
    expect(validateTimezone('UTC')).toBe('UTC');
    expect(validateTimezone('Not/A_Zone')).toBe('Australia/Sydney');
    expect(validateTimezone('')).toBe('Australia/Sydney');
    expect(validateTimezone(null)).toBe('Australia/Sydney');
  });
});

describe('evaluatePasswordStrength', () => {
  it('scores password strength consistently', () => {
    expect(evaluatePasswordStrength('')).toEqual({
      level: 'empty',
      label: '',
      score: 0
    });
    expect(evaluatePasswordStrength('short')).toMatchObject({ level: 'weak', score: 1 });
    expect(evaluatePasswordStrength('a'.repeat(73))).toMatchObject({ level: 'weak', score: 1 });
    expect(evaluatePasswordStrength('abcdefgh')).toMatchObject({ level: 'fair', score: 2 });
    expect(evaluatePasswordStrength('Timber2026')).toMatchObject({ level: 'fair', score: 2 });
    expect(evaluatePasswordStrength('aaaaaaaaaaaaaaa')).toMatchObject({ level: 'strong', score: 3 });
    expect(evaluatePasswordStrength('Timber-2026!Shopper')).toMatchObject({
      level: 'strong',
      score: 3
    });
  });
});

describe('buildAuthSwitchHref', () => {
  it('preserves safe relative next destinations when switching between login and register', () => {
    expect(buildAuthSwitchHref('/register', '/account')).toBe(
      '/register?next=%2Faccount'
    );
    expect(buildAuthSwitchHref('/login', '/deals?tab=eat')).toBe(
      '/login?next=%2Fdeals%3Ftab%3Deat'
    );
  });

  it('drops empty, root, or unsafe next destinations', () => {
    expect(buildAuthSwitchHref('/login', '')).toBe('/login');
    expect(buildAuthSwitchHref('/login', '/')).toBe('/login');
    expect(buildAuthSwitchHref('/register', 'https://evil.example')).toBe('/register');
    expect(buildAuthSwitchHref('/register', '//evil.example')).toBe('/register');
  });
});

describe('validateUsername hardening', () => {
  it('rejects newly reserved route handles and consecutive hyphens for regular users', () => {
    for (const handle of [
      'eat',
      'fuel',
      'profile',
      'today',
      'users',
      'collection',
      'track',
      'comparisons',
      'worth-a-look'
    ]) {
      expect(validateUsername(handle)).not.toBeNull();
    }
    expect(validateUsername('two--hyphens')).not.toBeNull();
    expect(validateUsername('valid-shopper-7')).toBeNull();
  });

  it('allows admin overrides when explicitly permitted', () => {
    expect(validateUsername('two--hyphens', true)).toBeNull();
    expect(validateUsername('admin', true)).toBeNull();
  });
});
