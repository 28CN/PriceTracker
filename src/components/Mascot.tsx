import type { CSSProperties } from 'react';

// Pip, the PriceTracker quokka mascot. The picture is picked purely with CSS
// from the <html> theme attributes (see .mascot in globals.css), so it follows
// the saved theme before hydration and adds no client JavaScript.
// Only the active theme's WebP is downloaded. Decorative: hidden from readers.
type MascotProps = {
  /** 'theme' shows the Pip outfit for the active theme; 'empty' shows Pip with an empty basket. */
  variant?: 'theme' | 'empty';
  /** Rendered height in px. Width follows each image's own aspect ratio. */
  height?: number;
  className?: string;
};

export default function Mascot({ variant = 'theme', height = 120, className }: MascotProps) {
  const style = { '--mascot-h': `${height}px` } as CSSProperties;
  return (
    <span
      className={['mascot', variant === 'empty' ? 'mascot-empty' : '', className].filter(Boolean).join(' ')}
      style={style}
      aria-hidden="true"
    />
  );
}
