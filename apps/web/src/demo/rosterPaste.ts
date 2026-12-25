import {
  callingCode,
  emailProblem,
  formatPhone,
  phoneE164,
  phoneOutOfLength,
} from '@soirely/domain';

import { ADULT } from './adultStaff.ts';
import { CREW, WAITER_SHIFT } from './crew.ts';
import { ORG_COUNTRY } from './enquiries.ts';
import { readLines } from './pasteList.ts';
import {
  type Entry,
  JOBS,
  NAME_MAX,
  RW,
  draftOf,
  entryFrom,
  memberOf,
  rosterAt,
  sample,
} from './roster.ts';
import { COUNTRIES, countryName, sampleFields } from './rules.ts';
import type { DemoLink } from './settings.ts';

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);
const rowsNeed = (n: number) => (n === 1 ? '1 row needs' : `${n} rows need`);
const moreRows = (n: number) => (n === 1 ? '1 more row' : `${n} more rows`);
const places = (n: number) =>
  n === 0 ? 'no open places' : n === 1 ? '1 open place' : `${n} open places`;

const stillOpen = (open: number, shared: boolean) => {
  if (open > 0) return `${rowsNeed(open)} a look.`;
  return shared ? 'The job and shift for everyone need a look.' : null;
};

export const LINES_MAX = 200;

export const CW = {
  title: RW.paste,
  adults: ADULT.guidance,
  label: 'Names and numbers',
  hint: 'One person per line: their name, then a mobile number or an email.',
  nothing: 'Nothing to read. Paste one person per line.',
  tooMany: (n: number) => `That list has ${n} lines. Paste up to ${LINES_MAX} at a time.`,
  changed: 'You changed the list. Reading it starts a new check, without your corrections.',
  read: 'Read the list',
  cancel: RW.cancel,
  back: 'Back',
  check: (n: number) => (n === 0 ? 'Nobody to add' : `Check ${people(n)}`),
  look: (n: number) => `${rowsNeed(n)} a look before you can add anybody.`,
  lookShared: 'The job and shift for everyone need a look before you can add anybody.',
  fine: 'Nothing needs a look. You can still correct a row or remove it.',
  nobody: 'Every row is removed. Undo one, or go back to the list.',
  everyone: 'Job and shift for everyone',
  everyoneHelp: 'You can change one person’s on their row.',
  row: (n: number) => `Row ${n}`,
  noName: 'No name',
  asPasted: 'As pasted',
  mobile: 'Mobile',
  code: 'Code',
  chooseCode: 'Choose a country code',
  nameLong: `Keep the name to ${NAME_MAX} characters or fewer.`,
  noCode: (country: string, code: string) =>
    `This number has no country code. The event’s organisation is in ${country}, where numbers start ${code}.`,
  noCodeWrong: (country: string, code: string) =>
    `This number has no country code and is not valid for ${country} (${code}).`,
  add: (code: string) => `Add ${code}`,
  invalid: (country: string) =>
    `That is not a valid number for ${country}. Check it and try again.`,
  invalidAnywhere: 'That is not a valid number. Check it and its country code.',
  leaveBlank: 'Leave mobile blank',
  leftBlank: 'Mobile left blank.',
  two: (n: number) => `This line has ${n} numbers. Choose one, or leave the mobile blank.`,
  use: (number: string) => `Use ${number}`,
  used: (number: string) => `Using ${number}.`,
  noContact: 'This line has no mobile or email. Add one, or remove the row if it is not a person.',
  alone: 'Add without a number',
  aloneDone: 'Added without a number.',
  plus: (n: number) =>
    `This line says “+${n}”. Each person on the staff needs their own name and row.`,
  plusNoName: 'Enter a name to add one person from this line.',
  only: (name: string) => `Add ${name} only`,
  onlyDone: (name: string) => `Only ${name} is added from this line.`,
  uses: RW.uses,
  anyway: RW.addAnyway,
  anywayDone: 'Kept with the shared number.',
  member: RW.member,
  assigned: 'Job and shift',
  onRoster: 'They are on the roster.',
  inList: (n: number) => `They are row ${n} of this list.`,
  addMore: (code: string, n: number) => `Add ${code} to ${moreRows(n)}`,
  addedMore: (code: string, n: number) => `${code} added to ${moreRows(n)}.`,
  noContactShort: 'No mobile or email',
  asEveryone: (now: string) => `As everyone (${now})`,
  own: 'Set on this row',
  edit: 'Edit',
  done: 'Done',
  open: (n: number) => `${places(n)[0]?.toUpperCase() ?? ''}${places(n).slice(1)}.`,
  noneOpen: (job: string) => `No ${job} shift has an open place.`,
  cleared: (shift: string, was: string, job: string) =>
    job === ''
      ? `${shift} is a ${was} shift, so it was cleared with the job.`
      : `${shift} is a ${was} shift, so it was cleared when the job changed to ${job}. Choose a ${job} shift, or confirm no shift.`,
  shiftGone: (shift: string) =>
    `${shift} was removed from Jobs and shifts. Choose another shift, or confirm no shift.`,
  jobGone: (job: string) =>
    `${job} was removed from Jobs and shifts. Choose another job, or confirm no job.`,
  noShift: 'Confirm no shift',
  noJob: 'Confirm no job',
  over: (asked: number, open: number, shift: string) =>
    `${people(asked)} for ${shift}, which has ${places(open)}. Move ${asked - open} to another shift, or leave them without one.`,
  remove: 'Remove row',
  removed: 'Removed. Not added.',
  undo: 'Undo',
  go: (n: number) => `Add ${people(n)}`,
  adding: 'Adding…',
  stopped: (n: number) => `Nobody was added. ${rowsNeed(n)} a look first.`,
  stoppedShared: 'Nobody was added. The job and shift for everyone need a look first.',
  stale: (what: string) => `Nobody was added. ${what} The rest is as you left it.`,
  placesNow: (shift: string, job: string, open: number) =>
    `The ${shift} ${job} shift now has ${places(open)}.`,
  shiftWent: (shift: string, job: string) =>
    `The ${shift} ${job} shift was removed from Jobs and shifts.`,
  jobWent: (job: string) => `The ${job} job was removed from Jobs and shifts.`,
  joined: (number: string, n: number) => `${number}, on row ${n}, is now on the roster.`,
  failed:
    'No answer came back. What you checked is still here. It is safe to press Add again: nobody is added twice.',
  readSaid: (n: number, open: number, shared: boolean) =>
    `${n === 1 ? '1 row' : `${n} rows`} read. ${stillOpen(open, shared) ?? 'Nothing needs a look.'}`,
  settled: (open: number, shared: boolean) =>
    stillOpen(open, shared) ?? 'Nothing else needs a look.',
  added: (n: number) => `${people(n)} added to the roster.`,
} as const;

