import { safeNextPath } from '@/lib/authValidation';

/**
 * Where /extension/connect should send the person once the extension is connected.
 * Same-site paths only (safeNextPath). '' means "stay here": nothing was asked for,
 * or the path would loop back to the connect page itself.
 */
export function connectReturnPath(next: string | string[] | null | undefined): string {
  const raw = Array.isArray(next) ? next[0] : next;
  if (!raw) return '';
  const safe = safeNextPath(raw);
  if (safe === '/' || safe.startsWith('/extension/connect')) return '';
  return safe;
}

/** The /extension/connect path that returns to `next` afterwards. */
export function connectPathFor(next: string | string[] | null | undefined): string {
  const back = connectReturnPath(next);
  return back ? `/extension/connect?next=${encodeURIComponent(back)}` : '/extension/connect';
}
