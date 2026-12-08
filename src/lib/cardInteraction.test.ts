import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { shouldToggleCardOnClick } from '@/lib/cardInteraction';

function fakeElement(matchedSelectors: string[] = []): EventTarget {
  return {
    closest(selector: string) {
      const parts = selector.split(',').map((s) => s.trim());
      return parts.some((part) => matchedSelectors.includes(part)) ? ({} as Element) : null;
    }
  } as unknown as EventTarget;
}

function fakeTextNode(matchedSelectors: string[] = []): EventTarget {
  return {
    parentElement: fakeElement(matchedSelectors)
  } as unknown as EventTarget;
}

function readRepoFile(relativePath: string): string {
  return readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

describe('shouldToggleCardOnClick', () => {
  it('toggles when tapping non-interactive parts of the card (price rail, shop, body)', () => {
    expect(shouldToggleCardOnClick({ isEditing: false, target: fakeElement([]) })).toBe(true);
    expect(shouldToggleCardOnClick({ isEditing: false, target: fakeTextNode([]) })).toBe(true);
    expect(shouldToggleCardOnClick({ isEditing: false, target: null })).toBe(true);
  });

  it('does not toggle while editing or when text is selected', () => {
    expect(shouldToggleCardOnClick({ isEditing: true, target: fakeElement([]) })).toBe(false);
    expect(
      shouldToggleCardOnClick({ isEditing: false, target: fakeElement([]), hasTextSelection: true })
    ).toBe(false);
  });

  it('does not toggle when clicking interactive children or nested controls', () => {
    const blocked = [
      'a',
      'button',
      'input',
      'select',
      'textarea',
      'label',
      'form',
      '[role="button"]',
      '[role="link"]',
      '.info-tip',
      '.edit-panel',
      '.offer-actions'
    ];
    for (const selector of blocked) {
      expect(shouldToggleCardOnClick({ isEditing: false, target: fakeElement([selector]) })).toBe(false);
      expect(shouldToggleCardOnClick({ isEditing: false, target: fakeTextNode([selector]) })).toBe(false);
    }
  });
});

describe('mobile dashboard card & currency placement contracts', () => {
  it('ProductList wires full-card toggle, bottom-left icon-only Edit button, full-name title, and no shop-gap chip', () => {
    const src = readRepoFile('src/components/ProductList.tsx');
    expect(src).toContain('shouldToggleCardOnClick');
    expect(src).toContain('onClick={handleCardClick}');
    expect(src).toContain('aria-expanded={expanded}');
    expect(src).toContain('className="card-edit-btn card-edit-icon"');
    expect(src).toContain('aria-label="Edit"');
    expect(src).toContain('title={product.name}');
    expect(src).toContain('Last seen');
    expect(src).not.toContain('shop-gap-chip');
    expect(src).not.toContain('shopGapDetail');
    // Edit button is icon-only (no text label "Edit" inside the button).
    const editBtnBlock = src.match(/className="card-edit-btn card-edit-icon"[\s\S]*?<\/button>/);
    expect(editBtnBlock).not.toBeNull();
    expect(editBtnBlock?.[0]).toContain('event.stopPropagation()');
    expect(editBtnBlock?.[0]).toContain('<Pencil');
    expect(editBtnBlock?.[0]).not.toMatch(/>\s*Edit\s*</);
  });

  it('ProductOfferRows stops propagation on shop links and offer actions', () => {
    const src = readRepoFile('src/components/ProductOfferRows.tsx');
    expect(src).toMatch(/className="open-link"[\s\S]*?stopPropagation/);
    expect(src).toMatch(/className="offer-actions"[\s\S]*?stopPropagation/);
  });

  it('TopBar omits CurrencyToggle and AccountMenu mounts CurrencyToggle variant="menu"', () => {
    const topBarSrc = readRepoFile('src/components/TopBar.tsx');
    const accountMenuSrc = readRepoFile('src/components/AccountMenu.tsx');
    const currencyToggleSrc = readRepoFile('src/components/CurrencyToggle.tsx');
    const accountSettingsSrc = readRepoFile('src/components/AccountSettings.tsx');

    expect(topBarSrc).not.toContain('CurrencyToggle');
    expect(accountMenuSrc).toContain('<CurrencyToggle variant="menu"');
    expect(accountSettingsSrc).toContain('<CurrencyToggle variant="settings"');
    expect(currencyToggleSrc).toContain('account-menu-currency');
    expect(currencyToggleSrc).toContain('aria-pressed={!isRmb}');
    expect(currencyToggleSrc).toContain('aria-pressed={isRmb}');
  });

  it('globals.css keeps >=44px hit target on .card-edit-icon and 2-line clamp on narrow product names', () => {
    const css = readRepoFile('src/app/globals.css');
    expect(css).toMatch(/\.card-layout \.card-edit-icon\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
    expect(css).toMatch(/\.card-layout \.product-name\s*\{[\s\S]*?-webkit-line-clamp:\s*2;/);
    expect(css).toMatch(/\.card-layout\.is-expanded \.product-name\s*\{[\s\S]*?-webkit-line-clamp:\s*unset;/);
    expect(css).toMatch(/\.card-layout:has\(\.card-thumb-slot \.is-ready\)\s*\{[\s\S]*?grid-template-rows:\s*auto 1fr;/);
    expect(css).toMatch(/\.card-layout \.card-thumb-slot:empty\s*\{[\s\S]*?display:\s*none;/);
    expect(css).toMatch(/\.activity-feed \.watch-item-name\s*\{[\s\S]*?-webkit-line-clamp:\s*2;/);
  });
});
