import {
  findNumbers,
  isSupportedCountry,
  parsePhoneNumber,
  validatePhoneNumberLength,
} from 'libphonenumber-js/max';

import { MOST_PICKED, type ReviewRow, numberFields, savedAs } from './contactsReview.ts';

export interface PastedGuestLine {
  name: string | null;
  numbers: readonly string[];
  email: string | null;
  companions: number;
}

const BRACKETED_HEADER =
  /^\[\d{1,4}[./-]\d{1,2}(?:[./-]\d{1,4})?,?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?\]\s+[^:]+:\s/iu;
const UNBRACKETED_HEADER =
  /^\d{1,2}\/\d{1,2}\/\d{4}, (?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)? - \s*[^\s:][^:]*: /u;
const MARKER = /^(?:\d+[.)]|[-–•*·])\s+/u;
const EMAIL = /[^\s,;:|/<>()[\]]*@[^\s,;:|/<>()[\]]*/u;
const NUMBER_RUN = /(?:\+|\()?\d(?:[\s\-.()]*\d){6,}\)?/gu;
const WRITTEN_NUMBER_RUN = /(?:\+\d(?:[\s\-.()]*\d){4,}|\(?\d(?:[\s\-.()]*\d){6,})\)?/gu;
const NUMBER_GROUP = /\d+/gu;
const COMPACT_SHORT_NUMBER = /^\+\d{5,6}\)?$/u;
const COMPANIONS = /\+\s*(\d+)$/u;
const OUTER_SEPARATORS = /^[\s\-–,;:/|]+|[\s\-–,;:/|]+$/gu;
const TRAILING_SEPARATOR = /[\s\-–,;:/|]+$/u;
const DETACHED_NAME_PUNCTUATION = /([^\s\-–,;:/|.!?][.!?]*)[\s\-–,;:/|][\s\-–,;:/|.!?]*$/u;
const READABLE = /[\p{L}\p{N}]/u;

type NumberSpan = { start: number; end: number; number: string };

function validNumber(written: string, country: string): string | null {
  const text = written.replace(/^\(([^()]*)\)$/u, '$1').replace(/^00/u, '+');
  const match = findNumbers(text, {
    ...(isSupportedCountry(country) ? { defaultCountry: country } : {}),
    v2: true,
  })[0];

  return match?.startsAt === 0 && match.endsAt === text.length ? match.number.number : null;
}

function numbersIn(run: string, country: string, written: boolean): NumberSpan[] {
  const groups = [...run.matchAll(NUMBER_GROUP)];
  const spans: NumberSpan[] = [];
  for (let first = 0; first < groups.length; first += 1) {
    const group = groups[first]!;
    const start = first === 0 ? 0 : group.index;
    let digits = 0;
    let number: NumberSpan | null = null;
    let lastMatched = first;
    for (let last = first; last < groups.length; last += 1) {
      const next = groups[last]!;
      digits += next[0].length;
      if (digits > 17) break;
      if (digits < 7) continue;
      const end = next.index + next[0].length + (run[next.index + next[0].length] === ')' ? 1 : 0);
      const saved = validNumber(run.slice(start, end), country);
      if (saved != null) {
        number = { start, end, number: saved };
        lastMatched = last;
      }
    }
    if (number != null) {
      spans.push(number);
      first = lastMatched;
    }
  }

  const [local] = spans;
  if (
    written &&
    spans.length === 1 &&
    local != null &&
    local.start > 0 &&
    run.startsWith('+') &&
    validatePhoneNumberLength(run.slice(0, local.start).trimEnd()) === 'TOO_SHORT' &&
    validatePhoneNumberLength(run) === 'TOO_LONG' &&
    run.slice(local.start, local.end).replace(/\D/gu, '') ===
      parsePhoneNumber(local.number).nationalNumber
  ) {
    return [{ start: 0, end: run.length, number: run }];
  }

  const numberRun = written ? WRITTEN_NUMBER_RUN : NUMBER_RUN;
  const found: NumberSpan[] = [];
  let end = 0;
  for (const span of [...spans, { start: run.length, end: run.length, number: '' }]) {
    for (const invalid of run.slice(end, span.start).matchAll(numberRun)) {
      if (written && COMPACT_SHORT_NUMBER.test(invalid[0])) continue;
      const start = end + invalid.index;
      found.push({ start, end: start + invalid[0].length, number: invalid[0] });
    }
    if (span.number !== '') found.push(span);
    end = span.end;
  }
  return found;
}

/** A pasted line without its WhatsApp message header. A line with none keeps its leading tab, which is an empty first column. */
export function withoutHeader(raw: string): string {
  const line = raw.trimStart();
  const header = BRACKETED_HEADER.exec(line) ?? UNBRACKETED_HEADER.exec(line);

  return header == null ? raw : line.slice(header[0].length);
}

