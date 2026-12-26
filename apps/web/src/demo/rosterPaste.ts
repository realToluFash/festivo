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
import { JW } from './shifts.ts';

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);
const rowsNeed = (n: number) => (n === 1 ? '1 row needs' : `${n} rows need`);
const moreRows = (n: number) => (n === 1 ? '1 more row' : `${n} more rows`);
const openPlaces = (n: number) =>
  n === 0 ? 'no open places' : n === 1 ? '1 open place' : `${n} open places`;
const placesOpen = (n: number) =>
  n === 0 ? 'no places are open' : n === 1 ? '1 place is open' : `${n} places are open`;
const areSet = (n: number) => (n === 1 ? '1 person is set' : `${n} people are set`);
const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;

const stillOpen = (open: number, shared: boolean) => {
  if (open > 0) return `${rowsNeed(open)} a look.`;
  return shared ? 'The job and shift for everyone need a look.' : null;
};

export const LINES_MAX = 200;

export const CW = {
  title: RW.paste,
  adults: ADULT.guidance,
  stepsLabel: 'Steps',
  steps: ['Paste', 'Check the rows'],
  stepDone: 'done',
  intro:
    'Paste the crew’s names and numbers from a message. You check every row next, and nobody is added until you do.',
  label: 'The crew list',
  hint: 'One person on each line: their name, then a mobile number or an email address. The list is read in this browser and is not kept. While you check the rows, each mobile and email is sent to Soirely to look for members of your organisation. They are kept only for the people you add.',
  nothing: 'Nothing to read. Paste one person on each line.',
  tooMany: (n: number) => `That list has ${n} lines. Paste up to ${LINES_MAX} at a time.`,
  same: 'Read the same list again and everything you corrected and chose is kept.',
  changed: 'The list has changed. Reading it starts a new check, without your earlier corrections.',
  read: 'Read the list',
  cancel: RW.cancel,
  back: 'Back',
  check: (open: number, n: number) => {
    if (n === 0) return 'Nothing to add';
    if (open === 0) return `${people(n)} to add`;

    return `${open} of ${n === 1 ? '1 row' : `${n} rows`} ${open === 1 ? 'needs' : 'need'} a look`;
  },
  checkLine:
    'One row for each line, in the order you pasted them. Nobody is added until you press Add.',
  nobody: 'Every row was removed. Undo one below, or go back to the list.',
  rows: 'Rows to check',
  everyone: 'Job and shift for everyone',
  row: (n: number) => `Row ${n}`,
  noName: 'No name yet',
  asPasted: 'As pasted:',
  code: 'Code',
  country: (row: number) => `${RW.country}, row ${row}`,
  chooseCode: 'Choose a country code',
  nameLong: `Keep the name to ${NAME_MAX} characters or fewer.`,
  noCodeTitle: 'No country code',
  noCode: (country: string, code: string) =>
    `This number has no country code. The event’s organisation is in ${country}, where numbers start ${code}. If this number is from somewhere else, choose its country or type it with its code.`,
  noCodeWrong: (country: string, code: string) =>
    `This number has no country code, and it is not a valid number for ${country} (${code}), where the event’s organisation is. Choose its country, or type it with its code.`,
  add: (code: string) => `Add ${code}`,
  codeAdded: (code: string, number: string) => `Added ${code}: ${number}`,
  invalid: (country: string) =>
    `That is not a valid number for ${country}. Check it and try again.`,
  invalidAnywhere: 'That does not look like a phone number. Start with + and the country code.',
  leaveBlank: 'Leave the number blank',
  leftBlank: 'Mobile number left blank',
  twoTitle: (n: number) => (n === 2 ? 'Two numbers' : `${n} numbers`),
  two: (n: number) => `This line has ${n} phone numbers. Choose one to keep.`,
  use: (number: string) => `Use ${number}`,
  used: (number: string) => `Kept ${number}`,
  noContactTitle: 'No number or email',
  noContact:
    'If this is a person, add a mobile number or an email above, or add them without a number. If it is a heading or a greeting, remove the row.',
  alone: 'Add without a number',
  aloneDone: 'Will be added without a number',
  plusTitle: (n: number) => `+${n} on this line`,
  plus: (name: string) =>
    `Each person needs their own name. Add ${name} only, or remove the row. To add the others, go Back and give each one a line.`,
  plusNoName:
    'Each person needs their own name. Enter this person’s name above to add them only, or remove the row.',
  only: (name: string) => `Add ${name} only`,
  onlyDone: (name: string) => `Only ${name} will be added`,
  sharedTitle: 'Shared number',
  uses: RW.uses,
  anyway: RW.addAnyway,
  anywayDone: (names: readonly string[]) =>
    `Will be added with the number ${listed(names)} ${names.length === 1 ? 'uses' : 'use'}`,
  member: RW.member,
  assigned: 'Job and shift',
  onRoster: 'They are on this event’s roster.',
  inList: (n: number) => `They are row ${n} of this list.`,
  addMore: (code: string, n: number) => `Add ${code} to ${moreRows(n)}`,
  addedMore: (code: string, n: number) => `${code} added to ${moreRows(n)}.`,
  noNumber: 'No number',
  asEveryone: (now: string) => `As everyone: ${now}`,
  noJobNow: 'no job yet',
  noShiftNow: 'no shift yet',
  own: 'Set on this row',
  edit: 'Edit',
  done: 'Done',
  clearedTitle: 'Shift cleared',
  cleared: (shift: string, was: string, job: string) =>
    `${shift} is a ${was} shift, so it was cleared when the job changed to ${job || RW.noJob}.`,
  chooseJob: 'Confirm no shift, or choose a job.',
  chooseShift: (job: string) => `Choose a ${job} shift, or confirm no shift.`,
  noneOpen: (job: string) =>
    `${job} has no shift with open places. Confirm no shift, or choose another job.`,
  shiftGoneTitle: 'Shift removed',
  shiftGone: (shift: string) => `${shift} was removed from this event.`,
  chooseAnother: 'Choose another shift, or confirm no shift.',
  jobGoneTitle: 'Job removed',
  jobGone: (job: string, shift: boolean) =>
    `${job} was removed from this event${shift ? ', and its shift went with it' : ''}. Choose another job, or confirm no job.`,
  noShift: 'Confirm no shift',
  noJob: 'Confirm no job',
  forEveryone: (fix: string) => `${fix} for everyone`,
  overTitle: 'Not enough places',
  over: (asked: number, open: number, job: string, shift: string) =>
    `${areSet(asked)} for ${job}, ${shift}, and ${placesOpen(open)}. Give ${people(asked - open)} another shift, or no shift.`,
  remove: 'Remove',
  removeRow: 'Remove this row',
  removed: 'Removed. It will not be added.',
  undo: 'Undo',
  go: (n: number) => `Add ${people(n)}`,
  adding: 'Adding…',
  stopped: (n: number) => `Nobody was added. ${rowsNeed(n)} a look first.`,
  stoppedShared: 'Nobody was added. Look at Job and shift for everyone first.',
  staleTitle: 'Nobody was added',
  stale:
    'The roster changed while you were checking. Fix what is marked below, then add again. Everything else you checked is kept.',
  erased: 'This event’s staff details were erased.',
  notAllowed: 'Your role does not include the permission this needs.',
  close: JW.close,
  loading: 'Loading the roster',
  loadFailed: 'Could not load the roster.',
  tryAgain: 'Try again',
  placesNow: (job: string, shift: string, open: number, asked: number) =>
    `${job}, ${shift} now has ${openPlaces(open)}, and ${areSet(asked)} for it.`,
  went: (what: string, names: readonly string[]) =>
    `${what} was removed from this event. ${names.length === 1 ? `${names[0] ?? ''} was` : `${names.length} people were`} set to it.`,
  joined: (number: string, n: number) => `${number}, on row ${n}, is now on the roster.`,
  failedTitle: 'We can’t tell whether they were added',
  failed:
    'The connection dropped before an answer came back. Press Add again without changing anything: nobody is added twice.',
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
}

