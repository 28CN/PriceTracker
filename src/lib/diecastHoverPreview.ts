export type HoverAnchorRect = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
};

export type HoverViewport = {
  width: number;
  height: number;
  topOffset?: number;
};

export type HoverPreviewBox = {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  side: 'right' | 'left' | 'center';
};

export function computeHoverPreviewPosition(
  anchor: HoverAnchorRect,
  viewport: HoverViewport,
  options?: { gap?: number; margin?: number; preferredWidth?: number; preferredHeight?: number }
): HoverPreviewBox {
  const gap = options?.gap ?? 14;
  const margin = options?.margin ?? 12;
  const topOffset = viewport.topOffset ?? 72;

  const width = Math.min(
    options?.preferredWidth ?? 340,
    Math.max(240, Math.floor(viewport.width * 0.42))
  );
  const maxHeight = Math.min(
    options?.preferredHeight ?? 460,
    Math.max(260, Math.floor(viewport.height - topOffset - margin * 2))
  );

  let side: HoverPreviewBox['side'];
  let left: number;

  if (viewport.width - anchor.right - gap - margin >= width) {
    side = 'right';
    left = anchor.right + gap;
  } else if (anchor.left - gap - margin >= width) {
    side = 'left';
    left = anchor.left - gap - width;
  } else {
    side = 'center';
    left = Math.max(margin, Math.round((viewport.width - width) / 2));
  }

  const minTop = topOffset + margin;
  const maxTop = Math.max(minTop, viewport.height - maxHeight - margin);
  const idealTop = anchor.top + anchor.height / 2 - maxHeight / 2;
  const top = Math.min(maxTop, Math.max(minTop, idealTop));

  return {
    left: Math.round(left),
    top: Math.round(top),
    width,
    maxHeight,
    side
  };
}
