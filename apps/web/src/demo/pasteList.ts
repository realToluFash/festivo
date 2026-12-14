import type { Decisions, Fix, Import, Kind, Problem } from './guestImport.ts';
import { figure } from './guestsWords.ts';

export const MOST_PASTED = 5_000;

export interface Org {
  country: string;
  code: string;
  digits: number;
  groups: readonly number[];
}

export const NIGERIA: Org = { country: 'Nigeria', code: '+234', digits: 10, groups: [3, 3, 4] };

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

export function longList(rows: number): string {
  return Array.from(
    { length: rows },
    (_, at) =>
      `Guest ${at + 1} 0803 ${String(at)
        .padStart(7, '0')
        .replace(/(\d{3})(\d{4})/u, '$1 $2')}`,
  ).join('\n');
}

export interface PastedRow {
  row: number;
  name: string | null;
  numbers: readonly string[];
  email: string | null;
  companions: number;
  lines: readonly string[];
}

const HEADER = /^\[[^\]]*\d[^\]]*\]\s*[^:]*:\s/u;
const MARKER = /^(?:\d+[.)]|[-–•*·])\s+/u;
const NUMBER = /(?:\+|00)?\d(?:[\s\-.()]*\d){6,}/gu;
const EMAIL = /\S+@\S+/u;
const COMPANIONS = /\+\s?(\d+)\s*$/u;
const ENDS = /^[\s\-–,:/|]+|[\s\-–,:/|]+$/gu;
const READABLE = /[\p{L}\p{N}]/u;

interface Line {
  name: string | null;
  numbers: string[];
  email: string | null;
  companions: number;
  marked: boolean;
  raw: string;
}

function readLine(raw: string): Line {
  let rest = raw.replace(HEADER, '').trim();
  const marked = MARKER.test(rest);
  rest = rest.replace(MARKER, '');
  const numbers = (rest.match(NUMBER) ?? []).map((one) => one.trim());
  rest = rest.replace(NUMBER, ' ');
  const email = rest.match(EMAIL)?.[0] ?? null;
  if (email != null) rest = rest.replace(email, ' ');
  rest = rest.replace(ENDS, '');
  let companions = 0;
  const plus = rest.match(COMPANIONS);
  const count = Number(plus?.[1] ?? 0);
  if (plus != null && count >= 1 && count <= 10) {
    companions = count;
    rest = rest.slice(0, plus.index);
  }
  const name = rest.replace(/\s+/gu, ' ').replace(ENDS, '');

  return { name: READABLE.test(name) ? name : null, numbers, email, companions, marked, raw };
}

/** Each line with something to read is a row; an unmarked number or email under a named row that lacks it joins that row. */
export function readLines(text: string): PastedRow[] {
  const rows: PastedRow[] = [];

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
        lines: [...above.lines, raw],
      };
      continue;
    }
    rows.push({
      row: rows.length + 1,
      name: line.name,
      numbers: line.numbers,
      email: line.email,
      companions: line.companions,
      lines: [raw],
    });
  }

  return rows;
}

const hasCode = (written: string) => /^(?:\+|00)/u.test(written);

/** A number written with its code, as it is saved: 00 becomes +, and its spacing is kept. */
export function coded(written: string): string {
  return written.replace(/^00/u, '+').replace(/\s+/gu, ' ');
}

/** The number with the organisation's code, or null where it isn't valid with it. */
export function withCode(written: string, org: Org | null): string | null {
  if (org == null) return null;
  const national = written.replace(/\D/gu, '').replace(/^0/u, '');
  if (national.length !== org.digits) return null;
  let at = 0;
  const parts = org.groups.map((size) => {
    const part = national.slice(at, at + size);
    at += size;
    return part;
  });

  return `${org.code} ${parts.join(' ')}`;
}

function savedAs(written: string, org: Org | null): string | null {
  if (!hasCode(written)) return withCode(written, org);
  const digits = written.replace(/\D/gu, '').length;

  return digits >= 8 && digits <= 15 ? coded(written) : null;
}

export type Part = 'name' | 'phone';

