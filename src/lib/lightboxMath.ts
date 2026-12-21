export const LIGHTBOX_MIN_SCALE = 1;
export const LIGHTBOX_MAX_SCALE = 4;
export const LIGHTBOX_CLICK_ZOOM = 2.5;
export const LIGHTBOX_DRAG_THRESHOLD_PX = 5;

export type Point = {
  x: number;
  y: number;
};

export type Size = {
  width: number;
  height: number;
};

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return LIGHTBOX_MIN_SCALE;
  return Math.min(LIGHTBOX_MAX_SCALE, Math.max(LIGHTBOX_MIN_SCALE, scale));
}

/**
 * Clamps pan offset so a zoomed image can be dragged to every edge
 * without leaving empty gaps or disappearing off-screen.
 */
export function clampPanOffset(
  offset: Point,
  scale: number,
  baseSize: Size,
  viewport: Size
): Point {
  const safeScale = clampScale(scale);
  if (safeScale <= 1) return { x: 0, y: 0 };

  const scaledWidth = baseSize.width * safeScale;
  const scaledHeight = baseSize.height * safeScale;
  const maxX = Math.max(0, (scaledWidth - viewport.width) / 2);
  const maxY = Math.max(0, (scaledHeight - viewport.height) / 2);

  return {
    x: Math.min(maxX, Math.max(-maxX, Number.isFinite(offset.x) ? offset.x : 0)),
    y: Math.min(maxY, Math.max(-maxY, Number.isFinite(offset.y) ? offset.y : 0))
  };
}

/**
 * Computes the next pan offset when zooming toward a focal point
 * expressed relative to the viewport center.
 */
export function zoomAroundPoint(params: {
  currentScale: number;
  nextScale: number;
  currentOffset: Point;
  focalPointFromCenter: Point;
  baseSize: Size;
  viewport: Size;
}): { scale: number; offset: Point } {
  const scale = clampScale(params.nextScale);
  const safeCurrent = clampScale(params.currentScale);
  if (scale <= 1) {
    return { scale: 1, offset: { x: 0, y: 0 } };
  }

  const ratio = scale / safeCurrent;
  const nextX =
    params.focalPointFromCenter.x -
    (params.focalPointFromCenter.x - params.currentOffset.x) * ratio;
  const nextY =
    params.focalPointFromCenter.y -
    (params.focalPointFromCenter.y - params.currentOffset.y) * ratio;

  return {
    scale,
    offset: clampPanOffset({ x: nextX, y: nextY }, scale, params.baseSize, params.viewport)
  };
}

export function pinchDistance(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}
