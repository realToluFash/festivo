import { CURRENCY_CODES, currencyLabel, type ZoneRow, zoneCity } from '@soirely/domain';

import { ZONE_LISTS } from '../zoneRow/zoneRows.ts';

/** A saved code no currency list names any more. */
export const UNNAMED_CURRENCY = 'ZWL';

/** The zone's city as the Time zone field names it, for a title or a line: the list's city, else the last part of the ID; null with no zone (sc-190508). */
export function zoneCityOf(zone: string, rows: readonly ZoneRow[] = ZONE_LISTS.en): string | null {
  if (zone.trim() === '') return null;

  return rows.find((row) => row.id === zone)?.city || zoneCity(zone);
}

/** "Nigerian Naira (NGN)": the name, then the code once; a code nothing names shows alone; null when blank (sc-190508). */
export function currencyShown(code: string, locale = 'en'): string | null {
  if (code === '') return null;

  return CURRENCY_CODES.includes(code) ? currencyLabel(code, locale) : code;
}
