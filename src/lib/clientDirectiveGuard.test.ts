import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  findClientDirectiveViolationsInSource,
  scanClientDirectiveViolations
} from './clientDirectiveGuard';

describe('clientDirectiveGuard', () => {
  it('flags missing use client when calling useCurrency or React/Next hooks', () => {
    const code = `
      import { useCurrency } from '@/components/CurrencyProvider';
      import { useState } from 'react';
      import { useRouter } from 'next/navigation';

      export default function PriceWatch() {
        const { formatPrice } = useCurrency();
        const [open, setOpen] = useState(false);
        const router = useRouter();
        return <div>{formatPrice(10)} {String(open)} {String(Boolean(router))}</div>;
      }
    `;
    const violations = findClientDirectiveViolationsInSource('src/components/FakeWatch.tsx', code);
    expect(violations.map((v) => v.hook)).toEqual(['useCurrency', 'useState', 'useRouter']);
  });

  it('flags aliased imports, namespace calls, and custom hooks imported from client modules', () => {
    const clientFile = path.resolve('src/components/CustomClientHook.tsx');
    const code = `
      import * as React from 'react';
      import { usePathname as readPath } from 'next/navigation';
      import { useCustomWidget } from '@/components/CustomClientHook';

      export default function Widget() {
        const ref = React.useRef(null);
        const p = readPath();
        const w = useCustomWidget();
        return <div ref={ref}>{p}{w}</div>;
      }
    `;
    const violations = findClientDirectiveViolationsInSource(
      path.resolve('src/components/Widget.tsx'),
      code,
      {
        srcRoot: path.resolve('src'),
        clientFiles: new Set([clientFile])
      }
    );
    expect(violations.map((v) => v.hook)).toEqual(['React.useRef', 'usePathname', 'useCustomWidget']);
  });

  it('allows files with a leading use client directive (even after comments)', () => {
    const code = `
      // Leading comment is allowed before the directive
      'use client';

      import { useCurrency } from '@/components/CurrencyProvider';
      import { useEffect, useState } from 'react';

      export default function OkClient() {
        const { formatPrice } = useCurrency();
        const [n, setN] = useState(0);
        useEffect(() => setN(1), []);
        return <span>{formatPrice(n)}</span>;
      }
    `;
    expect(findClientDirectiveViolationsInSource('src/components/OkClient.tsx', code)).toEqual([]);
  });

  it('ignores comments, strings, type-only mentions, server React/Next APIs, and unrelated methods', () => {
    const code = `
      import { cache } from 'react';
      import { notFound, redirect } from 'next/navigation';
      import type { useCurrency } from '@/components/CurrencyProvider';

      // Do not flag useState() or useEffect() in comments
      /* useRouter() useCurrency() */
      type Formatter = ReturnType<typeof useCurrency>;

      const note = 'useState() and useCurrency() in a string literal';
      const helper = { useState: () => 1 };

      export const loadThing = cache(async (ok: boolean): Promise<string> => {
        if (!ok) notFound();
        if (note.length === 0) redirect('/');
        const ignored: Formatter | null = null;
        return String(helper.useState()) + String(ignored);
      });
    `;
    expect(findClientDirectiveViolationsInSource('src/lib/serverHelper.ts', code)).toEqual([]);
  });

  // Walks every file in src/; slower on Windows disks under a parallel run.
  it('reports zero violations across all src/ files', { timeout: 30_000 }, () => {
    const violations = scanClientDirectiveViolations(path.resolve(process.cwd(), 'src'));
    const formatted = violations.map((v) => `${v.file}:${v.line} — ${v.reason}`);
    expect(formatted).toEqual([]);
  });
});