export type IssueKind = 'noName' | 'noCode' | 'numbers' | 'phoneLength';

export interface Issue {
  part: Part;
  kind: IssueKind;
  sentence: string;
  fixes: readonly Fix[];
}

export interface PasteRow extends PastedRow {
  issues: readonly Issue[];
  phone: string | null;
}

export const PW = {
  orPaste: 'Or paste a list',
  label: 'Paste the list',
  hint: 'One guest a line: their name, then a number or an email. Add “+2” for two companions.',
  read: 'Read the list',
  useFile: 'Use a file instead',
  nothing: 'Nothing to read. Paste the list, one guest a line.',
  tooManyTitle: `That list has over ${figure(MOST_PASTED)} rows`,
  tooMany: (rows: number) =>
    `Your list has ${figure(rows)} rows, and an import takes up to ${figure(MOST_PASTED)}. Paste the list in parts, and import each one.`,
  asPasted: 'As pasted',
  fields: { name: 'Full name', phone: 'Phone', email: 'Email', companions: 'Companions' },
  empty: 'empty',
  kinds: {
    noName: 'No name',
    noCode: 'Phone without a country code',
    numbers: 'Phone',
    phoneLength: 'Phone too short or long for its country',
  } satisfies Record<IssueKind, string>,
  noName: 'This row has no name, and every guest needs one.',
  noCode: (org: Org | null, add: boolean) =>
    org == null
      ? 'This number has no country code, and your organisation has no country set.'
      : add
        ? `This number has no country code. Your organisation is in ${org.country}, where numbers start ${org.code}.`
        : `This number has no country code, and it isn’t a ${org.country} number with ${org.code}.`,
  numbers: (count: number) =>
    `This line holds ${figure(count)} numbers, and a guest has one. Choose the one to keep.`,
  phoneLength: (org: Org | null) =>
    org == null
      ? 'This number is too short or long to be read.'
      : `This number is too short or long for ${org.country}.`,
  add: (code: string) => `Add ${code}`,
  use: (number: string) => `Use ${number}`,
  phoneDone: (number: string) => `Phone: ${number}`,
  useEmail: 'Use the email as the name for now',
  useEmailDone: (email: string) => `Named “${email}” for now`,
  leaveEmpty: 'Leave empty',
  leftEmpty: 'Phone left empty',
  drop: 'Drop this row',
  dropped: 'Dropped · not created',
  fixLine:
    'Every row is listed, in the order of its line. Check each one: fix it here, or drop it. The list you pasted is never changed.',
  keptLine: (from: string, until: string) =>
    `Kept from your pasted list on ${from}, on this device until ${until}. The other rows were created.`,
  chooseAnother: 'Start a new import',
  discardTitle: (count: number) =>
    `Discard the ${figure(count)} kept ${count === 1 ? 'row' : 'rows'} from your pasted list?`,
  discardGo: 'Discard them and start again',
  droppedLine: 'Not created. The list you pasted is never changed.',
  nothingToAdd: 'Nothing in this list will be added.',
  stepList: 'List',
  stepEither: 'File or list',
  run: 'Pasted list',
} as const;

function phoneIssue(numbers: readonly string[], org: Org | null): Issue | null {
  const first = numbers[0];
  if (first == null) return null;
  const leave: Fix = { key: 'empty', label: PW.leaveEmpty, done: PW.leftEmpty, outcome: 'create' };
  if (numbers.length > 1) {
    const saved = numbers
      .map((one) => savedAs(one, org))
      .filter((one): one is string => one != null);
    if (saved.length === 0) {
      return { part: 'phone', kind: 'phoneLength', sentence: PW.phoneLength(org), fixes: [leave] };
    }

    return {
      part: 'phone',
      kind: 'numbers',
      sentence: PW.numbers(numbers.length),
      fixes: saved.map((one, at) => ({
        key: `use${at}`,
        label: PW.use(one),
        done: PW.phoneDone(one),
        outcome: 'create',
      })),
    };
  }
  if (hasCode(first)) {
    return savedAs(first, org) == null
      ? { part: 'phone', kind: 'phoneLength', sentence: PW.phoneLength(org), fixes: [leave] }
      : null;
  }
  const added = org == null ? null : withCode(first, org);

  return {
    part: 'phone',
    kind: 'noCode',
    sentence: PW.noCode(org, added != null),
    fixes: [
      ...(added == null || org == null
        ? []
        : [
            {
              key: 'code',
              label: PW.add(org.code),
              done: PW.phoneDone(added),
              outcome: 'create' as const,
            },
          ]),
      leave,
    ],
  };
}

