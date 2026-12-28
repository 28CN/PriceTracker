import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

import { THEME_STORAGE_KEY, THEMES, type ThemeId } from './theme';
import {
  THEME_OWNER_COOKIE,
  THEME_OWNER_COOKIE_MAX_AGE,
  THEME_PREFERENCE_KEY,
  isThemeId,
  parseThemePreference,
  themeBootstrapScript,
  themeOwnerMarker
} from './themePreference';

type SimOptions = {
  cookie?: string;
  localStorage?: Record<string, string>;
  prefersDark?: boolean;
  https?: boolean;
  initialPalette?: string;
};

function runBootstrap(accountTheme: ThemeId | null, owner: string | null, opts: SimOptions = {}) {
  const store = new Map<string, string>(Object.entries(opts.localStorage ?? {}));
  const writtenCookies: string[] = [];
  let currentCookie = opts.cookie ?? '';

  const dataset: Record<string, string> = {};
  if (opts.initialPalette) dataset.palette = opts.initialPalette;
  const style: Record<string, string> = {};
  let headAppendCalls = 0;
  let colorSchemeMeta: { name: string; content: string } | null = null;

  const document = {
    get cookie() {
      return currentCookie;
    },
    set cookie(val: string) {
      writtenCookies.push(val);
      const pair = val.split(';')[0] ?? '';
      currentCookie = currentCookie ? `${currentCookie}; ${pair}` : pair;
    },
    documentElement: { dataset, style },
    head: {
      appendChild(node: { name: string; content: string }) {
        headAppendCalls += 1;
        if (node.name === 'color-scheme') colorSchemeMeta = node;
      }
    },
    querySelector(selector: string) {
      if (selector === 'meta[name="color-scheme"]') return colorSchemeMeta;
      return null;
    },
    createElement() {
      return { name: '', content: '' };
    }
  };

  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    }
  };

  const matchMedia = () => ({ matches: opts.prefersDark === true });
  const location = { protocol: opts.https ? 'https:' : 'http:' };

  const script = themeBootstrapScript(accountTheme, owner);
  vm.runInNewContext(script, { document, localStorage, matchMedia, location });

  return {
    script,
    dataset,
    style,
    headAppendCalls,
    metaContent: (colorSchemeMeta as { name: string; content: string } | null)?.content ?? null,
    storedTheme: store.get(THEME_STORAGE_KEY) ?? null,
    writtenCookies
  };
}

describe('themePreference helpers', () => {
  it('exports expected key, cookie name and 1-year maxAge', () => {
    expect(THEME_PREFERENCE_KEY).toBe('theme');
    expect(THEME_OWNER_COOKIE).toBe('pt_theme_owner');
    expect(THEME_OWNER_COOKIE_MAX_AGE).toBe(31536000);
  });

  it('computes a 16-hex-char sha256 owner marker without exposing the user id', () => {
    const userId = '11111111-2222-4333-8444-555555555555';
    const expected = createHash('sha256').update(userId).digest('hex').slice(0, 16);
    const marker = themeOwnerMarker(userId);
    expect(marker).toBe(expected);
    expect(marker).toMatch(/^[0-9a-f]{16}$/);
    expect(marker).not.toContain(userId);
  });

  it('validates known theme ids strictly', () => {
    for (const option of THEMES) {
      expect(isThemeId(option.id)).toBe(true);
    }
    expect(isThemeId('unknown')).toBe(false);
    expect(isThemeId('')).toBe(false);
    expect(isThemeId('__proto__')).toBe(false);
    expect(isThemeId(null)).toBe(false);
    expect(isThemeId(42)).toBe(false);
  });

  it('parses theme preference from a JSON string or { theme } object and rejects unknown values', () => {
    for (const option of THEMES) {
      expect(parseThemePreference(option.id)).toBe(option.id);
      expect(parseThemePreference({ theme: option.id })).toBe(option.id);
    }
    expect(parseThemePreference('explore')).toBeNull();
    expect(parseThemePreference('reef')).toBeNull();
    expect(parseThemePreference('dusk')).toBeNull();
    expect(parseThemePreference('neon')).toBeNull();
    expect(parseThemePreference({ theme: 'neon' })).toBeNull();
    expect(parseThemePreference({ theme: '__proto__' })).toBeNull();
    expect(parseThemePreference('__proto__')).toBeNull();
    expect(parseThemePreference({})).toBeNull();
    expect(parseThemePreference(['console'])).toBeNull();
    expect(parseThemePreference(null)).toBeNull();
    expect(parseThemePreference(undefined)).toBeNull();
    expect(parseThemePreference(123)).toBeNull();
  });
});