export interface CrewShift {
  id: string;
  job: string;
  words: string;
  open: number;
}

export interface CrewPlan {
  jobs: readonly string[];
  shifts: readonly CrewShift[];
}

const OPEN: Readonly<Record<string, readonly number[]>> = {
  'Floor lead': [0],
  Waiter: [15, 10],
  Runner: [3],
  Cook: [2],
  Bar: [4],
  Door: [2],
};

const shiftId = (job: string, words: string) => `${job}|${words}`;

export function crewPlan(): CrewPlan {
  return {
    jobs: JOBS.map((one) => one.job),
    shifts: JOBS.flatMap((one) =>
      one.shifts.map((words, at) => ({
        id: shiftId(one.job, words),
        job: one.job,
        words,
        open: OPEN[one.job]?.[at] ?? 0,
      })),
    ),
  };
}

export const shiftAt = (plan: CrewPlan, id: string): CrewShift | undefined =>
  plan.shifts.find((one) => one.id === id);

export function offered(plan: CrewPlan, job: string, chosen: string): CrewShift[] {
  return plan.shifts.filter((one) => one.job === job && (one.open > 0 || one.id === chosen));
}

export type Lost =
  | { why: 'job'; words: string; was: string }
  | { why: 'shiftGone'; words: string }
  | { why: 'jobGone'; words: string; shift: string | null }
  | null;

export interface Pair {
  job: string;
  shift: string;
  lost: Lost;
}

export interface CrewRow {
  id: number;
  line: string;
  name: string;
  country: string;
  number: string;
  email: string;
  numbers: readonly string[];
  picked: string | null;
  left: { country: string; number: string } | null;
  plus: number;
  only: boolean;
  alone: boolean;
  shared: { number: string; ids: readonly string[] } | null;
  removed: boolean;
  open: boolean;
  /** Null follows everyone's. A row with its own job always has its own shift. */
  job: string | null;
  shift: string | null;
  lost: Lost;
}

export interface Review {
  text: string;
  codedOn: number | null;
  rows: readonly CrewRow[];
  everyone: Pair;
}

const TYPED = 'typed';
const CODED = /^\s*(?:\+|00)/u;
const coded = (written: string) => CODED.test(written);
const plussed = (written: string) => written.trim().replace(/^00/u, '+');

