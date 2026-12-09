import { type ServingPlace, servingPlaceWords } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** A place a tray serves, named as `servingPlaceWords` reads it (sc-4005, sc-36033). */
export function servingTableName(t: TFunction, place: ServingPlace): string {
  const words = servingPlaceWords(place);
  switch (words.kind) {
    case 'name':
      return words.name;
    case 'row':
      return t('service.floor.row', { label: words.label });
    case 'seat':
      return t('service.floor.seat', { seat: words.seat });
    case 'numbered':
      return t('service.floor.seatRange', { first: words.first, last: words.last });
    case 'span':
      return t('service.floor.seatSpan', { first: words.first, last: words.last });
  }
}
