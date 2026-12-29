import { type RenewalKeys } from '@soirely/api-client';

const KEY = 'soirely.renewal';

let unstored: string | null = null;

/** Shared by the browser's tabs, as the refresh cookie is. */
export const renewalKeys: RenewalKeys = {
  current: () => {
    const kept = read() ?? unstored;
    if (kept != null && kept !== '') return kept;

    // Not randomUUID(), which a plain-http host other than localhost does not have.
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');

    try {
      localStorage.setItem(KEY, key);
    } catch {
      unstored = key;
    }

    return key;
  },

  answered: (key) => {
    if (unstored === key) unstored = null;
    if (read() === key) localStorage.removeItem(KEY);
  },
};

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
