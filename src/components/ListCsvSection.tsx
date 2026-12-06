'use client';

import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  Upload,
  X
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ChangeEvent, useId, useRef, useState } from 'react';

import { formatMoney } from '@/lib/format';
import {
  MAX_IMPORT_BYTES,
  parseListCsv,
  type ListCsvPreview
} from '@/lib/listCsv';
import InfoTip from './InfoTip';

type ImportResult = {
  created: number;
  skipped: number;
  failed: Array<{ row: number; reason: string }>;
};

const PREVIEW_LIMIT = 10;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export default function ListCsvSection({ isDemo = false }: { isDemo?: boolean }) {
  const router = useRouter();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [rawCsv, setRawCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<ListCsvPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  function resetSelection() {
    setFileName(null);
    setRawCsv(null);
    setPreview(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setError(null);
    setResult(null);

    if (!file) {
      resetSelection();
      return;
    }

    if (file.size > MAX_IMPORT_BYTES) {
      resetSelection();
      setError('File is too large (max 200 KB).');
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseListCsv(text);
      if (parsed.error) {
        resetSelection();
        setError(parsed.error);
        return;
      }
      setFileName(file.name);
      setRawCsv(text);
      setPreview(parsed);
    } catch {
      resetSelection();
      setError('Could not read that file. Choose a CSV file.');
    }
  }

  async function runImport() {
    if (!rawCsv || !preview || preview.groups.length === 0 || importing) return;

    setImporting(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch('/api/list/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: rawCsv })
      });
      const body = (await response.json().catch(() => null)) as
        | (Partial<ImportResult> & { error?: string })
        | null;

      if (!response.ok) {
        setError(body?.error || 'Could not import this file.');
        return;
      }

      setResult({
        created: typeof body?.created === 'number' ? body.created : 0,
        skipped: typeof body?.skipped === 'number' ? body.skipped : 0,
        failed: Array.isArray(body?.failed) ? body.failed : []
      });
      resetSelection();
      router.refresh();
    } catch {
      setError('Could not connect. Try again.');
    } finally {
      setImporting(false);
    }
  }

  const itemCount = preview?.groups.length ?? 0;
  const previewRows = preview ? preview.rows.slice(0, PREVIEW_LIMIT) : [];
  const hiddenProblemRows = preview
    ? preview.rows.slice(PREVIEW_LIMIT).filter((row) => row.error !== null)
    : [];

  return (
    <section className="settings-section list-csv-section" id="your-list">
      <div className="partner-link-heading">
        <h2 className="section-heading-icon">
          <FileSpreadsheet size={18} aria-hidden="true" />
          Your list
        </h2>
        <InfoTip label="About exporting and importing your list">
          Download your list for Excel, or add items from a CSV file (up to 200 KB and 100 rows).
          Import only adds new items and never overwrites or removes existing ones.
        </InfoTip>
      </div>

      <div className="partner-link-actions">
        <a href="/api/list/export" download className="button secondary">
          <Download size={15} aria-hidden="true" /> Export CSV
        </a>
        {!isDemo ? (
          <label className="button secondary list-csv-file-label" htmlFor={fileInputId}>
            <Upload size={15} aria-hidden="true" /> Import CSV
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              disabled={importing}
              className="list-csv-file-input"
            />
          </label>
        ) : null}
      </div>

      {preview ? (
        <div className="list-csv-preview">
          <div className="list-csv-preview-header">
            <div className="list-csv-summary" role="status">
              <strong>{fileName}</strong>
              <span className="partner-link-meta">
                {plural(preview.validRowCount, 'valid row', 'valid rows')}
                {preview.invalidRowCount > 0
                  ? ` · ${plural(preview.invalidRowCount, 'problem', 'problems')}`
                  : ''}
                {preview.rows.length > PREVIEW_LIMIT
                  ? ` · Showing first ${PREVIEW_LIMIT} of ${preview.rows.length}`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              className="button secondary list-csv-clear"
              onClick={resetSelection}
              disabled={importing}
              aria-label="Clear selected CSV file"
            >
              <X size={14} aria-hidden="true" /> Clear
            </button>
          </div>

          <div
            className="list-csv-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="CSV import preview"
          >
            <table className="list-csv-table">
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Item</th>
                  <th scope="col">Category</th>
                  <th scope="col">Goal</th>
                  <th scope="col">Shop</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row) => (
                  <tr key={row.row} className={row.error ? 'list-csv-row-bad' : undefined}>
                    <td className="list-csv-num">{row.row}</td>
                    <td>{row.item || '—'}</td>
                    <td>{row.category || '—'}</td>
                    <td className="list-csv-num">
                      {row.goal !== null ? formatMoney(row.goal) : row.goalRaw || '—'}
                    </td>
                    <td>{row.shop || (row.link ? 'Auto' : '—')}</td>
                    <td>
                      {row.error ? (
                        <span className="list-csv-status-bad">
                          <AlertCircle size={13} aria-hidden="true" /> {row.error}
                        </span>
                      ) : (
                        <span className="list-csv-status-ok">
                          <CheckCircle2 size={13} aria-hidden="true" /> Ready
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {hiddenProblemRows.length > 0 ? (
            <ul className="list-csv-extra-errors" aria-label="More row problems">
              {hiddenProblemRows.map((row) => (
                <li key={row.row}>
                  Row {row.row}: {row.error}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="list-csv-submit-row">
            <button
              type="button"
              className="button primary"
              onClick={runImport}
              disabled={importing || itemCount === 0}
            >
              {importing ? (
                <>
                  <LoaderCircle className="spin" size={15} aria-hidden="true" /> Importing…
                </>
              ) : (
                `Import ${plural(itemCount, 'item', 'items')}`
              )}
            </button>
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="form-success list-csv-result" role="status">
          <p>
            Added {plural(result.created, 'item', 'items')}.
            {result.skipped > 0
              ? ` Skipped ${plural(result.skipped, 'item', 'items')} already on your list.`
              : ''}
            {result.failed.length > 0
              ? ` ${plural(result.failed.length, 'row', 'rows')} could not be added.`
              : ''}
          </p>
          {result.failed.length > 0 ? (
            <ul className="list-csv-result-failed">
              {result.failed.map((item, idx) => (
                <li key={`${item.row}-${idx}`}>
                  Row {item.row}: {item.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="form-error list-csv-error" role="alert">
          {error}
        </div>
      ) : null}
    </section>
  );
}
