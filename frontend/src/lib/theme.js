import { useEffect, useState } from 'react';

const STORAGE_KEY = 'mymentor-theme';
const THEME_EVENT = 'mymentor-theme-change';
const VALID_MODES = new Set(['light', 'dark', 'system']);

let initialized = false;

export function getStoredThemeMode() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && VALID_MODES.has(raw)) return raw;
  } catch {
    // Ignore storage access failures (e.g., private browsing).
  }
  return 'system';
}

export function getSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(mode) {
  return mode === 'system' ? getSystemTheme() : mode;
}

export function applyTheme(mode) {
  const safeMode = VALID_MODES.has(mode) ? mode : 'system';
  const resolved = resolveTheme(safeMode);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themeMode = safeMode;
  root.style.colorScheme = resolved;
  return resolved;
}

export function setThemeMode(mode) {
  const safeMode = VALID_MODES.has(mode) ? mode : 'system';
  try {
    window.localStorage.setItem(STORAGE_KEY, safeMode);
  } catch {
    // Ignore storage write failures.
  }
  const resolved = applyTheme(safeMode);
  window.dispatchEvent(
    new CustomEvent(THEME_EVENT, { detail: { mode: safeMode, resolved } })
  );
  return resolved;
}

export function initTheme() {
  applyTheme(getStoredThemeMode());
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (media) {
    const onSystemChange = () => {
      const currentMode = getStoredThemeMode();
      if (currentMode === 'system') {
        const resolved = applyTheme('system');
        window.dispatchEvent(
          new CustomEvent(THEME_EVENT, { detail: { mode: 'system', resolved } })
        );
      }
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onSystemChange);
    } else if (typeof media.addListener === 'function') {
      media.addListener(onSystemChange);
    }
  }

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      const nextMode = getStoredThemeMode();
      const resolved = applyTheme(nextMode);
      window.dispatchEvent(
        new CustomEvent(THEME_EVENT, { detail: { mode: nextMode, resolved } })
      );
    }
  });
}

export function useTheme() {
  const [mode, setMode] = useState(getStoredThemeMode);
  const [resolved, setResolved] = useState(() => resolveTheme(getStoredThemeMode()));

  useEffect(() => {
    initTheme();
    const sync = () => {
      const nextMode = getStoredThemeMode();
      setMode(nextMode);
      setResolved(resolveTheme(nextMode));
    };
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);

  return {
    mode,
    resolved,
    setMode(nextMode) {
      const nextResolved = setThemeMode(nextMode);
      setMode(nextMode);
      setResolved(nextResolved);
    },
  };
}