/** The rows of a paste, each with what it needs: a missing name, and a number that is not yet one to save. */
export function pasteRows(text: string, org: Org | null): PasteRow[] {
  return readLines(text).map((row) => {
    const phone = phoneIssue(row.numbers, org);
    const name: Issue | null =
      row.name == null
        ? {
            part: 'name',
            kind: 'noName',
            sentence: PW.noName,
            fixes:
              row.email == null
                ? []
                : [
                    {
                      key: 'useEmail',
                      label: PW.useEmail,
                      done: PW.useEmailDone(row.email),
                      outcome: 'create',
                    },
                  ],
          }
        : null;
    const first = row.numbers[0];

    return {
      ...row,
      issues: [name, phone].filter((one): one is Issue => one != null),
      phone: phone == null && first != null ? savedAs(first, org) : null,
    };
  });
}

export type PasteDecisions = Readonly<Record<string, string>>;

const keyOf = (row: number, part: Part | 'row') => `${row}:${part}`;

export function dropped(decisions: PasteDecisions, row: number): boolean {
  return decisions[keyOf(row, 'row')] === 'drop';
}

export function issueFix(row: PasteRow, issue: Issue, decisions: PasteDecisions): Fix | null {
  const key = decisions[keyOf(row.row, issue.part)];

  return key == null ? null : (issue.fixes.find((fix) => fix.key === key) ?? null);
}

export function openIssues(row: PasteRow, decisions: PasteDecisions): Issue[] {
  return row.issues.filter((issue) => issueFix(row, issue, decisions) == null);
}

export function needsLook(row: PasteRow, decisions: PasteDecisions): boolean {
  return !dropped(decisions, row.row) && openIssues(row, decisions).length > 0;
}

function isDecided(row: PasteRow, decisions: PasteDecisions): boolean {
  return (
    dropped(decisions, row.row) ||
    (row.issues.length > 0 && openIssues(row, decisions).length === 0)
  );
}

export type PasteFilter = 'all' | 'open' | 'decided';

/** All is every row in line order; Still to decide and Decided are only the rows that needed a look, and the dropped ones. */
export function shownPaste(
  rows: readonly PasteRow[],
  decisions: PasteDecisions,
  filter: PasteFilter,
  held: number | null = null,
): PasteRow[] {
  if (filter === 'all') return [...rows];
  if (filter === 'open') {
    return rows.filter((row) => needsLook(row, decisions) || row.row === held);
  }

  return rows.filter((row) => isDecided(row, decisions));
}

export function decidePart(
  decisions: PasteDecisions,
  row: number,
  part: Part | 'row',
  key: string,
): PasteDecisions {
  return { ...decisions, [keyOf(row, part)]: key };
}

export function undoPart(
  decisions: PasteDecisions,
  row: number,
  part: Part | 'row',
): PasteDecisions {
  const gone = keyOf(row, part);

  return Object.fromEntries(Object.entries(decisions).filter(([at]) => at !== gone));
}

const phoneOf = (row: PasteRow) => row.issues.find((issue) => issue.part === 'phone');

/** sc-147758 on a paste: the open rows whose number has no code and offer the same fix, letter for letter. */
export function likePaste(
  rows: readonly PasteRow[],
  decisions: PasteDecisions,
  row: number,
): number[] {
  const at = rows.find((one) => one.row === row);
  const issue = at == null ? undefined : phoneOf(at);
  const fix = at == null || issue == null ? null : issueFix(at, issue, decisions);
  if (fix == null || issue?.kind !== 'noCode') return [];

  return rows
    .filter((other) => {
      const theirs = phoneOf(other);
      return (
        other.row !== row &&
        theirs?.kind === 'noCode' &&
        !dropped(decisions, other.row) &&
        decisions[keyOf(other.row, 'phone')] == null &&
        theirs.fixes.some((one) => one.key === fix.key && one.label === fix.label)
      );
    })
    .map((other) => other.row);
}

