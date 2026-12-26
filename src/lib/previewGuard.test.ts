import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('preview routes production guard', () => {
  it('returns 404 in production for every route under src/app/preview/', () => {
    const previewDir = path.resolve(process.cwd(), 'src/app/preview');
    const entries = readdirSync(previewDir, { withFileTypes: true }).filter((entry) =>
      entry.isDirectory()
    );
    expect(entries.length).toBeGreaterThan(0);

    for (const entry of entries) {
      const pagePath = path.join(previewDir, entry.name, 'page.tsx');
      const source = readFileSync(pagePath, 'utf8');
      expect(source, `${entry.name}/page.tsx should check VERCEL_ENV === 'production'`).toMatch(
        /process\.env\.VERCEL_ENV\s*===\s*['"]production['"]\)\s*notFound\(\)/
      );
    }
  });
});
