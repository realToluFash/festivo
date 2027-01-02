import {
  STAFF_BATCH_MAXIMUM,
  STAFF_NAME_MAXIMUM,
  type StaffBatchPerson,
  type StaffPlan,
} from '@soirely/api-client';
import {
  callingCode,
  countryChoices,
  emailProblem,
  formatPhone,
  nameLength,
  phoneE164,
  phoneFields,
  phoneOutOfLength,
  readPastedGuestRows,
  readable,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { currentLocale, dateLocale } from '../../../i18n/index.ts';

export interface Words {
  key: string;
  values?: Readonly<Record<string, Value | readonly Value[]>>;
}

type Value = string | number | Words;

const words = (key: string, values: NonNullable<Words['values']> = {}): Words => ({ key, values });

export function inWords(said: Words, t: TFunction): string {
  const one = (value: Value) => (typeof value === 'object' ? inWords(value, t) : value);
  const listed = (values: readonly Value[]) =>
    new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(
      values.map((value) => String(one(value))),
    );

  return t(
    said.key,
    Object.fromEntries(
      Object.entries(said.values ?? {}).map(([name, value]) => [
        name,
        isList(value) ? listed(value) : one(value),
      ]),
    ),
  );
}

const isList = (value: Value | readonly Value[]): value is readonly Value[] => Array.isArray(value);

export interface CrewShift {
  id: string;
  job: string;
  words: string;
  open: number;
}

export interface CrewPlan {
  jobs: readonly { id: string; name: string }[];
  shifts: readonly CrewShift[];
}

export interface OnRoster {
  id: string;
  name: string;
  mobile: string | null;
}

export interface World {
  plan: CrewPlan;
  entries: readonly OnRoster[];
}

export function worldOf(
  { jobs, shifts, staff }: StaffPlan,
  range: (startsAt: string, endsAt: string) => string,
): World {
  return {
    plan: {
      jobs: jobs.map(({ id, name }) => ({ id, name })),
      shifts: [...shifts]
        .sort((one, other) => Date.parse(one.startsAt) - Date.parse(other.startsAt))
        .map((one) => ({
          id: one.id,
          job: one.job,
          words: range(one.startsAt, one.endsAt),
          open: Math.max(0, one.needed - one.people.length),
        })),
    },
    entries: staff.map(({ id, fullName, mobile }) => ({ id, name: fullName, mobile })),
  };
}

export const shiftAt = (plan: CrewPlan, id: string): CrewShift | undefined =>
  plan.shifts.find((one) => one.id === id);

export const jobName = (plan: CrewPlan, id: string): string =>
  plan.jobs.find((one) => one.id === id)?.name ?? '';

export function offered(plan: CrewPlan, job: string, chosen: string): CrewShift[] {
  return plan.shifts.filter((one) => one.job === job && (one.open > 0 || one.id === chosen));
}

/** Why a job or shift was cleared, in the names it had, as either may since be gone from the plan. */
export type Lost =
  | { why: 'job'; shift: string; was: string }
  | { why: 'shiftGone'; shift: string }
  | { why: 'jobGone'; job: string; shift: string | null }
  | null;

export interface Pair {
  job: string;
  shift: string;
  lost: Lost;
}

type Field = 'name' | 'mobile' | 'email';

export interface CrewRow {
  id: number;
  line: string;
  name: string;
  country: string;
  number: string;
  email: string;
  numbers: readonly string[];
  picked: string | null;
  coded: boolean;
  left: { country: string; number: string } | null;
  plus: number;
  only: boolean;
  alone: boolean;
  shared: { number: string; ids: readonly string[] } | null;
  removed: boolean;
  open: boolean;
  /** Null follows everyone's. Beside a job of the row's own, a null shift is only valid while that job is everyone's too. */
  job: string | null;
  shift: string | null;
  lost: Lost;
  /** What the API refused, by field, until that field is edited. */
  refused: Readonly<Partial<Record<Field, string>>>;
}

export interface Review {
  text: string;
  /** The organisation's country, whose code a local number is offered; empty when it has none. */
  home: string;
  rows: readonly CrewRow[];
  everyone: Pair;
}

const TYPED = 'typed';
const CODED = /^\s*(?:\+|00)/u;
const coded = (written: string) => CODED.test(written);
const plussed = (written: string) => written.trim().replace(/^00/u, '+');
const ANY_COUNTRY = 'GB';

function planFields(e164: string): { country: string; number: string } | null {
  const fields = phoneFields(e164);

  return fields != null && readable({ number: e164, country: fields.country }) ? fields : null;
}

function countryByCode(digits: string, home: string): { country: string; code: string } | null {
  const known = [home, 'US', ...countryChoices('en').map((one) => one.code)];
  const country = known.find((one) => {
    const code = callingCode(one);
    return code != null && digits.startsWith(code.slice(1));
  });

  return country == null ? null : { country, code: callingCode(country)?.slice(1) ?? '' };
}

export function splitNumber(written: string, home: string): { country: string; number: string } {
  if (!coded(written)) return { country: '', number: written.trim() };
  const e164 = phoneE164(plussed(written), ANY_COUNTRY);
  const fields =
    e164 == null || phoneOutOfLength(plussed(written)) != null ? null : planFields(e164);
  if (fields != null) return fields;
  const digits = written.replace(/\D/gu, '').replace(/^00/u, '');
  const known = countryByCode(digits, home);

  return known == null
    ? { country: '', number: plussed(written) }
    : { country: known.country, number: digits.slice(known.code.length) };
}

type Fault = 'short' | 'long' | 'plan';

function faultOf(number: string, country: string): Fault | null {
  const typed = coded(number) ? plussed(number) : number;
  const length = phoneOutOfLength(typed, country === '' ? undefined : country);
  if (length != null) return length;
  const e164 = phoneE164(typed, country === '' ? ANY_COUNTRY : country);

  return e164 == null || planFields(e164) == null ? 'plan' : null;
}

const FAULT = new WeakMap<CrewRow, Fault | null>();

function rowFault(row: CrewRow): Fault | null {
  const known = FAULT.get(row);
  if (known !== undefined) return known;
  const fault = faultOf(row.number, row.country);
  FAULT.set(row, fault);

  return fault;
}

const STORED = new WeakMap<CrewRow, string | null>();

/** Every row is compared with every other, so each number is parsed once per edit of its row. */
export function mobileOfRow(row: CrewRow): string | null {
  const known = STORED.get(row);
  if (known !== undefined) return known;
  const mobile = storedMobile(row);
  STORED.set(row, mobile);

  return mobile;
}

function storedMobile(row: CrewRow): string | null {
  if (row.number.trim() === '') return null;
  if (row.country === '' && !coded(row.number)) return null;
  if (rowFault(row) != null) return null;

  return phoneE164(
    coded(row.number) ? plussed(row.number) : row.number,
    row.country === '' ? ANY_COUNTRY : row.country,
  );
}

/** A line with a whole international number is read for no country, or the digits after its code may be taken for a local number: +1 123 456 7890 holds a valid British one. */
const INTERNATIONAL = /(?:\+|(?<!\d)00)\d(?:[\s\-.()]*\d){4,}/u;

const NOBODY: Pair = { job: '', shift: '', lost: null };

export const linesOf = (text: string) =>
  text.split(/\r\n|[\n\r\u2028\u2029]/u).filter((line) => line.trim() !== '');

export type BoxWrong = 'nothing' | 'tooMany';

export function boxWrong(text: string): BoxWrong | null {
  const lines = linesOf(text).length;
  if (lines === 0) return 'nothing';

  return lines > STAFF_BATCH_MAXIMUM ? 'tooMany' : null;
}

export function readCrew(text: string, home: string): Review {
  return {
    text,
    home,
    everyone: NOBODY,
    rows: linesOf(text).map((line, at): CrewRow => {
      const read = readPastedGuestRows(line, INTERNATIONAL.test(line) ? '' : home)[0];
      const numbers = read?.numbers ?? [];
      const only = numbers.length === 1 ? numbers[0] : undefined;

      return {
        id: at + 1,
        line: line.trim(),
        name: read?.name ?? '',
        ...(only == null ? { country: '', number: '' } : splitNumber(only, home)),
        email: read?.email ?? '',
        numbers: numbers.length > 1 ? numbers : [],
        picked: null,
        coded: false,
        left: null,
        plus: read?.companions ?? 0,
        only: false,
        alone: false,
        shared: null,
        removed: false,
        open: false,
        job: null,
        shift: null,
        lost: null,
        refused: {},
      };
    }),
  };
}

export const kept = (review: Review): CrewRow[] => review.rows.filter((row) => !row.removed);

export const jobOfRow = (row: CrewRow, everyone: Pair) => row.job ?? everyone.job;
export const shiftOfRow = (row: CrewRow, everyone: Pair) => row.shift ?? everyone.shift;

function withJob(plan: CrewPlan, was: Pair, job: string): Pair {
  const shift = shiftAt(plan, was.shift);
  if (shift?.job === job) return { job, shift: was.shift, lost: null };
  if (shift != null)
    return {
      job,
      shift: '',
      lost: { why: 'job', shift: shift.words, was: jobName(plan, shift.job) },
    };

  return { job, shift: '', lost: was.lost?.why === 'jobGone' ? null : was.lost };
}

export function chooseJob(review: Review, plan: CrewPlan, job: string): Review {
  return {
    ...review,
    everyone: withJob(plan, review.everyone, job),
    rows: review.rows.map((row) => {
      if (row.job != null)
        return row.shift == null && row.job !== job
          ? { ...row, shift: review.everyone.shift }
          : row;
      if (row.shift == null) return row;
      if (row.lost?.why === 'jobGone')
        return {
          ...row,
          lost:
            row.lost.shift == null
              ? null
              : { why: 'job', shift: row.lost.shift, was: row.lost.job },
        };
      const next = withJob(
        plan,
        { job: review.everyone.job, shift: row.shift, lost: row.lost },
        job,
      );

      return { ...row, shift: next.shift, lost: next.lost };
    }),
  };
}

export function chooseShift(review: Review, shift: string): Review {
  return { ...review, everyone: { ...review.everyone, shift, lost: null } };
}

export function editRow(review: Review, id: number, next: Partial<CrewRow>): Review {
  return { ...review, rows: review.rows.map((row) => (row.id === id ? { ...row, ...next } : row)) };
}

export function chooseRowJob(review: Review, plan: CrewPlan, row: CrewRow, job: string): Review {
  const was = {
    job: jobOfRow(row, review.everyone),
    shift: shiftOfRow(row, review.everyone),
    lost: row.lost,
  };

  return editRow(review, row.id, withJob(plan, was, job));
}

export const followEveryone = (review: Review, id: number): Review =>
  editRow(review, id, { job: null, shift: null, lost: null });

function without(row: CrewRow, field: Field): CrewRow['refused'] {
  const { [field]: _, ...others } = row.refused;

  return others;
}

export const typeName = (row: CrewRow, name: string) => ({ name, refused: without(row, 'name') });

export const typeEmail = (row: CrewRow, email: string) => ({
  email,
  refused: without(row, 'email'),
});

export function typeNumber(
  row: CrewRow,
  next: { country?: string; number?: string },
  home: string,
): Partial<CrewRow> {
  const settled =
    next.number != null && coded(next.number) && faultOf(next.number, '') == null
      ? splitNumber(next.number, home)
      : { country: row.country, number: row.number, ...next };

  return {
    ...settled,
    picked: row.numbers.length > 0 ? TYPED : null,
    coded: false,
    left: null,
    shared: null,
    refused: without(row, 'mobile'),
  };
}

export interface Match {
  id: string;
  name: string;
  row: number | null;
}

export function matchesOf(review: Review, entries: readonly OnRoster[], row: CrewRow): Match[] {
  const mobile = mobileOfRow(row);
  if (mobile == null) return [];

  return [
    ...entries
      .filter((one) => one.mobile === mobile)
      .map((one) => ({ id: one.id, name: one.name, row: null })),
    ...kept(review)
      .filter((one) => one.id !== row.id && mobileOfRow(one) === mobile)
      .map((one) => ({ id: inPaste(one.id), name: nameOf(one) ?? '', row: one.id })),
  ];
}

const inPaste = (id: number) => `row${id}`;

const nameOf = (row: CrewRow) => (row.name.trim() === '' ? null : row.name.trim());

const matchName = (one: Match): string | Words =>
  one.name === '' ? words('rosterPaste.row', { row: one.row ?? 0 }) : one.name;

function sharedKept(row: CrewRow, matches: readonly Match[]): boolean {
  return (
    row.shared != null &&
    row.shared.number === mobileOfRow(row) &&
    matches.every((one) => row.shared?.ids.includes(one.id))
  );
}

export type Act =
  'code' | 'blank' | 'alone' | 'only' | 'anyway' | 'noShift' | 'noJob' | 'remove' | { use: string };

export type Settled = 'code' | 'blank' | 'use' | 'alone' | 'only' | 'anyway';

export interface Issue {
  part: 'numbers' | 'noCode' | 'contact' | 'plus' | 'shared' | 'lost' | 'over';
  title: Words;
  lines: readonly Words[];
  fixes: readonly { label: Words; act: Act }[];
}

export interface Done {
  by: Settled;
  words: Words;
  undo: Partial<CrewRow>;
}

export interface RowCheck {
  name: Words | string | null;
  mobile: Words | string | null;
  email: Words | string | null;
  issues: readonly Issue[];
  done: readonly Done[];
}

const FITS = new WeakMap<CrewRow, { home: string; fits: boolean }>();

function localFits(row: CrewRow, home: string): boolean {
  const known = FITS.get(row);
  if (known?.home === home) return known.fits;
  const fits = fitsHome(row, home);
  FITS.set(row, { home, fits });

  return fits;
}

const fitsHome = (row: CrewRow, home: string) =>
  callingCode(home) != null &&
  !row.removed &&
  (row.numbers.length === 0 || row.picked != null) &&
  row.number.trim() !== '' &&
  row.country === '' &&
  !coded(row.number) &&
  faultOf(row.number, home) == null;

export const homeCode = (review: Review) => callingCode(review.home) ?? '';

export const likeCoded = (review: Review): CrewRow[] =>
  review.rows.filter((row) => localFits(row, review.home));

export const codeRest = (review: Review): Review => ({
  ...review,
  rows: review.rows.map((row) =>
    localFits(row, review.home) ? { ...row, country: review.home, coded: true } : row,
  ),
});

const LEAVE = { label: words('rosterPaste.leaveBlank'), act: 'blank' } as const;
const REMOVE = { label: words('rosterPaste.removeRow'), act: 'remove' } as const;

const countryName = (code: string) =>
  countryChoices(currentLocale()).find((one) => one.code === code)?.name ?? code;

function nextWords(why: 'job' | 'shiftGone', job: string, plan: CrewPlan): Words {
  if (job === '') return words('rosterPaste.chooseJob');
  const name = jobName(plan, job);
  if (offered(plan, job, '').length === 0) return words('rosterPaste.noneOpen', { job: name });

  return why === 'shiftGone'
    ? words('rosterPaste.chooseAnother')
    : words('rosterPaste.chooseShift', { job: name });
}

function lostWords(lost: NonNullable<Lost>, job: string, plan: CrewPlan): [Words, Words] {
  if (lost.why === 'jobGone')
    return [
      words('rosterPaste.jobGoneTitle'),
      words(lost.shift == null ? 'rosterPaste.jobGone' : 'rosterPaste.jobGoneShift', {
        job: lost.job,
      }),
    ];
  const next = nextWords(lost.why, job, plan);

  return lost.why === 'shiftGone'
    ? [
        words('rosterPaste.shiftGoneTitle'),
        words('rosterPaste.shiftGone', { shift: lost.shift, next }),
      ]
    : [
        words('rosterPaste.clearedTitle'),
        words('rosterPaste.cleared', {
          shift: lost.shift,
          was: lost.was,
          job: jobName(plan, job) || words('roster.noJob'),
          next,
        }),
      ];
}

function lostIssue(lost: Lost, job: string, plan: CrewPlan, everyone = false): Issue | null {
  if (lost == null) return null;
  const [title, line] = lostWords(lost, job, plan);
  const [one, all, act] =
    lost.why === 'jobGone'
      ? (['rosterPaste.confirmNoJob', 'rosterPaste.confirmNoJobAll', 'noJob'] as const)
      : (['rosterPaste.confirmNoShift', 'rosterPaste.confirmNoShiftAll', 'noShift'] as const);

  return {
    part: 'lost',
    title,
    lines: [line],
    fixes: [{ label: words(everyone ? all : one), act }],
  };
}

export function askedFor(review: Review, shift: string): number {
  return kept(review).filter((row) => shiftOfRow(row, review.everyone) === shift).length;
}

function overIssue(review: Review, plan: CrewPlan, id: string): Issue | null {
  const shift = shiftAt(plan, id);
  if (shift == null) return null;
  const asked = askedFor(review, id);

  return asked <= shift.open
    ? null
    : {
        part: 'over',
        title: words('rosterPaste.overTitle'),
        lines: [
          words('rosterPaste.over', {
            set: words('rosterPaste.areSet', { count: asked }),
            job: jobName(plan, shift.job),
            shift: shift.words,
            places: shift.open === 0 ? words('rosterPaste.noPlacesOpen') : placesAreOpen(shift),
            people: words('rosterPaste.people', { count: asked - shift.open }),
          }),
        ],
        fixes: [],
      };
}

const placesAreOpen = (shift: CrewShift) => words('rosterPaste.placesOpen', { count: shift.open });

export function everyoneIssue(review: Review, plan: CrewPlan): Issue | null {
  const { everyone } = review;

  return (
    lostIssue(everyone.lost, everyone.job, plan, true) ??
    (kept(review).some((row) => row.shift == null) ? overIssue(review, plan, everyone.shift) : null)
  );
}

function noCodeIssue(row: CrewRow, home: string): Issue {
  const fits = localFits(row, home);
  const code = callingCode(home);
  const why = fits ? 'rosterPaste.noCode' : 'rosterPaste.noCodeWrong';

  return {
    part: 'noCode',
    title: words('rosterPaste.noCodeTitle'),
    lines: [
      code == null
        ? words('rosterPaste.noCodeNoHome')
        : words(why, { country: countryName(home), code }),
    ],
    fixes: [
      ...(fits && code != null
        ? [{ label: words('rosterPaste.addCode', { code }), act: 'code' as const }]
        : []),
      LEAVE,
    ],
  };
}

function numbersIssue(numbers: readonly string[]): Issue {
  return {
    part: 'numbers',
    title:
      numbers.length === 2
        ? words('rosterPaste.twoNumbers')
        : words('rosterPaste.numbersTitle', { count: numbers.length }),
    lines: [words('rosterPaste.numbers', { count: numbers.length })],
    fixes: [
      ...numbers.map((one) => ({
        label: words('rosterPaste.use', { number: one }),
        act: { use: one },
      })),
      LEAVE,
    ],
  };
}

const FAULTS: Record<Fault, string> = {
  short: 'verifyPhone.tooShort',
  long: 'verifyPhone.tooLong',
  plan: 'rosterPaste.invalid',
};

function mobileCheck(
  row: CrewRow,
  home: string,
): { wrong: RowCheck['mobile']; issue: Issue | null } {
  if (row.numbers.length > 0 && row.picked == null)
    return { wrong: null, issue: numbersIssue(row.numbers) };
  if (row.number.trim() === '') return { wrong: row.refused.mobile ?? null, issue: null };
  if (row.country === '' && !coded(row.number))
    return { wrong: null, issue: noCodeIssue(row, home) };
  const fault = rowFault(row);
  if (fault == null) return { wrong: row.refused.mobile ?? null, issue: null };

  return {
    wrong:
      row.country === ''
        ? words('rosterPaste.invalidAnywhere')
        : words(FAULTS[fault], { country: countryName(row.country) }),
    issue: null,
  };
}

function plusIssue(row: CrewRow): Issue {
  const name = nameOf(row);

  return {
    part: 'plus',
    title: words('rosterPaste.plusTitle', { more: row.plus }),
    lines: [name == null ? words('rosterPaste.plusNoName') : words('rosterPaste.plus', { name })],
    fixes:
      name == null
        ? [REMOVE]
        : [{ label: words('rosterPaste.only', { name }), act: 'only' }, REMOVE],
  };
}

function sharedIssue(matches: readonly Match[]): Issue {
  return {
    part: 'shared',
    title: words('rosterPaste.sharedTitle'),
    lines: matches.map((one) =>
      one.row == null
        ? words('rosterPaste.usesOnRoster', { name: one.name })
        : words('rosterPaste.usesInList', { name: matchName(one), row: one.row }),
    ),
    fixes: [{ label: words('roster.addAnyway'), act: 'anyway' }, REMOVE],
  };
}

const CONTACT: Issue = {
  part: 'contact',
  title: words('rosterPaste.contactTitle'),
  lines: [words('rosterPaste.contact')],
  fixes: [{ label: words('rosterPaste.alone'), act: 'alone' }, REMOVE],
};

function settledOf(review: Review, row: CrewRow, matches: readonly Match[]): Done[] {
  const done: Done[] = [];
  const name = nameOf(row);
  const stored = mobileOfRow(row);

  if (row.left != null)
    done.push({
      by: 'blank',
      words: words('rosterPaste.leftBlank'),
      undo: { ...row.left, left: null, picked: null },
    });
  if (row.picked != null && row.picked !== TYPED)
    done.push({
      by: 'use',
      words: words('rosterPaste.used', { number: row.picked }),
      undo: { country: '', number: '', picked: null, coded: false, shared: null },
    });
  if (row.coded && stored != null)
    done.push({
      by: 'code',
      words: words('rosterPaste.codeAdded', {
        code: homeCode(review),
        number: formatPhone(stored),
      }),
      undo: { country: '', coded: false, shared: null },
    });
  if (row.alone && noContact(review, row))
    done.push({ by: 'alone', words: words('rosterPaste.aloneDone'), undo: { alone: false } });
  if (row.plus > 0 && row.only && name != null)
    done.push({
      by: 'only',
      words: words('rosterPaste.onlyDone', { name }),
      undo: { only: false },
    });
  if (matches.length > 0 && sharedKept(row, matches))
    done.push({
      by: 'anyway',
      words: words('rosterPaste.anywayDone', {
        count: matches.length,
        names: matches.map(matchName),
      }),
      undo: { shared: null },
    });

  return done;
}

const noContact = (review: Review, row: CrewRow) =>
  mobileCheck(row, review.home).issue == null &&
  row.left == null &&
  row.number.trim() === '' &&
  row.email.trim() === '';

function nameWrong(row: CrewRow): RowCheck['name'] {
  if (nameOf(row) == null) return words('roster.blank');

  return nameLength(row.name) > STAFF_NAME_MAXIMUM
    ? words('rosterPaste.nameLong', { max: STAFF_NAME_MAXIMUM })
    : (row.refused.name ?? null);
}

export function checkRow(review: Review, { plan, entries }: World, row: CrewRow): RowCheck {
  const mobile = mobileCheck(row, review.home);
  const matches = matchesOf(review, entries, row);
  const lone = noContact(review, row) && !row.alone;
  const issues = [
    mobile.issue,
    lone ? CONTACT : null,
    row.plus > 0 && !(row.only && nameOf(row) != null) ? plusIssue(row) : null,
    matches.length > 0 && !sharedKept(row, matches) ? sharedIssue(matches) : null,
    lostIssue(row.lost, jobOfRow(row, review.everyone), plan),
    row.shift == null ? null : overIssue(review, plan, row.shift),
  ];
  const badEmail = row.email.trim() !== '' && emailProblem(row.email) === 'shape';

  return {
    name: nameWrong(row),
    mobile: mobile.wrong,
    email: badEmail ? words('forms.emailShape') : (row.refused.email ?? null),
    issues: issues.filter((one) => one != null),
    done: settledOf(review, row, matches),
  };
}

export const needsLook = (check: RowCheck) =>
  check.name != null || check.mobile != null || check.email != null || check.issues.length > 0;

export function openRows(review: Review, world: World): CrewRow[] {
  return kept(review).filter((row) => needsLook(checkRow(review, world, row)));
}

export function openWrong(review: Review, world: World): Review {
  const wrong = new Set(openRows(review, world).map((row) => row.id));

  return {
    ...review,
    rows: review.rows.map((row) => (wrong.has(row.id) && !row.open ? { ...row, open: true } : row)),
  };
}

export function act(review: Review, entries: readonly OnRoster[], row: CrewRow, what: Act): Review {
  const cleared = { coded: false, shared: null, refused: without(row, 'mobile') };
  if (typeof what === 'object')
    return editRow(review, row.id, {
      ...cleared,
      ...splitNumber(what.use, review.home),
      picked: what.use,
      left: null,
    });
  const next: Record<Exclude<Act, object>, () => Partial<CrewRow>> = {
    code: () => ({ country: review.home, coded: true }),
    remove: () => ({ removed: true }),
    blank: () => ({
      ...cleared,
      country: '',
      number: '',
      left: { country: row.country, number: row.number },
      picked: row.numbers.length > 0 ? TYPED : null,
    }),
    alone: () => ({ alone: true }),
    only: () => ({ only: true }),
    anyway: () => ({
      shared: {
        number: mobileOfRow(row) ?? '',
        ids: matchesOf(review, entries, row).map((one) => one.id),
      },
    }),
    noShift: () => ({ shift: '', lost: null }),
    noJob: () => ({ job: '', shift: '', lost: null }),
  };

  return editRow(review, row.id, next[what]());
}

export function batchOf(review: Review): StaffBatchPerson[] {
  return kept(review).map((row) => {
    const mobile = mobileOfRow(row);
    const fields = mobile == null ? null : planFields(mobile);
    const confirmed = row.shared?.number === mobile ? (row.shared?.ids ?? []) : [];

    return {
      fullName: row.name.trim(),
      mobile: fields == null ? null : { countryCode: fields.country, number: fields.number },
      email: row.email.trim() === '' ? null : row.email.trim(),
      job: jobOfRow(row, review.everyone) || null,
      shift: shiftOfRow(row, review.everyone) || null,
      allowShared: confirmed.length > 0,
      sharedWith: confirmed.filter((id) => !id.startsWith('row')),
    };
  });
}

export function contactsOf(review: Review): { mobile: string | null; email: string | null }[] {
  const found = new Map<string, { mobile: string | null; email: string | null }>();
  for (const row of kept(review)) {
    const contact = contactOf(row);
    if (contact.mobile != null || contact.email != null) found.set(contactKey(contact), contact);
  }

  return [...found.values()];
}

export function contactOf(row: CrewRow): { mobile: string | null; email: string | null } {
  const email = row.email.trim();

  return {
    mobile: mobileOfRow(row),
    email: email === '' || emailProblem(email) != null ? null : email,
  };
}

export const contactKey = (one: { mobile: string | null; email: string | null }) =>
  `${one.mobile ?? ''}|${one.email ?? ''}`;

const FIELDS: Readonly<Record<string, Field>> = {
  fullName: 'name',
  mobile: 'mobile',
  email: 'email',
};

/** The API's refusals of `people.<n>.<field>`, on the rows they were sent from; null when none names one. */
export function refuseFields(
  review: Review,
  violations: readonly { propertyPath: string; message: string }[],
): Review | null {
  const sent = kept(review);
  let marked: Review | null = null;
  for (const { propertyPath, message } of violations) {
    const [, at, path] = /^people\.(\d+)\.(\w+)/u.exec(propertyPath) ?? [];
    const row = at == null ? undefined : sent[Number(at)];
    const field = path == null ? undefined : FIELDS[path];
    if (row == null || field == null) continue;
    const now: Review = marked ?? review;
    const refused = now.rows.find((one) => one.id === row.id)?.refused;
    marked = editRow(now, row.id, { refused: { ...refused, [field]: message } });
  }

  return marked;
}

export interface Changed {
  review: Review;
  why: readonly Words[];
}

/** What someone else changed while the crew was being checked: only what it touched is asked again. */
export function reconcile(review: Review, was: World, now: World): Changed {
  let next = review;
  const why: Words[] = [];
  const { everyone, rows } = review;
  const jobs = new Set([everyone.job, ...rows.map((row) => jobOfRow(row, everyone))]);
  const shifts = new Set([everyone.shift, ...rows.map((row) => shiftOfRow(row, everyone))]);

  for (const job of jobs)
    if (job !== '' && !now.plan.jobs.some((one) => one.id === job)) {
      const on = kept(next).filter((row) => jobOfRow(row, next.everyone) === job);
      if (on.length > 0) why.push(goneWords(jobName(was.plan, job), on));
      next = withoutJob(next, was.plan, job);
    }
  for (const id of shifts) {
    const shift = shiftAt(was.plan, id);
    if (id === '' || shift == null || shiftAt(now.plan, id) != null) continue;
    const on = kept(next).filter((row) => shiftOfRow(row, next.everyone) === id);
    if (on.length > 0)
      why.push(
        goneWords(
          words('rosterPaste.jobShift', { job: jobName(was.plan, shift.job), shift: shift.words }),
          on,
        ),
      );
    next = withoutShift(next, shift);
  }

  return {
    review: next,
    why: [...why, ...overWords(next, now.plan), ...joinedWords(next, was, now)],
  };
}

const follows = (review: Review) => kept(review).some((row) => row.shift == null);

function goneWords(what: string | Words, on: readonly CrewRow[]): Words {
  const [first] = on;

  return on.length === 1 && first != null
    ? words('rosterPaste.goneOne', {
        what,
        name: nameOf(first) ?? words('rosterPaste.row', { row: first.id }),
      })
    : words('rosterPaste.gone', { what, count: on.length });
}

function withoutShift(review: Review, shift: CrewShift): Review {
  const gone = { shift: '', lost: { why: 'shiftGone', shift: shift.words } } as const;
  const { everyone } = review;

  return {
    ...review,
    everyone:
      everyone.shift === shift.id
        ? { ...everyone, ...gone, lost: follows(review) ? gone.lost : null }
        : everyone,
    rows: review.rows.map((row) => (row.shift === shift.id ? { ...row, ...gone } : row)),
  };
}

function withoutJob(review: Review, plan: CrewPlan, job: string): Review {
  const { everyone } = review;
  const gone = (shift: string) => ({
    shift: '',
    lost: {
      why: 'jobGone' as const,
      job: jobName(plan, job),
      shift: shiftAt(plan, shift)?.words ?? null,
    },
  });
  const followed = kept(review).some((row) => row.job == null);

  return {
    ...review,
    everyone:
      everyone.job === job
        ? { job: '', ...gone(everyone.shift), ...(followed ? {} : { lost: null }) }
        : everyone,
    rows: review.rows.map((row) => {
      if (row.job === job) return { ...row, job: '', ...gone(shiftOfRow(row, everyone)) };
      const following = row.job == null && everyone.job === job;
      return following && row.shift ? { ...row, ...gone(row.shift) } : row;
    }),
  };
}

function overWords(review: Review, plan: CrewPlan): Words[] {
  return plan.shifts
    .map((shift) => ({ shift, asked: askedFor(review, shift.id) }))
    .filter(({ shift, asked }) => asked > shift.open)
    .map(({ shift, asked }) =>
      words('rosterPaste.placesNow', {
        job: jobName(plan, shift.job),
        shift: shift.words,
        places:
          shift.open === 0
            ? words('rosterPaste.noOpenPlaces')
            : words('rosterPaste.openPlaces', { count: shift.open }),
        set: words('rosterPaste.areSet', { count: asked }),
      }),
    );
}

function joinedWords(review: Review, was: World, now: World): Words[] {
  const known = new Set(was.entries.map((one) => `${one.id}|${one.mobile}`));
  const joined = new Set(
    now.entries
      .filter((one) => one.mobile != null && !known.has(`${one.id}|${one.mobile}`))
      .map((one) => one.mobile),
  );

  return kept(review)
    .filter((row) => joined.has(mobileOfRow(row)))
    .map((row) =>
      words('rosterPaste.joined', {
        number: formatPhone(mobileOfRow(row) ?? ''),
        row: row.id,
      }),
    );
}
