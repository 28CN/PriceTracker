import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function findPreviewPages(dir: string): string[] {
  const pages: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      pages.push(...findPreviewPages(full));
    } else if (entry === 'page.tsx' || entry === 'page.ts') {
      pages.push(full);
    }
  }
  return pages.sort();
}

describe('preview routes and security header guards', () => {
  it('every /preview/* page calls notFound() when VERCEL_ENV is production', () => {
    const previewRoot = path.resolve(process.cwd(), 'src/app/preview');
    const pages = findPreviewPages(previewRoot);
    expect(pages.length).toBeGreaterThanOrEqual(5);

    for (const file of pages) {
      const source = readFileSync(file, 'utf8');
      const rel = path.relative(process.cwd(), file);
      expect(source, `${rel} must import notFound`).toMatch(/import\s+\{[^}]*\bnotFound\b[^}]*\}\s+from\s+['"]next\/navigation['"]/);
      expect(source, `${rel} must return 404 in production`).toMatch(
        /process\.env\.VERCEL_ENV\s*===\s*['"]production['"]\)\s*(?:\{\s*)?notFound\(\)/
      );
    }
  });

  it('Permissions-Policy allows camera=(self) only and keeps restricted features locked', () => {
    const configPath = path.resolve(process.cwd(), 'next.config.mjs');
    const source = readFileSync(configPath, 'utf8');

    expect(source).toContain('camera=(self)');
    expect(source).not.toContain('camera=*');
    expect(source).toContain('microphone=()');
    expect(source).toContain('payment=()');
    expect(source).toContain('usb=()');
    expect(source).toContain("frame-ancestors 'none'");
  });
});
