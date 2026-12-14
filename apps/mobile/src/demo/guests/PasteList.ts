import { formatPhone, phoneE164, phoneFields, phoneLengthProblem } from '@soirely/domain';

import type { ReviewRow } from './GuestsModel.ts';

/** The organisation the demo's event belongs to: Ireti at 40 is Ire Events', in Nigeria. */
export const ORG_COUNTRY = 'NG';

export const MOST_PASTED = 250;

export const WORKED = [
  'Good morning, here is our side 🙏🏾',
  '1. Chief Mrs Adaeze Okonkwo 0803 123 4567',
  '2. Dr & Mrs Bello +44 7911 123456',
  '3. Tunde Ade + 2',
  '4) Funmi Bakare - funmi.bakare@example.com',
  '5. 0812 345 6789',
  '• Uncle Segun',
  '08099887766',
].join('\n');

export const TWO_NUMBERS = `${WORKED}\nAunty Bisi 0803 111 2222 / 0705 333 4444`;

/** The number comes first, so a name ending in digits is not read into it. */
export function longList(rows: number): string {
  return Array.from(
    { length: rows },
    (_, at) =>
      `0803 ${String(at).padStart(3, '0')} ${String(at + 1).padStart(4, '0')} Guest ${at + 1}`,
  ).join('\n');
}

export interface PastedLine {
  name: string | null;
  numbers: readonly string[];
  email: string | null;
  companions: number;
}

const HEADER = /^\[[^\]]*\d[^\]]*\]\s*[^:]*:\s/u;
const MARKER = /^(?:\d+[.)]|[-–•*·])\s+/u;
const NUMBER = /(?:\+|00)?\d(?:[\s\-.()]*\d){6,}/gu;
const EMAIL = /[^\s,;:|/<>()[\]]+@[^\s,;:|/<>()[\]]+/u;
const EMAIL_WRAPPED = /[(<[]?[^\s,;:|/<>()[\]]+@[^\s,;:|/<>()[\]]+[)>\]]?/u;
const EMAIL_ENDS = /[,;:.!?)\]>]+$/u;
const EMPTY_BRACKETS = /\(\s*\)|\[\s*\]|<\s*>/gu;
const COMPANIONS = /\+\s?(\d+)\s*$/u;
const ENDS = /^[\s\-–,;:/|]+|[\s\-–,;:/|]+$/gu;
const READABLE = /[\p{L}\p{N}]/u;

interface Line extends PastedLine {
  marked: boolean;
}

function readLine(raw: string): Line {
  let rest = raw.replace(HEADER, '').trim();
  const marked = MARKER.test(rest);
  rest = rest.replace(MARKER, '');
  const found = rest.match(EMAIL)?.[0] ?? null;
  if (found != null) rest = rest.replace(EMAIL_WRAPPED, ' ');
  const email = found == null ? null : found.replace(EMAIL_ENDS, '');
  const numbers = (rest.match(NUMBER) ?? []).map((one) => one.trim());
  rest = rest.replace(NUMBER, ' ').replace(EMPTY_BRACKETS, ' ').replace(ENDS, '');
  let companions = 0;
  const plus = rest.match(COMPANIONS);
  const count = Number(plus?.[1] ?? 0);
  if (plus != null && count >= 1 && count <= 10) {
    companions = count;
    rest = rest.slice(0, plus.index);
  }
  const name = rest.replace(/\s+/gu, ' ').replace(ENDS, '');

  return { name: READABLE.test(name) ? name : null, numbers, email, companions, marked };
}

/** Each line with something to read is a row; an unmarked number or email under a named row that lacks it joins that row. */
export function readLines(text: string): PastedLine[] {
  const rows: PastedLine[] = [];

  for (const raw of text.split(/\r?\n/u)) {
    const line = readLine(raw);
    if (line.name == null && line.numbers.length === 0 && line.email == null) continue;
    const above = rows.at(-1);
    const joins =
      line.name == null &&
      !line.marked &&
      above?.name != null &&
      (line.numbers.length === 0 || above.numbers.length === 0) &&
      (line.email == null || above.email == null);
    if (joins && above != null) {
      rows[rows.length - 1] = {
        ...above,
        numbers: [...above.numbers, ...line.numbers],
        email: above.email ?? line.email,
        companions: above.companions || line.companions,
      };
      continue;
    }
    rows.push({
      name: line.name,
      numbers: line.numbers,
      email: line.email,
      companions: line.companions,
    });
  }

  return rows;
}

/** A number as it is saved, read with the organisation's country unless it carries its own code; null when it can't be read. */
export function savedNumber(written: string, org = ORG_COUNTRY): string | null {
  const typed = written.replace(/^00/u, '+');
  const e164 = phoneE164(typed, org);
  const fields = e164 == null ? null : phoneFields(e164);
  if (e164 == null || fields == null) return null;

  return phoneLengthProblem(fields.number, fields.country) == null ? formatPhone(e164) : null;
}

function numberFields(
  written: string,
  org: string,
): Pick<ReviewRow, 'country' | 'number' | 'saved' | 'unreadable'> {
  const saved = savedNumber(written, org);
  const fields = saved == null ? null : phoneFields(saved.replaceAll(' ', ''));
  if (saved == null || fields == null)
    return { country: org, number: written, saved: null, unreadable: true };

  return { country: fields.country, number: fields.number, saved, unreadable: false };
}

export interface Pasted {
  rows: ReviewRow[];
  over: { total: number; last: string } | null;
}

export function pastedRows(text: string, org = ORG_COUNTRY): Pasted {
  const lines = readLines(text);
  const rows = lines.slice(0, MOST_PASTED).map((line, at): ReviewRow => {
    const numbers = line.numbers.map((written) => savedNumber(written, org) ?? written);
    return {
      key: `pasted-${at + 1}`,
      name: line.name ?? '',
      ...(line.numbers[0] == null
        ? { country: org, number: '', saved: null, unreadable: false }
        : numberFields(line.numbers[0], org)),
      email: line.email ?? '',
      listed: false,
      numberAt: 0,
      places: line.companions,
      ...(numbers.length > 1 ? { numbers } : {}),
    };
  });
  const last = rows.at(-1);

  return {
    rows,
    over:
      lines.length > MOST_PASTED && last != null
        ? { total: lines.length, last: last.name === '' ? (last.saved ?? last.number) : last.name }
        : null,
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
  return numberFields(written, org);
}
