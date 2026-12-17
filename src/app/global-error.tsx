'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[global-error]', error.digest || error.message);
  }, [error]);

  return (
    <html lang="en-AU">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: '#f3f5f8',
          color: '#1d2433'
        }}
      >
        <main
          role="alert"
          style={{
            width: '100%',
            maxWidth: '460px',
            padding: '28px',
            borderRadius: '18px',
            border: '1px solid #dfe3eb',
            background: '#ffffff'
          }}
        >
          <h1 style={{ margin: '0 0 10px', fontSize: '1.35rem' }}>
            Something went wrong
          </h1>
          <p style={{ margin: '0 0 20px', lineHeight: 1.55, color: '#4c566a' }}>
            PriceTracker hit an unexpected problem loading the page. Please try again.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <button
              type="button"
              onClick={reset}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: 'none',
                background: '#6677a8',
                color: '#ffffff',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- root shell crashed so full navigation is safer */}
            <a
              href="/"
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: '1px solid #dfe3eb',
                background: '#f7f8fb',
                color: '#1d2433',
                fontWeight: 600,
                textDecoration: 'none'
              }}
            >
              Back to dashboard
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
