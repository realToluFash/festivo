import type { Decisions, Fix, Import, Kind, Problem } from './guestImport.ts';
import { figure } from './guestsWords.ts';
import { type PlanLang, planWords } from './numberPlan.ts';

export const MOST_PASTED = 5_000;

export interface Org {
  country: string;
  code: string;
  digits: number;
  groups: readonly number[];
}

export const NIGERIA: Org = { country: 'Nigeria', code: '+234', digits: 10, groups: [3, 3, 4] };

/** sc-183965's US organisation. */
export const US: Org = { country: 'the US', code: '+1', digits: 10, groups: [3, 3, 4] };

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

export const CHECKS = [
  'Ada Obi ada@nodot',
  'Kemi Ade kemi.ade@mail.com, 0803 111 2222',
  'Kemi kemi.ade@mail.com',
  'Claire Martin +44 7700 90',
  'Tunde Ade',
  '+234 803 123 4567 +2',
  'ada@nodot 0805 222 3333',
  '0803 444 5555 / 0705 666 7777',
  'Mark Lee +1 202 555',
  'Sanne de Vries +31 6 1234',
].join('\n');

/** sc-183965 in a US organisation: two valid local numbers and one that is not, a line whose every number fails and one where each fails on length, and a single number outside its plan beside a valid one. */
export const PLAN_CHECKS = [
  'Ben Carter 202 555 0134',
  'Cara Diaz 202 555 0135',
  'Dele Evans 123 456 7890',
  'Gil Hart 123 456 7890 / 012 345 6789',
  'Ivy Jones 202 555 012 / 202 555 013',
  'Kofi Lamb +44 7700 900123',
  'Lara Moss +44 7911 123456',
].join('\n');

/** sc-183965's lines of several numbers, in a US organisation: each choice is a number its own plan accepts. */
export const PLAN_MIXED = [
  'Ada Brown 202 555 0123',
  'Dan Ellis 123 456 7890 / 202 555 0123 / +44 7911 123456',
  'Eve Ford +1 123 456 7890 / +44 7911 123456',
].join('\n');

/** sc-3781's existing guests, for a paste to meet: the event's list as the demo has it. Sample, not spec. */
export interface OnGuest {
  name: string;
  email: string | null;
  mobile: string | null;
}

export const ON_GUESTS: readonly OnGuest[] = [
  { name: 'Emeka Obi', email: null, mobile: '+234 802 555 0101' },
  { name: 'Ngozi Eze', email: 'ngozi.eze@mail.com', mobile: null },
];

export const PASTE_ON_LIST = [
  'Emeka Obi +234 802 555 0101 +1',
  'Ngozi ngozi.eze@mail.com',
  'Bola Adeyemi +234 809 777 1212',
].join('\n');

/** A row with Emeka Obi's mobile and Ngozi Eze's email: it meets Emeka Obi, first on the list, and Ngozi Eze once he is deleted. */
export const PASTE_ON_TWO = [
  'Emeka Obi +234 802 555 0101 ngozi.eze@mail.com',
  'Bola Adeyemi +234 809 777 1212',
].join('\n');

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
const EMAIL = /[^\s,;:|/<>()[\]]+@[^\s,;:|/<>()[\]]+/u;
const EMAIL_WRAPPED = /[(<[]?[^\s,;:|/<>()[\]]+@[^\s,;:|/<>()[\]]+[)>\]]?/u;
const EMAIL_ENDS = /[,;:.!?)\]>]+$/u;
const SHAPED = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const COMPANIONS = /\+\s?(\d+)\s*$/u;
const ENDS = /^[\s\-–,;:/|]+|[\s\-–,;:/|]+$/gu;
const READABLE = /[\p{L}\p{N}]/u;
const STRAY_MARK = /([^\s\-–,;:/|.!?][.!?]*)[\s\-–,;:/|][\s\-–,;:/|.!?]*$/u;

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
  const found = rest.match(EMAIL)?.[0] ?? null;
  if (found != null) rest = rest.replace(EMAIL_WRAPPED, ' ');
  const email = found == null ? null : found.replace(EMAIL_ENDS, '');
  const numbers = (rest.match(NUMBER) ?? []).map((one) => one.trim());
  rest = rest.replace(NUMBER, ' ');
  const hasContact = found != null || numbers.length > 0;
  rest = hasContact ? rest.replace(ENDS, '') : rest.trim();
  let companions = 0;
  const plus = rest.match(COMPANIONS);
  const count = Number(plus?.[1] ?? 0);
  if (plus != null && count >= 1 && count <= 10) {
    companions = count;
    rest = rest.slice(0, plus.index);
  }
  let name = rest.replace(/\s+/gu, ' ').trim();
  if (hasContact) name = name.replace(STRAY_MARK, '$1').replace(ENDS, '');

  return { name: READABLE.test(name) ? name : null, numbers, email, companions, marked, raw };
}

