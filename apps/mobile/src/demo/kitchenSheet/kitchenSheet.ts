import type { Milestone } from '@soirely/domain';

import { writtenTime } from '../clock.ts';
import { instantOf } from '../events/EventsModel.ts';
import { FINAL_WORDS } from '../events/FinalNumbers.ts';
import { type KitchenLang, kitchenWords } from './kitchenWords.ts';

export interface Copy {
  id: string;
  recordedAt: string;
  by: string;
}

/** What comes back after a press: `lost` never says whether a copy was saved. */
export type Answer = 'saved' | 'failed' | 'lost';

/** What the check of a lost press finds. `nothing` and `other` are final: the check closes the press's key, so it can no longer save a copy. */
export type Found = 'ours' | 'nothing' | 'other';

/** The last press. `checking` and `unknown` outlive the question: the page carries them on, and nothing is given until a check says which. */
export type Attempt = 'none' | 'making' | 'failed' | 'checking' | 'unknown' | 'nothing' | 'given';

export type WayIn = 'overview' | 'menu';

export interface Kitchen {
  open: WayIn | null;
  load: 'ready' | 'loading' | 'failed';
  due: string | null;
  owed: 'numbers' | 'changes' | null;
  copies: readonly Copy[];
  manages: boolean;
  hasMenu: boolean;
  reader: string;
  offline: boolean;
  download: 'idle' | 'busy' | 'failed';
  copyDownload: { id: string; stage: 'busy' | 'failed' } | null;
  asking: boolean;
  attempt: Attempt;
  other: Copy | null;
  sharing: boolean;
  answers: readonly Answer[];
  finds: Found;
  checksLost: number;
  held: boolean;
}

export type KitchenAction =
  | { type: 'enter'; from: WayIn }
  | { type: 'leave' }
  | { type: 'reload' }
  | { type: 'loaded' }
  | { type: 'reconnect' }
  | { type: 'download' }
  | { type: 'downloaded' }
  | { type: 'downloadCopy'; id: string }
  | { type: 'copyDownloaded' }
  | { type: 'ask' }
  | { type: 'keep' }
  | { type: 'press' }
  | { type: 'answered'; at: string }
  | { type: 'check' }
  | { type: 'checked'; at: string }
  | { type: 'closeSharing' };

const FOLAKE: Copy = { id: 'folake', recordedAt: '2026-10-30T12:15:00Z', by: 'Folake Adeyemi' };
const ANA: Copy = { id: 'ana', recordedAt: '2026-11-02T17:00:00Z', by: 'Ana Souza' };
const JUST_NOW: Copy = { id: 'just-now', recordedAt: '2026-11-03T09:41:00Z', by: 'Folake Adeyemi' };
const ELSEWHERE: Copy = { id: 'elsewhere', recordedAt: '2026-11-03T09:39:00Z', by: 'Ana Souza' };

export const KITCHEN_DUE = '2026-11-04';
export const KITCHEN_OVERDUE = '2026-11-02';

const START: Kitchen = {
  open: null,
  load: 'ready',
  due: KITCHEN_DUE,
  owed: 'numbers',
  copies: [],
  manages: true,
  hasMenu: true,
  reader: 'Folake Adeyemi',
  offline: false,
  download: 'idle',
  copyDownload: null,
  asking: false,
  attempt: 'none',
  other: null,
  sharing: false,
  answers: [],
  finds: 'ours',
  checksLost: 0,
  held: false,
};

export function isUnresolved(s: Pick<Kitchen, 'attempt'>): boolean {
  return s.attempt === 'checking' || s.attempt === 'unknown';
}

function recorded(s: Kitchen, at: string, sharing: boolean): Kitchen {
  const mine: Copy = { id: `mine-${s.copies.length}`, recordedAt: at, by: s.reader };

  return {
    ...s,
    asking: false,
    attempt: 'given',
    other: null,
    copies: [mine, ...s.copies],
    owed: null,
    sharing,
  };
}

function answered(s: Kitchen, at: string): Kitchen {
  if (s.offline) return { ...s, attempt: 'checking', finds: 'nothing' };
  const [answer = 'saved', ...answers] = s.answers;
  const next = { ...s, answers };

  if (answer === 'saved') return recorded(next, at, true);

  return { ...next, attempt: answer === 'failed' ? 'failed' : 'checking' };
}

