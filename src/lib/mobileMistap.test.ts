import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readRepoFile(relativePath: string): string {
  return readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

describe('phone top-right mistap prevention contracts', () => {
  it('globals.css scopes phone top-right adjustments to @media (max-width: 720px) with >=44px hit areas', () => {
    const css = readRepoFile('src/app/globals.css');
    const blockStart = css.indexOf('/* Phone (390px) right-thumb scroll safety:');
    expect(blockStart).toBeGreaterThan(-1);
    const block = css.slice(blockStart);

    expect(block).toContain('@media (max-width: 720px)');
    // Deals card thumbnail link moves to left at 48x48.
    expect(block).toMatch(/\.deal-card\s*\{[\s\S]*?grid-template-columns:\s*auto minmax\(0, 1fr\);/);
    expect(block).toMatch(/\.deal-thumb\s*\{[\s\S]*?order:\s*-1;[\s\S]*?width:\s*48px;[\s\S]*?height:\s*48px;/);
    // Category pin button moves to left with 44x44 hit target and compact visual box.
    expect(block).toMatch(/\.category-pin\s*\{[\s\S]*?order:\s*-1;[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.category-pin::before\s*\{[\s\S]*?width:\s*28px;[\s\S]*?height:\s*28px;/);
    // Bought remove button moves to left with 44x44 hit target.
    expect(block).toMatch(/\.watch-list \.bought-row \.bought-remove\s*\{[\s\S]*?grid-column:\s*1;[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    // Dashboard digest See all, hero Alerts & profile, recent Clear, notices Mark read, Manage Edit, CSV Clear, Trip bar.
    expect(block).toMatch(/\.for-you-all\s*\{[\s\S]*?order:\s*3;[\s\S]*?justify-self:\s*start;[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.overview-top\s*\{[\s\S]*?flex-direction:\s*column;/);
    expect(block).toMatch(/\.product-search-clear-recent\s*\{[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.panel-title\s*\{[\s\S]*?flex-direction:\s*column;/);
    expect(block).toMatch(/\.manage-products \.card-head-row \.card-edit-btn\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.list-csv-clear\s*\{[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.trip-run-bar\s*\{[\s\S]*?flex-direction:\s*column;/);
    // Never hard-codes hex colours in the new block.
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('FollowSeries.module.css moves Track and See all to bottom-left on phone with >=44px hit targets', () => {
    const css = readRepoFile('src/components/FollowSeries.module.css');
    const blockStart = css.indexOf('@media (max-width: 720px)');
    expect(blockStart).toBeGreaterThan(-1);
    const block = css.slice(blockStart);

    expect(block).toMatch(/\.homeLink\s*\{[\s\S]*?order:\s*3;[\s\S]*?justify-self:\s*start;[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.findRow \.trackButton,[\s\S]*?\.homeItem \.trackButton\s*\{[\s\S]*?grid-column:\s*2;[\s\S]*?justify-self:\s*start;[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/isolation:\s*isolate;/);
    expect(block).toMatch(/z-index:\s*-1;/);
  });

  it('PicksForYou.module.css moves the Track (+) button to bottom-left on phone with 44x44 hit target', () => {
    const css = readRepoFile('src/components/PicksForYou.module.css');
    const blockStart = css.indexOf('@media (max-width: 720px)');
    expect(blockStart).toBeGreaterThan(-1);
    const block = css.slice(blockStart);

    expect(block).toMatch(/\.addButton\s*\{[\s\S]*?order:\s*5;[\s\S]*?align-self:\s*flex-start;[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    expect(block).toMatch(/\.addButton::before\s*\{[\s\S]*?width:\s*30px;[\s\S]*?height:\s*30px;/);
  });

  it('ProductSearchCatalogue.module.css moves the selection checkbox to the left on phone', () => {
    const css = readRepoFile('src/components/ProductSearchCatalogue.module.css');
    const blockStart = css.indexOf('@media (max-width: 720px)');
    expect(blockStart).toBeGreaterThan(-1);
    const block = css.slice(blockStart);

    expect(block).toMatch(/\.row:has\(\.checkWrap\)\s*\{[\s\S]*?'action thumb info'/);
  });
});
