export const TRACK_POPUP_CLASS = 'track-popup-ext';

const POPUP_CHROME_CSS = `
.app-shell:has(.${TRACK_POPUP_CLASS}) > header.topbar,
.app-shell:has(.${TRACK_POPUP_CLASS}) > nav.main-nav-bottom,
html[data-track-popup='ext'] .app-shell > header.topbar,
html[data-track-popup='ext'] .app-shell > nav.main-nav-bottom {
  display: none !important;
}
.app-shell:has(.${TRACK_POPUP_CLASS}) > .page,
html[data-track-popup='ext'] .app-shell > .page {
  padding: var(--space-3) var(--space-3) var(--space-4);
}
`;

export default function TrackPopupStyle() {
  return <style dangerouslySetInnerHTML={{ __html: POPUP_CHROME_CSS }} />;
}
