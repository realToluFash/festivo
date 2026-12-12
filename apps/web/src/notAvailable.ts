import { countryName, isNotReleased } from '@soirely/domain';
import type { TFunction } from 'i18next';

export function notAvailableLine(code: string | null, locale: string, t: TFunction): string | null {
  return code == null || !isNotReleased(code)
    ? null
    : t('createOrganisation.notAvailable', { country: countryName(code.trim(), locale) });
}
