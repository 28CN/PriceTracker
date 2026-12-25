import { describe, expect, it } from 'vitest';

import { buildAuthSwitchHref, safeNextPath } from './authValidation';
import { connectPathFor, connectReturnPath } from './extensionReturn';

const TRACK =
  '/track?url=https%3A%2F%2Fwww.kmart.com.au%2Fproduct%2Fbluey-43000001%2F%3Fcolour%3Dred&title=Bluey+Plush&price=19';

describe('connectReturnPath', () => {
  it('keeps a same-site path with its query', () => {
    expect(connectReturnPath(TRACK)).toBe(TRACK);
  });

  it('ignores a missing next, the homepage and anything that would loop', () => {
    expect(connectReturnPath(undefined)).toBe('');
    expect(connectReturnPath('')).toBe('');
    expect(connectReturnPath('/')).toBe('');
    expect(connectReturnPath('/extension/connect?next=%2F')).toBe('');
  });

  it('refuses another site', () => {
    expect(connectReturnPath('https://evil.example/track')).toBe('');
    expect(connectReturnPath('//evil.example/track')).toBe('');
    expect(connectReturnPath('/\\evil.example')).toBe('');
    expect(connectReturnPath('javascript:alert(1)')).toBe('');
  });

  it('takes the first value when the parameter repeats', () => {
    expect(connectReturnPath([TRACK, 'https://evil.example'])).toBe(TRACK);
  });
});

describe('connectPathFor', () => {
  it('is the plain connect page without a return path', () => {
    expect(connectPathFor(undefined)).toBe('/extension/connect');
    expect(connectPathFor('https://evil.example')).toBe('/extension/connect');
  });

  it('survives the login round trip: login?next=connect?next=track', () => {
    const connect = connectPathFor(TRACK);
    const login = `/login?next=${encodeURIComponent(connect)}`;
    const loginNext = new URL(login, 'https://pt.test').searchParams.get('next');
    expect(safeNextPath(loginNext)).toBe(connect);
    const connectNext = new URL(connect, 'https://pt.test').searchParams.get('next');
    expect(connectReturnPath(connectNext)).toBe(TRACK);
    // switching to Register keeps the same destination
    expect(buildAuthSwitchHref('/register', connect)).toBe(
      `/register?next=${encodeURIComponent(connect)}`
    );
  });
});