function checked(s: Kitchen, at: string): Kitchen {
  if (s.offline) return { ...s, attempt: 'unknown' };
  if (s.checksLost > 0) return { ...s, attempt: 'unknown', checksLost: s.checksLost - 1 };

  switch (s.finds) {
    case 'ours':
      return recorded(s, at, false);
    case 'nothing':
      return { ...s, attempt: 'nothing' };
    case 'other':
      return {
        ...s,
        attempt: 'nothing',
        other: ELSEWHERE,
        copies: [ELSEWHERE, ...s.copies],
        owed: null,
      };
  }
}

export function reduceKitchen(s: Kitchen, action: KitchenAction): Kitchen {
  switch (action.type) {
    case 'enter':
      return {
        ...s,
        open: action.from,
        held: false,
        attempt: isUnresolved(s) ? s.attempt : 'none',
        other: null,
      };
    case 'leave':
      return { ...s, open: null, download: 'idle', copyDownload: null, sharing: false };
    case 'reload':
      return { ...s, load: 'loading', held: false };
    case 'loaded':
      return s.load === 'loading' ? { ...s, load: s.offline ? 'failed' : 'ready' } : s;
    case 'reconnect':
      return { ...s, offline: false };
    case 'download':
      return s.download === 'busy' ? s : { ...s, download: 'busy', held: false };
    case 'downloaded':
      return s.download === 'busy'
        ? { ...s, download: s.offline ? 'failed' : 'idle', sharing: !s.offline }
        : s;
    case 'downloadCopy':
      return { ...s, copyDownload: { id: action.id, stage: 'busy' }, held: false };
    case 'copyDownloaded':
      if (s.copyDownload?.stage !== 'busy') return s;
      return s.offline
        ? { ...s, copyDownload: { ...s.copyDownload, stage: 'failed' } }
        : { ...s, copyDownload: null, sharing: true };
    case 'ask':
      return canGive(s) ? { ...s, asking: true, attempt: 'none', other: null } : s;
    case 'keep':
      if (s.attempt === 'making') return s;
      return {
        ...s,
        asking: false,
        held: false,
        attempt: isUnresolved(s) ? s.attempt : 'none',
        other: null,
      };
    case 'press':
      return !s.asking || s.attempt === 'making' || isUnresolved(s)
        ? s
        : { ...s, attempt: 'making', other: null, held: false };
    case 'answered':
      return s.attempt === 'making' ? answered(s, action.at) : s;
    case 'check':
      return s.attempt === 'unknown' ? { ...s, attempt: 'checking', held: false } : s;
    case 'checked':
      return s.attempt === 'checking' ? checked(s, action.at) : s;
    case 'closeSharing':
      return { ...s, sharing: false };
  }
}

/** Give final numbers… is there for a member who manages the menu, and off while a press is unresolved. */
export function canGive(s: Kitchen): boolean {
  return s.manages && s.load === 'ready' && s.attempt !== 'making' && !isUnresolved(s);
}

/** The question's verb: a retry after a confirmed failure, a check after a failed one, and none while the app checks. */
export function verbOf(s: Pick<Kitchen, 'attempt'>): 'download' | 'tryAgain' | 'checkAgain' | null {
  switch (s.attempt) {
    case 'checking':
      return null;
    case 'unknown':
      return 'checkAgain';
    case 'failed':
    case 'nothing':
      return 'tryAgain';
    default:
      return 'download';
  }
}

/** The kitchen's You milestone as the server returns it: at the date's end, or for changes with no date at the event's start (sc-30692). */
export function kitchenMilestones(
  s: Pick<Kitchen, 'owed' | 'due'>,
  event: { startsAt: string; timeZone: string },
): Milestone[] {
  if (s.owed == null) return [];

  return [
    {
      at: s.due == null ? event.startsAt : instantOf(s.due, '23:59', event.timeZone),
      title: s.owed === 'changes' ? FINAL_WORDS.changes : FINAL_WORDS.milestone,
      note: null,
      owner: 'you',
      area: 'menu',
      action: null,
    },
  ];
}

export const isKitchenRow = (need: { key: string }) => need.key.startsWith('menu|');

const dayIn = (at: string, locale: string, timeZone: string, weekday: 'long' | 'short') =>
  new Intl.DateTimeFormat(locale, { weekday, month: 'short', day: 'numeric', timeZone }).format(
    new Date(at),
  );

