/** Préférences locales (confort uniquement) : jamais d'état de jeu ici. */
export function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(`battleship:${key}`);
  } catch {
    return null;
  }
}

export function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(`battleship:${key}`, value);
  } catch {
    /* stockage indisponible (navigation privée, quotas) : on ignore */
  }
}
