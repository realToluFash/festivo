/** sc-3781: Import guests from a spreadsheet at a desk, four steps on the device, nothing created until the last button. */

import { CEILING } from './eventCeiling.ts';
import { LW, PLAN, type Refusal, type Role, refusalOf } from './limitReached.ts';
import { figure } from './guestsWords.ts';
import type { RunsState } from './importRuns.ts';
import type { DemoLink } from './settings.ts';
import { type PlanLang, planWords } from './numberPlan.ts';
import {
  CHECKS,
  NIGERIA,
  PASTE_ON_LIST,
  PASTE_ON_TWO,
  PLAN_CHECKS,
  PLAN_MIXED,
  type Org,
  PW,
  type PasteBulks,
  type PasteDecisions,
  type PasteRow,
  TWO_NUMBERS,
  US,
  WORKED,
  applyPaste,
  decidePart,
  likePaste,
  longList,
  pasteImport,
  pasteRows,
  planInLang,
  refusePasteGone,
  withCode,
  workedApplied,
} from './pasteList.ts';

export const FILE = 'Guest list.xlsx';
export const MOST_PEOPLE = 100;
export const MOST_ROWS = 5_000;
export const MOST_MB = 5;

export type Step = 'file' | 'columns' | 'fix' | 'create' | 'created';

export const STEPS: readonly Exclude<Step, 'created'>[] = ['file', 'columns', 'fix', 'create'];

/** sc-171854: a pasted list skips Columns, since each part of a line is already known. */
export const LIST_STEPS: readonly Exclude<Step, 'created'>[] = ['file', 'fix', 'create'];

/** The first step's word: File or list until one is chosen, then File or List (proposed to [en] in #172151). */
export function fileStepWord(listed: boolean, fileChosen: boolean): string {
  if (listed) return PW.stepList;

  return fileChosen ? IW.steps.file : PW.stepEither;
}

/** The text box on the File step: open or not, what is in it, and what Read the list refused. */
export type PasteProblem = { kind: 'nothing' } | { kind: 'tooMany'; rows: number } | null;

export interface PasteBox {
  open: boolean;
  text: string;
  problem: PasteProblem;
}

/** The list as read: the text it was read from, so Back and Read the list on the same text keep every decision. */
export interface Pasted {
  text: string;
  rows: readonly PasteRow[];
  decisions: PasteDecisions;
  bulks: PasteBulks;
}

export type Refused = 'type' | 'size' | 'rows' | 'empty' | 'unreadable' | 'encoding';

export type FileView =
  | { kind: 'drop' }
  | { kind: 'reading' }
  | { kind: 'sheets' }
  | { kind: 'refused'; why: Refused; file: string };

export type Meaning =
  'name' | 'email' | 'phone' | 'group' | 'companions' | 'dietary' | 'note' | 'skip';

export const MEANINGS: readonly Meaning[] = [
  'name',
  'email',
  'phone',
  'group',
  'companions',
  'dietary',
  'note',
  'skip',
];

export interface Column {
  heading: string;
  firsts: readonly [string, string, string];
  meaning: Meaning | null;
  how: 'heading' | 'chose' | null;
}

export type Kind =
  | 'noName'
  | 'longName'
  | 'email'
  | 'noCode'
  | 'phoneLength'
  | 'phonePlan'
  | 'companions'
  | 'dietary'
  | 'group'
  | 'twice'
  | 'onList'
  | 'gone'
  | 'refused';

export type Outcome = 'create' | 'drop' | 'skip' | 'update' | 'merge';

export interface Fix {
  key: string;
  label: string;
  done: string;
  outcome: Outcome;
}

export interface Problem {
  row: number;
  name: string | null;
  kind: Kind;
  sentence: string;
  inFile: string;
  fixes: readonly Fix[];
  pill?: string;
  drop?: string;
}

export type Filter = 'all' | 'open' | 'decided';

export const FILTERS: readonly Filter[] = ['all', 'open', 'decided'];

export type Decisions = Readonly<Record<number, string>>;

export interface Sheet {
  name: string;
  rows: number;
  headings: readonly string[];
}

export const SHEETS: readonly Sheet[] = [
  { name: 'Guests', rows: 214, headings: ['Nombre', 'Email', 'Mobile', 'Group', 'Plus ones'] },
  { name: 'Table plan', rows: 32, headings: ['Table', 'Seats', 'Host'] },
  { name: 'Notes', rows: 0, headings: [] },
];

export const COLUMNS: readonly Column[] = [
  {
    heading: 'Nombre',
    firsts: ['Adaeze Okafor', 'Tomás Ruiz', 'Claire Martin'],
    meaning: 'name',
    how: 'heading',
  },
  {
    heading: 'Email',
    firsts: ['adaeze@mail.com', 'tomas@gmial.con', 'claire.m@mail.fr'],
    meaning: 'email',
    how: 'heading',
  },
  {
    heading: 'Mobile',
    firsts: ['+44 7700 900123', '07700 900456', '+33 6 12 34 56 78'],
    meaning: 'phone',
    how: 'heading',
  },
  {
    heading: 'Group',
    firsts: ['Bride’s family', 'Brides familly', 'Friends'],
    meaning: 'group',
    how: 'heading',
  },
  {
    heading: 'Plus ones',
    firsts: ['1', 'yes, 2 kids', '0'],
    meaning: 'companions',
    how: 'heading',
  },
  { heading: 'Diet', firsts: ['Vegetarian', 'no nuts!!', ''], meaning: 'dietary', how: 'heading' },
  {
    heading: 'Table pref',
    firsts: ['Near the band', '', 'Window'],
    meaning: null,
    how: null,
  },
];

/** The country code most numbers in the sample file carry; the product counts the file's own. */
export const FILE_CODES: Readonly<Record<string, number>> = { '+44': 131, '+234': 38, '+33': 11 };

export function mostCommonCode(codes: Readonly<Record<string, number>>): string | null {
  let best: string | null = null;

  for (const [code, count] of Object.entries(codes)) {
    if (best == null || count > (codes[best] ?? 0)) best = code;
  }

  return best;
}

const NUMBER_WORDS = [
  'none',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];

export function likelyNumbers(text: string): number[] {
  const found: number[] = [];
  const words = text.toLowerCase().match(/\d+|[a-z]+/g) ?? [];

  for (const word of words) {
    const count = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word);
    if (count >= 1 && count <= 10 && !found.includes(count)) found.push(count);
  }

  return found;
}

const LONG_NAME =
  'Professor Dame Olúwaseun Adébáyọ̀ Akínwùmí-Fáṣọlá of the Lagos and London Chapters, with the full honours and titles her family asked to be printed on every card at the wedding, and on the seating plan, the menus and the order of service';

const shortName = (name: string) => `${name.slice(0, 36).trimEnd()}…`;

const DROP: Fix = {
  key: 'drop',
  label: 'Drop this row',
  done: 'Dropped · not created',
  outcome: 'drop',
};

const companionFixes = (text: string): Fix[] => [
  ...likelyNumbers(text).map((count) => ({
    key: `c${count}`,
    label: count === 1 ? '1 companion' : `${figure(count)} companions`,
    done: count === 1 ? 'Companions: 1' : `Companions: ${figure(count)}`,
    outcome: 'create' as const,
  })),
  { key: 'c0', label: 'None', done: 'Companions: none', outcome: 'create' },
];

