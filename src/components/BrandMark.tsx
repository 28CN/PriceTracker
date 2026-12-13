// PriceTracker brand mark: a price tag with a downward arrow (a price drop).
// Inline SVG drawn in currentColor, so it follows every theme's .brand-mark colour.
export default function BrandMark({ size = 21 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8.5 3h7L20 7.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5L8.5 3Z" />
      <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <path d="M12 11.5v6M9.5 15l2.5 2.5 2.5-2.5" />
    </svg>
  );
}
