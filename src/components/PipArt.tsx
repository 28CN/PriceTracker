import type { CSSProperties } from 'react';

// Phase 2 Pip scenes: one light-theme illustration per low-frequency spot
// (Guide sections, 404, empty Compare). Plain <img> with fixed intrinsic size so
// layout does not shift. Decorative: hidden from readers.
// Never on product cards, Picked for you cards or Deals cards.
const SCENES = {
  'scene-404': [276, 360],
  'empty-compare': [511, 360],
  'guide-step-1': [312, 360],
  'guide-step-2': [483, 360],
  'guide-step-3': [385, 360],
  'guide-step-4': [315, 360],
  // Left-facing redraws (not mirror flips) for spots where Pip sits to the
  // RIGHT of the heading or text it belongs to.
  'guide-step-1-left': [312, 360],
  'guide-step-2-left': [482, 360],
  'guide-step-3-left': [396, 360],
  'guide-step-4-left': [315, 360],
  'install-phone': [304, 360],
  // Asset-pack scenes (18 Dec): transparent cutouts, tightly cropped, so each
  // has its own natural aspect ratio instead of a fixed square tile.
  'pip-activity-caught-up': [295, 360],
  'pip-collector-car': [296, 360],
  'pip-fuel-watch': [335, 360],
  'bob-wait-for-sale': [476, 360],
  'kip-deals-scout': [341, 360],
  // Low-frequency About story & built-page footer (25 Dec): transparent cutouts,
  // tightly cropped to natural aspect ratio.
  'trio-perth-friends': [553, 360],
  'pip-rottnest-daisy': [274, 360]
} as const;

export type PipScene = keyof typeof SCENES;

type PipArtProps = {
  scene: PipScene;
  /** Rendered height in px (desktop). Width follows the image's aspect ratio. */
  height: number;
  className?: string;
  /** Load right away (above the fold) instead of lazily. */
  eager?: boolean;
};

export default function PipArt({ scene, height, className, eager = false }: PipArtProps) {
  const [w, h] = SCENES[scene];
  const style = { '--pip-art-h': `${height}px`, aspectRatio: `${w} / ${h}` } as CSSProperties;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small pre-sized local WebP
    <img
      className={['pip-art', className].filter(Boolean).join(' ')}
      src={`/mascot/${scene}.webp`}
      width={w}
      height={h}
      alt=""
      aria-hidden="true"
      decoding="async"
      loading={eager ? 'eager' : 'lazy'}
      style={style}
    />
  );
}
