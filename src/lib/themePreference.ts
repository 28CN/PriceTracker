import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

import { THEME_STORAGE_KEY, THEMES, type ThemeId } from './theme';

export const THEME_PREFERENCE_KEY = 'theme';
export const THEME_OWNER_COOKIE = 'pt_theme_owner';
export const THEME_OWNER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const VALID_THEME_IDS = new Set<string>(THEMES.map((option) => option.id));
const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

/**
 * Short non-identifying marker for a signed-in user so the pre-paint script can
 * tell when a different account is using the same browser.
 */
export function themeOwnerMarker(userId: string): string {
  return createHash('sha256').update(userId).digest('hex').slice(0, 16);
}

/**
 * Parse a theme preference value stored in user_preferences.value (jsonb).
 * Accepts either a JSON string like "paper" or an object { theme: "paper" }.
 * Returns null for missing or unknown theme ids.
 */
export function parseThemePreference(value: unknown): ThemeId | null {
  if (isThemeId(value)) return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const candidate = (value as Record<string, unknown>).theme;
    if (isThemeId(candidate)) return candidate;
  }
  return null;
}

/** Null when nothing has been saved for this account yet or on read error. */
export async function fetchThemePreference(
  supabase: Pick<SupabaseClient, 'from'>,
  userId: string
): Promise<ThemeId | null> {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('value')
    .eq('user_id', userId)
    .eq('key', THEME_PREFERENCE_KEY)
    .maybeSingle();

  if (error) {
    console.error('[themePreference] could not read user preferences:', error.message);
    return null;
  }
  return parseThemePreference(data?.value);
}

/**
 * Pre-paint inline <script> for <head>.
 * Keep the theme-to-base mapping `m` in sync with src/lib/theme.ts.
 */
export function themeBootstrapScript(
  accountTheme: ThemeId | null,
  owner: string | null
): string {
  const safeTheme = parseThemePreference(accountTheme);
  const safeOwner = owner && SAFE_OWNER_RE.test(owner) ? owner : null;
  const themeLiteral = safeTheme ? JSON.stringify(safeTheme) : 'null';
  const ownerLiteral = safeOwner ? JSON.stringify(safeOwner) : 'null';

  return (
    `try{` +
    `var m={system:'system',light:'light',dark:'dark',pop:'light',paper:'light',console:'dark',bento:'light'};` +
    `var a=${themeLiteral};var o=${ownerLiteral};` +
    `var co=null;try{var cm=document.cookie.match(/(?:^|;\\s*)${THEME_OWNER_COOKIE}=([^;]*)/);co=cm?cm[1]:null;}catch(e){}` +
    `var s=null;` +
    `var ck=function(){if(o){try{document.cookie='${THEME_OWNER_COOKIE}='+o+'; Path=/; Max-Age=${THEME_OWNER_COOKIE_MAX_AGE}; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');}catch(e){}}};` +
    `if(o){` +
    `if(a&&Object.prototype.hasOwnProperty.call(m,a)){s=a;try{localStorage.setItem('${THEME_STORAGE_KEY}',a);}catch(e){}}` +
    `else if(!co||co===o){try{s=localStorage.getItem('${THEME_STORAGE_KEY}');}catch(e){}}` +
    `ck();` +
    `}else{try{s=localStorage.getItem('${THEME_STORAGE_KEY}');}catch(e){}}` +
    `var t=s&&Object.prototype.hasOwnProperty.call(m,s)?s:'system';` +
    `var b=m[t];` +
    `var r=document.documentElement;` +
    `r.dataset.theme=b;` +
    `if(t!==b){r.dataset.palette=t;}else{delete r.dataset.palette;}` +
    `r.style.colorScheme=b==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):b;` +
    `var c=document.querySelector('meta[name="color-scheme"]');` +
    `if(!c){c=document.createElement('meta');c.name='color-scheme';document.head.appendChild(c);}` +
    `c.content=b==='system'?'light dark':b;` +
    `}catch(e){}`
  );
}
