export type NavItemKey = 'home' | 'dashboard' | 'add' | 'compare' | 'deals' | 'hunt' | 'about' | 'install';

export type NavItem = {
  key: NavItemKey;
  href: string;
  label: string;
  /** Other paths that count as this page, e.g. /manage for Add. */
  alsoActiveOn?: string[];
  /** False when the phone tab bar has no room; the page stays in the top bar and menus. */
  onPhone?: boolean;
};

/** Only pages that exist. Visitors who are not signed in see Home, Deals, Guide and Install. */
export function navItemsFor(
  signedIn: boolean,
  options?: { showDiecastBoard?: boolean }
): NavItem[] {
  if (!signedIn) {
    return [
      { key: 'home', href: '/', label: 'Home' },
      { key: 'deals', href: '/deals', label: 'Deals' },
      { key: 'about', href: '/about', label: 'Guide' },
      { key: 'install', href: '/install', label: 'Install' }
    ];
  }
  const items: NavItem[] = [
    { key: 'dashboard', href: '/', label: 'Dashboard' },
    { key: 'add', href: '/add', label: 'Add', alsoActiveOn: ['/manage'] },
    { key: 'compare', href: '/compare', label: 'Compare' },
    { key: 'deals', href: '/deals', label: 'Deals' }
  ];
  if (options?.showDiecastBoard) {
    items.push({ key: 'hunt', href: '/hunt', label: 'Hunt' });
  }
  // Guide and Install stay in the top bar and account menu on phones.
  items.push(
    { key: 'about', href: '/about', label: 'Guide', onPhone: false },
    { key: 'install', href: '/install', label: 'Install', onPhone: false }
  );
  return items;
}

function matches(base: string, pathname: string): boolean {
  if (base === '/') return pathname === '/';
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return [item.href, ...(item.alsoActiveOn ?? [])].some((base) => matches(base, pathname));
}
