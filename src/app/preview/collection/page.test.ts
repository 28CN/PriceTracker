import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const PREVIEW_PAGE_PATH = path.resolve(process.cwd(), 'src/app/preview/collection/page.tsx');

describe('/preview/collection production guard', () => {
  it('returns 404 in production and blocks search indexing', () => {
    const source = fs.readFileSync(PREVIEW_PAGE_PATH, 'utf8');
    expect(source).toMatch(/if\s*\(\s*process\.env\.VERCEL_ENV\s*===\s*'production'\s*\)\s*notFound\(\)/);
    expect(source).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  });
});