export function sampleProblems(codes = FILE_CODES): Problem[] {
  const code = mostCommonCode(codes) ?? '+44';

  return [
    {
      row: 14,
      name: null,
      kind: 'noName',
      sentence: 'This row has no name, and every guest needs one.',
      inFile: 'Email ada.okafor@mail.com',
      fixes: [
        {
          key: 'useEmail',
          label: 'Use the email as the name for now',
          done: 'Named “ada.okafor@mail.com” for now',
          outcome: 'create',
        },
      ],
    },
    {
      row: 22,
      name: shortName(LONG_NAME),
      kind: 'longName',
      sentence: `The name is ${figure(LONG_NAME.length)} characters, and a name can be up to 200.`,
      inFile: shortName(LONG_NAME),
      fixes: [
        { key: 'cut', label: 'Cut to 200', done: 'Name cut to 200 characters', outcome: 'create' },
      ],
    },
    {
      row: 31,
      name: 'Tomás Ruiz',
      kind: 'email',
      sentence: '“tomas@gmial.con” looks like a typo for “tomas@gmail.com”.',
      inFile: 'tomas@gmial.con',
      fixes: [
        {
          key: 'suggest',
          label: 'Use “tomas@gmail.com”',
          done: 'Email: tomas@gmail.com',
          outcome: 'create',
        },
        { key: 'asTyped', label: 'Keep as typed', done: 'Email kept as typed', outcome: 'create' },
        { key: 'empty', label: 'Leave empty', done: 'Email left empty', outcome: 'create' },
      ],
    },
    {
      row: 40,
      name: 'Bisi Adeyemi',
      kind: 'noCode',
      sentence: `This number has no country code. Most numbers in this file start ${code}.`,
      inFile: '07700 900456',
      fixes: [
        {
          key: 'code',
          label: `Add ${code}`,
          done: `Phone: ${code} 7700 900456`,
          outcome: 'create',
        },
        { key: 'empty', label: 'Leave empty', done: 'Phone left empty', outcome: 'create' },
      ],
    },
    {
      row: 57,
      name: 'Claire Martin',
      kind: 'phoneLength',
      sentence: 'This number is too short for the United Kingdom.',
      inFile: '+44 7700 90',
      fixes: [{ key: 'empty', label: 'Leave empty', done: 'Phone left empty', outcome: 'create' }],
    },
    {
      row: 63,
      name: 'Ngozi Eze',
      kind: 'companions',
      sentence: 'Companions should be a number from 0 to 10.',
      inFile: 'yes, 2 kids',
      fixes: companionFixes('yes, 2 kids'),
    },
    {
      row: 78,
      name: 'Pedro Alves',
      kind: 'dietary',
      sentence: '“no nuts!!” could be an allergy or a preference.',
      inFile: 'no nuts!!',
      fixes: [
        {
          key: 'allergy',
          label: 'Allergy · tree nuts',
          done: 'Dietary: allergy, tree nuts',
          outcome: 'create',
        },
        {
          key: 'preference',
          label: 'Preference',
          done: 'Dietary: preference, no nuts',
          outcome: 'create',
        },
        { key: 'note', label: 'Note only', done: 'Kept as a note: “no nuts!!”', outcome: 'create' },
      ],
    },
    {
      row: 91,
      name: 'Sade Bello',
      kind: 'group',
      sentence: 'There is no group “Brides familly” on this event.',
      inFile: 'Brides familly',
      fixes: [
        {
          key: 'closest',
          label: 'Use “Bride’s family”',
          done: 'Group: Bride’s family',
          outcome: 'create',
        },
        {
          key: 'create',
          label: 'Create a group “Brides familly”',
          done: 'Group “Brides familly” is created with them',
          outcome: 'create',
        },
      ],
    },
    {
      row: 118,
      name: 'Emeka Obi',
      kind: 'onList',
      sentence: 'Emeka Obi is already on the list, with the same mobile number.',
      inFile: '+44 7700 900789 · Group Friends · Vegetarian',
      fixes: [
        {
          key: 'skip',
          label: 'Skip this row',
          done: 'Skipped · already on the list',
          outcome: 'skip',
        },
        {
          key: 'update',
          label: 'Update their details',
          done: 'Their group and dietary needs are updated from the file',
          outcome: 'update',
        },
      ],
    },
    {
      row: 140,
      name: 'Kemi Ade',
      kind: 'twice',
      sentence: 'Row 140 is the same person as row 102: the same email.',
      inFile: 'kemi.ade@mail.com, in rows 102 and 140',
      fixes: [
        {
          key: 'one',
          label: 'Keep one',
          done: 'Kept as one guest, row 102, with the details of both',
          outcome: 'merge',
        },
      ],
    },
  ];
}

const ADD_NEW: Fix = {
  key: 'addNew',
  label: 'Add as a new guest',
  done: 'Added as a new guest, with the file’s details',
  outcome: 'create',
};

/** Who the reloaded list holds with the row's email or mobile, once the guest it was updating is gone. */
export type Gone = 'nobody' | 'other';

export const GONE_MATCH = 'Ada Okafor';

/** sc-129650: the row reopens undecided; nothing it decided carries over to a different guest. */
export function goneOf(problem: Problem, gone: Gone): Problem {
  const name = problem.name ?? IW.noName;
  if (gone === 'other') {
    const match = problem.inFile.startsWith('+') ? 'mobile number' : 'email';

    return { ...problem, kind: 'onList', sentence: IW.goneMatch(GONE_MATCH, match) };
  }

  return { ...problem, kind: 'gone', sentence: IW.goneSentence(name), fixes: [ADD_NEW] };
}

export interface GoneRefusal {
  on: Import;
  decisions: Decisions;
  rows: readonly number[];
}

/** The API's rows.N.update (validation.guest_import_update_gone) on the first row decided as Update their details. */
export function refuseGone(on: Import, decisions: Decisions, gone: Gone): GoneRefusal | null {
  const hit = on.problems.find((problem) => decidedFix(problem, decisions)?.outcome === 'update');
  if (hit == null) return null;

  return refuseGoneRows(on, decisions, { [hit.row]: gone });
}

/** The first two rows decided as Update refused at once: the first matches nobody, the second another guest. */
export function refuseGoneTwo(on: Import, decisions: Decisions): GoneRefusal | null {
  const [first, second] = on.problems.filter(
    (problem) => decidedFix(problem, decisions)?.outcome === 'update',
  );
  if (first == null || second == null) return null;

  return refuseGoneRows(on, decisions, { [first.row]: 'nobody', [second.row]: 'other' });
}

/** Several rows refused at once, each reopening on its own terms, in file order. */
export function refuseGoneRows(
  on: Import,
  decisions: Decisions,
  gones: Readonly<Record<number, Gone>>,
): GoneRefusal {
  const rows = on.problems.map((problem) => problem.row).filter((row) => gones[row] != null);

  return {
    on: {
      ...on,
      problems: on.problems.map((problem) => {
        const gone = gones[problem.row];

        return gone == null ? problem : goneOf(problem, gone);
      }),
    },
    decisions: rows.reduce((left, row) => undo(left, row), decisions),
    rows,
  };
}

/** A fine row of the file whose mobile the device accepted and the API refuses (sc-130913). */
const VALUE_ROW = { row: 47, name: 'Funmi Bakare', mobile: '+44 7700 900318' };

const mobileOf = (problem: Problem): string => problem.inFile.split(' · ')[0] ?? '';

/** sc-130913: the API's 422 on rows.N.mobile, a value the device let through; the sentence takes the pressed button's verb. */
export function refuseValue(
  on: Import,
  decisions: Decisions,
  verb: Exclude<Verb, 'nothing'>,
): GoneRefusal {
  const hit = on.problems.find(
    (problem) =>
      decidedFix(problem, decisions)?.outcome === 'update' && mobileOf(problem).startsWith('+44'),
  );
  const refused = (problem: Problem, outcome: Outcome): Problem => ({
    ...problem,
    kind: 'refused',
    sentence: IW.refusedSentence(verb),
    inFile: mobileOf(problem),
    fixes: [{ key: 'phoneEmpty', label: 'Leave empty', done: 'Phone left empty', outcome }],
  });
  if (hit != null) {
    return {
      on: {
        ...on,
        problems: on.problems.map((problem) =>
          problem.row === hit.row ? refused(problem, 'update') : problem,
        ),
      },
      decisions: undo(decisions, hit.row),
      rows: [hit.row],
    };
  }
  const row = refused(
    {
      row: VALUE_ROW.row,
      name: VALUE_ROW.name,
      kind: 'refused',
      sentence: '',
      inFile: VALUE_ROW.mobile,
      fixes: [],
    },
    'create',
  );

  return {
    on: {
      ...on,
      fine: on.fine - 1,
      problems: [...on.problems, row].sort((one, two) => one.row - two.row),
    },
    decisions: undo(decisions, row.row),
    rows: [row.row],
  };
}

export function fixesOf(problem: Problem): readonly Fix[] {
  return [...problem.fixes, problem.drop == null ? DROP : { ...DROP, label: problem.drop }];
}

export function decidedFix(problem: Problem, decisions: Decisions): Fix | null {
  const key = decisions[problem.row];

  return key == null ? null : (fixesOf(problem).find((fix) => fix.key === key) ?? null);
}

export function decide(decisions: Decisions, row: number, key: string): Decisions {
  return { ...decisions, [row]: key };
}

export function undo(decisions: Decisions, row: number): Decisions {
  return Object.fromEntries(Object.entries(decisions).filter(([at]) => Number(at) !== row));
}

export function shown(
  problems: readonly Problem[],
  decisions: Decisions,
  filter: Filter,
): Problem[] {
  if (filter === 'all') return [...problems];
  const decided = filter === 'decided';

  return problems.filter((problem) => (decisions[problem.row] != null) === decided);
}

/** sc-147758: the three kinds whose fix a press repeats on the open rows like it. */
const LIKE_KINDS: ReadonlySet<Kind> = new Set<Kind>(['noCode', 'group', 'dietary']);

function likeOf(problem: Problem): string | null {
  if (!LIKE_KINDS.has(problem.kind)) return null;

  return problem.kind === 'noCode' ? problem.kind : `${problem.kind} ${problem.inFile.trim()}`;
}

/** Letter for letter, ends trimmed: a looser match would put a fix on a row whose own buttons never offered it. */
export function likeRows(
  problems: readonly Problem[],
  decisions: Decisions,
  row: number,
): number[] {
  const at = problems.find((problem) => problem.row === row);
  const fix = at == null ? null : decidedFix(at, decisions);
  const like = at == null ? null : likeOf(at);
  if (fix == null || fix.outcome === 'drop' || like == null) return [];

  return problems
    .filter(
      (other) =>
        other.row !== row &&
        decisions[other.row] == null &&
        likeOf(other) === like &&
        other.fixes.some((one) => one.key === fix.key && one.label === fix.label),
    )
    .map((other) => other.row);
}