export interface Review {
  text: string;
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

  return { job, shift: '', lost: was.lost?.why === 'jobGone' ? null : was.lost };
}

export function chooseJob(review: Review, plan: CrewPlan, job: string): Review {
  const everyone = withJob(plan, review.everyone, job);

  return {
    ...review,
    everyone,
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
              : { why: 'job', words: row.lost.shift, was: row.lost.words },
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

export function typeNumber(row: CrewRow, next: { country?: string; number?: string }) {
  const typed = { country: row.country, number: row.number, ...next };
  const settled =
    next.number != null && coded(next.number) && faultOf(next.number, '') == null
      ? splitNumber(next.number)
      : typed;

  return {
    ...settled,
    picked: row.numbers.length > 0 ? TYPED : null,
    coded: false,
    left: null,
    shared: null,
  };
}

export const pickNumber = (written: string) => ({
  ...splitNumber(written),
  picked: written,
  coded: false,
  left: null,
  shared: null,
});

export const leaveBlank = (row: CrewRow) => ({
  country: '',
  number: '',
  coded: false,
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
  'code' | 'blank' | 'alone' | 'only' | 'anyway' | 'noShift' | 'noJob' | 'remove' | { use: string };

export type Settled = 'code' | 'blank' | 'use' | 'alone' | 'only' | 'anyway';

export interface Issue {
  part: 'numbers' | 'noCode' | 'contact' | 'plus' | 'shared' | 'lost' | 'over';
  title: string;
  lines: readonly string[];
  fixes: readonly { label: string; act: Act }[];
}

export interface Done {
  by: Settled;
  words: string;
  undo: Partial<CrewRow>;
}

export interface RowCheck {
  name: string | null;
  mobile: string | null;
  email: string | null;
  issues: readonly Issue[];
  done: readonly Done[];
  member: string | null;
}

const localFits = (row: CrewRow) =>
  !row.removed &&
  (row.numbers.length === 0 || row.picked != null) &&
  row.number.trim() !== '' &&
  row.country === '' &&
  !coded(row.number) &&
  faultOf(row.number, ORG_COUNTRY) == null;

const CODE = { country: ORG_COUNTRY, coded: true } as const;

export const orgCode = () => callingCode(ORG_COUNTRY) ?? '';

export const likeCoded = (review: Review): CrewRow[] => review.rows.filter(localFits);

export const codeRest = (review: Review): Review => ({
  ...review,
  rows: review.rows.map((row) => (localFits(row) ? { ...row, ...CODE } : row)),
});

const LEAVE = { label: CW.leaveBlank, act: 'blank' } as const;
const REMOVE = { label: CW.removeRow, act: 'remove' } as const;

function lostWords(lost: NonNullable<Lost>, job: string, plan: CrewPlan) {
  if (lost.why === 'jobGone')
    return { title: CW.jobGoneTitle, line: CW.jobGone(lost.words, lost.shift != null) };
  const next =
    job === ''
      ? CW.chooseJob
      : offered(plan, job, '').length === 0
        ? CW.noneOpen(job)
        : lost.why === 'shiftGone'
          ? CW.chooseAnother
          : CW.chooseShift(job);

  return lost.why === 'shiftGone'
    ? { title: CW.shiftGoneTitle, line: `${CW.shiftGone(lost.words)} ${next}` }
    : { title: CW.clearedTitle, line: `${CW.cleared(lost.words, lost.was, job)} ${next}` };
}

function lostIssue(lost: Lost, job: string, plan: CrewPlan, shared = false): Issue | null {
  if (lost == null) return null;
  const { title, line } = lostWords(lost, job, plan);
  const [label, what] =
    lost.why === 'jobGone' ? ([CW.noJob, 'noJob'] as const) : ([CW.noShift, 'noShift'] as const);

  return {
    part: 'lost',
    title,
    lines: [line],
    fixes: [{ label: shared ? CW.forEveryone(label) : label, act: what }],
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
        title: CW.overTitle,
        lines: [CW.over(asked, shift.open, shift.job, shift.words)],
        fixes: [],
      };
}

export function everyoneIssue(review: Review, plan: CrewPlan): Issue | null {
  const { everyone } = review;

  return (
    lostIssue(everyone.lost, everyone.job, plan, true) ??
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
        title: CW.twoTitle(row.numbers.length),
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
        title: CW.noCodeTitle,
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
  const done: Done[] = [];

  if (mobile.issue != null) issues.push(mobile.issue);
  if (row.left != null)
    done.push({
      by: 'blank',
      words: CW.leftBlank,
      undo: { ...row.left, left: null, picked: null },
    });
  if (row.picked != null && row.picked !== TYPED)
    done.push({
      by: 'use',
      words: CW.used(row.picked),
      undo: { country: '', number: '', picked: null, coded: false, shared: null },
    });
  const stored = mobileOfRow(row);
  if (row.coded && stored != null)
    done.push({
      by: 'code',
      words: CW.codeAdded(orgCode(), formatPhone(stored)),
      undo: { country: '', coded: false, shared: null },
    });

  const settled = mobile.issue == null && row.left == null;
  if (settled && row.number.trim() === '' && row.email.trim() === '') {
    if (row.alone) done.push({ by: 'alone', words: CW.aloneDone, undo: { alone: false } });
    else
      issues.push({
        part: 'contact',
        title: CW.noContactTitle,
        lines: [CW.noContact],
        fixes: [{ label: CW.alone, act: 'alone' }, REMOVE],
      });
  }
  if (row.plus > 0) {
    if (row.only && name != null)
      done.push({ by: 'only', words: CW.onlyDone(name), undo: { only: false } });
    else
      issues.push({
        part: 'plus',
        title: CW.plusTitle(row.plus),
        lines: [name == null ? CW.plusNoName : CW.plus(name)],
        fixes: name == null ? [REMOVE] : [{ label: CW.only(name), act: 'only' }, REMOVE],
      });
  }
  if (matches.length > 0) {
    if (sharedKept(row, matches))
      done.push({
        by: 'anyway',
        words: CW.anywayDone(matches.map((one) => one.name)),
        undo: { shared: null },
      });
    else
      issues.push({
        part: 'shared',
        title: CW.sharedTitle,
        lines: matches.map(
          (one) => `${CW.uses(one.name)}. ${one.row == null ? CW.onRoster : CW.inList(one.row)}`,
        ),
        fixes: [{ label: CW.anyway, act: 'anyway' }, REMOVE],
      });
  }
  const lost = lostIssue(row.lost, jobOfRow(row, review.everyone), plan);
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
  const next: Record<Exclude<Act, object | 'anyway'>, Partial<CrewRow>> = {
    code: CODE,
    remove: { removed: true },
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
): { made: Entry[]; said: string } {
  const drafts = kept(review).map((row) => draftFrom(row, review.everyone, plan));

  return {
    made: drafts.map((draft, at) => ({ ...entryFrom(draft, null), id: `${key}-${at}` })),
    said: CW.added(drafts.length),
  };
}

export type Outcome =
  'ok' | 'places' | 'shiftGone' | 'jobGone' | 'match' | 'notAllowed' | 'erased' | 'fails';

export interface World {
  plan: CrewPlan;
  entries: readonly Entry[];
}

export interface Refused {
  title: string;
  line: string;
  what: string | null;
}

export const NO_ANSWER: Refused = { title: CW.failedTitle, line: CW.failed, what: null };
export const NOT_ALLOWED: Refused = { title: CW.staleTitle, line: CW.notAllowed, what: null };
export const refusedFor = (what: string): Refused => ({
  title: CW.staleTitle,
  line: CW.stale,
  what,
});

export type Change = Exclude<Outcome, 'ok' | 'notAllowed' | 'erased' | 'fails'>;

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
    const asked = askedFor(review, waiters);
    if (asked <= PLACES_LEFT) return null;
    const shifts = plan.shifts.map((one) =>
      one.id === waiters ? { ...one, open: PLACES_LEFT } : one,
    );

    return {
      review,
      world: { ...world, plan: { ...plan, shifts } },
      why: CW.placesNow('Waiter', WAITER_SHIFT, PLACES_LEFT, asked),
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

const calledAll = (rows: readonly CrewRow[]) => rows.map((row) => nameOf(row) ?? CW.row(row.id));

function withoutShift(review: Review, world: World, id: string): Refusal | null {
  const on = kept(review).filter((row) => shiftOfRow(row, review.everyone) === id);
  if (on.length === 0) return null;
  const { plan } = world;
  const gone = { shift: '', lost: { why: 'shiftGone', words: WAITER_SHIFT } } as const;

  return {
    review: {
      ...review,
      everyone: review.everyone.shift === id ? { ...review.everyone, ...gone } : review.everyone,
      rows: review.rows.map((row) => (row.shift === id ? { ...row, ...gone } : row)),
    },
    world: { ...world, plan: { ...plan, shifts: plan.shifts.filter((one) => one.id !== id) } },
    why: CW.went(`Waiter, ${WAITER_SHIFT}`, calledAll(on)),
  };
}

function withoutJob(review: Review, world: World): Refusal | null {
  const job = 'Waiter';
  const { everyone } = review;
  const on = kept(review).filter((row) => jobOfRow(row, everyone) === job);
  if (on.length === 0) return null;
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
        if (row.job === job) return { ...row, job: '', ...gone(shiftOfRow(row, everyone)) };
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
    why: CW.went(job, calledAll(on)),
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
  refused: Refused | null;
  load: 'ready' | 'loading' | 'failed';
  erased: boolean;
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
    load: 'ready',
    erased: false,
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

  return at(name, { text: LISTS.crew, ...after, refused: refusedFor(why) });
}

const STATES = {
  loading: () => at('The page loading', { load: 'loading' }),
  loadFailed: () => at('The roster did not load', { load: 'failed' }),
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
  notAllowed: () =>
    at('Refused at Add: no longer allowed to manage staff', {
      text: LISTS.crew,
      review: asWaiters(readCrew(LISTS.crew)),
      outcome: 'notAllowed',
      refused: NOT_ALLOWED,
    }),
  erased: () => at('Refused at Add: the event’s staff details were erased', { erased: true }),
  failed: () =>
    at('Add: no answer came back', {
      text: LISTS.crew,
      review: asWaiters(readCrew(LISTS.crew)),
      refused: NO_ANSWER,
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
    states: (
      ['loading', 'loadFailed', 'box', 'nothing', 'tooMany', 'back', 'changed'] as const
    ).map(link),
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
    states: (
      ['stalePlaces', 'staleShift', 'staleJob', 'staleMatch', 'notAllowed', 'failed'] as const
    ).map(link),
  },
  {
    name: 'Refused at Add, with the review gone',
    states: (['erased'] as const).map(link),
  },
];