/** A pasted line without its message header and list marker, its contacts still on it. */
export function withoutLineStart(raw: string): string {
  return withoutHeader(raw).trimStart().replace(MARKER, '');
}

function readLine(
  raw: string,
  country: string,
  written: boolean,
): PastedGuestLine & { marked: boolean } {
  let rest = withoutHeader(raw).trimStart();
  const marked = MARKER.test(rest);
  rest = rest.replace(MARKER, '');

  const address = EMAIL.exec(rest);
  let email: string | null = null;
  if (address != null) {
    email = address[0].replace(/[.!?]+$/u, '');
    let from = address.index;
    let to = from + address[0].length;
    const opener = rest[from - 1];
    const closer = opener === '(' ? ')' : opener === '<' ? '>' : opener === '[' ? ']' : null;
    if (closer != null && rest[to] === closer) {
      from -= 1;
      to += 1;
    }
    rest = rest.slice(0, from) + ' ' + rest.slice(to);
  }

  const numbers: string[] = [];
  let name = '';
  let end = 0;
  const numberRun = written ? WRITTEN_NUMBER_RUN : NUMBER_RUN;
  for (const run of rest.matchAll(numberRun)) {
    for (const span of numbersIn(run[0], country, written)) {
      const between = rest.slice(end, run.index + span.start);
      name +=
        (written && numbers.length > 0 ? between.replace(OUTER_SEPARATORS, '') : between) + ' ';
      numbers.push(written ? run[0].slice(span.start, span.end) : span.number);
      end = run.index + span.end;
    }
  }
  const hasContact = numbers.length > 0 || email != null;
  const suffix = rest.slice(end).trimEnd();
  let companions = 0;
  const plus = COMPANIONS.exec(hasContact ? suffix.replace(TRAILING_SEPARATOR, '') : suffix);
  const count = Number(plus?.[1]);
  if (plus != null && count >= 1 && count <= 10) {
    companions = count;
    name += suffix.slice(0, plus.index);
  } else {
    name += suffix;
  }
  name = name.trim();
  if (hasContact) name = name.replace(DETACHED_NAME_PUNCTUATION, '$1');
  if (written && hasContact) name = name.replace(OUTER_SEPARATORS, '');
  name = name.replace(/\s+/gu, ' ');

  return { name: READABLE.test(name) ? name : null, numbers, email, companions, marked };
}

export interface PastedGuestRow extends PastedGuestLine {
  row: number;
  lines: readonly string[];
}

function parseRows(text: string, country: string, written: boolean): PastedGuestRow[] {
  const rows: PastedGuestRow[] = [];
  for (const raw of text.split(/\r\n|[\n\r\u2028\u2029]/u)) {
    if (!READABLE.test(raw)) continue;
    const { marked, ...line } = readLine(raw, country, written);
    if (line.name == null && line.numbers.length === 0 && line.email == null) continue;
    const above = rows.at(-1);
    if (
      !marked &&
      line.name == null &&
      above?.name != null &&
      (line.numbers.length === 0 || above.numbers.length === 0) &&
      (line.email == null || above.email == null) &&
      (!written || line.companions === 0 || above.companions === 0)
    ) {
      above.numbers = [...above.numbers, ...line.numbers];
      above.email ??= line.email;
      if (written) {
        above.lines = [...above.lines, raw];
        above.companions ||= line.companions;
      }
    } else {
      rows.push({ ...line, row: rows.length + 1, lines: written ? [raw] : [] });
    }
  }
  return rows;
}

export function parsePastedGuestList(text: string, country: string): PastedGuestLine[] {
  return parseRows(text, country, false).map(({ name, numbers, email, companions }) => ({
    name,
    numbers,
    email,
    companions,
  }));
}

export function readPastedGuestRows(text: string, country: string): PastedGuestRow[] {
  return parseRows(text, country, true);
}

export interface PastedGuestReview {
  rows: ReviewRow[];
  lastKept: string | null;
}

export function pastedGuestReview(text: string, country: string): PastedGuestReview {
  const lines = parsePastedGuestList(text, country);
  const rows = lines.slice(0, MOST_PICKED).map((line, index): ReviewRow => ({
    key: `pasted-${index}`,
    name: line.name ?? '',
    numbers: line.numbers.map((number) => ({ number, kind: 'other', label: '' })),
    numberAt: 0,
    ...numberFields(line.numbers[0] ?? '', country),
    email: line.email ?? '',
    places: line.companions,
  }));
  const last = lines.length > MOST_PICKED ? rows.at(-1) : undefined;
  return {
    rows,
    lastKept: last == null ? null : last.name || savedAs(last) || last.number || last.email,
  };
}