export interface PasteBulk {
  key: string;
  rows: readonly number[];
}

export type PasteBulks = Readonly<Record<number, PasteBulk>>;

export function applyPaste(
  decisions: PasteDecisions,
  rows: readonly number[],
  key: string,
): PasteDecisions {
  return { ...decisions, ...Object.fromEntries(rows.map((row) => [keyOf(row, 'phone'), key])) };
}

function stillPasteBulk(bulk: PasteBulk | undefined, decisions: PasteDecisions): number[] {
  return bulk == null ? [] : bulk.rows.filter((row) => decisions[keyOf(row, 'phone')] === bulk.key);
}

export function forgetPasteRow(bulks: PasteBulks, row: number): PasteBulks {
  return Object.fromEntries(
    Object.entries(bulks)
      .filter(([at]) => Number(at) !== row)
      .map(([at, bulk]) => [at, { ...bulk, rows: bulk.rows.filter((one) => one !== row) }]),
  );
}

export function undoPasteBulk(
  decisions: PasteDecisions,
  bulks: PasteBulks,
  row: number,
): { decisions: PasteDecisions; bulks: PasteBulks; back: number[] } {
  const back = stillPasteBulk(bulks[row], decisions);
  const left: PasteBulks = Object.fromEntries(
    Object.entries(bulks).filter(([at]) => Number(at) !== row),
  );

  return {
    decisions: back.reduce((was, one) => undoPart(was, one, 'phone'), decisions),
    bulks: back.reduce(forgetPasteRow, left),
    back,
  };
}

export type PasteLike =
  { kind: 'apply'; count: number } | { kind: 'undoAll'; count: number } | null;

export function likePasteOffer(
  rows: readonly PasteRow[],
  row: PasteRow,
  decisions: PasteDecisions,
  bulks: PasteBulks,
): PasteLike {
  const back = stillPasteBulk(bulks[row.row], decisions);
  if (back.length > 0) return { kind: 'undoAll', count: back.length };
  const count = likePaste(rows, decisions, row.row).length;

  return count > 0 ? { kind: 'apply', count } : null;
}

const KINDS: Record<IssueKind, Kind> = {
  noName: 'noName',
  noCode: 'noCode',
  numbers: 'phoneLength',
  phoneLength: 'phoneLength',
};

const DECIDED: Fix = { key: 'pasted', label: '', done: '', outcome: 'create' };

/** A paste as Create counts it: a fine row is created, a row that needed a look counts once all of it is decided, a dropped row is dropped. */
export function pasteImport(
  rows: readonly PasteRow[],
  decisions: PasteDecisions,
): { on: Import; decisions: Decisions } {
  const looked = rows.filter((row) => row.issues.length > 0 || dropped(decisions, row.row));
  const problems = looked.map((row): Problem => ({
    row: row.row,
    name: row.name,
    kind: KINDS[row.issues[0]?.kind ?? 'noName'],
    sentence: row.issues[0]?.sentence ?? '',
    inFile: row.lines.join(' · '),
    fixes: [DECIDED],
  }));
  const decided: Record<number, string> = {};
  for (const row of looked) {
    if (dropped(decisions, row.row)) decided[row.row] = 'drop';
    else if (openIssues(row, decisions).length === 0) decided[row.row] = DECIDED.key;
  }

  return {
    on: { file: PW.run, rows: rows.length, fine: rows.length - looked.length, problems },
    decisions: decided,
  };
}

export function workedApplied(rows: readonly PasteRow[]): {
  decisions: PasteDecisions;
  bulks: PasteBulks;
} {
  const first = decidePart({}, 2, 'phone', 'code');
  const like = likePaste(rows, first, 2);

  return { decisions: applyPaste(first, like, 'code'), bulks: { 2: { key: 'code', rows: like } } };
}