const BY_CODE = [ORG_COUNTRY, 'US', ...COUNTRIES.map((one) => one.code)]
  .map((country) => ({ country, code: callingCode(country)?.slice(1) ?? '' }))
  .filter((one) => one.code !== '');

/** A number as written, split for the code-and-number field; a local one leaves the code blank rather than guess it. */
export function splitNumber(written: string): { country: string; number: string } {
  if (!coded(written)) return { country: '', number: written.trim() };
  const e164 = phoneE164(plussed(written), ORG_COUNTRY);
  const digits = written.replace(/\D/gu, '').replace(/^00/u, '');
  const fields =
    e164 == null || phoneOutOfLength(plussed(written)) != null ? null : sampleFields(e164);
  if (fields != null) return fields;
  const known = BY_CODE.find((one) => digits.startsWith(one.code));

  return known == null
    ? { country: '', number: plussed(written) }
    : { country: known.country, number: digits.slice(known.code.length) };
}

type Fault = 'short' | 'long' | 'plan';

function faultOf(number: string, country: string): Fault | null {
  const typed = coded(number) ? plussed(number) : number;
  const length = phoneOutOfLength(typed, country === '' ? undefined : country);
  if (length != null) return length;
  const e164 = phoneE164(typed, country === '' ? ORG_COUNTRY : country);

  return e164 == null || sampleFields(e164) == null ? 'plan' : null;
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
  if (faultOf(row.number, row.country) != null) return null;

  return phoneE164(
    coded(row.number) ? plussed(row.number) : row.number,
    row.country === '' ? ORG_COUNTRY : row.country,
  );
}

const NOBODY: Pair = { job: '', shift: '', lost: null };

export const linesOf = (text: string) => text.split(/\r?\n/u).filter((line) => line.trim() !== '');

/** One row per nonblank line, in order: a line nothing can be read from is still a row to correct or remove. */
export function readCrew(text: string): Review {
  const lines = linesOf(text);

  return {
    text,
    codedOn: null,
    everyone: NOBODY,
    rows: lines.map((line, at): CrewRow => {
      const read = readLines(line)[0];
      const numbers = read?.numbers ?? [];
      const only = numbers.length === 1 ? numbers[0] : undefined;

      return {
        id: at + 1,
        line: line.trim(),
        name: read?.name ?? '',
        ...(only == null ? { country: '', number: '' } : splitNumber(only)),
        email: read?.email ?? '',
        numbers: numbers.length > 1 ? numbers : [],
        picked: null,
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
      };
    }),
  };
}

export const kept = (review: Review): CrewRow[] => review.rows.filter((row) => !row.removed);

export const jobOfRow = (row: CrewRow, everyone: Pair) => row.job ?? everyone.job;
export const shiftOfRow = (row: CrewRow, everyone: Pair) => row.shift ?? everyone.shift;
export const isOwn = (row: CrewRow) => row.job != null || row.shift != null;

/** A new job keeps the shift only when the shift is its own; else the shift is cleared and says so. */
function withJob(plan: CrewPlan, was: Pair, job: string): Pair {
  const shift = shiftAt(plan, was.shift);
  if (shift?.job === job) return { job, shift: was.shift, lost: null };
  if (shift != null)
    return { job, shift: '', lost: { why: 'job', words: shift.words, was: shift.job } };
  if (was.lost?.why !== 'jobGone') return { job, shift: '', lost: was.lost };

  return {
    job,
    shift: '',
    lost:
      was.lost.shift == null ? null : { why: 'job', words: was.lost.shift, was: was.lost.words },
  };
}

