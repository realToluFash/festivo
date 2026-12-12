import { isNotSold, refusedMove as movesToNotSold } from '@soirely/domain';
import type { TFunction } from 'i18next';

export function notReleasedLine(country: string | null | undefined, t: TFunction): string | null {
  return isNotSold(country) ? t('forms.countryNotReleased') : null;
}

export function refusedMove(saved: string, picked: string, t: TFunction): string | null {
  return movesToNotSold(saved, picked) ? t('forms.countryNotReleased') : null;
}