export function dueDay(due: string, locale: string): string {
  return dayIn(`${due}T12:00:00Z`, locale, 'UTC', 'short');
}

export function copyLine(copy: Copy, lang: KitchenLang, locale: string, timeZone: string): string {
  return kitchenWords(lang).copy(
    dayIn(copy.recordedAt, locale, timeZone, 'long'),
    writtenTime(copy.recordedAt, locale, timeZone),
    copy.by,
  );
}

export function nothingLine(
  s: Pick<Kitchen, 'other'>,
  lang: KitchenLang,
  locale: string,
  timeZone: string,
): string {
  const w = kitchenWords(lang);
  if (s.other == null) return w.nothing;

  return w.nothingOther(
    dayIn(s.other.recordedAt, locale, timeZone, 'long'),
    writtenTime(s.other.recordedAt, locale, timeZone),
    s.other.by,
  );
}

interface KitchenStart {
  title: string;
  what: string;
  on: 'overview' | 'menu' | 'sheet';
  start?: Partial<Kitchen>;
  event?: string;
  eventName?: string;
  lang?: KitchenLang;
}

const LONG_BY = 'Oluwaseun Adeyemi-Bankole';
const TWO = { open: 'menu', copies: [ANA, FOLAKE], owed: null } satisfies Partial<Kitchen>;
const FROM_ROW = { open: 'overview' } satisfies Partial<Kitchen>;
const ASKING = { ...FROM_ROW, asking: true } satisfies Partial<Kitchen>;
const READS = { manages: false, reader: 'Tomi Bello' } satisfies Partial<Kitchen>;

