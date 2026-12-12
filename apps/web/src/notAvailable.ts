import { countryName } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** Where Soirely founds no organisation (sc-150613): the country stays in every list, and choosing it says why. */
export const NOT_AVAILABLE: readonly string[] = ['NG'];

export function isNotAvailable(code: string | null): boolean {
  return code != null && NOT_AVAILABLE.includes(code.trim().toUpperCase());
}

export function notAvailableLine(code: string | null, locale: string, t: TFunction): string | null {
  return code == null || !isNotAvailable(code)
    ? null
    : t('createOrganisation.notAvailable', { country: countryName(code.trim(), locale) });
}
