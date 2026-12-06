// Next.js stores server-side fetch results in Vercel's Data Cache, which
// survives redeploys. Always pass `cache: 'no-store'` so fresh prices and
// auth rate-limit checks are never answered from a stale snapshot.
//
// With sb_secret_/sb_publishable_ keys the Supabase gateway mints a short-lived
// JWT per request; clock skew between its nodes sometimes makes PostgREST
// reject it as "JWT issued at future" (PGRST303) before running the query or
// RPC. Retrying only that exact rejection recovers cleanly without weakening
// rate limits or double-applying writes.

export const SKEW_RETRY_DELAYS_MS: readonly number[] = [300, 900, 2000];

export async function isClockSkewRejection(response: Response): Promise<boolean> {
  if (response.status !== 401 && response.status !== 403) {
    return false;
  }
  const body = await response.clone().text().catch(() => '');
  if (/issued at future/i.test(body)) {
    return true;
  }
  // PGRST303 is also used for genuinely expired user JWTs; do not retry those.
  return /PGRST303/i.test(body) && !/expired/i.test(body);
}

export function createResilientFetch(options?: {
  baseFetch?: typeof fetch;
  delaysMs?: readonly number[];
}): typeof fetch {
  const baseFetch = options?.baseFetch ?? ((input, init) => fetch(input, init));
  const delaysMs = options?.delaysMs ?? SKEW_RETRY_DELAYS_MS;

  return async (input, init) => {
    const requestInit: RequestInit = { ...init, cache: 'no-store' };
    let response = await baseFetch(input, requestInit);
    for (const delay of delaysMs) {
      if (!(await isClockSkewRejection(response))) {
        return response;
      }
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      response = await baseFetch(input, requestInit);
    }
    return response;
  };
}

export const resilientFetch: typeof fetch = createResilientFetch();
