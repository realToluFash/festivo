import { type MeasurementSystem, type SeatingLayout } from '@soirely/api-client';
import { type TFunction } from 'i18next';

import { currentLocale } from '../../../i18n/index.ts';
import { lengthWords } from './seatingUnits.ts';

export const LAYOUT_NAME_MAXIMUM = 80;

export function lengthIn(name: string): number {
  return [...name].length;
}

/** "{room name}, {venue name}", the venue alone without a room name, the room alone without a venue or past 80 characters, and blank with neither (sc-4718, Decided, 21 Oct). */
export function nameDefault(room: string | null, venue: string | null): string {
  const named = room?.trim() ?? '';
  const at = venue?.trim() ?? '';

  if (named === '') return at;
  if (at === '') return named;
  const both = `${named}, ${at}`;

  return lengthIn(both) > LAYOUT_NAME_MAXIMUM ? named : both;
}

/** Blank and over 80 are refused before anything is sent; a taken name is the server's to refuse. */
export function nameRefusal(t: TFunction, name: string): string | null {
  const trimmed = name.trim();

  if (trimmed === '') return t('seating.layouts.nameBlank');
  if (lengthIn(trimmed) > LAYOUT_NAME_MAXIMUM) return t('seating.layouts.nameLong');
  return null;
}

export function byName(layouts: readonly SeatingLayout[], locale: string): SeatingLayout[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });

  return [...layouts].sort((a, b) => collator.compare(a.name, b.name));
}

export function sizeWords(t: TFunction, layout: SeatingLayout, system: MeasurementSystem) {
  const locale = currentLocale();

  return {
    width: lengthWords(t, locale, layout.room.widthCm, system),
    roomLength: lengthWords(t, locale, layout.room.lengthCm, system),
  };
}

export function countWords(t: TFunction, layout: SeatingLayout) {
  return {
    tables: t('seating.layouts.tables', { count: layout.tables }),
    seats: t('seating.layouts.seats', { count: layout.seats }),
  };
}

export function altOf(t: TFunction, layout: SeatingLayout, system: MeasurementSystem): string {
  return t('seating.layouts.alt', { ...sizeWords(t, layout, system), ...countWords(t, layout) });
}
