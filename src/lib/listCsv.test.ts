import { describe, expect, test } from 'vitest';

import {
  escapeCsvCell,
  exportFilename,
  exportListCsv,
  LIST_CSV_HEADERS,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseCsv,
  parseGoalMoney,
  parseListCsv,
  toCsv
} from '@/lib/listCsv';
import type { ProductView } from '@/lib/types';

describe('listCsv', () => {
  describe('escapeCsvCell & toCsv (injection guard, quotes, BOM, CRLF)', () => {
    test('prefixes cells starting with =, +, -, @, tab, or CR with an apostrophe', () => {
      expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(escapeCsvCell('+1+1')).toBe("'+1+1");
      expect(escapeCsvCell('-cmd')).toBe("'-cmd");
      expect(escapeCsvCell('@SUM(1,2)')).toBe('"\'@SUM(1,2)"');
      expect(escapeCsvCell('\t=1')).toBe("'\t=1");
      expect(escapeCsvCell('\r=1')).toBe('"\'\r=1"');
    });

    test('quotes cells containing commas, double quotes, or newlines', () => {
      expect(escapeCsvCell('Milk, 2L')).toBe('"Milk, 2L"');
      expect(escapeCsvCell('6" Action Figure')).toBe('"6"" Action Figure"');
      expect(escapeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
      expect(escapeCsvCell('Line 1\r\nLine 2')).toBe('"Line 1\r\nLine 2"');
    });

    test('outputs UTF-8 BOM and CRLF line endings', () => {
      const csv = toCsv([
        ['Item', 'Goal'],
        ['Tim Tams', '3.50'],
        ['=Evil', '4.00']
      ]);
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toBe("\uFEFFItem,Goal\r\nTim Tams,3.50\r\n'=Evil,4.00\r\n");
    });
  });

  describe('parseCsv (RFC 4180, BOM, quotes, CRLF/LF, malformed input)', () => {
    test('strips UTF-8 BOM and handles CRLF and LF line endings', () => {
      const crlf = parseCsv('\uFEFFItem,Goal\r\nTim Tams,3.50\r\nVegemite,6.00\r\n');
      expect(crlf.error).toBeNull();
      expect(crlf.rows).toEqual([
        ['Item', 'Goal'],
        ['Tim Tams', '3.50'],
        ['Vegemite', '6.00']
      ]);

      const lf = parseCsv('Item,Goal\nTim Tams,3.50\nVegemite,6.00');
      expect(lf.error).toBeNull();
      expect(lf.rows).toEqual([
        ['Item', 'Goal'],
        ['Tim Tams', '3.50'],
        ['Vegemite', '6.00']
      ]);
    });

    test('handles quoted fields with commas, escaped quotes, and embedded newlines', () => {
      const input =
        'Item,Category,Shop\r\n"Tim Tams, ""Original""",Snacks,"Coles\r\nWA"\r\n"A\nB",Toys,Kmart\r\n';
      const parsed = parseCsv(input);
      expect(parsed.error).toBeNull();
      expect(parsed.rows).toEqual([
        ['Item', 'Category', 'Shop'],
        ['Tim Tams, "Original"', 'Snacks', 'Coles\r\nWA'],
        ['A\nB', 'Toys', 'Kmart']
      ]);
    });

    test('reports malformed quotes cleanly', () => {
      const unclosed = parseCsv('Item,Goal\n"Unclosed,3.50');
      expect(unclosed.error).toMatch(/Unclosed quote/i);
      expect(unclosed.rows).toEqual([]);

      const strayQuote = parseCsv('Item,Goal\nBad"Name,3.50');
      expect(strayQuote.error).toMatch(/Unexpected quote/i);

      const trailingAfterQuote = parseCsv('Item,Goal\n"Quoted"extra,3.50');
      expect(trailingAfterQuote.error).toMatch(/Unexpected text after closing quote/i);
    });
  });

  describe('exportFilename & exportListCsv', () => {
    test('uses Perth calendar date for export filename', () => {
      // 2026-12-06T17:30:00Z is 2026-12-07 01:30 in Australia/Perth (+08:00)
      expect(exportFilename(new Date('2026-12-06T17:30:00Z'))).toBe(
        'pricetracker-list-2026-12-07.csv'
      );
      // 2026-12-06T04:00:00Z is 2026-12-06 12:00 in Australia/Perth
      expect(exportFilename(new Date('2026-12-06T04:00:00Z'))).toBe(
        'pricetracker-list-2026-12-06.csv'
      );
    });

    test('exports one row per link and keeps empty shop columns for products with no links', () => {
      const products: ProductView[] = [
        {
          id: 'p1',
          name: 'LEGO Classic',
          categoryId: 'c1',
          categoryName: 'Toys',
          targetPrice: 25,
          imageUrl: null,
          lowestPrice: 29,
          lowestRetailer: 'Kmart',
          links: [
            {
              id: 'l1',
              retailer: 'Kmart',
              url: 'https://www.kmart.com.au/product/lego-1/',
              isActive: true,
              stockStatus: 'in_stock',
              latestPrice: 29,
              priceStale: false,
              latestAt: '2026-12-06T02:00:00.000Z',
              imageUrl: null,
              imageCandidates: [],
              createdAt: null
            },
            {
              id: 'l2',
              retailer: 'Big W',
              url: 'https://www.bigw.com.au/product/lego-1/',
              isActive: true,
              stockStatus: 'in_stock',
              latestPrice: 32.5,
              priceStale: false,
              latestAt: '2026-12-05T18:00:00.000Z', // 2026-12-06 in Perth
              imageUrl: null,
              imageCandidates: [],
              createdAt: null
            }
          ]
        },
        {
          id: 'p2',
          name: 'Unlinked Item',
          categoryId: null,
          categoryName: null,
          targetPrice: null,
          imageUrl: null,
          lowestPrice: null,
          lowestRetailer: null,
          links: []
        }
      ];

      const stats = new Map([
        ['l1', { usualPrice: 35, lowestEver: 24.5 }],
        ['l2', { usualPrice: null, lowestEver: 28 }]
      ]);

      const csv = exportListCsv(products, stats);
      expect(csv.startsWith('\uFEFF')).toBe(true);

      const parsed = parseCsv(csv);
      expect(parsed.error).toBeNull();
      expect(parsed.rows[0]).toEqual([...LIST_CSV_HEADERS]);
      expect(parsed.rows).toEqual([
        [...LIST_CSV_HEADERS],
        [
          'LEGO Classic',
          'Toys',
          '25.00',
          'Kmart',
          'https://www.kmart.com.au/product/lego-1/',
          '29.00',
          '35.00',
          '24.50',
          '2026-12-06'
        ],
        [
          'LEGO Classic',
          'Toys',
          '25.00',
          'Big W',
          'https://www.bigw.com.au/product/lego-1/',
          '32.50',
          '',
          '28.00',
          '2026-12-06'
        ],
        ['Unlinked Item', '', '', '', '', '', '', '', '']
      ]);
    });
  });

  describe('parseGoalMoney', () => {
    test('parses valid money strings and empty values', () => {
      expect(parseGoalMoney('')).toEqual({ ok: true, value: null });
      expect(parseGoalMoney('  ')).toEqual({ ok: true, value: null });
      expect(parseGoalMoney('4.50')).toEqual({ ok: true, value: 4.5 });
      expect(parseGoalMoney('$12.99')).toEqual({ ok: true, value: 12.99 });
      expect(parseGoalMoney('AU$ 1,299.50')).toEqual({ ok: true, value: 1299.5 });
      expect(parseGoalMoney('0')).toEqual({ ok: true, value: 0 });
    });

    test('rejects invalid or out-of-range money strings', () => {
      expect(parseGoalMoney('-5').ok).toBe(false);
      expect(parseGoalMoney('free').ok).toBe(false);
      expect(parseGoalMoney('12.34.56').ok).toBe(false);
      expect(parseGoalMoney('2000000').ok).toBe(false);
    });
  });

  describe('parseListCsv', () => {
    test('groups rows with the same Item name and validates links and goals', () => {
      const csv = [
        'Item,Category,Goal,Shop,Link',
        'Tim Tams,Snacks,$3.50,Coles,https://www.coles.com.au/product/tim-tam-123',
        'Tim Tams,,,Woolworths,https://www.woolworths.com.au/shop/productdetails/456',
        'No Link Item,Pantry,5.00,,',
        ',Snacks,3.00,Coles,https://www.coles.com.au/product/missing-name',
        'Bad Link,Snacks,3.00,Local,http://127.0.0.1/secret',
        'Js Link,Snacks,3.00,Bad,javascript:alert(1)',
        'Bad Goal,Snacks,not-a-number,Coles,https://www.coles.com.au/product/789'
      ].join('\r\n');

      const preview = parseListCsv(csv);
      expect(preview.error).toBeNull();
      expect(preview.validRowCount).toBe(3);
      expect(preview.invalidRowCount).toBe(4);
      expect(preview.groups).toEqual([
        {
          name: 'Tim Tams',
          category: 'Snacks',
          targetPrice: 3.5,
          links: [
            {
              url: 'https://www.coles.com.au/product/tim-tam-123',
              retailer: 'Coles',
              row: 2
            },
            {
              url: 'https://www.woolworths.com.au/shop/productdetails/456',
              retailer: 'Woolworths',
              row: 3
            }
          ],
          rows: [2, 3]
        },
        {
          name: 'No Link Item',
          category: 'Pantry',
          targetPrice: 5,
          links: [],
          rows: [4]
        }
      ]);

      const badRows = preview.rows.filter((r) => r.error !== null);
      expect(badRows.map((r) => [r.row, r.error])).toEqual([
        [5, 'Missing item name.'],
        [6, 'Not a valid web link.'],
        [7, 'Not a valid web link.'],
        [8, 'Goal must be a valid amount.']
      ]);
    });

    test('enforces max 200 KB file size and max 100 rows', () => {
      const huge = 'Item\n' + 'a'.repeat(MAX_IMPORT_BYTES + 10);
      expect(parseListCsv(huge).error).toMatch(/200 KB/);

      const tooMany =
        'Item\n' +
        Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `Item ${i + 1}`).join('\n');
      expect(parseListCsv(tooMany).error).toMatch(/100/);
    });

    test('requires an Item header column', () => {
      expect(parseListCsv('Name,Price\nMilk,3.00').error).toMatch(/Item/);
      expect(parseListCsv('').error).toMatch(/empty/i);
    });
  });
});
