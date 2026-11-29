import { createHash } from 'node:crypto';

export const PWNED_PASSWORD_MESSAGE =
  'This password has appeared in a data leak. Choose a different one.';

/** Check password against Have I Been Pwned k-anonymity range API. Fails open. */
export async function isPwnedPassword(
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  if (!password) return false;
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  try {
    const response = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: 'GET',
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(2500)
    });
    if (response.status !== 200) return false;
    const text = await response.text();
    for (const line of text.split(/\r?\n/)) {
      const colon = line.indexOf(':');
      if (colon === -1) continue;
      const candidate = line.slice(0, colon).trim().toUpperCase();
      if (candidate !== suffix) continue;
      const count = Number.parseInt(line.slice(colon + 1).trim(), 10);
      return Number.isFinite(count) && count > 0;
    }
    return false;
  } catch {
    return false;
  }
}
