import type { ServingPlace, WentWords } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { dateLocale } from '../../../i18n/index.ts';
import { itemName } from './howItsGoingRead.ts';
import { dietName } from './kitchenSheet.ts';
import { servingTableName } from './servingTableName.ts';

export function wentWords(t: TFunction, timeZone: string): WentWords {
  return {
    say: (key, values) => t(`howServiceWent.${key}`, values ?? {}),
    locale: dateLocale(),
    timeZone,
    item: (name) => itemName(t, name),
    place: (place: ServingPlace) => servingTableName(t, place),
    flag: (kind, code) =>
      kind === 'diet' ? dietName(t, code) : t(`guestNeeds.allergyName.${code}`),
  };
}
