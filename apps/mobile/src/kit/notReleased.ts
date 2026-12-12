import { isNotReleased, refusedMove as movesToNotReleased } from '@soirely/domain';
import type { TFunction } from 'i18next';

export function notReleasedLine(country: string | null | undefined, t: TFunction): string | null {
  return isNotReleased(country) ? t('forms.countryNotReleased') : null;
}

export function refusedMove(saved: string, picked: string, t: TFunction): string | null {
  return movesToNotReleased(saved, picked) ? t('forms.countryNotReleased') : null;
}
