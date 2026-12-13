'use client';

import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function DeleteProductButton({
  productId,
  productName,
  readOnly = false,
  compact = false,
  onDeleted
}: {
  productId: string;
  productName: string;
  readOnly?: boolean;
  compact?: boolean;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (readOnly) return null;

  async function handleDelete(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (busy) return;
    if (!window.confirm(`Delete ${productName} from your list? Its price history is kept.`)) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/products/${productId}`, { method: 'DELETE' });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(data?.error || 'Could not delete the product.');
        return;
      }
      onDeleted?.();
      router.refresh();
    } catch {
      setError('Could not delete the product.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="delete-product-wrap">
      <button
        type="button"
        className={compact ? 'card-edit-btn card-delete-btn' : 'button danger delete-product-btn'}
        disabled={busy}
        aria-label={compact ? `Delete ${productName}` : undefined}
        onClick={handleDelete}
      >
        <Trash2 size={compact ? 13 : 15} aria-hidden="true" />
        <span>{busy ? 'Deleting…' : compact ? 'Delete' : 'Delete product'}</span>
      </button>
      {error ? (
        <span className="hint error delete-product-error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
