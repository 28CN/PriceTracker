const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, label, form, [role="button"], [role="link"], .info-tip, .edit-panel, .offer-actions';

/**
 * Decide whether a click/tap on a product card should toggle its expanded state.
 * Keeps interactive controls (Edit button, shop links, InfoTips, Bought/Collection
 * controls, Edit form) and active text selections from toggling the card.
 */
export function shouldToggleCardOnClick(options: {
  isEditing: boolean;
  target: EventTarget | null;
  hasTextSelection?: boolean;
}): boolean {
  if (options.isEditing) return false;
  if (options.hasTextSelection) return false;
  const target = options.target;
  const element =
    target && typeof (target as Element).closest === 'function'
      ? (target as Element)
      : target && 'parentElement' in target
        ? ((target as Node).parentElement as Element | null)
        : null;
  if (element && element.closest(INTERACTIVE_SELECTOR)) {
    return false;
  }
  return true;
}

export function hasNonEmptySelection(): boolean {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') {
    return false;
  }
  const selection = window.getSelection();
  return Boolean(selection && selection.toString().trim().length > 0);
}
