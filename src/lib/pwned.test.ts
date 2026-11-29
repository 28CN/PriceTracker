import { createHash } from 'node:crypto';
import { describe, expect, test, vi } from 'vitest';

import { isPwnedPassword } from './pwned';

describe('isPwnedPassword', () => {
  const samplePassword = 'password123';
  const hash = createHash('sha1').update(samplePassword).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  test('returns true when matching suffix has positive count and sends padding header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(`00000000000000000000000000000000000:5\r\n${suffix}:42\r\n`, { status: 200 })
    );

    await expect(isPwnedPassword(samplePassword, fetchMock)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://api.pwnedpasswords.com/range/${prefix}`,
      expect.objectContaining({
        method: 'GET',
        headers: { 'Add-Padding': 'true' },
        signal: expect.any(AbortSignal)
      })
    );
  });

  test('returns false when suffix count is zero (padding line) or absent', async () => {
    const padded = vi.fn().mockResolvedValue(new Response(`${suffix}:0\n`, { status: 200 }));
    await expect(isPwnedPassword(samplePassword, padded)).resolves.toBe(false);

    const absent = vi
      .fn()
      .mockResolvedValue(new Response('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:99\n', { status: 200 }));
    await expect(isPwnedPassword(samplePassword, absent)).resolves.toBe(false);
  });

  test('fails open on non-200 responses and network errors', async () => {
    const unavailable = vi.fn().mockResolvedValue(new Response('error', { status: 503 }));
    await expect(isPwnedPassword(samplePassword, unavailable)).resolves.toBe(false);

    const networkError = vi.fn().mockRejectedValue(new Error('timeout'));
    await expect(isPwnedPassword(samplePassword, networkError)).resolves.toBe(false);
  });
});