/** Each line with something to read is a row; an unmarked number or email under a named row that lacks it joins that row, and brings its companions. */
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
      (line.email == null || above.email == null) &&
      (line.companions === 0 || above.companions === 0);
    if (joins && above != null) {
      rows[rows.length - 1] = {
        ...above,
        numbers: [...above.numbers, ...line.numbers],
        email: above.email ?? line.email,
        companions: above.companions || line.companions,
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

const COUNTRIES: readonly { code: string; country: string; digits: number }[] = [
  { code: '234', country: 'Nigeria', digits: 10 },
  { code: '233', country: 'Ghana', digits: 9 },
  { code: '44', country: 'the UK', digits: 10 },
  { code: '1', country: 'the US', digits: 10 },
  { code: '31', country: 'the Netherlands', digits: 9 },
];

export function codedLength(written: string): {
  country: string | null;
  too: 'short' | 'long' | null;
} {
  const digits = written.replace(/\D/gu, '').replace(/^00/u, '');
  const known = COUNTRIES.find((one) => digits.startsWith(one.code));
  if (known == null) {
    return {
      country: null,
      too: digits.length < 8 ? 'short' : digits.length > 15 ? 'long' : null,
    };
  }
  const national = digits.length - known.code.length;

  return {
    country: known.country,
    too: national < known.digits ? 'short' : national > known.digits ? 'long' : null,
  };
}

/** A number written with its code, as it is saved: 00 becomes +, and its spacing is kept. */
export function coded(written: string): string {
  return written.replace(/^00/u, '+').replace(/\s+/gu, ' ');
}

/** sc-183965: past its length, a number keeps its plan's digit rules: on +1 (NANP) the area code and exchange start 2 to 9, and on +44 07700 900xxx is Ofcom's range kept for drama. No check of assignment or reach. */
function inPlan(code: string, national: string): boolean {
  if (code === '1') return /^[2-9]\d{2}[2-9]/u.test(national);
  if (code === '44') return !national.startsWith('77009');

  return true;
}

export type Failure = 'length' | 'plan' | null;

/** Why a number cannot be saved: written with its code it is checked under that code's plan, and without one under the organisation's. */
export function failureOf(written: string, org: Org): Failure {
  if (hasCode(written)) {
    if (codedLength(written).too != null) return 'length';
    const digits = written.replace(/\D/gu, '').replace(/^00/u, '');
    const known = COUNTRIES.find((one) => digits.startsWith(one.code));

    return known == null || inPlan(known.code, digits.slice(known.code.length)) ? null : 'plan';
  }
  const national = written.replace(/\D/gu, '').replace(/^0/u, '');
  if (national.length !== org.digits) return 'length';

  return inPlan(org.code.replace('+', ''), national) ? null : 'plan';
}

export function withCode(written: string, org: Org): string | null {
  const national = written.replace(/\D/gu, '').replace(/^0/u, '');
  if (failureOf(written, org) != null) return null;
  let at = 0;
  const parts = org.groups.map((size) => {
    const part = national.slice(at, at + size);
    at += size;
    return part;
  });

  return `${org.code} ${parts.join(' ')}`;
}

function savedAs(written: string, org: Org): string | null {
  if (!hasCode(written)) return withCode(written, org);

  return failureOf(written, org) == null ? coded(written) : null;
}

export type Part = 'name' | 'phone' | 'email' | 'onList' | 'twice';

export type IssueKind =
  'noName' | 'noCode' | 'numbers' | 'phoneLength' | 'email' | 'onList' | 'gone' | 'twice';

export interface Issue {
  part: Part;
  kind: IssueKind;
  sentence: string;
  fixes: readonly Fix[];
  pill?: string;
}

export interface PasteRow extends PastedRow {
  same: readonly Same[];
  listed: readonly Listed[];
  gone?: Issue;
  issues: readonly Issue[];
  phone: string | null;
  drop?: string;
  named?: string;
}

export const PW = {
  orPaste: 'Or paste a list',
  label: 'Paste the list',
  hint: 'One guest per line. Enter their name, then a phone number or email address. Add “+2” for two companions.',
  read: 'Read the list',
  useFile: 'Use a file instead',
  nothing: 'Nothing to read. Paste one guest per line.',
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
    phoneLength: 'Phone number too short or too long',
    email: 'Email',
    onList: 'Already on the list',
    gone: 'Not accepted',
    twice: 'Twice in the list',
  } satisfies Record<IssueKind, string>,
  onList: (name: string, same: 'email' | 'mobile') =>
    `${name} is already on the list, with the same ${same === 'email' ? 'email' : 'mobile number'}.`,
  skip: 'Skip this row',
  skipped: 'Skipped · already on the list',
  update: 'Update their details',
  updated: 'Their details are updated from your pasted list',
  gone: (name: string) =>
    `${name} is no longer on the list, so there is nobody to update. Add them as a new guest, or drop the row.`,
  addNew: 'Add as a new guest',
  addedNew: 'Added as a new guest, with the details from your pasted list',
  noName: 'This row has no name, and every guest needs one.',
  noCode: (org: Org, add: boolean) =>
    add
      ? `This number has no country code. The event’s organisation is in ${org.country}, where numbers start ${org.code}.`
      : `This number has no country code and is invalid for ${org.country} (${org.code}).`,
  numbers: (count: number) => `This line has ${figure(count)} phone numbers. Choose one to keep.`,
  phoneLength: (too: 'short' | 'long', country: string | null) =>
    country == null ? `This number is too ${too}.` : `This number is too ${too} for ${country}.`,
  email: (typed: string) => `“${typed}” isn’t an email address.`,
  emailEmpty: 'Email left empty',
  twice: (row: number, first: number, same: 'email' | 'mobile') =>
    `Row ${figure(row)} is the same person as row ${figure(first)}: the same ${same === 'email' ? 'email' : 'mobile number'}.`,
  keepOne: 'Keep one',
  keptOne: (first: number) => `Kept as one guest, row ${figure(first)}, with the details of both`,
  add: (code: string) => `Add ${code}`,
  use: (number: string) => `Use ${number}`,
  phoneDone: (number: string) => `Phone: ${number}`,
  useEmail: 'Use the email as the name for now',
  namedEmail: (email: string) => `Named “${email}” for now`,
  usePhone: 'Use the phone as the name for now',
  namedPhone: (phone: string) => `Named “${phone}” for now`,
  noneUsable: 'None of these phone numbers can be used.',
  oneUnusable: 'This phone number cannot be used.',
  leaveEmpty: 'Leave empty',
  leftEmpty: 'Phone left empty',
  drop: 'Drop this row',
  dropped: 'Dropped · not created',
  fixLine:
    'Check each row in the order you pasted it. You can fix or drop rows here. Your pasted list stays unchanged.',
  keptLine: (from: string, until: string) =>
    `Kept from your pasted list on ${from}, on this device until ${until}. The other rows were created.`,
  chooseAnother: 'Start a new import',
  discardTitle: (count: number) =>
    `Discard the ${figure(count)} kept ${count === 1 ? 'row' : 'rows'} from your pasted list?`,
  discardGo: 'Discard them and start again',
  droppedLine: 'Not created. The list you pasted is never changed.',
  nothingToAdd: 'Nothing in this list will be added.',
  importOver: (people: number, room: number) =>
    `Nothing was imported. Your pasted list has ${figure(people)} ${people === 1 ? 'person' : 'people'}, and this event has room for ${figure(room)} more.`,
  importFigure: (on: number, allowed: number, source: string) =>
    `${figure(on)} of ${figure(allowed)} people · companions in your list count as people · ${source}`,
  ceilingFigure: (on: number, ceiling: number) =>
    `${figure(on)} of ${figure(ceiling)} people · companions in your list count as people`,
  listKept: 'The list you pasted is kept as it was. Nothing is lost.',
  readOnlyKept: 'The pasted list is kept, so you can import it once the payment is made.',
  stepList: 'List',
  stepEither: 'File or list',
  run: 'Pasted list',
} as const;

function tooShortOrLong(written: string, org: Org): Issue {
  const leave: Fix = { key: 'empty', label: PW.leaveEmpty, done: PW.leftEmpty, outcome: 'create' };
  if (hasCode(written)) {
    const { country, too } = codedLength(written);

    return {
      part: 'phone',
      kind: 'phoneLength',
      sentence: PW.phoneLength(too ?? 'short', country),
      fixes: [leave],
    };
  }
  const national = written.replace(/\D/gu, '').replace(/^0/u, '').length;

  return {
    part: 'phone',
    kind: 'phoneLength',
    sentence: PW.phoneLength(national < org.digits ? 'short' : 'long', org.country),
    fixes: [leave],
  };
}

/** sc-183965: no number on the row can be saved, and not only for its length; Phone, with Leave empty and Drop this row. */
function unusable(sentence: string): Issue {
  return {
    part: 'phone',
    kind: 'numbers',
    sentence,
    fixes: [{ key: 'empty', label: PW.leaveEmpty, done: PW.leftEmpty, outcome: 'create' }],
  };
}

function phoneIssue(numbers: readonly string[], org: Org): Issue | null {
  const first = numbers[0];
  if (first == null) return null;
  const leave: Fix = { key: 'empty', label: PW.leaveEmpty, done: PW.leftEmpty, outcome: 'create' };
  if (numbers.length > 1) {
    const fixes = numbers.flatMap((one, at): Fix[] => {
      const saved = savedAs(one, org);
      return saved == null
        ? []
        : [{ key: `use${at}`, label: PW.use(saved), done: PW.phoneDone(saved), outcome: 'create' }];
    });
    if (fixes.length === 0) {
      return numbers.every((one) => failureOf(one, org) === 'length')
        ? tooShortOrLong(first, org)
        : unusable(PW.noneUsable);
    }

    return { part: 'phone', kind: 'numbers', sentence: PW.numbers(numbers.length), fixes };
  }
  if (hasCode(first)) {
    const failure = failureOf(first, org);
    if (failure == null) return null;

    return failure === 'length' ? tooShortOrLong(first, org) : unusable(PW.oneUnusable);
  }
  const added = withCode(first, org);

  return {
    part: 'phone',
    kind: 'noCode',
    sentence: PW.noCode(org, added != null),
    fixes: [
      ...(added == null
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

const shaped = (email: string | null): email is string => email != null && SHAPED.test(email);

function emailIssue(email: string | null): Issue | null {
  if (email == null || shaped(email)) return null;

  return {
    part: 'email',
    kind: 'email',
    sentence: PW.email(email),
    fixes: [{ key: 'empty', label: PW.leaveEmpty, done: PW.emailEmpty, outcome: 'create' }],
  };
}

function nameFixes(email: string | null, number: string | undefined): Fix[] {
  if (shaped(email))
    return [{ key: 'useEmail', label: PW.useEmail, done: PW.namedEmail(email), outcome: 'create' }];
  if (number != null)
    return [
      { key: 'usePhone', label: PW.usePhone, done: PW.namedPhone(number), outcome: 'create' },
    ];

  return [];
}

const mobiles = (row: PastedRow, org: Org): (string | null)[] =>
  row.numbers.map((one) => savedAs(one, org)?.replace(/\D/gu, '') ?? null);

function mobileAt(row: number, numbers: number, decisions: PasteDecisions): number | null {
  const phone = decisions[keyOf(row, 'phone')];
  if (phone === 'empty') return null;
  if (numbers === 1) return 0;
  const chosen = /^use(\d+)$/u.exec(phone ?? '');

  return chosen == null ? null : Number(chosen[1]);
}

type Listed = { guest: OnGuest; same: 'email' } | { guest: OnGuest; same: 'mobile'; mine: number };

/** sc-3781's Already on the list, as read: each guest the row's usable email or a number it could be saved with meets, in the list's order, as the product picks the first. */
function listedOf(row: PastedRow, org: Org, guests: readonly OnGuest[]): Listed[] {
  if (guests.length === 0) return [];
  const email = shaped(row.email) ? row.email.toLowerCase() : null;
  const byEmail = guests.find((guest) => email != null && guest.email?.toLowerCase() === email);
  const order = (one: Listed) => guests.indexOf(one.guest);

  return [
    ...(byEmail == null ? [] : [{ guest: byEmail, same: 'email' as const }]),
    ...mobiles(row, org).flatMap((number, mine) => {
      const guest = guests.find(
        (one) => number != null && one.mobile?.replace(/\D/gu, '') === number,
      );
      return guest == null ? [] : [{ guest, same: 'mobile' as const, mine }];
    }),
  ].sort((one, other) => order(one) - order(other));
}

/** The guest the row meets once decided: its usable email, or else the number it will be saved with; none while that number is unchosen or left empty. */
function firstListed(row: PasteRow, decisions: PasteDecisions): Listed | null {
  const mine = mobileAt(row.row, row.numbers.length, decisions);

  return row.listed.find((one) => one.same === 'email' || one.mine === mine) ?? null;
}

function onListIssue(row: PasteRow, decisions: PasteDecisions): Issue | null {
  if (row.gone != null) return row.gone;
  const listed = firstListed(row, decisions);

  return listed == null
    ? null
    : {
        part: 'onList',
        kind: 'onList',
        sentence: PW.onList(listed.guest.name, listed.same),
        fixes: [
          { key: 'skip', label: PW.skip, done: PW.skipped, outcome: 'skip' },
          { key: 'update', label: PW.update, done: PW.updated, outcome: 'update' },
        ],
      };
}

type Same =
  | { row: number; same: 'email' }
  | { row: number; same: 'mobile'; mine: number; theirs: number; numbers: number };

/** sc-3781's Twice in the file, for a paste: the earlier rows with the same usable email, then each pair of numbers the two rows could be saved with. */
function sameAs(rows: readonly PastedRow[], org: Org): Map<number, Same[]> {
  const found = new Map<number, Same[]>();
  const byEmail = new Map<string, number[]>();
  const byMobile = new Map<string, { row: number; theirs: number; numbers: number }[]>();
  rows.forEach((row) => {
    const email = shaped(row.email) ? row.email.toLowerCase() : null;
    const mine = mobiles(row, org);
    const same: Same[] = [
      ...(email == null ? [] : (byEmail.get(email) ?? [])).map((one) => ({
        row: one,
        same: 'email' as const,
      })),
      ...mine
        .flatMap((number, i) =>
          number == null
            ? []
            : (byMobile.get(number) ?? []).map((one) => ({
                row: one.row,
                same: 'mobile' as const,
                mine: i,
                theirs: one.theirs,
                numbers: one.numbers,
              })),
        )
        .sort((a, b) => a.row - b.row),
    ];
    if (same.length > 0) found.set(row.row, same);
    if (email != null) {
      const seen = byEmail.get(email) ?? [];
      seen.push(row.row);
      byEmail.set(email, seen);
    }
    mine.forEach((number, j) => {
      if (number == null) return;
      const seen = byMobile.get(number) ?? [];
      seen.push({ row: row.row, theirs: j, numbers: mine.length });
      byMobile.set(number, seen);
    });
  });

  return found;
}

/** A dropped row is no longer in the list, so a later row asks only about the first one left, and stands alone when none is. */
function firstSame(row: PasteRow, decisions: PasteDecisions): Same | null {
  return (
    row.same.find(
      (one) =>
        !dropped(decisions, one.row) &&
        (one.same === 'email' ||
          (mobileAt(row.row, row.numbers.length, decisions) === one.mine &&
            mobileAt(one.row, one.numbers, decisions) === one.theirs)),
    ) ?? null
  );
}

function twiceIssue(row: number, first: Same | null): Issue | null {
  return first == null
    ? null
    : {
        part: 'twice',
        kind: 'twice',
        sentence: PW.twice(row, first.row, first.same),
        fixes: [
          {
            key: `one:${first.row}`,
            label: PW.keepOne,
            done: PW.keptOne(first.row),
            outcome: 'merge',
          },
        ],
      };
}

export function pasteRows(
  text: string,
  org: Org,
  guests: readonly OnGuest[] = ON_GUESTS,
): PasteRow[] {
  const read = readLines(text);
  const twice = sameAs(read, org);

  return read.map((row) => {
    const phone = phoneIssue(row.numbers, org);
    const name: Issue | null =
      row.name == null
        ? {
            part: 'name',
            kind: 'noName',
            sentence: PW.noName,
            fixes: nameFixes(row.email, row.numbers[0]),
          }
        : null;
    const first = row.numbers[0];
    const same = twice.get(row.row) ?? [];
    const listed = listedOf(row, org, guests);
    const unasked = { ...row, same, listed, issues: [], phone: null };

    return {
      ...row,
      same,
      listed,
      issues: [
        name,
        phone,
        emailIssue(row.email),
        onListIssue(unasked, {}),
        twiceIssue(row.row, firstSame(unasked, {})),
      ].filter((one): one is Issue => one != null),
      phone: phone == null && first != null ? savedAs(first, org) : null,
    };
  });
}

export function namedBy(row: PastedRow, decisions: PasteDecisions): string | undefined {
  const chosen = /^use(\d+)$/u.exec(decisions[keyOf(row.row, 'phone')] ?? '');

  return row.numbers[Number(chosen?.[1] ?? 0)] ?? row.numbers[0];
}

export function doneLine(row: PasteRow, issue: Issue, fix: Fix, decisions: PasteDecisions): string {
  if (issue.part !== 'name' || fix.key !== 'usePhone') return fix.done;
  const number = namedBy(row, decisions);

  return number == null ? fix.done : PW.namedPhone(number);
}

export type PasteDecisions = Readonly<Record<string, string>>;

const keyOf = (row: number, part: Part | 'row') => `${row}:${part}`;

export function dropped(decisions: PasteDecisions, row: number): boolean {
  return decisions[keyOf(row, 'row')] === 'drop';
}

export function issuesOf(row: PasteRow, decisions: PasteDecisions): Issue[] {
  const onList = onListIssue(row, decisions);
  const twice = twiceIssue(row.row, firstSame(row, decisions));

  return [
    ...row.issues.filter((issue) => issue.part !== 'onList' && issue.part !== 'twice'),
    ...(onList == null ? [] : [onList]),
    ...(twice == null ? [] : [twice]),
  ];
}

export function issueFix(row: PasteRow, issue: Issue, decisions: PasteDecisions): Fix | null {
  const key = decisions[keyOf(row.row, issue.part)];

  return key == null ? null : (issue.fixes.find((fix) => fix.key === key) ?? null);
}

export function openIssues(row: PasteRow, decisions: PasteDecisions): Issue[] {
  return issuesOf(row, decisions).filter((issue) => issueFix(row, issue, decisions) == null);
}

export function needsLook(row: PasteRow, decisions: PasteDecisions): boolean {
  return !dropped(decisions, row.row) && openIssues(row, decisions).length > 0;
}

function isDecided(row: PasteRow, decisions: PasteDecisions): boolean {
  return (
    dropped(decisions, row.row) ||
    (issuesOf(row, decisions).length > 0 && openIssues(row, decisions).length === 0)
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
  email: 'email',
  onList: 'onList',
  gone: 'gone',
  twice: 'twice',
};

const DECIDED: Fix = { key: 'pasted', label: '', done: '', outcome: 'create' };
const MERGED: Fix = { key: 'merged', label: '', done: '', outcome: 'merge' };
const SKIPPED: Fix = { key: 'skipped', label: '', done: '', outcome: 'skip' };
const UPDATED: Fix = { key: 'updated', label: '', done: '', outcome: 'update' };

/** What the row's Already on the list block decided: a skipped or updated row adds nobody. */
function onListOutcome(row: PasteRow, decisions: PasteDecisions): 'skip' | 'update' | null {
  const issue = onListIssue(row, decisions);
  const fix = issue == null ? null : issueFix(row, issue, decisions);

  return fix?.outcome === 'skip' || fix?.outcome === 'update' ? fix.outcome : null;
}

const mergedInto = (row: PasteRow, decisions: PasteDecisions): number | null => {
  const first = firstSame(row, decisions);
  const twice = twiceIssue(row.row, first);

  return twice != null && first != null && issueFix(row, twice, decisions) != null
    ? first.row
    : null;
};

/** A paste as Create counts it: a fine row is created, a row that needed a look counts once all of it is decided, a dropped row is dropped. */
export function pasteImport(
  rows: readonly PasteRow[],
  decisions: PasteDecisions,
): { on: Import; decisions: Decisions } {
  const looked = rows.filter(
    (row) => issuesOf(row, decisions).length > 0 || dropped(decisions, row.row),
  );
  const problems = looked.map((row): Problem => {
    const first = issuesOf(row, decisions)[0] ?? row.issues[0];

    return {
      row: row.row,
      name: row.name,
      kind: KINDS[first?.kind ?? 'noName'],
      sentence: first?.sentence ?? '',
      inFile: row.lines.join(' · '),
      fixes: [DECIDED, MERGED, SKIPPED, UPDATED],
    };
  });
  const decided: Record<number, string> = {};
  for (const row of looked) {
    if (dropped(decisions, row.row)) decided[row.row] = 'drop';
    else if (openIssues(row, decisions).length === 0) {
      const onList = onListOutcome(row, decisions);
      decided[row.row] =
        onList === 'skip'
          ? SKIPPED.key
          : onList === 'update'
            ? UPDATED.key
            : mergedInto(row, decisions) == null
              ? DECIDED.key
              : MERGED.key;
    }
  }

  return {
    on: { file: PW.run, rows: rows.length, fine: rows.length - looked.length, problems },
    decisions: decided,
  };
}

/** The people Create adds: a row kept as one with an earlier one adds nobody, and its guest keeps the larger companions count, as sc-3781's merge does. */
export function pastePeople(rows: readonly PasteRow[], decisions: PasteDecisions): number {
  const ready = rows.filter(
    (row) =>
      !dropped(decisions, row.row) &&
      openIssues(row, decisions).length === 0 &&
      onListOutcome(row, decisions) == null,
  );
  const into = new Map(ready.map((row) => [row.row, mergedInto(row, decisions)]));
  const rootOf = (row: number): number => {
    const next = into.get(row);
    return next == null ? row : rootOf(next);
  };
  const companions = new Map<number, number>();
  for (const row of ready) {
    const root = rootOf(row.row);
    companions.set(root, Math.max(companions.get(root) ?? 0, row.companions));
  }

  return [...companions]
    .filter(([root]) => into.has(root))
    .reduce((people, [, extra]) => people + 1 + extra, 0);
}

export function workedApplied(rows: readonly PasteRow[]): {
  decisions: PasteDecisions;
  bulks: PasteBulks;
} {
  const first = decidePart({}, 2, 'phone', 'code');
  const like = likePaste(rows, first, 2);

  return { decisions: applyPaste(first, like, 'code'), bulks: { 2: { key: 'code', rows: like } } };
}

/** sc-129650 on a paste: Create refuses the first row decided as Update their details, its guest deleted since. It reopens undecided: Already on the list against the guest its email or mobile still meets, or else Not accepted. */
export function refusePasteGone(
  rows: readonly PasteRow[],
  decisions: PasteDecisions,
): { rows: PasteRow[]; decisions: PasteDecisions; row: number } | null {
  const hit = rows.find(
    (row) => !dropped(decisions, row.row) && onListOutcome(row, decisions) === 'update',
  );
  const guest = hit == null ? null : firstListed(hit, decisions)?.guest;
  if (hit == null || guest == null) return null;
  const left = hit.listed.filter((one) => one.guest !== guest);
  if (firstListed({ ...hit, listed: left }, decisions) != null)
    return {
      rows: rows.map((row) => (row.row === hit.row ? { ...row, listed: left } : row)),
      decisions: undoPart(decisions, hit.row, 'onList'),
      row: hit.row,
    };
  const gone: Issue = {
    part: 'onList',
    kind: 'gone',
    sentence: PW.gone(guest.name),
    fixes: [{ key: 'addNew', label: PW.addNew, done: PW.addedNew, outcome: 'create' }],
  };

  return {
    rows: rows.map((row) =>
      row.row === hit.row
        ? {
            ...row,
            gone,
            issues: row.issues.map((one) => (one.kind === 'onList' ? gone : one)),
          }
        : row,
    ),
    decisions: undoPart(decisions, hit.row, 'onList'),
    row: hit.row,
  };
}

/** sc-183965's ?locale=: the rows whose numbers cannot be used take the language's warning, pill and both actions; the rest of the page stays in English. */
export function planInLang(rows: readonly PasteRow[], lang: PlanLang): PasteRow[] {
  if (lang === 'en') return [...rows];
  const words = planWords(lang);
  const said: Readonly<Record<string, string>> = {
    [PW.noneUsable]: words.none,
    [PW.oneUnusable]: words.one,
  };

  return rows.map((row) => {
    const at = row.issues.find((issue) => said[issue.sentence] != null);
    if (at == null) return row;

    return {
      ...row,
      drop: words.drop,
      named: words.row(row.row),
      issues: row.issues.map((issue) =>
        issue === at
          ? {
              ...issue,
              sentence: said[issue.sentence] ?? issue.sentence,
              pill: words.pill,
              fixes: issue.fixes.map((fix) => ({ ...fix, label: words.leave })),
            }
          : issue,
      ),
    };
  });
}