export interface Bulk {
  key: string;
  rows: readonly number[];
}

export type Bulks = Readonly<Record<number, Bulk>>;

export function applyLike(decisions: Decisions, rows: readonly number[], key: string): Decisions {
  return { ...decisions, ...Object.fromEntries(rows.map((row) => [row, key])) };
}

/** The rows a press decided that are still decided by it, which Undo all {n} returns. */
export function stillBulk(bulk: Bulk | undefined, decisions: Decisions): number[] {
  return bulk == null ? [] : bulk.rows.filter((row) => decisions[row] === bulk.key);
}

export function forgetRow(bulks: Bulks, row: number): Bulks {
  return Object.fromEntries(
    Object.entries(bulks)
      .filter(([at]) => Number(at) !== row)
      .map(([at, bulk]) => [at, { ...bulk, rows: bulk.rows.filter((one) => one !== row) }]),
  );
}

export function undoRows(decisions: Decisions, rows: readonly number[]): Decisions {
  const gone = new Set(rows);

  return Object.fromEntries(Object.entries(decisions).filter(([at]) => !gone.has(Number(at))));
}

export interface Undone {
  decisions: Decisions;
  bulks: Bulks;
  back: number[];
}

export function undoPress(decisions: Decisions, bulks: Bulks, row: number): Undone {
  const back = stillBulk(bulks[row], decisions);
  const left: Bulks = Object.fromEntries(
    Object.entries(bulks).filter(([at]) => Number(at) !== row),
  );

  return {
    decisions: undoRows(decisions, back),
    bulks: back.reduce(forgetRow, left),
    back,
  };
}

export type Like = { kind: 'apply'; count: number } | { kind: 'undoAll'; count: number } | null;

export type LikeCounts = ReadonlyMap<string, number>;

function likeKey(like: string, fix: Fix): string {
  return `${like}\n${fix.key}\n${fix.label}`;
}

