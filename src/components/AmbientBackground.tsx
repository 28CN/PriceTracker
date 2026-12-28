export default function AmbientBackground() {
  return (
    <>
      <svg
        className="ambient-background"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ambient-ribbon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent-cyan)" stopOpacity=".11" />
            <stop offset=".52" stopColor="var(--brand)" stopOpacity=".13" />
            <stop offset="1" stopColor="var(--brand)" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="ambient-glow-a">
            <stop offset="0" stopColor="var(--brand)" stopOpacity=".15" />
            <stop offset=".58" stopColor="var(--brand)" stopOpacity=".05" />
            <stop offset="1" stopColor="var(--brand)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ambient-glow-b">
            <stop offset="0" stopColor="var(--accent-cyan)" stopOpacity=".14" />
            <stop offset=".6" stopColor="var(--accent-cyan)" stopOpacity=".04" />
            <stop offset="1" stopColor="var(--accent-cyan)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ambient-glow-c">
            <stop offset="0" stopColor="var(--success)" stopOpacity=".07" />
            <stop offset="1" stopColor="var(--success)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="1220" cy="40" rx="520" ry="360" fill="url(#ambient-glow-a)" />
        <ellipse cx="180" cy="90" rx="460" ry="300" fill="url(#ambient-glow-b)" />
        <ellipse cx="860" cy="840" rx="520" ry="280" fill="url(#ambient-glow-c)" />
        <path
          d="M-100 760C160 560 350 790 620 635s438-94 650-260 292-80 350-34v180c-100-42-176-22-292 68-214 166-398 104-646 250S178 714-100 894Z"
          fill="url(#ambient-ribbon)"
        />
        <path
          d="M-80 747C182 576 365 785 624 638s430-92 646-263 290-78 350-32"
          fill="none"
          stroke="var(--brand)"
          strokeOpacity=".09"
          strokeWidth="1.5"
        />
      </svg>
      <div className="theme-ambient theme-ambient-primary" aria-hidden="true" />
      <div className="theme-ambient theme-ambient-secondary" aria-hidden="true" />
    </>
  );
}