export const KITCHEN_STATES = {
  kitchenOverviewDue: {
    title: 'Overview, final numbers due',
    what: 'The row is a button to the same event’s Kitchen sheet; Back returns here',
    on: 'overview',
  },
  kitchenOverviewOverdue: {
    title: 'Overview, final numbers overdue',
    what: 'Late with the clock and the words',
    on: 'overview',
    start: { due: KITCHEN_OVERDUE },
  },
  kitchenOverviewChanges: {
    title: 'Overview, the sheet changed since a copy',
    what: 'Give the changes to the kitchen, due on the same day, opens the same page',
    on: 'overview',
    start: { owed: 'changes', copies: [FOLAKE] },
  },
  kitchenOverviewChangesNoDate: {
    title: 'Overview, changes with no final-numbers date',
    what: 'Due at the event’s start',
    on: 'overview',
    start: { owed: 'changes', due: null, copies: [FOLAKE] },
  },
  kitchenOverviewNoMilestone: {
    title: 'Overview, nothing due to the kitchen',
    what: 'No kitchen row; Kitchen sheet still opens from Menu',
    on: 'overview',
    start: { owed: null, due: null },
  },
  kitchenOverviewReadOnly: {
    title: 'Overview, Can view the menu',
    what: 'A date is set, and there is no kitchen row',
    on: 'overview',
    start: READS,
  },
  kitchenSecondEvent: {
    title: 'Overview, a second event with its own date',
    what: 'Ireti at 40: its row opens its own Kitchen sheet',
    on: 'overview',
    event: 'evt-ireti-2',
    start: { due: '2026-11-06' },
  },
  kitchenMenu: {
    title: 'Menu, with the way in',
    what: 'Kitchen sheet opens the page and ends in a chevron; Back returns to Menu',
    on: 'menu',
  },
  kitchenMenuNoMenu: {
    title: 'Menu, no menu yet',
    what: 'sc-3914’s empty state and no Kitchen sheet',
    on: 'menu',
    start: { hasMenu: false, owed: null, due: null },
  },
  kitchenMenuReadOnly: {
    title: 'Menu, Can view the menu',
    what: 'Kitchen sheet is there, and opens with no Give final numbers…',
    on: 'menu',
    start: { ...READS, copies: [ANA, FOLAKE] },
  },
  kitchenLoading: {
    title: 'Kitchen sheet, loading',
    what: 'The title at once, and no action until the page knows what it holds',
    on: 'sheet',
    start: { ...FROM_ROW, load: 'loading', held: true },
  },
  kitchenLoadFailed: {
    title: 'Kitchen sheet did not load',
    what: 'Try again reads once more and works',
    on: 'sheet',
    start: { ...FROM_ROW, load: 'failed' },
  },
  kitchenNoDate: {
    title: 'Kitchen sheet, no date',
    what: 'No due row, and Give final numbers… all the same',
    on: 'sheet',
    start: { open: 'menu', due: null, owed: null },
  },
  kitchenNoCopies: {
    title: 'Kitchen sheet, a date and no copies',
    what: 'No list and no line about one',
    on: 'sheet',
    start: FROM_ROW,
  },
  kitchenCopies: {
    title: 'Kitchen sheet, two copies',
    what: 'Newest first, each with its own saved PDF',
    on: 'sheet',
    start: TWO,
  },
  kitchenReadOnly: {
    title: 'Kitchen sheet, Can view the menu',
    what: 'Both downloads and no Give final numbers…',
    on: 'sheet',
    start: { ...TWO, ...READS },
  },
  kitchenOffline: {
    title: 'Kitchen sheet, offline',
    what: 'Downloads fail; a press goes unanswered. Try again in the band reconnects and sends nothing',
    on: 'sheet',
    start: { ...TWO, offline: true },
  },
  kitchenDownloading: {
    title: 'Downloading the PDF',
    what: 'Records nothing; Give final numbers… stays available',
    on: 'sheet',
    start: { open: 'menu', download: 'busy', held: true },
  },
  kitchenDownloadFailed: {
    title: 'The download failed',
    what: 'Try again works and opens sharing',
    on: 'sheet',
    start: { open: 'menu', download: 'failed' },
  },
  kitchenCopyDownloading: {
    title: 'Downloading one copy',
    what: 'Only that copy waits',
    on: 'sheet',
    start: { ...TWO, copyDownload: { id: ANA.id, stage: 'busy' }, held: true },
  },
  kitchenCopyFailed: {
    title: 'A copy did not download',
    what: 'The line sits under its copy; Download this copy is the retry',
    on: 'sheet',
    start: { ...TWO, copyDownload: { id: ANA.id, stage: 'failed' } },
  },
  kitchenConfirm: {
    title: 'Give the kitchen final numbers',
    what: 'Cancel changes nothing; Download PDF records one copy and opens sharing',
    on: 'sheet',
    start: ASKING,
  },
  kitchenMaking: {
    title: 'Making the PDF',
    what: 'The one locked state: Cancel is off and nothing closes it',
    on: 'sheet',
    start: { ...ASKING, attempt: 'making', held: true },
  },
  kitchenMakeFailed: {
    title: 'The PDF could not be made',
    what: 'Nothing is recorded; Try again works',
    on: 'sheet',
    start: { ...ASKING, attempt: 'failed' },
  },
  kitchenRecorded: {
    title: 'Recorded, with sharing open',
    what: 'The copy leads the list; system sharing is a placeholder',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'given', copies: [JUST_NOW], owed: null, sharing: true },
  },
  kitchenSharingClosed: {
    title: 'Recorded, sharing closed',
    what: 'The copy stays, with Download this copy; Back has no kitchen row',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'given', copies: [JUST_NOW], owed: null },
  },
  kitchenChecking: {
    title: 'No answer, checking',
    what: 'Close leaves the page checking, and it finds the copy',
    on: 'sheet',
    start: { ...ASKING, attempt: 'checking', held: true },
  },
  kitchenSavedNothing: {
    title: 'The check found nothing saved',
    what: 'Try again records exactly one copy',
    on: 'sheet',
    start: { ...ASKING, attempt: 'nothing' },
  },
  kitchenSavedNothingOther: {
    title: 'Nothing saved, and another session’s copy',
    what: 'The other copy is named and is in the list behind',
    on: 'sheet',
    start: { ...ASKING, attempt: 'nothing', other: ELSEWHERE, copies: [ELSEWHERE], owed: null },
  },
  kitchenCheckFailed: {
    title: 'The check failed',
    what: 'Check again only asks; Close carries the state to the page',
    on: 'sheet',
    start: { ...ASKING, attempt: 'unknown' },
  },
  kitchenLeftChecking: {
    title: 'Closed while checking',
    what: 'The page says so, and Give final numbers… is off',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'checking', held: true },
  },
  kitchenReopened: {
    title: 'The app reopened with the result unknown',
    what: 'The page checks by itself and finds the copy; sharing does not open',
    on: 'sheet',
    start: { open: 'menu', attempt: 'checking' },
  },
  kitchenLeftUnknown: {
    title: 'Closed after the check failed',
    what: 'Check again on the page; Give final numbers… is off, with its reason',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'unknown' },
  },
  kitchenLeftSavedNothing: {
    title: 'Closed, and nothing was saved',
    what: 'Give final numbers… is on again and is the retry',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'nothing' },
  },
  kitchenLeftSavedNothingOther: {
    title: 'Closed, nothing saved, and another session’s copy',
    what: 'The other copy is named and leads the list',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'nothing', other: ELSEWHERE, copies: [ELSEWHERE], owed: null },
  },
  kitchenLeftFoundOurs: {
    title: 'Closed, and the copy was found',
    what: 'Its PDF is under Download this copy',
    on: 'sheet',
    start: { ...FROM_ROW, attempt: 'given', copies: [JUST_NOW], owed: null },
  },
  kitchenPressFails: {
    title: 'Walk: the PDF cannot be made',
    what: 'Press Download PDF, then Try again',
    on: 'sheet',
    start: { ...ASKING, answers: ['failed'] },
  },
  kitchenPressFound: {
    title: 'Walk: the answer is lost, the copy was saved',
    what: 'Press Download PDF; the check finds this copy and sharing does not open',
    on: 'sheet',
    start: { ...ASKING, answers: ['lost'] },
  },
  kitchenPressNothing: {
    title: 'Walk: the answer is lost, nothing was saved',
    what: 'Press Download PDF, then Try again',
    on: 'sheet',
    start: { ...ASKING, answers: ['lost'], finds: 'nothing' },
  },
  kitchenPressOther: {
    title: 'Walk: the answer is lost, another session gave a copy',
    what: 'Press Download PDF; the other copy is not called this one',
    on: 'sheet',
    start: { ...ASKING, answers: ['lost'], finds: 'other' },
  },
  kitchenPressUnknown: {
    title: 'Walk: the answer is lost, and the first check fails',
    what: 'Press Download PDF, Close, then Check again on the page',
    on: 'sheet',
    start: { ...ASKING, answers: ['lost'], checksLost: 1 },
  },
  kitchenLongName: {
    title: 'A long event name and recorder',
    what: 'Set the device to its largest text: actions wrap and the page scrolls',
    on: 'sheet',
    eventName: 'Oluwaseun & Christopher’s wedding weekend at The Ashcombe Rooms',
    start: { ...TWO, reader: LONG_BY, copies: [{ ...ANA, by: LONG_BY }] },
  },
  kitchenFrench: {
    title: 'Kitchen sheet in French',
    what: 'The recovery lines are English until sc-209123',
    on: 'sheet',
    start: TWO,
    lang: 'fr',
  },
  kitchenSpanish: {
    title: 'Kitchen sheet in Spanish',
    what: 'The recovery lines are English until sc-209123',
    on: 'sheet',
    start: TWO,
    lang: 'es',
  },
  kitchenPortuguese: {
    title: 'Kitchen sheet in Portuguese',
    what: 'The recovery lines are English until sc-209123',
    on: 'sheet',
    start: TWO,
    lang: 'pt',
  },
} satisfies Record<string, KitchenStart>;

