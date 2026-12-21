import { describe, expect, it } from 'vitest';

import {
  clampPanOffset,
  clampScale,
  LIGHTBOX_MAX_SCALE,
  LIGHTBOX_MIN_SCALE,
  pinchDistance,
  zoomAroundPoint
} from './lightboxMath';

describe('lightboxMath', () => {
  it('clamps zoom scale cleanly between min and max', () => {
    expect(clampScale(0.2)).toBe(LIGHTBOX_MIN_SCALE);
    expect(clampScale(2.5)).toBe(2.5);
    expect(clampScale(10)).toBe(LIGHTBOX_MAX_SCALE);
    expect(clampScale(Number.NaN)).toBe(LIGHTBOX_MIN_SCALE);
  });

  it('locks pan offset to origin at 1x and clamps edges when zoomed', () => {
    expect(
      clampPanOffset({ x: 120, y: -80 }, 1, { width: 500, height: 700 }, { width: 1000, height: 800 })
    ).toEqual({ x: 0, y: 0 });

    // At 2.5x: scaledWidth=1250 -> maxX=125; scaledHeight=1750 -> maxY=475
    expect(
      clampPanOffset({ x: 300, y: -600 }, 2.5, { width: 500, height: 700 }, { width: 1000, height: 800 })
    ).toEqual({ x: 125, y: -475 });

    // If scaled width still fits inside viewport, x stays centered at 0
    expect(
      clampPanOffset({ x: 40, y: 20 }, 1.5, { width: 400, height: 600 }, { width: 1000, height: 800 })
    ).toEqual({ x: 0, y: 20 });
  });

  it('zooms smoothly toward cursor focal point and resets offset when zooming back to 1x', () => {
    const zoomed = zoomAroundPoint({
      currentScale: 1,
      nextScale: 2.5,
      currentOffset: { x: 0, y: 0 },
      focalPointFromCenter: { x: 0, y: 200 },
      baseSize: { width: 500, height: 700 },
      viewport: { width: 1000, height: 800 }
    });
    expect(zoomed.scale).toBe(2.5);
    expect(zoomed.offset.x).toBe(0);
    expect(zoomed.offset.y).toBe(-300);

    const reset = zoomAroundPoint({
      currentScale: 2.5,
      nextScale: 0.8,
      currentOffset: zoomed.offset,
      focalPointFromCenter: { x: 100, y: 100 },
      baseSize: { width: 500, height: 700 },
      viewport: { width: 1000, height: 800 }
    });
    expect(reset).toEqual({ scale: 1, offset: { x: 0, y: 0 } });
  });

  it('computes Euclidean pinch distance accurately', () => {
    expect(pinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
