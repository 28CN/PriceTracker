import { describe, expect, it } from 'vitest';

import { computeHoverPreviewPosition } from './diecastHoverPreview';

describe('computeHoverPreviewPosition', () => {
  const viewport = { width: 1440, height: 900, topOffset: 72 };

  it('places preview to the right of a left-column card', () => {
    const box = computeHoverPreviewPosition(
      { left: 280, right: 500, top: 300, bottom: 520, width: 220, height: 220 },
      viewport
    );
    expect(box.side).toBe('right');
    expect(box.left).toBe(514);
    expect(box.width).toBe(410);
    expect(box.maxHeight).toBe(550);
    expect(box.top).toBe(135);
  });

  it('flips to the left when hovering a card near the right edge', () => {
    const box = computeHoverPreviewPosition(
      { left: 1180, right: 1400, top: 300, bottom: 520, width: 220, height: 220 },
      viewport
    );
    expect(box.side).toBe('left');
    expect(box.left).toBe(756);
  });

  it('clamps top below the sticky top bar for top-row cards', () => {
    const box = computeHoverPreviewPosition(
      { left: 280, right: 500, top: 80, bottom: 300, width: 220, height: 220 },
      viewport
    );
    expect(box.top).toBe(84);
  });

  it('clamps top above the bottom edge for bottom-row cards', () => {
    const box = computeHoverPreviewPosition(
      { left: 280, right: 500, top: 650, bottom: 870, width: 220, height: 220 },
      viewport
    );
    expect(box.top).toBe(338);
  });

  it('falls back to center on narrow viewports where neither side fits', () => {
    const box = computeHoverPreviewPosition(
      { left: 200, right: 420, top: 200, bottom: 420, width: 220, height: 220 },
      { width: 640, height: 700, topOffset: 72 }
    );
    expect(box.side).toBe('center');
    expect(box.width).toBe(268);
    expect(box.left).toBe(186);
  });
});
