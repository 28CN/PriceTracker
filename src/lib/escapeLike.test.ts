import { describe, expect, test } from 'vitest';

import { escapeLike } from './escapeLike';

describe('escapeLike', () => {
  test('escapes %, _ and backslashes', () => {
    expect(escapeLike('100% pure')).toBe('100\\% pure');
    expect(escapeLike('snack_bar')).toBe('snack\\_bar');
    expect(escapeLike('a\\b')).toBe('a\\\\b');
    expect(escapeLike('\\%_')).toBe('\\\\\\%\\_');
  });

  test('leaves plain text unchanged', () => {
    expect(escapeLike('Pantry & Household')).toBe('Pantry & Household');
    expect(escapeLike('')).toBe('');
  });
});