export function chooseJob(review: Review, plan: CrewPlan, job: string): Review {
  const everyone = withJob(plan, review.everyone, job);

  return {
    ...review,
    everyone,
    rows: review.rows.map((row) => {
      if (row.job != null || row.shift == null) return row;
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

export function typeNumber(row: CrewRow, next: { country?: string; number?: string }) {
  const typed = { country: row.country, number: row.number, ...next };
  const settled =
    next.number != null && coded(next.number) && faultOf(next.number, '') == null
      ? splitNumber(next.number)
      : typed;

  return { ...settled, picked: row.numbers.length > 0 ? TYPED : null, left: null, shared: null };
}

export const pickNumber = (written: string) => ({
  ...splitNumber(written),
  picked: written,
  left: null,
  shared: null,
});

export const leaveBlank = (row: CrewRow) => ({
  country: '',
  number: '',
  left: { country: row.country, number: row.number },
  picked: row.numbers.length > 0 ? TYPED : null,
  shared: null,
});

export type Match = { id: string; name: string; row: number | null };

/** Everyone else on the row's number, compared as stored: the roster first, then the other rows of this paste. */
export function matchesOf(review: Review, entries: readonly Entry[], row: CrewRow): Match[] {
  const mobile = mobileOfRow(row);
  if (mobile == null) return [];

  return [
    ...entries
      .filter((one) => one.mobile === mobile)
      .map((one) => ({ id: one.id, name: one.name, row: null })),
    ...kept(review)
      .filter((one) => one.id !== row.id && mobileOfRow(one) === mobile)
      .map((one) => ({ id: `row${one.id}`, name: nameOf(one) ?? CW.row(one.id), row: one.id })),
  ];
}

const nameOf = (row: CrewRow) => (row.name.trim() === '' ? null : row.name.trim());

function sharedKept(row: CrewRow, matches: readonly Match[]): boolean {
  return (
    row.shared != null &&
    row.shared.number === mobileOfRow(row) &&
    matches.every((one) => row.shared?.ids.includes(one.id))
  );
}

export function keepShared(review: Review, entries: readonly Entry[], row: CrewRow): Review {
  return editRow(review, row.id, {
    shared: {
      number: mobileOfRow(row) ?? '',
      ids: matchesOf(review, entries, row).map((one) => one.id),
    },
  });
}

export type Act =
  'code' | 'blank' | 'alone' | 'only' | 'anyway' | 'noShift' | 'noJob' | { use: string };

export interface Issue {
  part: 'numbers' | 'noCode' | 'contact' | 'plus' | 'shared' | 'lost' | 'over';
  lines: readonly string[];
  fixes: readonly { label: string; act: Act }[];
}

export interface RowCheck {
  name: string | null;
  mobile: string | null;
  email: string | null;
  issues: readonly Issue[];
  done: readonly { words: string; undo: Partial<CrewRow> }[];
  member: string | null;
}

const localFits = (row: CrewRow) =>
  !row.removed &&
  (row.numbers.length === 0 || row.picked != null) &&
  row.number.trim() !== '' &&
  row.country === '' &&
  !coded(row.number) &&
  faultOf(row.number, ORG_COUNTRY) == null;

export const orgCode = () => callingCode(ORG_COUNTRY) ?? '';

export const likeCoded = (review: Review): CrewRow[] => review.rows.filter(localFits);

export const codeRest = (review: Review): Review => ({
  ...review,
  rows: review.rows.map((row) => (localFits(row) ? { ...row, country: ORG_COUNTRY } : row)),
});

const LEAVE = { label: CW.leaveBlank, act: 'blank' } as const;

export function lostLine(lost: NonNullable<Lost>, job: string): string {
  if (lost.why === 'shiftGone') return CW.shiftGone(lost.words);
  if (lost.why === 'jobGone') return CW.jobGone(lost.words);

  return CW.cleared(lost.words, lost.was, job);
}

function lostIssue(lost: Lost, job: string): Issue | null {
  return lost == null
    ? null
    : {
        part: 'lost',
        lines: [lostLine(lost, job)],
        fixes: [
          lost.why === 'jobGone'
            ? { label: CW.noJob, act: 'noJob' }
            : { label: CW.noShift, act: 'noShift' },
        ],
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
    : { part: 'over', lines: [CW.over(asked, shift.open, shift.words)], fixes: [] };
}

export function everyoneIssue(review: Review, plan: CrewPlan): Issue | null {
  const { everyone } = review;

  return (
    lostIssue(everyone.lost, everyone.job) ??
    (kept(review).some((row) => row.shift == null) ? overIssue(review, plan, everyone.shift) : null)
  );
}

function mobileCheck(row: CrewRow): { wrong: string | null; issue: Issue | null } {
  const none = { wrong: null, issue: null };
  if (row.numbers.length > 0 && row.picked == null)
    return {
      wrong: null,
      issue: {
        part: 'numbers',
        lines: [CW.two(row.numbers.length)],
        fixes: [...row.numbers.map((one) => ({ label: CW.use(one), act: { use: one } })), LEAVE],
      },
    };
  if (row.number.trim() === '') return none;
  if (row.country === '' && !coded(row.number)) {
    const code = orgCode();
    const fits = localFits(row);

    return {
      wrong: null,
      issue: {
        part: 'noCode',
        lines: [(fits ? CW.noCode : CW.noCodeWrong)(countryName(ORG_COUNTRY), code)],
        fixes: [...(fits ? [{ label: CW.add(code), act: 'code' as const }] : []), LEAVE],
      },
    };
  }
  const fault = faultOf(row.number, row.country);
  if (fault == null) return none;
  if (row.country === '') return { wrong: CW.invalidAnywhere, issue: null };

  return {
    wrong:
      fault === 'plan'
        ? CW.invalid(countryName(row.country))
        : RW.phoneLength(fault, countryName(row.country)),
    issue: null,
  };
}

export function checkRow(
  review: Review,
  plan: CrewPlan,
  entries: readonly Entry[],
  row: CrewRow,
): RowCheck {
  const name = nameOf(row);
  const mobile = mobileCheck(row);
  const matches = matchesOf(review, entries, row);
  const issues: Issue[] = [];
  const done: { words: string; undo: Partial<CrewRow> }[] = [];

  if (mobile.issue != null) issues.push(mobile.issue);
  if (row.left != null)
    done.push({ words: CW.leftBlank, undo: { ...row.left, left: null, picked: null } });
  if (row.picked != null && row.picked !== TYPED)
    done.push({
      words: CW.used(row.picked),
      undo: { country: '', number: '', picked: null, shared: null },
    });

  const settled = mobile.issue == null && row.left == null;
  if (settled && row.number.trim() === '' && row.email.trim() === '') {
    if (row.alone) done.push({ words: CW.aloneDone, undo: { alone: false } });
    else
      issues.push({
        part: 'contact',
        lines: [CW.noContact],
        fixes: [{ label: CW.alone, act: 'alone' }],
      });
  }
  if (row.plus > 0) {
    if (row.only && name != null) done.push({ words: CW.onlyDone(name), undo: { only: false } });
    else
      issues.push({
        part: 'plus',
        lines: name == null ? [CW.plus(row.plus), CW.plusNoName] : [CW.plus(row.plus)],
        fixes: name == null ? [] : [{ label: CW.only(name), act: 'only' }],
      });
  }
  if (matches.length > 0) {
    if (sharedKept(row, matches)) done.push({ words: CW.anywayDone, undo: { shared: null } });
    else
      issues.push({
        part: 'shared',
        lines: matches.map(
          (one) => `${CW.uses(one.name)}. ${one.row == null ? CW.onRoster : CW.inList(one.row)}`,
        ),
        fixes: [{ label: CW.anyway, act: 'anyway' }],
      });
  }
  const lost = lostIssue(row.lost, jobOfRow(row, review.everyone));
  if (lost != null) issues.push(lost);
  const over = row.shift == null ? null : overIssue(review, plan, row.shift);
  if (over != null) issues.push(over);

  return {
    name: name == null ? RW.blank : name.length > NAME_MAX ? CW.nameLong : null,
    mobile: mobile.wrong,
    email: row.email.trim() !== '' && emailProblem(row.email) === 'shape' ? RW.emailShape : null,
    issues,
    done,
    member: memberOf(draftFrom(row, review.everyone, plan)),
  };
}

export const needsLook = (check: RowCheck) =>
  check.name != null || check.mobile != null || check.email != null || check.issues.length > 0;

export function openRows(review: Review, plan: CrewPlan, entries: readonly Entry[]): CrewRow[] {
  return kept(review).filter((row) => needsLook(checkRow(review, plan, entries, row)));
}

/** A row that needs a look opens, and stays open once settled until Done closes it. */
export function openWrong(review: Review, { plan, entries }: World): Review {
  const wrong = new Set(openRows(review, plan, entries).map((row) => row.id));

  return {
    ...review,
    rows: review.rows.map((row) => (wrong.has(row.id) && !row.open ? { ...row, open: true } : row)),
  };
}

export function act(review: Review, entries: readonly Entry[], row: CrewRow, what: Act): Review {
  if (typeof what === 'object') return editRow(review, row.id, pickNumber(what.use));
  if (what === 'anyway') return keepShared(review, entries, row);
  if (what === 'code')
    return { ...editRow(review, row.id, { country: ORG_COUNTRY }), codedOn: row.id };
  const next: Record<Exclude<Act, object | 'anyway' | 'code'>, Partial<CrewRow>> = {
    blank: leaveBlank(row),
    alone: { alone: true },
    only: { only: true },
    noShift: { shift: '', lost: null },
    noJob: { job: '', shift: '', lost: null },
  };

  return editRow(review, row.id, next[what]);
}

function draftFrom(row: CrewRow, everyone: Pair, plan: CrewPlan) {
  const mobile = mobileOfRow(row);
  const fields = mobile == null ? null : sampleFields(mobile);

  return {
    ...draftOf(null),
    name: row.name,
    country: fields?.country ?? ORG_COUNTRY,
    number: fields?.number ?? '',
    email: row.email,
    job: jobOfRow(row, everyone),
    shift: shiftAt(plan, shiftOfRow(row, everyone))?.words ?? '',
  };
}

export function addCrew(
  review: Review,
  plan: CrewPlan,
  key: string,
): { made: Entry[]; said: string[] } {
  const drafts = kept(review).map((row) => draftFrom(row, review.everyone, plan));

  return {
    made: drafts.map((draft, at) => ({ ...entryFrom(draft, null), id: `${key}-${at}` })),
    said: [
      CW.added(drafts.length),
      ...drafts.flatMap((draft) => {
        const member = memberOf(draft);
        return member == null ? [] : [CW.member(member)];
      }),
    ],
  };
}

export type Outcome = 'ok' | 'places' | 'shiftGone' | 'jobGone' | 'match' | 'fails';

export interface World {
  plan: CrewPlan;
  entries: readonly Entry[];
}

export type Change = Exclude<Outcome, 'ok' | 'fails'>;

export interface Refusal {
  review: Review;
  world: World;
  why: string;
}

const PLACES_LEFT = 10;

/** What someone else changed while the crew was being checked: only what it touched is asked again, and null when it touched nothing. */
export function refuse(review: Review, world: World, change: Change): Refusal | null {
  const { plan, entries } = world;
  const waiters = shiftId('Waiter', WAITER_SHIFT);

  if (change === 'places') {
    if (askedFor(review, waiters) <= PLACES_LEFT) return null;
    const shifts = plan.shifts.map((one) =>
      one.id === waiters ? { ...one, open: PLACES_LEFT } : one,
    );

    return {
      review,
      world: { ...world, plan: { ...plan, shifts } },
      why: CW.placesNow(WAITER_SHIFT, 'Waiter', PLACES_LEFT),
    };
  }
  if (change === 'match') {
    const joined = (mobile: string) => `meanwhile-${mobile}`;
    const row = kept(review).find((one) => {
      const mobile = mobileOfRow(one);
      return mobile != null && !entries.some((entry) => entry.id === joined(mobile));
    });
    const mobile = row == null ? null : mobileOfRow(row);
    if (row == null || mobile == null) return null;
    const ada = {
      ...entryFrom({ ...draftOf(null), name: 'Ada Nwankwo' }, null),
      id: joined(mobile),
      mobile,
    };

    return {
      review,
      world: { ...world, entries: [...entries, ada] },
      why: CW.joined(formatPhone(mobile), row.id),
    };
  }

  return change === 'jobGone' ? withoutJob(review, world) : withoutShift(review, world, waiters);
}

function withoutShift(review: Review, world: World, id: string): Refusal | null {
  if (askedFor(review, id) === 0) return null;
  const { plan } = world;
  const gone = { shift: '', lost: { why: 'shiftGone', words: WAITER_SHIFT } } as const;

  return {
    review: {
      ...review,
      everyone: review.everyone.shift === id ? { ...review.everyone, ...gone } : review.everyone,
      rows: review.rows.map((row) => (row.shift === id ? { ...row, ...gone } : row)),
    },
    world: { ...world, plan: { ...plan, shifts: plan.shifts.filter((one) => one.id !== id) } },
    why: CW.shiftWent(WAITER_SHIFT, 'Waiter'),
  };
}

function withoutJob(review: Review, world: World): Refusal | null {
  const job = 'Waiter';
  const { everyone } = review;
  if (!kept(review).some((row) => jobOfRow(row, everyone) === job)) return null;
  const { plan } = world;
  const gone = (shift: string | null) => ({
    shift: '',
    lost: {
      why: 'jobGone' as const,
      words: job,
      shift: shiftAt(plan, shift ?? '')?.words ?? null,
    },
  });

  return {
    review: {
      ...review,
      everyone: everyone.job === job ? { job: '', ...gone(everyone.shift) } : everyone,
      rows: review.rows.map((row) => {
        if (row.job === job) return { ...row, job: '', ...gone(row.shift) };
        const follows = row.job == null && everyone.job === job;
        return follows && row.shift ? { ...row, ...gone(row.shift) } : row;
      }),
    },
    world: {
      ...world,
      plan: {
        jobs: plan.jobs.filter((one) => one !== job),
        shifts: plan.shifts.filter((one) => one.job !== job),
      },
    },
    why: CW.jobWent(job),
  };
}

const crewLine = (at: number) => `${CREW[at]?.name ?? ''} ${CREW[at]?.mobile ?? ''}`;

export const LISTS = {
  crew: CREW.map((one) => `${one.name} ${one.mobile}`).join('\n'),
  noCode: [
    crewLine(0),
    'Ben Carter 07700 900522',
    'Chioma Okafor 0803 123 4567',
    'Dayo Martins 07700 900524',
    'Efe Omoregie 07700 900525',
  ].join('\n'),
  invalid: [crewLine(0), 'Ben Carter +44 7700 90', 'Cara Diaz +1 123 456 7890'].join('\n'),
  twoNumbers: [crewLine(0), 'Ben Carter +44 7700 900522 / 07700 900599'].join('\n'),
  noName: [crewLine(0), '+44 7700 900522'].join('\n'),
  noContact: ['Hi, here is the crew for Saturday', 'Waiters:', crewLine(0), 'Ben Carter'].join(
    '\n',
  ),
  plusTwo: [crewLine(0), 'Ben Carter +44 7700 900522 +2', '+44 7700 900523 +2'].join('\n'),
  sharedRoster: [crewLine(0), 'Kay Ajayi +44 7700 900509'].join('\n'),
  sharedTwice: [crewLine(0), 'Ben Carter +44 7700 900522', 'Bola Carter +447700900522'].join('\n'),
  member: [crewLine(0), 'Mara Obi amara.obi@ireevents.com'].join('\n'),
  tooMany: Array.from({ length: 230 }, (_, at) => {
    const first = CREW[at % CREW.length]?.name.split(' ')[0] ?? '';
    const last = CREW[(at + Math.floor(at / CREW.length)) % CREW.length]?.name.split(' ')[1] ?? '';
    return `${first} ${last} +447700900${600 + at}`;
  }).join('\n'),
  mixed: [
    'Hi, here is the crew for Saturday',
    'Waiters:',
    crewLine(0),
    'Ben Carter 07700 900522',
    'Chioma Okafor +44 7700 900523 / +44 7700 900599',
    'Dayo Martins +2',
    '+44 7700 900525',
    'Kay Ajayi +44 7700 900509',
    'Mara Obi amara.obi@ireevents.com',
  ].join('\n'),
} as const;

export type BoxWrong = 'nothing' | 'tooMany';

export function boxWrong(text: string): BoxWrong | null {
  const lines = linesOf(text).length;
  if (lines === 0) return 'nothing';

  return lines > LINES_MAX ? 'tooMany' : null;
}

export interface PasteStart {
  name: string;
  text: string;
  wrong: BoxWrong | null;
  back: boolean;
  review: Review | null;
  world: World;
  outcome: Outcome;
  refused: string | null;
}

const world = (): World => ({ plan: crewPlan(), entries: sample() });

function at(name: string, o: Partial<PasteStart> = {}): PasteStart {
  return {
    name,
    text: '',
    wrong: null,
    back: false,
    review: null,
    world: world(),
    outcome: 'ok',
    refused: null,
    ...o,
  };
}

function reading(name: string, text: string, change = (review: Review) => review): PasteStart {
  return at(name, { text, review: change(readCrew(text)) });
}

const asWaiters = (review: Review): Review =>
  chooseShift(chooseJob(review, crewPlan(), 'Waiter'), shiftId('Waiter', WAITER_SHIFT));

const rowOf = (review: Review, id: number) => review.rows.find((row) => row.id === id) as CrewRow;

function stale(name: string, change: Change): PasteStart {
  const { why, ...after } = refuse(asWaiters(readCrew(LISTS.crew)), world(), change) as Refusal;

  return at(name, { text: LISTS.crew, ...after, refused: CW.stale(why) });
}

const STATES = {
  box: () => at('The paste box'),
  nothing: () => at('An empty paste', { wrong: 'nothing' }),
  tooMany: () => at('230 lines, over the limit of 200', { text: LISTS.tooMany, wrong: 'tooMany' }),
  back: () => ({ ...reading('Back from the rows', LISTS.noName), back: true }),
  changed: () => ({
    ...reading('Back from the rows, with the list changed', LISTS.noName),
    back: true,
    text: `${LISTS.noName}\n${crewLine(2)}`,
  }),
  check: () => reading('Fifteen people, nothing to look at', LISTS.crew),
  opened: () =>
    reading('A fine row opened to correct', LISTS.crew, (review) =>
      editRow(review, 2, { open: true }),
    ),
  mixed: () => reading('A message as it comes, with rows to look at', LISTS.mixed),
  noCode: () => reading('A number with no country code', LISTS.noCode),
  codeAdded: () =>
    reading('The country code added, with two more rows like it', LISTS.noCode, (review) =>
      act(openWrong(review, world()), sample(), rowOf(review, 2), 'code'),
    ),
  invalid: () => reading('An invalid number', LISTS.invalid),
  twoNumbers: () => reading('Two numbers on one line', LISTS.twoNumbers),
  noName: () => reading('No name', LISTS.noName),
  noContact: () =>
    reading('No number or email: a greeting, a heading and a person', LISTS.noContact),
  plusTwo: () => reading('“+2” on a line, with a name and without', LISTS.plusTwo),
  sharedRoster: () => reading('A number someone on the roster has', LISTS.sharedRoster),
  sharedTwice: () => reading('A number twice in the paste', LISTS.sharedTwice),
  sharedKept: () =>
    reading('A shared number, kept on both rows', LISTS.sharedTwice, (review) => {
      const first = keepShared(review, sample(), rowOf(review, 2));
      return keepShared(first, sample(), rowOf(first, 3));
    }),
  member: () => reading('A member of the organisation', LISTS.member),
  assigned: () =>
    reading('A job and shift for everyone, and one person’s own', LISTS.crew, (review) =>
      editRow(
        editRow(asWaiters(review), 2, {
          job: 'Bar',
          shift: shiftId('Bar', '16:00 to 01:00'),
          open: true,
        }),
        3,
        { shift: shiftId('Waiter', '19:00 to 23:00') },
      ),
    ),
  sharedCleared: () =>
    reading('Everyone’s shift cleared by a new job', LISTS.crew, (review) =>
      chooseJob(asWaiters(review), crewPlan(), 'Bar'),
    ),
  rowCleared: () =>
    reading('One person’s shift cleared by a new job', LISTS.crew, (review) => {
      const all = asWaiters(review);
      return chooseRowJob(all, crewPlan(), rowOf(all, 2), 'Runner');
    }),
  tooFew: () =>
    reading('Fifteen people for ten open places', LISTS.crew, (review) =>
      chooseShift(chooseJob(review, crewPlan(), 'Waiter'), shiftId('Waiter', '19:00 to 23:00')),
    ),
  stalePlaces: () => stale('Refused at Add: places filled since', 'places'),
  staleShift: () => stale('Refused at Add: the shift was removed', 'shiftGone'),
  staleJob: () => stale('Refused at Add: the job was removed', 'jobGone'),
  staleMatch: () => stale('Refused at Add: a number joined the roster', 'match'),
  failed: () =>
    at('Add: no answer came back', {
      text: LISTS.crew,
      review: asWaiters(readCrew(LISTS.crew)),
      refused: CW.failed,
    }),
  nobody: () =>
    reading('Every row removed', LISTS.twoNumbers, (review) => ({
      ...review,
      rows: review.rows.map((row) => ({ ...row, removed: true })),
    })),
} satisfies Record<string, () => PasteStart>;

export type PasteStateName = keyof typeof STATES;

export const PASTE_STATES = Object.keys(STATES) as PasteStateName[];

export function pasteStart(raw: string | null): PasteStart {
  const start =
    STATES[raw != null && Object.hasOwn(STATES, raw) ? (raw as PasteStateName) : 'box']();

  return start.review == null ? start : { ...start, review: openWrong(start.review, start.world) };
}

export const PASTE_AT = `${rosterAt()}/paste`;

const link = (state: PasteStateName): DemoLink => ({
  to: state === 'box' ? PASTE_AT : `${PASTE_AT}?state=${state}`,
  name: STATES[state]().name,
});

export const ROSTER_PASTE_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'On the Roster',
    states: [
      { to: rosterAt(), name: 'Paste a list beside Add a person' },
      { to: rosterAt('empty'), name: 'Nobody on the staff yet, with both' },
      { to: rosterAt('readOnly'), name: 'Read-only: neither' },
      { to: rosterAt('crewAdded'), name: 'Fifteen people added' },
    ],
  },
  {
    name: 'The paste box',
    states: (['box', 'nothing', 'tooMany', 'back', 'changed'] as const).map(link),
  },
  {
    name: 'Rows to check',
    states: (
      [
        'check',
        'opened',
        'mixed',
        'noCode',
        'codeAdded',
        'invalid',
        'twoNumbers',
        'noName',
        'noContact',
        'plusTwo',
        'sharedRoster',
        'sharedTwice',
        'sharedKept',
        'member',
        'nobody',
      ] as const
    ).map(link),
  },
  {
    name: 'Job, shift and places',
    states: (['assigned', 'sharedCleared', 'rowCleared', 'tooFew'] as const).map(link),
  },
  {
    name: 'Refused at Add, with the review kept',
    states: (['stalePlaces', 'staleShift', 'staleJob', 'staleMatch', 'failed'] as const).map(link),
  },
];