/** One pass per render, so a 5,000-row list reads each row's count rather than walking every row again. */
export function likeCounts(problems: readonly Problem[], decisions: Decisions): LikeCounts {
  const counts = new Map<string, number>();
  for (const problem of problems) {
    const like = likeOf(problem);
    if (like == null || decisions[problem.row] != null) continue;
    for (const key of new Set(problem.fixes.map((fix) => likeKey(like, fix)))) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  return counts;
}

export function likeOffer(
  problem: Problem,
  decisions: Decisions,
  bulks: Bulks,
  counts: LikeCounts,
): Like {
  const back = stillBulk(bulks[problem.row], decisions);
  if (back.length > 0) return { kind: 'undoAll', count: back.length };
  const fix = decidedFix(problem, decisions);
  const like = likeOf(problem);
  if (fix == null || fix.outcome === 'drop' || like == null) return null;
  const count = counts.get(likeKey(like, fix)) ?? 0;

  return count > 0 ? { kind: 'apply', count } : null;
}

/** Still to decide keeps the row just decided in view while it offers either button. */
export function shownHeld(
  problems: readonly Problem[],
  decisions: Decisions,
  filter: Filter,
  held: number | null,
): Problem[] {
  if (filter !== 'open' || held == null) return shown(problems, decisions, filter);

  return problems.filter((problem) => decisions[problem.row] == null || problem.row === held);
}

export interface Import {
  file: string;
  rows: number;
  fine: number;
  problems: readonly Problem[];
}

export function sampleImport(): Import {
  const problems = sampleProblems();

  return { file: FILE, rows: SHEETS[0]?.rows ?? 0, fine: 204, problems };
}

/** A file whose every row is fine: Columns' Next goes straight to Create. */
export function cleanImport(): Import {
  const all = sampleImport();

  return { ...all, fine: all.rows, problems: [] };
}

/** A file whose every row needs a look: nothing is decided, so nothing can be created yet. */
export function allProblemsImport(): Import {
  const all = sampleImport();

  return { ...all, rows: all.problems.length, fine: 0 };
}

const ON_LIST: readonly [number, string, string, string][] = [
  [2, 'Adaeze Okafor', 'email', 'adaeze@mail.com · Group Bride’s family · Vegetarian'],
  [3, 'Tomás Ruiz', 'email', 'tomas@gmail.com · Group Friends · 1 companion'],
  [4, 'Claire Martin', 'mobile number', '+33 6 12 34 56 78 · Group Friends'],
  [5, 'Bisi Adeyemi', 'mobile number', '+44 7700 900456 · Group Bride’s family · 2 companions'],
  [6, 'Ngozi Eze', 'email', 'ngozi.eze@mail.com · Group Groom’s family'],
  [7, 'Emeka Obi', 'mobile number', '+44 7700 900789 · Group Friends · Vegetarian'],
];

/** The same file imported again: every row is already on the list, so it can only update, skip or drop. */
export function reImport(): Import {
  const onList = sampleProblems().find((problem) => problem.kind === 'onList');
  const fixes = onList?.fixes ?? [];

  return {
    file: FILE,
    rows: ON_LIST.length,
    fine: 0,
    problems: ON_LIST.map(([row, name, match, inFile]) => ({
      row,
      name,
      kind: 'onList',
      sentence: `${name} is already on the list, with the same ${match}.`,
      inFile,
      fixes,
    })),
  };
}

/** The rows kept for later, reopened from Import: the four still open when the decided rows were created. */
export function keptImport(): Import {
  const kept = new Set([31, 63, 78, 118]);
  const all = sampleImport();

  return { ...all, fine: 0, problems: all.problems.filter((problem) => kept.has(problem.row)) };
}

const LIKE_FIRSTS = ['Ada', 'Ben', 'Chioma', 'Dele', 'Esi', 'Femi', 'Grace', 'Hugo'] as const;
const LIKE_LASTS = ['Okafor', 'Hughes', 'Mensah', 'Silva', 'Dubois', 'Patel', 'Owen', 'Costa'];
const LIKE_GROUPS = [...Array<string>(12).fill('Family'), ...Array<string>(10).fill('Friends')];
const NO_NUTS = sampleProblems().find((problem) => problem.kind === 'dietary');

/** sc-147758's Given, one problem to a row as this demo draws them; `cased` is the AC's “family”/“Family ” variation. */
export function likeImport(cased = false): Import {
  const name = (at: number) =>
    `${LIKE_FIRSTS[at % 8] ?? ''} ${LIKE_LASTS[Math.floor(at / 8)] ?? ''}`;
  const phones = Array.from({ length: 29 }, (_, at): Problem => {
    const digits = `2000${String(at + 2).padStart(2, '0')}`;

    return {
      row: at + 3,
      name: name(at),
      kind: 'noCode',
      sentence: 'This number has no country code. Most numbers in this file start +44.',
      inFile: `07400 ${digits}`,
      fixes: [
        { key: 'code', label: 'Add +44', done: `Phone: +44 7400 ${digits}`, outcome: 'create' },
        { key: 'empty', label: 'Leave empty', done: 'Phone left empty', outcome: 'create' },
      ],
    };
  });
  const cells = [...LIKE_GROUPS, ...Array<string>(8).fill('Work')].map((cell, at) =>
    cased && at === 1 ? 'family' : cased && at === 2 ? 'Family ' : cell,
  );
  const groups = cells.map((cell, at): Problem => {
    const group = cell.trim();

    return {
      row: at + 32,
      name: name(at + 29),
      kind: 'group',
      sentence: `There is no group “${group}” on this event.`,
      inFile: cell,
      fixes: [
        {
          key: 'create',
          label: `Create a group “${group}”`,
          done: `Group “${group}” is created with them`,
          outcome: 'create',
        },
      ],
    };
  });
  const dietary = Array.from({ length: 5 }, (_, at): Problem => ({
    row: at + 62,
    name: name(at + 59),
    kind: 'dietary',
    sentence: NO_NUTS?.sentence ?? '',
    inFile: 'no nuts!!',
    fixes: NO_NUTS?.fixes ?? [],
  }));

  return {
    file: 'Guest list.csv',
    rows: 65,
    fine: 1,
    problems: [...phones, ...groups, ...dietary],
  };
}

/** sc-183965's spreadsheet, into a Nigerian organisation's event: three +1 rows make +1 the file's most common code, so a local number its plan accepts offers Add +1 and one it refuses offers no Add at all. */
export const PLAN_CODES: Readonly<Record<string, number>> = { '+1': 3, '+44': 2 };

export function planImport(lang: PlanLang = 'en'): Import {
  const code = mostCommonCode(PLAN_CODES) ?? '+1';
  const leave: Fix = {
    key: 'empty',
    label: 'Leave empty',
    done: 'Phone left empty',
    outcome: 'create',
  };
  const org: Org = { ...US, code };
  const local = (row: number, name: string, inFile: string): Problem => {
    const added = withCode(inFile, org);

    return {
      row,
      name,
      kind: 'noCode',
      sentence:
        added == null
          ? 'This number has no country code.'
          : `This number has no country code. Most numbers in this file start ${code}.`,
      inFile,
      fixes:
        added == null
          ? [leave]
          : [
              { key: 'code', label: `Add ${code}`, done: `Phone: ${added}`, outcome: 'create' },
              leave,
            ],
    };
  };
  const words = lang === 'en' ? null : planWords(lang);

  return {
    file: 'Guest list.csv',
    rows: 8,
    fine: 4,
    problems: [
      local(6, 'Ben Carter', '202 555 0134'),
      local(7, 'Cara Diaz', '202 555 0135'),
      local(8, 'Dele Evans', '123 456 7890'),
      {
        row: 9,
        name: 'Kofi Lamb',
        kind: 'phonePlan',
        sentence: words?.one ?? PW.oneUnusable,
        inFile: '+44 7700 900123',
        fixes: [{ ...leave, label: words?.leave ?? leave.label }],
        ...(words == null ? {} : { pill: words.pill, drop: words.drop }),
      },
    ],
  };
}

export interface Summary {
  created: number;
  fixed: number;
  updated: number;
  skipped: number;
  dropped: number;
  open: number;
}

export function summaryOf(on: Import, decisions: Decisions): Summary {
  const outcomes = on.problems
    .map((problem) => decidedFix(problem, decisions)?.outcome)
    .filter((outcome): outcome is Outcome => outcome != null);
  const count = (...which: Outcome[]) => outcomes.filter((one) => which.includes(one)).length;

  return {
    created: on.fine + count('create'),
    fixed: count('create', 'update', 'merge'),
    updated: count('update'),
    skipped: count('skip'),
    dropped: count('drop'),
    open: on.problems.length - outcomes.length,
  };
}

export type Will = { verb: Exclude<Verb, 'nothing'>; count: number } | null;

export function willOf(summary: Summary): Will {
  const verb = verbOf(summary);
  if (verb === 'nothing') return null;

  return { verb, count: verb === 'update' ? summary.updated : summary.created };
}

export type Missing =
  { kind: 'undecided'; count: number } | { kind: 'noName' } | { kind: 'twoNames' } | null;

export function missingOf(columns: readonly Column[]): Missing {
  const undecided = columns.filter((column) => column.meaning == null).length;
  if (undecided > 0) return { kind: 'undecided', count: undecided };
  const names = columns.filter((column) => column.meaning === 'name').length;
  if (names === 0) return { kind: 'noName' };
  if (names > 1) return { kind: 'twoNames' };

  return null;
}

/** Where Next puts focus while something is missing: the first column still to decide, or the first one a Full name pick concerns. */
export function firstMissing(columns: readonly Column[]): number {
  const missing = missingOf(columns);
  if (missing == null) return -1;
  if (missing.kind === 'undecided') return columns.findIndex((column) => column.meaning == null);
  if (missing.kind === 'twoNames') {
    const first = columns.findIndex((column) => column.meaning === 'name');
    return columns.findIndex((column, at) => at > first && column.meaning === 'name');
  }

  return 0;
}

export function choose(columns: readonly Column[], at: number, meaning: Meaning): Column[] {
  return columns.map((column, index) =>
    index === at ? { ...column, meaning, how: 'chose' } : column,
  );
}

export function columnCounts(columns: readonly Column[]): {
  matched: number;
  ignored: number;
  toDecide: number;
} {
  return {
    matched: columns.filter((column) => column.meaning != null && column.meaning !== 'skip').length,
    ignored: columns.filter((column) => column.meaning === 'skip').length,
    toDecide: columns.filter((column) => column.meaning == null).length,
  };
}

const rowsOf = (count: number) => (count === 1 ? '1 row' : `${figure(count)} rows`);
const guestsOf = (count: number) => (count === 1 ? '1 guest' : `${figure(count)} guests`);
const leftOut = (skipped: number, dropped: number) =>
  `${figure(skipped)} skipped as already on the list. ${rowsOf(dropped)} dropped.`;

/** What Create's primary button does: create someone, only update, or nothing at all (sc-127304). */
export type Verb = 'create' | 'update' | 'nothing';

export function verbOf(summary: Summary): Verb {
  if (summary.created > 0) return 'create';
  if (summary.updated > 0) return 'update';

  return summary.open > 0 ? 'create' : 'nothing';
}

/** The story's English and the 20 Oct boards' where the AC has none; [en] owns every word, and the developer puts them in the four locales. */
export const IW = {
  import: 'Import',
  title: 'Import guests',
  steps: { file: 'File', columns: 'Columns', fix: 'Fix rows', create: 'Create' } satisfies Record<
    Exclude<Step, 'created'>,
    string
  >,
  stepsLabel: 'Import steps',
  done: 'done',
  will: { create: 'Will be created', update: 'Will be updated' } satisfies Record<
    Exclude<Verb, 'nothing'>,
    string
  >,
  hint: 'A spreadsheet (Excel, Numbers, Google Sheets or CSV, any columns in any order), or a list pasted from a message. Nothing is created until the last step.',
  howTo:
    'From Numbers or Google Sheets, export as Excel or CSV first. Up to 5 MB and 5,000 rows, read on this device.',
  drop: 'Drop the file here, or click to choose',
  choose: 'Choose a file',
  reading: (file: string) => `Reading “${file}”, on this device`,
  stop: 'Stop',
  stopped: 'Stopped. Nothing was read, and your guest list is as it was.',
  sheetsTitle: 'Which sheet holds the guests?',
  sheetsLine: (file: string, count: number) => `“${file}” has ${figure(count)} sheets.`,
  empty: 'Empty',
  useSheet: 'Use this sheet',
  otherFile: 'Choose another file',
  nothing: 'Nothing was imported, and your guest list is as it was.',
  refusedTitle: {
    type: 'That file isn’t a spreadsheet',
    size: `That file is over ${MOST_MB} MB`,
    rows: `That file has over ${figure(MOST_ROWS)} rows`,
    empty: 'That sheet has no rows',
    unreadable: 'That file couldn’t be read',
    encoding: 'That file’s text couldn’t be read',
  } satisfies Record<Refused, string>,
  refused: {
    type: (file: string) =>
      `“${file}” isn’t a file Import reads. Save it as .xlsx, .xls, .ods, .csv or .tsv and choose it again.`,
    size: (file: string) =>
      `“${file}” is 7.2 MB, and an import takes up to ${MOST_MB} MB. Delete the sheets and columns you don’t need, or save it as CSV, and choose it again.`,
    rows: (file: string) =>
      `“${file}” has 6,480 rows, and an import takes up to ${figure(MOST_ROWS)}. Split it into two files and import each one.`,
    empty: (file: string) =>
      `“${file}” has no rows to import on that sheet. Choose a sheet or a file with a row for each guest.`,
    unreadable: (file: string) =>
      `“${file}” couldn’t be opened. It may be damaged or protected with a password. Open it, save it again, and choose it again.`,
    encoding: (file: string) =>
      `“${file}” uses a text encoding we can’t read. Open it, save it again as CSV UTF-8, and choose it again.`,
  } satisfies Record<Refused, (file: string) => string>,
  columnsTitle: 'Which column means what',
  columnsLine: (file: string, rows: number, columns: number, matched: number) =>
    `“${file}” · ${figure(rows)} rows · ${figure(columns)} columns. We matched ${figure(matched)} by their headings; check them and decide the last one.`,
  heading: 'Heading',
  firsts: 'First three values',
  meaning: 'Means',
  chooseMeaning: 'Choose…',
  meanings: {
    name: 'Full name',
    email: 'Email',
    phone: 'Phone',
    group: 'Group',
    companions: 'Companions',
    dietary: 'Dietary needs',
    note: 'Note',
    skip: 'Don’t import',
  } satisfies Record<Meaning, string>,
  marks: { heading: 'matched by heading', chose: 'you chose', needs: 'needs you' },
  emptyValue: 'empty',
  ignoredNote: 'Columns marked “Don’t import” are ignored; the file is never changed.',
  columnCounts: (matched: number, ignored: number, toDecide: number) =>
    `${figure(matched)} matched · ${figure(ignored)} ignored · ${figure(toDecide)} to decide`,
  missing: (missing: NonNullable<Missing>) =>
    missing.kind === 'noName'
      ? 'Choose the Full name column first'
      : missing.kind === 'twoNames'
        ? 'Only one column can be Full name'
        : missing.count === 1
          ? 'Decide the last column first'
          : `Decide the last ${figure(missing.count)} columns first`,
  nextFix: (count: number) => `Next · fix ${rowsOf(count)}`,
  back: 'Back',
  fixTitle: (open: number, rows: number) => `${figure(open)} of ${figure(rows)} rows need a look`,
  fixAllDecided: (count: number) => `All ${figure(count)} rows decided`,
  fixLine: (fine: number) =>
    `${rowsOf(fine)} ${fine === 1 ? 'is' : 'are'} fine. These need a look: fix them here, or drop them. The file is never changed.`,
  keptLine: (file: string, from: string, until: string) =>
    `Kept from “${file}” on ${from}, on this device until ${until}. The other rows were created.`,
  chooseAnother: 'Choose a different file',
  discardTitle: (count: number, file: string) =>
    `Discard the ${figure(count)} kept ${count === 1 ? 'row' : 'rows'} from “${file}”?`,
  discardLine: (created: number) =>
    created === 1
      ? 'They were never created. The 1 guest created from it stays in Guests.'
      : `They were never created. The ${figure(created)} guests created from it stay in Guests.`,
  discardGo: 'Discard them and choose a file',
  discardKeep: 'Keep them',
  filters: { all: 'All', open: 'Still to decide', decided: 'Decided' } satisfies Record<
    Filter,
    string
  >,
  filtersLabel: 'Show rows',
  nothingHere: 'Nothing here',
  row: (row: number) => `Row ${figure(row)}`,
  noName: 'no name',
  kinds: {
    noName: 'Name',
    longName: 'Name',
    email: 'Email',
    noCode: 'Phone',
    phoneLength: 'Phone',
    phonePlan: 'Phone',
    companions: 'Companions',
    dietary: 'Dietary',
    group: 'Group',
    twice: 'Twice in the file',
    onList: 'Already on the list',
    gone: 'Not accepted',
    refused: 'Not accepted',
  } satisfies Record<Kind, string>,
  demoPayment: 'In the demo only: the payment page would open. Nothing is sent.',
  refusedSentence: (verb: Exclude<Verb, 'nothing'>) =>
    `This was not accepted when the guests were ${verb === 'update' ? 'updated' : 'created'}. Change it here, or drop the row.`,
  goneSentence: (name: string) =>
    `${name} is no longer on the list, so there is nobody to update. Add them as a new guest, or drop the row.`,
  goneMatch: (name: string, match: string) =>
    `${name} is already on the list, with the same ${match}.`,
  reopened: (rows: readonly number[], verb: Exclude<Verb, 'nothing'>) =>
    `${rows.length === 1 ? 'Row' : 'Rows'} ${rows.map((row) => figure(row)).join(', ')} ${rows.length === 1 ? 'was' : 'were'} not accepted, so nothing was ${verb === 'update' ? 'updated' : 'created'}. ${rows.length === 1 ? 'It is' : 'They are'} open in Fix rows.`,
  inFile: 'In the file',
  undo: 'Undo',
  undone: (row: number) => `Row ${figure(row)} is back to decide.`,
  like: (count: number) =>
    count === 1 ? 'Apply to 1 similar row' : `Apply to ${figure(count)} similar rows`,
  undoAll: (count: number) => (count === 1 ? 'Undo the other one' : `Undo all ${figure(count)}`),
  likeName: (words: string, fix: string) => `${words}: ${fix}`,
  liked: (fix: string, count: number, open: number) =>
    `${fix}: applied to ${figure(count)} more ${count === 1 ? 'row' : 'rows'}. ${figure(open)} still to decide.`,
  undoneAll: (count: number, open: number) =>
    `Undone on ${figure(count)} ${count === 1 ? 'row' : 'rows'}. ${figure(open)} still to decide.`,
  nextCreate: 'Next · check and create',
  createTitle: 'Check it before anything is created',
  createLine: 'This is exactly what will happen. Nothing exists yet.',
  change: 'Change',
  summary: {
    created: (count: number) => `${guestsOf(count)} will be created`,
    createdLine: 'Each as “No reply · not yet invited”, with their companions.',
    fixed: (count: number) => `${rowsOf(count)} fixed before creating`,
    fixedLine: (updated: number) =>
      updated === 0
        ? 'As you decided them in Fix rows.'
        : `As you decided them in Fix rows, ${updated === 1 ? 'including 1 guest' : `including ${figure(updated)} guests`} whose details are updated.`,
    skipped: (count: number) => `${figure(count)} already on the list · skipped`,
    skippedLine: 'The guest on the list stays as they are.',
    dropped: (count: number) => `${rowsOf(count)} dropped`,
    droppedLine: 'Not created. The file is never changed.',
    open: (count: number) => `${rowsOf(count)} still to decide`,
    openLine: 'Decide them first, or keep them for later.',
    openLineNone: 'Decide them first.',
    openLineDone: 'Every row is decided.',
  },
  nothingToAdd: 'Nothing in this file will be added.',
  nobodyInvited:
    'Nobody is invited by importing. New guests are “No reply · not yet invited”, and nothing is sent until you send their invitations.',
  createAll: (count: number) => `Create ${guestsOf(count)}`,
  createOpen: (count: number, open: number) =>
    `Create ${guestsOf(count)} · ${rowsOf(open)} still to decide`,
  createKeep: (count: number, open: number) =>
    `Create the ${figure(count)} decided rows now, keep ${figure(open)} for later`,
  updateAll: (count: number) => `Update ${guestsOf(count)}`,
  updateOpen: (count: number, open: number) =>
    `Update ${guestsOf(count)} · ${rowsOf(open)} still to decide`,
  creating: 'Creating…',
  updating: 'Updating…',
  failed:
    'We cannot tell whether the guests were created. Try again without changing anything: nobody will be created twice.',
  failedUpdate: 'Nothing was updated. Try again.',
  createdTitle: (count: number) => `${guestsOf(count)} created`,
  createdLine: (skipped: number, dropped: number) =>
    `They’re in Guests as “No reply · not yet invited”. ${leftOut(skipped, dropped)}`,
  updatedTitle: (count: number) => `${guestsOf(count)} updated`,
  updatedLine: (skipped: number, dropped: number) =>
    `Their details are updated in Guests. ${leftOut(skipped, dropped)}`,
  createdKept: (count: number) =>
    `${rowsOf(count)} ${count === 1 ? 'is' : 'are'} kept on this device for 7 days, and reopen in Fix rows from Import. They are cleared when they are created, after 7 days, or when you sign out.`,
  seeThem: 'See them in Guests',
  inviteThem: 'Invite the new guests',
} as const;

export type CreateOutcome =
  'ok' | 'fails' | 'plan' | 'ceiling' | 'readOnly' | Gone | 'several' | 'value';

export const PEOPLE_ON = 62;
export const CEILING_ON = 9_820;

/** sc-3930's refusal, with this import's own people: each guest it creates and the companions in the file, or in a pasted list. */
export function limitRefusal(outcome: 'plan' | 'ceiling', people: number, pasted = false): Refusal {
  if (pasted) {
    const on = outcome === 'plan' ? PASTE_PEOPLE_ON : PASTE_CEILING_ON;
    const allowed = outcome === 'plan' ? MOST_PEOPLE : CEILING;

    return {
      ...refusalOf(outcome === 'plan' ? 'guestImport' : 'ceilingImport'),
      line: PW.importOver(people, allowed - on),
      figure:
        outcome === 'plan' ? PW.importFigure(on, allowed, PLAN) : PW.ceilingFigure(on, allowed),
      safe: PW.listKept,
    };
  }
  if (outcome === 'plan') {
    return {
      ...refusalOf('guestImport'),
      line: LW.importOver(people, MOST_PEOPLE - PEOPLE_ON),
      figure: LW.importFigure(PEOPLE_ON, MOST_PEOPLE, PLAN),
    };
  }

  const ceiling = refusalOf('ceilingImport');

  return { ...ceiling, line: LW.importOver(people, CEILING - CEILING_ON) };
}

/** A paste is short, so the demo's event for it is nearly full: room for 4 more people. */
export const PASTE_PEOPLE_ON = 96;
export const PASTE_CEILING_ON = 9_996;

export const COMPANIONS_IN_FILE = 58;

export interface ImportStart {
  step: Step;
  file: FileView;
  on: Import;
  decisions: Decisions;
  filter: Filter;
  columns: readonly Column[];
  outcome: CreateOutcome;
  role: Role;
  failed: boolean;
  /** messages.manage while the event invites. */
  invites: boolean;
  kept: number;
  reopened: boolean;
  discarding: boolean;
  /** The status line a screen reader hears (sc-128457). */
  said: string;
  /** sc-147758: the row just decided that stays under Still to decide while it offers a press. */
  held: number | null;
  bulks: Bulks;
  box: PasteBox;
  pasted: Pasted | null;
  org: Org;
  focusRow: number | null;
}

const ALL_DECIDED: Decisions = {
  14: 'useEmail',
  22: 'cut',
  31: 'suggest',
  40: 'code',
  57: 'drop',
  63: 'c2',
  78: 'allergy',
  91: 'closest',
  140: 'one',
  118: 'skip',
};

const SOME_DECIDED: Decisions = {
  14: 'useEmail',
  22: 'cut',
  40: 'code',
  57: 'drop',
  91: 'closest',
  140: 'one',
};

const RE_UPDATES: Decisions = {
  2: 'update',
  3: 'update',
  4: 'update',
  5: 'update',
  6: 'skip',
  7: 'drop',
};

const RE_UPDATES_OPEN: Decisions = { 2: 'update', 3: 'update', 4: 'update', 5: 'update' };

const RE_NOTHING: Decisions = { 2: 'skip', 3: 'skip', 4: 'skip', 5: 'skip', 6: 'skip', 7: 'drop' };

const decidedColumns = () => choose(COLUMNS, 6, 'note');

/** The guests the import created when it kept four rows for later, which Choose a different file says stay. */
export const KEPT_CREATED = summaryOf(sampleImport(), SOME_DECIDED).created;

export const IMPORT_STATES = [
  'file',
  'reading',
  'sheets',
  'refusedType',
  'refusedSize',
  'refusedRows',
  'refusedEmpty',
  'refusedUnreadable',
  'refusedEncoding',
  'columns',
  'columnsDone',
  'columnsClean',
  'fix',
  'fixSome',
  'fixDecided',
  'fixNothing',
  'create',
  'createOpen',
  'createNoneDecided',
  'createUpdates',
  'createUpdatesOpen',
  'createNothing',
  'createFailed',
  'createPlan',
  'createPlanOther',
  'createCeiling',
  'created',
  'createdNoInvite',
  'createdKept',
  'updated',
  'kept',
  'keptDiscard',
  'createGone',
  'createGoneMixed',
  'fixGone',
  'fixGoneAdded',
  'fixGoneDropped',
  'fixGoneOther',
  'fixGoneSeveral',
  'createValue',
  'createValueUpdate',
  'createValueMixed',
  'fixValue',
  'fixValueUpdate',
  'fixValueMixed',
  'fixLike',
  'fixLikeOffer',
  'fixLikeApplied',
  'fixLikeOne',
  'fixLikeOneApplied',
  'fixLikeCased',
  'fixPlan',
  'fixPlanApplied',
  'paste',
  'pasteNothing',
  'pasteTooMany',
  'pasteFix',
  'pasteApplied',
  'pasteTwo',
  'pasteChecks',
  'pastePlan',
  'pastePlanApplied',
  'pastePlanMixed',
  'pasteBack',
  'pasteCreate',
  'pasteCreated',
  'pasteKept',
  'pasteKeptDiscard',
  'pasteOverPeople',
  'pasteOverCeiling',
  'pasteReadOnly',
  'pasteOnList',
  'pasteGoneCreate',
  'pasteGone',
  'pasteGoneAdded',
  'pasteOtherCreate',
  'pasteOther',
  'pasteOtherUpdated',
] as const;

export type ImportState = (typeof IMPORT_STATES)[number];

export function importStateOf(raw: string | null): ImportState {
  return IMPORT_STATES.find((one) => one === raw) ?? 'file';
}

const REFUSED: Partial<Record<ImportState, { why: Refused; file: string }>> = {
  refusedType: { why: 'type', file: 'Seating plan.pdf' },
  refusedSize: { why: 'size', file: FILE },
  refusedRows: { why: 'rows', file: 'All contacts.csv' },
  refusedEmpty: { why: 'empty', file: FILE },
  refusedUnreadable: { why: 'unreadable', file: FILE },
  refusedEncoding: { why: 'encoding', file: 'Guests.csv' },
};

export function importStart(state: ImportState, lang: PlanLang = 'en'): ImportStart {
  const base: ImportStart = {
    step: 'file',
    file: { kind: 'drop' },
    on: sampleImport(),
    decisions: {},
    filter: 'all',
    columns: COLUMNS,
    outcome: 'ok',
    role: 'manage',
    failed: false,
    invites: true,
    kept: 0,
    reopened: false,
    discarding: false,
    said: '',
    held: null,
    bulks: {},
    box: { open: false, text: '', problem: null },
    pasted: null,
    org: NIGERIA,
    focusRow: null,
  };
  const refused = REFUSED[state];
  const paste = pasteStart(state, base) ?? planStart(state, base, lang);
  if (paste != null) return paste;
  if (refused != null) return { ...base, file: { kind: 'refused', ...refused } };

  switch (state) {
    case 'reading':
      return { ...base, file: { kind: 'reading' } };
    case 'sheets':
      return { ...base, file: { kind: 'sheets' } };
    case 'columns':
      return { ...base, step: 'columns' };
    case 'columnsDone':
      return { ...base, step: 'columns', columns: decidedColumns() };
    case 'columnsClean':
      return { ...base, step: 'columns', columns: decidedColumns(), on: cleanImport() };
    case 'fix':
      return { ...base, step: 'fix', columns: decidedColumns() };
    case 'fixSome':
      return { ...base, step: 'fix', columns: decidedColumns(), decisions: SOME_DECIDED };
    case 'fixDecided':
      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        decisions: SOME_DECIDED,
        filter: 'decided',
      };
    case 'fixNothing':
      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        decisions: ALL_DECIDED,
        filter: 'open',
      };
    case 'create':
      return { ...base, step: 'create', columns: decidedColumns(), decisions: ALL_DECIDED };
    case 'createOpen':
      return { ...base, step: 'create', columns: decidedColumns(), decisions: SOME_DECIDED };
    case 'createNoneDecided':
      return { ...base, step: 'create', columns: decidedColumns(), on: allProblemsImport() };
    case 'createUpdates':
    case 'createUpdatesOpen':
    case 'createNothing':
      return {
        ...base,
        step: 'create',
        columns: decidedColumns(),
        on: reImport(),
        decisions:
          state === 'createNothing'
            ? RE_NOTHING
            : state === 'createUpdates'
              ? RE_UPDATES
              : RE_UPDATES_OPEN,
      };
    case 'updated':
      return {
        ...base,
        step: 'created',
        columns: decidedColumns(),
        on: reImport(),
        decisions: RE_UPDATES,
      };
    case 'createFailed':
      return {
        ...base,
        step: 'create',
        columns: decidedColumns(),
        decisions: ALL_DECIDED,
        failed: true,
      };
    case 'createPlan':
    case 'createPlanOther':
    case 'createCeiling':
      return {
        ...base,
        step: 'create',
        columns: decidedColumns(),
        decisions: ALL_DECIDED,
        outcome: state === 'createCeiling' ? 'ceiling' : 'plan',
        role: state === 'createPlanOther' ? 'other' : 'manage',
      };
    case 'created':
    case 'createdNoInvite':
      return {
        ...base,
        step: 'created',
        columns: decidedColumns(),
        decisions: ALL_DECIDED,
        invites: state === 'created',
      };
    case 'createdKept':
      return {
        ...base,
        step: 'created',
        columns: decidedColumns(),
        decisions: SOME_DECIDED,
        kept: 4,
      };
    case 'createGone':
      return {
        ...base,
        step: 'create',
        columns: decidedColumns(),
        on: reImport(),
        decisions: RE_UPDATES,
        outcome: 'nobody',
      };
    case 'createGoneMixed':
      return {
        ...base,
        step: 'create',
        columns: decidedColumns(),
        decisions: { ...ALL_DECIDED, 118: 'update' },
        outcome: 'nobody',
      };
    case 'fixGone':
    case 'fixGoneAdded':
    case 'fixGoneDropped':
    case 'fixGoneOther': {
      const refused = refuseGone(
        reImport(),
        RE_UPDATES,
        state === 'fixGoneOther' ? 'other' : 'nobody',
      );
      if (refused == null) return base;
      const [row = 0] = refused.rows;
      const chosen =
        state === 'fixGoneAdded' ? 'addNew' : state === 'fixGoneDropped' ? 'drop' : null;

      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        on: refused.on,
        decisions: chosen == null ? refused.decisions : decide(refused.decisions, row, chosen),
        filter: chosen == null ? 'open' : 'decided',
        said: IW.reopened(refused.rows, 'update'),
      };
    }
    case 'fixGoneSeveral': {
      const refused = refuseGoneRows(reImport(), RE_UPDATES, { 2: 'nobody', 4: 'other' });

      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        on: refused.on,
        decisions: refused.decisions,
        filter: 'open',
        said: IW.reopened(refused.rows, 'update'),
      };
    }
    case 'createValue':
    case 'createValueUpdate':
    case 'createValueMixed':
      return { ...base, step: 'create', ...valueFile(state), outcome: 'value' };
    case 'fixValue':
    case 'fixValueUpdate':
    case 'fixValueMixed': {
      const file = valueFile(state);
      const verb = state === 'fixValueUpdate' ? 'update' : 'create';
      const refused = refuseValue(file.on, file.decisions, verb);

      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        on: refused.on,
        decisions: refused.decisions,
        filter: 'open',
        said: IW.reopened(refused.rows, verb),
      };
    }
    case 'fixLike':
    case 'fixLikeOffer':
    case 'fixLikeApplied':
    case 'fixLikeOne':
    case 'fixLikeOneApplied':
    case 'fixLikeCased':
      return { ...base, step: 'fix', columns: decidedColumns(), ...likeStart(state) };
    case 'kept':
    case 'keptDiscard':
      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        on: keptImport(),
        reopened: true,
        discarding: state === 'keptDiscard',
      };
    default:
      return base;
  }
}

