import { heldCurrencyLabel, listedZoneCity, type ZoneRow } from '@soirely/domain';
import { ZONE_LISTS, type ZoneLanguage } from '../zoneRow/zoneRows.ts';
import { say } from './EventsWords.ts';

export const NEW_YORK = 'America/New_York';
/** A zone the list lacks, shown by the last part of its ID. */
export const UNLISTED_ZONE = 'America/Argentina/Rio_Gallegos';
/** A saved code no currency list names any more. */
export const UNNAMED_CURRENCY = 'ZWL';

const listed = new WeakMap<readonly ZoneRow[], ReadonlyMap<string, string>>();

function citiesOf(rows: readonly ZoneRow[]): ReadonlyMap<string, string> {
  const known = listed.get(rows) ?? new Map(rows.map((row) => [row.id, row.city]));
  listed.set(rows, known);

  return known;
}

/** The zone's city as the Time zone field names it, through the product's own `listedZoneCity`; null with no zone (sc-190508). */
export function zoneCityOf(zone: string, rows: readonly ZoneRow[] = ZONE_LISTS.en): string | null {
  if (zone.trim() === '') return null;

  return listedZoneCity(zone, citiesOf(rows));
}

/** The city of a zone an event has, as its Time zone field has it in that language. */
export const cityIn = (zone: string, language: ZoneLanguage): string =>
  zoneCityOf(zone, ZONE_LISTS[language]) ?? '';

/** "Nigerian Naira (NGN)" through the product's `heldCurrencyLabel`, a retired code with its notice; null when blank (sc-190508). */
export function currencyShown(code: string, locale = 'en'): string | null {
  if (code === '') return null;

  return heldCurrencyLabel(code, locale, say.currencyRetired);
}
