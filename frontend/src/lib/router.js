import { useEffect, useState } from 'react';

// The app uses hash routing (`#appointments`, `#admin-users`, ...). This helper
// keeps public auth routes readable without adding a router dependency.
export function parseLocation(hash = window.location.hash) {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');

  const path = pathPart.replace(/^\/+/, '');

  return {
    path,
    params: Object.fromEntries(new URLSearchParams(queryPart).entries()),
    hash: raw,
  };
}

export function useHashRoute() {
  const [location, setLocation] = useState(() => parseLocation());

  useEffect(() => {
    function handleChange() {
      setLocation(parseLocation());
    }

    window.addEventListener('hashchange', handleChange);
    return () => window.removeEventListener('hashchange', handleChange);
  }, []);

  return location;
}