export function pastedOf(text: string, org: Org, decisions: PasteDecisions = {}): Pasted {
  return { text, rows: pasteRows(text, org), decisions, bulks: {} };
}

function appliedOf(org: Org): Pasted {
  const read = pastedOf(WORKED, org);

  return { ...read, ...workedApplied(read.rows) };
}

const TOO_MANY = 5_214;

/** Both rows already on the list decided as Update their details. */
export const ON_LIST_UPDATES: PasteDecisions = { '1:onList': 'update', '2:onList': 'update' };
/** PASTE_ON_TWO's row 1 decided as Update their details, against Emeka Obi. */
export const ON_TWO_UPDATE: PasteDecisions = { '1:onList': 'update' };
export const PASTE_KEPT_CREATED = 4;

function pasteStart(state: ImportState, base: ImportStart): ImportStart | null {
  const open = { open: true, text: '', problem: null };

  switch (state) {
    case 'paste':
      return { ...base, box: open };
    case 'pasteNothing':
      return { ...base, box: { ...open, problem: { kind: 'nothing' } } };
    case 'pasteTooMany':
      return {
        ...base,
        box: { open: true, text: longList(TOO_MANY), problem: { kind: 'tooMany', rows: TOO_MANY } },
      };
    case 'pasteFix':
      return {
        ...base,
        step: 'fix',
        box: { ...open, text: WORKED },
        pasted: pastedOf(WORKED, NIGERIA),
      };
    case 'pasteApplied':
      return {
        ...base,
        step: 'fix',
        box: { ...open, text: WORKED },
        pasted: appliedOf(NIGERIA),
        focusRow: 6,
      };
    case 'pasteTwo':
      return {
        ...base,
        step: 'fix',
        box: { ...open, text: TWO_NUMBERS },
        pasted: pastedOf(TWO_NUMBERS, NIGERIA),
        focusRow: 8,
      };
    case 'pasteChecks':
      return {
        ...base,
        step: 'fix',
        box: { ...open, text: CHECKS },
        pasted: pastedOf(CHECKS, NIGERIA),
      };
    case 'pasteBack':
      return { ...base, box: { ...open, text: WORKED }, pasted: appliedOf(NIGERIA) };
    case 'pasteOverPeople':
    case 'pasteOverCeiling': {
      const read = appliedOf(NIGERIA);
      return {
        ...base,
        step: 'create',
        outcome: state === 'pasteOverPeople' ? 'plan' : 'ceiling',
        box: { ...open, text: WORKED },
        pasted: { ...read, decisions: decidePart(read.decisions, 1, 'row', 'drop') },
      };
    }
    case 'pasteReadOnly': {
      const read = appliedOf(NIGERIA);
      return {
        ...base,
        step: 'create',
        outcome: 'readOnly',
        box: { ...open, text: WORKED },
        pasted: { ...read, decisions: decidePart(read.decisions, 1, 'row', 'drop') },
      };
    }
    case 'pasteOnList':
      return {
        ...base,
        step: 'fix',
        box: { ...open, text: PASTE_ON_LIST },
        pasted: pastedOf(PASTE_ON_LIST, NIGERIA),
      };
    case 'pasteGoneCreate':
      return {
        ...base,
        step: 'create',
        outcome: 'nobody',
        box: { ...open, text: PASTE_ON_LIST },
        pasted: pastedOf(PASTE_ON_LIST, NIGERIA, ON_LIST_UPDATES),
      };
    case 'pasteOtherCreate':
      return {
        ...base,
        step: 'create',
        outcome: 'nobody',
        box: { ...open, text: PASTE_ON_TWO },
        pasted: pastedOf(PASTE_ON_TWO, NIGERIA, ON_TWO_UPDATE),
      };
    case 'pasteGone':
    case 'pasteGoneAdded':
    case 'pasteOther':
    case 'pasteOtherUpdated': {
      const other = state === 'pasteOther' || state === 'pasteOtherUpdated';
      const text = other ? PASTE_ON_TWO : PASTE_ON_LIST;
      const read = pastedOf(text, NIGERIA, other ? ON_TWO_UPDATE : ON_LIST_UPDATES);
      const refused = refusePasteGone(read.rows, read.decisions);
      if (refused == null) return null;
      const decided = state === 'pasteGoneAdded' || state === 'pasteOtherUpdated';
      return {
        ...base,
        step: 'fix',
        filter: decided ? 'decided' : 'open',
        said: decided ? '' : IW.reopened([refused.row], 'create'),
        box: { ...open, text },
        pasted: {
          ...read,
          rows: refused.rows,
          decisions: decided
            ? decidePart(refused.decisions, refused.row, 'onList', other ? 'update' : 'addNew')
            : refused.decisions,
        },
        focusRow: refused.row,
      };
    }
    case 'pasteCreate': {
      const read = appliedOf(NIGERIA);
      return {
        ...base,
        step: 'create',
        box: { ...open, text: WORKED },
        pasted: { ...read, decisions: decidePart(read.decisions, 1, 'row', 'drop') },
      };
    }
    case 'pasteCreated':
      return {
        ...base,
        step: 'created',
        kept: 1,
        box: { ...open, text: WORKED },
        pasted: appliedOf(NIGERIA),
      };
    case 'pasteKept':
    case 'pasteKeptDiscard': {
      const read = pastedOf(WORKED, NIGERIA);
      return {
        ...base,
        step: 'fix',
        reopened: true,
        discarding: state === 'pasteKeptDiscard',
        pasted: { ...read, rows: read.rows.filter((row) => row.row >= 6) },
      };
    }
    default:
      return null;
  }
}

