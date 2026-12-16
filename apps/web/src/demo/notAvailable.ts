import { deviceCountry } from '@soirely/domain';

import { rowOf } from './countryRows.ts';

export const NOT_AVAILABLE_LINE = 'Soirely isn’t available in this country.';

export const CUBAN_BROWSER = ['es-CU'] as const;
export const HAVANA = 'America/Havana';

export function isNotAvailable(code: string | null | undefined): boolean {
  return !rowOf((code ?? '').trim().toUpperCase()).sold;
}

export function notAvailableLine(code: string | null): string | null {
  return isNotAvailable(code) ? NOT_AVAILABLE_LINE : null;
}

/** General refuses a change to such a country; one the organisation already has stays and saves. */
export function changeLine(saved: string, chosen: string): string | null {
  return chosen === saved ? null : notAvailableLine(chosen);
}

/** The demo's forms start on the sample's country, unless the browser's own is one Soirely is not available in. */
export function startingCountry(languages: readonly string[], sample: string): string {
  const own = deviceCountry(languages);

  return own != null && isNotAvailable(own) ? own : sample;
}
