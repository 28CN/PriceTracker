import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const pagePath = path.resolve(process.cwd(), 'src/app/preview/worth-a-look/page.tsx');

describe('/preview/worth-a-look production guard', () => {
  it('returns 404 in production and disables search engine indexing', () => {
    const source = readFileSync(pagePath, 'utf8');
    expect(source).toContain("import { notFound } from 'next/navigation';");
    expect(source).toMatch(
      /if\s*\(\s*process\.env\.VERCEL_ENV\s*===\s*['"]production['"]\s*\)\s*notFound\(\);/
    );
    expect(source).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  });
});
