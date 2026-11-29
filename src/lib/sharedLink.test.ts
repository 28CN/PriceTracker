import { describe, expect, it } from 'vitest';

import { addPathFor, cleanSharedTitle, parseSharedLink } from './sharedLink';

describe('parseSharedLink', () => {
  it('reads a bookmarklet link and title', () => {
    expect(
      parseSharedLink({
        url: 'https://www.kmart.com.au/product/desk-lamp-43251/?utm_source=x',
        title: 'Desk Lamp | Kmart'
      })
    ).toEqual({ status: 'ok', url: 'https://www.kmart.com.au/product/desk-lamp-43251', name: 'Desk Lamp' });
  });

  it('finds the link inside Android share text', () => {
    expect(
      parseSharedLink({ text: 'Bluey 8-inch Plush S1 https://toymate.com.au/bluey-8-inch-plush-s1/' })
    ).toEqual({ status: 'ok', url: 'https://toymate.com.au/bluey-8-inch-plush-s1', name: 'Bluey 8-inch Plush S1' });
  });

  it('refuses lists, bad links and nothing', () => {
    expect(parseSharedLink({ url: 'https://www.coles.com.au/on-special' }).status).toBe('listing');
    expect(parseSharedLink({ url: 'javascript:alert(1)' }).status).toBe('invalid');
    expect(parseSharedLink({ url: 'ftp://x.com/a' }).status).toBe('invalid');
    expect(parseSharedLink({}).status).toBe('empty');
  });

  it('uses the first value when a param repeats', () => {
    expect(parseSharedLink({ url: ['https://www.bigw.com.au/product/toy/p/123', 'x'] }).status).toBe('ok');
  });
});

describe('cleanSharedTitle', () => {
  it('drops the shop name and "Buy"', () => {
    expect(cleanSharedTitle('Buy Panadol 100 Tablets - Chemist Warehouse')).toBe('Panadol 100 Tablets');
    expect(cleanSharedTitle('Bluey S1 Jumbo Plush - Bingo | Toymate | Preschool')).toBe('Bluey S1 Jumbo Plush - Bingo');
  });

  it.each([
    [
      'Makita 18V Brushless Drill Driver - Skin Only - Bunnings Australia',
      'Makita 18V Brushless Drill Driver - Skin Only'
    ],
    [
      'Hot Wheels Basic Car - Assorted* | Target Australia',
      'Hot Wheels Basic Car - Assorted'
    ],
    [
      'Buy Vegemite Spread 380g | Coles',
      'Vegemite Spread 380g'
    ],
    [
      'Nulon Pro-Strength Petrol Fuel System Extreme Clean 500ml | Nulon | Shop our Full Range by Brand at Autobarn | Autobarn Category | Autobarn',
      'Nulon Pro-Strength Petrol Fuel System Extreme Clean 500ml'
    ],
    [
      'Penrite Petrol Total System Cleaner - 375ml | Supercheap Auto',
      'Penrite Petrol Total System Cleaner - 375ml'
    ],
    [
      'Dairy Farmers Full Cream Milk 2L | Woolworths',
      'Dairy Farmers Full Cream Milk 2L'
    ]
  ])('cleans "%s" -> "%s"', (raw, expected) => {
    expect(cleanSharedTitle(raw)).toBe(expected);
  });

  it('drops trailing hyphen-separated shop names for added retailers', () => {
    expect(cleanSharedTitle('Impact Driver - Bunnings')).toBe('Impact Driver');
    expect(cleanSharedTitle('Engine Oil - Repco Australia')).toBe('Engine Oil');
    expect(cleanSharedTitle('Brake Fluid - Autobarn')).toBe('Brake Fluid');
    expect(cleanSharedTitle('Sunscreen - Priceline Pharmacy')).toBe('Sunscreen');
    expect(cleanSharedTitle('Vitamins - Terry White Chemmart')).toBe('Vitamins');
    expect(cleanSharedTitle('Board Game - Toyworld')).toBe('Board Game');
    expect(cleanSharedTitle('Storage Box - The Reject Shop')).toBe('Storage Box');
    expect(cleanSharedTitle('Kids Tee - Best & Less')).toBe('Kids Tee');
    expect(cleanSharedTitle('Toaster - Myer')).toBe('Toaster');
    expect(cleanSharedTitle('Blender - David Jones')).toBe('Blender');
    expect(cleanSharedTitle('Coolant - Supercheap Auto')).toBe('Coolant');
  });

  it('strips trailing asterisks and spaces', () => {
    expect(cleanSharedTitle('Hot Wheels Car*')).toBe('Hot Wheels Car');
    expect(cleanSharedTitle('Hot Wheels Car - Assorted*')).toBe('Hot Wheels Car - Assorted');
    expect(cleanSharedTitle('Action Figure *** ')).toBe('Action Figure');
  });
});

describe('addPathFor', () => {
  it('keeps only the share params', () => {
    expect(addPathFor({ url: 'https://a.com/p/1', title: 'A' })).toBe('/add?url=https%3A%2F%2Fa.com%2Fp%2F1&title=A');
    expect(addPathFor({})).toBe('/add');
  });
});
