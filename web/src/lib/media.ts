import { useSyncExternalStore } from 'react';

/** Suit une media query CSS (ex. écran tactile, largeur). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Écran principalement tactile (téléphone, tablette). */
export const useIsTouch = () => useMediaQuery('(pointer: coarse)');
