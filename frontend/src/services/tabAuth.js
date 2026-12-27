const TAB_TOKEN_KEY = 'mm_tab_auth_token';
const INSTALL_FLAG = '__mmTabAuthFetchInstalled';

export function getTabToken() {
  try {
    return window.sessionStorage.getItem(TAB_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setTabToken(token) {
  try {
    if (token) {
      window.sessionStorage.setItem(TAB_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(TAB_TOKEN_KEY);
    }
  } catch {
    // Ignore storage failures (e.g., restricted browser contexts).
  }
}

export function clearTabToken() {
  try {
    window.sessionStorage.removeItem(TAB_TOKEN_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function installTabAuthFetch() {
  if (typeof window === 'undefined' || window[INSTALL_FLAG]) {
    return;
  }

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    const token = getTabToken();

    if (token && url.startsWith('/api/')) {
      const headers = new Headers(
        init.headers || (typeof input !== 'string' ? input?.headers : undefined)
      );
      if (!headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return originalFetch(input, { ...init, headers });
    }

    return originalFetch(input, init);
  };

  window[INSTALL_FLAG] = true;
}
