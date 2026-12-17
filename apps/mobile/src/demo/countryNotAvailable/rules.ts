import { type Device, type Walk, back, freshWalk } from '../../kit/createWalk.ts';
import { SAMPLE_DEVICE, SAMPLE_NAME } from '../createOrg/CreateWalk.ts';

/** countries.yaml's `sold: false` rows (sc-158854): Paddle's list, read 12 Dec 2026, and the six under sanctions. Founding there creates nothing. */
const NOT_AVAILABLE: ReadonlySet<string> = new Set([
  'AF',
  'AQ',
  'MM',
  'CF',
  'CD',
  'HT',
  'IQ',
  'LY',
  'ML',
  'NI',
  'SO',
  'SS',
  'SD',
  'VE',
  'YE',
  'ZW',
  'CW',
  'SX',
  'BQ',
  'BY',
  'CU',
  'IR',
  'KP',
  'RU',
  'SY',
]);

function codeOf(country: string | null | undefined): string {
  return (country ?? '').trim().toUpperCase();
}

export function notAvailable(country: string | null | undefined): boolean {
  return NOT_AVAILABLE.has(codeOf(country));
}

/** General refuses a change only: an organisation already in such a country keeps it and saves. */
export function refusedChange(saved: string, picked: string): boolean {
  return codeOf(saved) !== codeOf(picked) && notAvailable(picked);
}

export function continueFrom(walk: Walk): 'stay' | 'onward' {
  return notAvailable(walk.country) ? 'stay' : 'onward';
}

export function dockHolds(walk: Walk): 'line' | 'box' | 'nothing' {
  if (notAvailable(walk.country)) return 'line';

  return walk.country == null ? 'nothing' : 'box';
}

export function detailsFocus({
  nameBlank,
  country,
  numberWrong = false,
}: {
  nameBlank: boolean;
  country: string | null;
  numberWrong?: boolean;
}): 'name' | 'country' | 'number' | null {
  if (nameBlank) return 'name';
  if (country == null || notAvailable(country)) return 'country';

  return numberWrong ? 'number' : null;
}

export const CUBAN_DEVICE: Device = { country: 'CU', zone: 'America/Havana' };

export const NOT_AVAILABLE_STATES = [
  'country-not-available',
  'country-not-available-search',
  'country-not-available-device',
  'country-not-available-continue',
  'country-not-available-refused',
] as const;

export type NotAvailableState = (typeof NOT_AVAILABLE_STATES)[number];

export function notAvailableStateOf(param: string | undefined): NotAvailableState | null {
  return NOT_AVAILABLE_STATES.find((state) => state === param) ?? null;
}

export type Landing = 'search' | 'question' | 'name';

export interface NotAvailableOpening {
  walk: Walk;
  focus: Landing;
  /** Chosen by a tap it is an alert; opened on it from the device it is plain text, there from the start. */
  announce: boolean;
  toPick: boolean;
}

/** Back from step 3: the refused country's step 2 again, the country as picked, the question first. */
export function backFromReady(walk: Walk): NotAvailableOpening {
  return { walk: back(walk), focus: 'question', announce: false, toPick: true };
}

export function openingOf(state: NotAvailableState): NotAvailableOpening {
  const named = { ...freshWalk(SAMPLE_DEVICE), name: SAMPLE_NAME, step: 2 as const, country: 'CU' };

  switch (state) {
    case 'country-not-available':
      return { walk: named, focus: 'question', announce: true, toPick: true };
    case 'country-not-available-search':
      return { walk: { ...named, query: 'cub' }, focus: 'search', announce: true, toPick: true };
    case 'country-not-available-device':
      return {
        walk: { ...freshWalk(CUBAN_DEVICE), name: SAMPLE_NAME, step: 2 },
        focus: 'question',
        announce: false,
        toPick: false,
      };
    case 'country-not-available-continue':
      return { walk: named, focus: 'search', announce: false, toPick: false };
    case 'country-not-available-refused':
      return { walk: named, focus: 'search', announce: true, toPick: true };
  }
}

export function detailsStart(
  region: string | undefined,
  country: string | undefined,
): { code: string | null; announce: boolean } {
  if (notAvailable(country)) return { code: codeOf(country), announce: true };
  if (notAvailable(region)) return { code: codeOf(region), announce: false };

  return { code: null, announce: false };
}

export type ListHeights = { header: number; heading: number; row: number; list: number };

/** Where the list stops to show a picked row (sc-186095): near the middle, at a row's edge, so the pinned All countries covers no country's name or currency. */
export function offsetToPick({ header, heading, row, list }: ListHeights, index: number): number {
  const middle = header + heading + index * row + row / 2;
  const rowsAbove = Math.round((middle - list / 2 - header) / row);

  return rowsAbove <= 0 ? 0 : header + rowsAbove * row;
}
