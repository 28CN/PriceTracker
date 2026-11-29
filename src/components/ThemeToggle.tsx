'use client';

import { Check, Laptop, Moon, Palette, Sun } from 'lucide-react';
import { Fragment, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import {
  THEMES,
  THEME_STORAGE_KEY,
  baseOf,
  paletteOf,
  parseTheme,
  type PaletteId,
  type ThemeId
} from '@/lib/theme';

function syncThemeColorMeta(root: HTMLElement, palette: PaletteId | null) {
  const existing = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  if (palette) {
    const canvas = window.getComputedStyle(root).getPropertyValue('--canvas').trim();
    if (!canvas) return;
    if (existing.length > 0) {
      for (const meta of existing) {
        if (meta.dataset.origThemeColor === undefined) {
          meta.dataset.origThemeColor = meta.content;
        }
        meta.content = canvas;
      }
    } else {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = canvas;
      meta.dataset.paletteThemeColor = '1';
      document.head.appendChild(meta);
    }
    return;
  }

  for (const meta of existing) {
    if (meta.dataset.paletteThemeColor === '1') {
      meta.remove();
    } else if (meta.dataset.origThemeColor !== undefined) {
      meta.content = meta.dataset.origThemeColor;
      delete meta.dataset.origThemeColor;
    }
  }
}

function applyTheme(id: ThemeId) {
  const root = document.documentElement;
  const base = baseOf(id);
  const palette = paletteOf(id);

  root.dataset.theme = base;
  if (palette) {
    root.dataset.palette = palette;
  } else {
    delete root.dataset.palette;
  }

  const resolved =
    base === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : base;
  root.style.colorScheme = resolved;

  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  meta.content = base === 'system' ? 'light dark' : base;

  syncThemeColorMeta(root, palette);

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage restrictions.
  }
}

function readSavedTheme(): ThemeId {
  try {
    return parseTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeId>('system');
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();
  const headingId = useId();

  useEffect(() => {
    const initial = readSavedTheme();
    setTheme(initial);
    applyTheme(initial);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystem = () => {
      if (readSavedTheme() === 'system') {
        applyTheme('system');
      }
    };
    media.addEventListener('change', syncSystem);
    return () => media.removeEventListener('change', syncSystem);
  }, []);

  const closeMenu = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        buttonRef.current?.focus({ preventScroll: true });
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    function onMouseDown(event: MouseEvent) {
      const node = wrapRef.current;
      const target = event.target as HTMLElement | null;
      if (node && target && !node.contains(target)) {
        const clickedInteractive = Boolean(
          target.closest('a,button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])')
        );
        closeMenu(!clickedInteractive);
      }
    }

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      }
    }

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[focusedIndex]?.focus({ preventScroll: true });
  }, [open, focusedIndex]);

  function openMenu(initialIndex?: number) {
    const activeIndex = THEMES.findIndex((option) => option.id === theme);
    const startIndex = initialIndex ?? (activeIndex >= 0 ? activeIndex : 0);
    setFocusedIndex(startIndex);
    setOpen(true);
  }

  function chooseTheme(id: ThemeId) {
    setTheme(id);
    applyTheme(id);
    closeMenu(true);
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openMenu();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(THEMES.length - 1);
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const total = THEMES.length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setFocusedIndex((current) => (current + 1) % total);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setFocusedIndex((current) => (current - 1 + total) % total);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setFocusedIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setFocusedIndex(total - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const option = THEMES[focusedIndex];
      if (option) chooseTheme(option.id);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  const currentOption = THEMES.find((option) => option.id === theme) ?? THEMES[0];
  const activePalette = paletteOf(theme);
  const Icon = activePalette
    ? Palette
    : theme === 'light'
      ? Sun
      : theme === 'dark'
        ? Moon
        : Laptop;
  const label = `Theme: ${currentOption.label}`;

  return (
    <div className="theme-picker panel-wrap" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`icon-button theme-picker-trigger${open ? ' is-open' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={label}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={onTriggerKeyDown}
      >
        <Icon size={18} aria-hidden="true" />
      </button>

      {open ? (
        <div className="panel theme-picker-panel">
          <div id={headingId} className="theme-picker-heading">
            Theme
          </div>
          <div
            id={menuId}
            className="theme-picker-list"
            role="menu"
            aria-labelledby={headingId}
            onKeyDown={onMenuKeyDown}
          >
            {THEMES.map((option, index) => {
              const checked = option.id === theme;
              const startsOptInGroup =
                index > 0 && paletteOf(option.id) !== null && paletteOf(THEMES[index - 1].id) === null;
              return (
                <Fragment key={option.id}>
                  {startsOptInGroup ? <div className="theme-picker-divider" role="separator" /> : null}
                  <button
                    ref={(el) => {
                      itemRefs.current[index] = el;
                    }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={checked}
                    tabIndex={index === focusedIndex ? 0 : -1}
                    className={`theme-picker-option${checked ? ' is-selected' : ''}`}
                    onClick={() => chooseTheme(option.id)}
                    onFocus={() => setFocusedIndex(index)}
                  >
                    <span className="theme-swatch" data-swatch={option.id} aria-hidden="true">
                      <span className="theme-swatch-dot is-canvas" />
                      <span className="theme-swatch-dot is-surface" />
                      <span className="theme-swatch-dot is-brand" />
                    </span>
                    <span className="theme-picker-label">{option.label}</span>
                    <span className="theme-picker-check" aria-hidden="true">
                      {checked ? <Check size={15} strokeWidth={2.4} /> : null}
                    </span>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
