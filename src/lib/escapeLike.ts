/** Escape Postgres LIKE/ILIKE wildcards so the value matches literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