export type KitchenState = keyof typeof KITCHEN_STATES;

export function kitchenStateOf(value: string | undefined): KitchenState | null {
  return value != null && Object.hasOwn(KITCHEN_STATES, value) ? (value as KitchenState) : null;
}

export function kitchenStart(state: KitchenState): KitchenStart {
  return KITCHEN_STATES[state];
}

/** Without a state link the event has no kitchen date and no copies, and its Menu is as it was. */
export function kitchenOf(state: KitchenState | null): Kitchen {
  return state == null
    ? { ...START, owed: null, due: null }
    : { ...START, ...kitchenStart(state).start };
}

/** The area a state link opens by itself, so a link without ?area= still lands on its page. */
export function kitchenAreaOf(state: KitchenState | null): 'menu' | null {
  return state == null || kitchenStart(state).on === 'overview' ? null : 'menu';
}

export const KITCHEN_SHEET_BOARDS = (Object.keys(KITCHEN_STATES) as KitchenState[]).map((state) => {
  const { title, what, event = 'evt-wed-4', lang } = kitchenStart(state);
  const area = kitchenAreaOf(state) == null ? '' : 'area=menu&';

  return {
    state,
    title,
    what,
    href: `/demo/events/${event}?${area}state=${state}${lang == null ? '' : `&lang=${lang}`}`,
  };
});