/** sc-183965's states: the US paste and the Nigerian organisation's spreadsheet, each before and after Add +1 is applied to the similar row. */
function planStart(state: ImportState, base: ImportStart, lang: PlanLang): ImportStart | null {
  const box = { open: true, text: '', problem: null };
  const read = (text: string): Pasted => {
    const pasted = pastedOf(text, US);
    return { ...pasted, rows: planInLang(pasted.rows, lang) };
  };

  switch (state) {
    case 'fixPlan':
      return { ...base, step: 'fix', columns: decidedColumns(), on: planImport(lang) };
    case 'fixPlanApplied': {
      const on = planImport(lang);
      const before = decide({}, 6, 'code');
      const rows = likeRows(on.problems, before, 6);
      const decisions = applyLike(before, rows, 'code');

      return {
        ...base,
        step: 'fix',
        columns: decidedColumns(),
        on,
        decisions,
        held: 6,
        filter: 'open',
        bulks: { 6: { key: 'code', rows } },
        said: IW.liked(
          on.problems.find((one) => one.row === 6)?.fixes[0]?.label ?? '',
          rows.length,
          summaryOf(on, decisions).open,
        ),
      };
    }
    case 'pastePlan':
    case 'pastePlanMixed': {
      const text = state === 'pastePlan' ? PLAN_CHECKS : PLAN_MIXED;
      return { ...base, step: 'fix', org: US, box: { ...box, text }, pasted: read(text) };
    }
    case 'pastePlanApplied': {
      const pasted = read(PLAN_CHECKS);
      const before = decidePart({}, 1, 'phone', 'code');
      const rows = likePaste(pasted.rows, before, 1);
      const decisions = applyPaste(before, rows, 'code');
      const after = pasteImport(pasted.rows, decisions);

      return {
        ...base,
        step: 'fix',
        org: US,
        box: { ...box, text: PLAN_CHECKS },
        pasted: { ...pasted, decisions, bulks: { 1: { key: 'code', rows } } },
        held: 1,
        filter: 'open',
        focusRow: 1,
        said: IW.liked('Add +1', rows.length, summaryOf(after.on, after.decisions).open),
      };
    }
    default:
      return null;
  }
}

