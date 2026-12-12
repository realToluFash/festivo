import { countryChoices, deviceCountry } from '@soirely/domain';

import { isNotAvailable } from '../notAvailable.ts';

export { isNotAvailable } from '../notAvailable.ts';

export const NIGERIAN_BROWSER = ['en-NG'] as const;
export const LAGOS = 'Africa/Lagos';

const NAMES = new Map(countryChoices('en').map(({ code, name }) => [code, name]));

export function notAvailableLine(code: string | null): string | null {
  if (code == null || !isNotAvailable(code)) return null;
  const upper = code.trim().toUpperCase();

  return `Soirely isn’t available in ${NAMES.get(upper) ?? upper}.`;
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
