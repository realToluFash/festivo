import {
  formatPhone,
  numberFields,
  parsePastedGuestList,
  pastedGuestReview,
  readable,
  savedAs,
} from '@soirely/domain';

import type { ReviewRow } from './GuestsModel.ts';

/** The organisation the demo's event belongs to: Ire Events', in the United Kingdom. The guests pasted here are family in Nigeria, so their numbers carry +234. */
export const ORG_COUNTRY = 'GB';

export const WORKED = [
  'Good morning, here is our side 🙏🏾',
  '1. Chief Mrs Adaeze Okonkwo +234 803 123 4567',
  '2. Dr & Mrs Bello +44 7911 123456',
  '3. Tunde Ade + 2',
  '4) Funmi Bakare - funmi.bakare@example.com',
  '5. +234 812 345 6789',
  '• Uncle Segun',
  '+2348099887766',
].join('\n');

export const TWO_NUMBERS = `${WORKED}\nAunty Bisi +234 803 111 2222 / +234 705 333 4444`;

/** The number comes first, so a name ending in digits is not read into it. */
export function longList(rows: number): string {
  return Array.from(
    { length: rows },
    (_, at) =>
      `+234 803 ${String(at).padStart(3, '0')} ${String(at + 1).padStart(4, '0')} Guest ${at + 1}`,
  ).join('\n');
}

export function readLines(text: string) {
  return parsePastedGuestList(text, ORG_COUNTRY);
}

export function pastedRows(text: string) {
  const { rows, lastKept } = pastedGuestReview(text, ORG_COUNTRY);
  return {
    rows: rows.map(({ numbers, ...row }, index): ReviewRow => ({
      ...row,
      key: `pasted-${index + 1}`,
      saved: savedAs(row),
      unreadable: !readable(row),
      listed: false,
      ...(numbers.length > 1 ? { numbers: numbers.map((one) => formatPhone(one.number)) } : {}),
    })),
    over: lastKept == null ? null : { last: lastKept },
  };
}

export function pastedTextOf(state: string | null): string {
  if (state === 'pastedTwo') return TWO_NUMBERS;
  if (state === 'pasted250') return longList(312);
  return WORKED;
}

export function hasRows(text: string): boolean {
  return readLines(text).length > 0;
}

export function chosenNumber(
  written: string,
  org = ORG_COUNTRY,
): Pick<ReviewRow, 'country' | 'number' | 'saved' | 'unreadable'> {
  const fields = numberFields(written, org);
  return { ...fields, saved: savedAs(fields), unreadable: !readable(fields) };
}