function likeStart(state: ImportState): Partial<ImportStart> {
  const cased = state === 'fixLikeCased';
  const on = likeImport(cased);
  if (state === 'fixLike') return { on };
  const one = state === 'fixLikeOne' || state === 'fixLikeOneApplied';
  const held = one ? 65 : cased ? 32 : 3;
  const key = one ? 'preference' : cased ? 'create' : 'code';
  const before: Decisions = one ? { 62: key, 63: key, 64: key, 65: key } : { [held]: key };
  if (state !== 'fixLikeApplied' && state !== 'fixLikeOneApplied') {
    return { on, decisions: before, held, filter: 'open' };
  }
  const rows = likeRows(on.problems, before, held);
  const decisions = applyLike(before, rows, key);
  const fix = on.problems.find((problem) => problem.row === held)?.fixes.find((f) => f.key === key);

  return {
    on,
    decisions,
    held,
    filter: 'open',
    bulks: { [held]: { key, rows } },
    said: IW.liked(fix?.label ?? '', rows.length, summaryOf(on, decisions).open),
  };
}

/** The three files of sc-130913's Tests bullet: create only, update only, and one that creates and updates. */
function valueFile(state: ImportState): { on: Import; decisions: Decisions } {
  if (state === 'createValueUpdate' || state === 'fixValueUpdate') {
    return { on: reImport(), decisions: RE_UPDATES };
  }
  if (state === 'createValueMixed' || state === 'fixValueMixed') {
    return { on: sampleImport(), decisions: { ...ALL_DECIDED, 118: 'update' } };
  }

  return { on: sampleImport(), decisions: ALL_DECIDED };
}

const at = (state: ImportState | RunsState, name: string): DemoLink => ({
  to: `/demo/guests/import?state=${state}`,
  name,
});