describe('themeBootstrapScript', () => {
  const ownerA = themeOwnerMarker('user-a');
  const ownerB = themeOwnerMarker('user-b');

  it('uses accountTheme when provided, syncs localStorage and sets pt_theme_owner cookie', () => {
    const result = runBootstrap('console', ownerA, {
      localStorage: { [THEME_STORAGE_KEY]: 'light' },
      cookie: `${THEME_OWNER_COOKIE}=${ownerB}`
    });

    expect(result.dataset).toEqual({ theme: 'dark', palette: 'console' });
    expect(result.style.colorScheme).toBe('dark');
    expect(result.headAppendCalls).toBe(0);
    expect(result.metaContent).toBeNull();
    expect(result.storedTheme).toBe('console');
    expect(result.writtenCookies).toHaveLength(1);
    expect(result.writtenCookies[0]).toBe(
      `${THEME_OWNER_COOKIE}=${ownerA}; Path=/; Max-Age=31536000; SameSite=Lax`
    );
  });

  it('adds Secure attribute to pt_theme_owner cookie on https', () => {
    const result = runBootstrap('pop', ownerA, { https: true });
    expect(result.writtenCookies[0]).toBe(
      `${THEME_OWNER_COOKIE}=${ownerA}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`
    );
  });

  it('honours saved system accountTheme over stale localStorage', () => {
    const result = runBootstrap('system', ownerA, {
      localStorage: { [THEME_STORAGE_KEY]: 'bento' },
      initialPalette: 'bento',
      prefersDark: true
    });

    expect(result.dataset).toEqual({ theme: 'system' });
    expect(result.style.colorScheme).toBe('dark');
    expect(result.headAppendCalls).toBe(0);
    expect(result.storedTheme).toBe('system');
  });

  it('ignores localStorage and uses system when signed-in owner differs from cookie owner', () => {
    const result = runBootstrap(null, ownerB, {
      localStorage: { [THEME_STORAGE_KEY]: 'console' },
      cookie: `other=1; ${THEME_OWNER_COOKIE}=${ownerA}; tail=2`,
      prefersDark: false
    });

    expect(result.dataset).toEqual({ theme: 'system' });
    expect(result.style.colorScheme).toBe('light');
    expect(result.headAppendCalls).toBe(0);
    expect(result.storedTheme).toBe('console');
    // The owner cookie is now this account's, so the next page knows whose browser copy it is.
    expect(result.writtenCookies).toHaveLength(1);
  });

  it('falls back to localStorage when signed-in owner has no saved theme and cookie matches or is absent', () => {
    const sameOwner = runBootstrap(null, ownerA, {
      localStorage: { [THEME_STORAGE_KEY]: 'paper' },
      cookie: `${THEME_OWNER_COOKIE}=${ownerA}`
    });
    expect(sameOwner.dataset).toEqual({ theme: 'light', palette: 'paper' });

    const noCookie = runBootstrap(null, ownerA, {
      localStorage: { [THEME_STORAGE_KEY]: 'paper' }
    });
    expect(noCookie.dataset).toEqual({ theme: 'light', palette: 'paper' });
  });

  it('does not confuse another cookie ending in pt_theme_owner', () => {
    const result = runBootstrap(null, ownerB, {
      localStorage: { [THEME_STORAGE_KEY]: 'bento' },
      cookie: `x${THEME_OWNER_COOKIE}=${ownerA}`
    });
    expect(result.dataset).toEqual({ theme: 'light', palette: 'bento' });
  });

  it('uses localStorage as today when signed out and does not clear storage or cookies', () => {
    const result = runBootstrap(null, null, {
      localStorage: { [THEME_STORAGE_KEY]: 'console' },
      cookie: `${THEME_OWNER_COOKIE}=${ownerA}`
    });

    expect(result.dataset).toEqual({ theme: 'dark', palette: 'console' });
    expect(result.storedTheme).toBe('console');
    expect(result.writtenCookies).toHaveLength(0);
  });

  it('falls back to system for legacy removed palettes saved in localStorage', () => {
    for (const legacy of ['explore', 'reef', 'dusk']) {
      const result = runBootstrap(null, null, {
        localStorage: { [THEME_STORAGE_KEY]: legacy },
        initialPalette: legacy
      });
      expect(result.dataset).toEqual({ theme: 'system' });
    }
  });

  it('sanitizes unexpected theme or owner inputs safely', () => {
    const script = themeBootstrapScript(
      'bad</script>' as unknown as ThemeId,
      'owner;</script>'
    );
    expect(script).not.toContain('</script>');
    expect(script).toContain('var a=null;var o=null;');
  });
});
