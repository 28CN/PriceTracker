'use client';

import { AlertTriangle, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

export default function RouteError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[route-error]', error.digest || error.message);
  }, [error]);

  return (
    <main>
      <section className="card error-boundary-card" role="alert">
        <span className="page-head-icon" aria-hidden="true">
          <AlertTriangle size={20} strokeWidth={1.9} />
        </span>
        <h1>Something went wrong</h1>
        <p>
          We could not load this page right now. Your saved products and price history are safe.
        </p>
        <div className="error-boundary-actions">
          <button type="button" className="button primary" onClick={reset}>
            <RotateCcw size={16} aria-hidden="true" />
            Try again
          </button>
          <Link href="/" className="button secondary">
            Back to dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
