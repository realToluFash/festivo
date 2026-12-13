import { isNotSold } from '@soirely/domain';
import type { TFunction } from 'i18next';

export function notAvailableLine(code: string | null, t: TFunction): string | null {
  return code == null || !isNotSold(code) ? null : t('createOrganisation.notAvailable');
}
