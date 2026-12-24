import { useEffect, useState } from 'react';

const STORAGE_KEY = 'mymentor-nav-behavior';
const NAV_EVENT = 'mymentor-nav-behavior-change';
const VALID_MODES = new Set(['always', 'auto-hide']);

export function getStoredNavBehavior() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && VALID_MODES.has(raw)) return raw;
  } catch {
    // Ignore storage access failures.
  }
  return 'auto-hide';
}

export function setNavBehavior(mode) {
  const safeMode = VALID_MODES.has(mode) ? mode : 'auto-hide';
  try {
    window.localStorage.setItem(STORAGE_KEY, safeMode);
  } catch {
    // Ignore storage write failures.
  }
  window.dispatchEvent(new CustomEvent(NAV_EVENT, { detail: { mode: safeMode } }));
  return safeMode;
}

export function useNavBehavior() {
  const [mode, setModeState] = useState(getStoredNavBehavior);

  useEffect(() => {
    const sync = () => setModeState(getStoredNavBehavior());
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) sync();
    };
    window.addEventListener(NAV_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(NAV_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return {
    mode,
    setMode(nextMode) {
      const saved = setNavBehavior(nextMode);
      setModeState(saved);
    },
  };
}