export const IMPORT_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Imports so far, above the file picker (sc-3783)',
    states: [
      at(
        'runs',
        'Every run: reversible until the start, past 30 days, nothing left, Reversed, by a former member, with Updated',
      ),
      {
        to: '/demo/guests/import?state=runs&assistant=closed',
        name: 'Every run, with sc-3982’s Assistant button on the top, beside the bell',
      },
      at('runsStarted', 'After the event’s start: no run can be reversed'),
      at('runsReverse', 'Reverse this import: the dialog, focus on Keep'),
      at('runsReverseArrived', 'The dialog with 2 from the run arrived'),
      at('runsReversed', 'Reversed: the result with Undo, 2 kept because they’ve arrived'),
      at('runsUndone', 'After Undo: the run reversible again, same deadline'),
      at('runsNotReversible', '409 import_not_reversible: the event started meanwhile'),
      at('runsAlreadyReversed', '409 import_reversed: someone else reversed it first'),
      at('file', 'No runs yet: no Imports so far, the first step as before'),
    ],
  },
  {
    name: 'Or paste a list, on the File step (sc-171854)',
    states: [
      at('file', 'Import guests, with Or paste a list under the drop area'),
      at('paste', 'The box open: Paste the list, its hint, Read the list, Use a file instead'),
      at('pasteNothing', 'Read the list with nothing to read: the line under the box'),
      at('pasteTooMany', '5,214 rows pasted: refused, the text still in the box'),
      at('pasteBack', 'Back from Fix rows: the box with the text as pasted'),
      at('runsPasted', 'Imports so far with a Pasted list run, newest, with Reverse this import'),
    ],
  },
  {
    name: 'Fix rows from a paste, in a Nigerian organisation (sc-171854)',
    states: [
      at('pasteFix', 'The worked example: 3 of 7 rows need a look, All in line order'),
      at(
        'pasteApplied',
        'Add +234 on row 2, then Apply to 2 similar rows: row 6 still needs its name',
      ),
      at('pasteTwo', 'Aunty Bisi’s line with two numbers: Use each, the code added'),
      at(
        'pasteChecks',
        'An address that isn’t one, a person twice, +44, +1 and +31 numbers too short for the UK, the US and the Netherlands, a joined line’s companions, a nameless line with two numbers',
      ),
      at('pasteCreate', 'Create, with the greeting dropped and row 6 still to decide'),
      at('pasteCreated', 'Created, one row kept for later'),
      at('pasteKept', 'The kept rows reopening: Kept from your pasted list'),
      at('pasteKeptDiscard', 'Start a new import: discard the kept rows, or keep them'),
      at('pasteOverPeople', 'Create refused: over people per event, in a pasted list’s words'),
      at('pasteOverCeiling', 'Create refused: over the 10,000 ceiling, in a pasted list’s words'),
      at(
        'pasteReadOnly',
        'Create refused: the organisation read-only until the payment is made (sc-3937), the pasted list kept',
      ),
    ],
  },
  {
    name: 'A paste meets the guest list: Already on the list, and a guest deleted before Create (sc-171854)',
    states: [
      at(
        'pasteOnList',
        'Emeka Obi by his mobile and Ngozi Eze by her email, already on the list: Skip this row or Update their details',
      ),
      at('pasteGoneCreate', 'Create, both decided as Update, Emeka Obi deleted since (press it)'),
      at('pasteGone', 'Reopened: Not accepted, with Add as a new guest and Drop this row'),
      at('pasteGoneAdded', 'Add as a new guest decided, with Undo'),
      at(
        'pasteOtherCreate',
        'Create, a row with Emeka Obi’s mobile and Ngozi Eze’s email decided as Update against Emeka Obi, deleted since (press it)',
      ),
      at('pasteOther', 'Reopened: Already on the list against Ngozi Eze, by her email, undecided'),
      at('pasteOtherUpdated', 'Update their details decided, against Ngozi Eze, with Undo'),
    ],
  },
  {
    name: 'File: the drop area, reading, the sheet chooser',
    states: [
      at('file', 'The drop area (press it to play: reading, then the sheets)'),
      at('reading', 'Reading, with Stop'),
      at('sheets', 'Which sheet, with an Empty one'),
    ],
  },
  {
    name: 'File: each refusal, the drop area under it',
    states: [
      at('refusedType', 'Not a spreadsheet'),
      at('refusedSize', 'Over 5 MB'),
      at('refusedRows', 'Over 5,000 rows'),
      at('refusedEmpty', 'No rows (the Empty sheet)'),
      at('refusedUnreadable', 'Can’t be read'),
      at('refusedEncoding', 'Text encoding: save as CSV UTF-8'),
    ],
  },
  {
    name: 'Columns',
    states: [
      at('columns', 'One column needs you: Next says what’s missing'),
      at('columnsDone', 'Every column decided: Next · fix 10 rows'),
      at('columnsClean', 'No row needs a look: Next · check and create goes straight to Create'),
    ],
  },
  {
    name: 'Fix rows: each problem in the AC’s table',
    states: [
      at('fix', 'All ten open'),
      at('fixSome', 'Some decided, each with Undo'),
      at('fixDecided', 'The Decided filter'),
      at('fixNothing', 'Still to decide, with nothing left: Nothing here'),
    ],
  },
  {
    name: 'Create',
    states: [
      at('create', 'Every row decided'),
      at('createOpen', 'Rows still open: both buttons'),
      at('createNoneDecided', 'Every row needs a look, none decided: no keep-for-later offer'),
      at('createUpdates', 'The same file again, its rows only updated: Update 4 guests'),
      at(
        'createUpdatesOpen',
        'Only updates, two rows open: Update 4 guests · 2 rows still to decide',
      ),
      at('createNothing', 'Every row skipped or dropped: Nothing in this file will be added'),
      at('createFailed', 'The answer lost: we cannot tell whether the guests were created'),
      at('createPlan', 'Over the plan’s people per event, billing.manage (sc-3930)'),
      at('createPlanOther', 'Over the plan’s people per event, anyone else (sc-3930)'),
      at('createCeiling', 'Over the 10,000 ceiling (sc-3930)'),
    ],
  },
  {
    name: 'Created, and the kept rows',
    states: [
      at('created', 'Created, with Invite the new guests'),
      at('createdNoInvite', 'Created, without messages.manage or while the event doesn’t invite'),
      at('createdKept', 'The decided rows created, four kept for later'),
      at('updated', 'Only updated: 4 guests updated, with no Invite the new guests'),
      at('kept', 'The kept rows reopening from Import, with Choose a different file'),
      at('keptDiscard', 'Choose a different file: discard the kept rows, or keep them'),
    ],
  },
  {
    name: 'A row whose guest was deleted before Update (sc-129650)',
    states: [
      at('createGone', 'Update 4 guests, one guest deleted since the file was read (press it)'),
      at('createGoneMixed', 'Create, with row 118 updating a guest since deleted (press it)'),
      at('fixGone', 'Reopened: Not accepted, with Add as a new guest and Drop this row'),
      at('fixGoneAdded', 'Add as a new guest decided, with Undo: Create 1 guest'),
      at('fixGoneDropped', 'Drop this row decided, with Undo'),
      at('fixGoneOther', 'Another guest now has their email: Already on the list, undecided'),
      at(
        'fixGoneSeveral',
        'Two rows refused: row 2 matches nobody, row 4 now matches another guest',
      ),
    ],
  },
  {
    name: 'A row refused on a value, its sentence in the pressed button’s verb (sc-130913)',
    states: [
      at('createValueUpdate', 'Update 4 guests, the API refuses row 5’s mobile (press it)'),
      at('fixValueUpdate', 'Reopened after Update: “…when the guests were updated.”'),
      at('createValue', 'Create, the API refuses row 47’s mobile (press it)'),
      at('fixValue', 'Reopened after Create: “…when the guests were created.”'),
      at(
        'createValueMixed',
        'Create, with row 118 updating a guest, its mobile refused (press it)',
      ),
      at('fixValueMixed', 'Reopened after Create, row 118 decided as Update: “…created.”'),
    ],
  },
  {
    name: 'Fix rows: one fix on every row like it (sc-147758)',
    states: [
      at('fixLike', 'The AC’s file: 29 phones with no code, 30 groups, 5 “no nuts!!”'),
      at(
        'fixLikeOffer',
        'Add +44 on row 3: it stays in Still to decide with Apply to 28 similar rows',
      ),
      at('fixLikeApplied', 'After the press: Undo all 28, 35 still to decide'),
      at('fixLikeOne', 'One left like it: Apply to 1 similar row'),
      at('fixLikeOneApplied', 'After the press: Undo the other one'),
      at('fixLikeCased', '“family” is not like “Family”, “Family ” is: Apply to 10 similar rows'),
    ],
  },
  {
    name: 'Fix rows: only numbers their plan accepts (sc-183965), add &locale=es, fr or pt',
    states: [
      at(
        'pastePlan',
        'Pasted, US organisation: Add +1, no Add for 123 456 7890, none usable, too short, +44 7700 900123',
      ),
      at(
        'pastePlanApplied',
        'Pasted: Add +1 on row 1, Apply to 1 similar row pressed, row 3 still open',
      ),
      at('pastePlanMixed', 'Pasted lines of several numbers: only the valid ones offered as Use'),
      at(
        'fixPlan',
        'Spreadsheet, Nigerian organisation: Add +1, no Add for 123 456 7890, +44 7700 900123',
      ),
      at(
        'fixPlanApplied',
        'Spreadsheet: Add +1 on row 6, Apply to 1 similar row pressed, row 8 still open',
      ),
    ],
  },
];
