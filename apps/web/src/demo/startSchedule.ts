import {
  type Item,
  type Reader,
  type Table,
  EARLIEST,
  EVENT_ZONE,
  LASTS_MAX,
  LATEST,
  ROLE_MAX,
  SCHEDULE_EVENT,
  TITLE_MAX,
  dayOf,
  minutesAt,
  placeOf,
  tablesOn,
  wallAt,
} from './schedule.ts';
import type { DemoLink } from './settings.ts';
import { sourceDay } from './templates.ts';
import type { StartWords } from './startScheduleWords.ts';

/** sc-206154: Start from an earlier schedule. A source's times are walls in its own zone, `YYYY-MM-DDTHH:mm`. */
const DESTINATION_STARTS = '2026-11-05T18:00';
const LONGEST_MS = LASTS_MAX * 60_000;

export interface Pressed {
  from: string;
  to: string | null;
}

export interface SourceItem {
  id: string;
  title: string;
  starts: string;
  lasts: number | null;
  place: string | null;
  role: string | null;
  fixed: boolean;
  status: 'done' | 'skipped' | 'open';
  pressed: Pressed | null;
}

export type SourceId = 'rafael' | 'ada' | 'chidi' | 'summer' | 'week';

export interface Source {
  id: SourceId;
  name: string;
  wedding: boolean;
  finished: boolean;
  city: string;
  starts: string;
  items: readonly SourceItem[];
}

const utc = (wall: string): number => Date.parse(`${wall}Z`);

function item(
  id: string,
  title: string,
  starts: string,
  lasts: number | null,
  place: string | null,
  role: string | null,
  extra: Partial<SourceItem> = {},
): SourceItem {
  return {
    id,
    title,
    starts,
    lasts,
    place,
    role,
    fixed: false,
    status: 'open',
    pressed: null,
    ...extra,
  };
}

const done = (from: string, to: string): Partial<SourceItem> => ({
  status: 'done',
  pressed: { from, to },
});

const RAFAEL: Source = {
  id: 'rafael',
  name: 'Rafael & Inês’s wedding',
  wedding: true,
  finished: true,
  city: 'Lisbon',
  starts: '2026-10-17T17:00',
  items: [
    item(
      'terrace',
      'Set up the terrace',
      '2026-10-17T14:00',
      60,
      'Terrace',
      'Venue',
      done('2026-10-17T17:00', '2026-10-17T17:20'),
    ),
    item(
      'welcome',
      'Welcome drinks',
      '2026-10-17T17:00',
      120,
      'Terrace',
      'Venue',
      done('2026-10-17T17:00', '2026-10-17T19:10'),
    ),
    item(
      'fado',
      'Fado singers',
      '2026-10-17T19:15',
      null,
      'Terrace',
      'Band',
      done('2026-10-17T19:20', '2026-10-17T19:44:30'),
    ),
    item(
      'seated',
      'Guests seated',
      '2026-10-18T12:30',
      30,
      null,
      'Usher',
      done('2026-10-18T12:31', '2026-10-18T12:59'),
    ),
    item('ceremony', 'Ceremony', '2026-10-18T13:00', 45, null, 'Officiant', {
      ...done('2026-10-18T13:04', '2026-10-18T13:49'),
      fixed: true,
    }),
    item('entrance', 'Rafael and Inês’s entrance', '2026-10-18T16:00', 15, 'Ballroom', 'MC', {
      ...done('2026-10-18T16:06', '2026-10-18T16:17'),
      fixed: true,
    }),
    item(
      'dinner',
      'Dinner',
      '2026-10-18T16:30',
      90,
      'Ballroom',
      'Kitchen',
      done('2026-10-18T16:35', '2026-10-18T18:19'),
    ),
    item(
      'speeches',
      'Speeches',
      '2026-10-18T18:15',
      30,
      'Ballroom',
      'MC',
      done('2026-10-18T18:22', '2026-10-18T19:08:10'),
    ),
    item('dance', 'First dance', '2026-10-18T18:45', 10, 'Ballroom', null, {
      ...done('2026-10-18T19:12', '2026-10-18T19:18'),
      fixed: true,
    }),
    item('cake', 'Cake', '2026-10-18T19:00', 15, 'Ballroom', 'Venue', { status: 'skipped' }),
    item(
      'dancing',
      'Dancing',
      '2026-10-18T19:15',
      240,
      'Ballroom',
      'DJ',
      done('2026-10-18T19:20', '2026-10-18T23:25'),
    ),
    item('late', 'Late food', '2026-10-18T23:30', 30, 'Ballroom', 'Kitchen', {
      pressed: { from: '2026-10-18T23:40', to: null },
    }),
    item(
      'farewell',
      'Farewell lunch',
      '2026-10-19T12:00',
      90,
      'Terrace',
      'Venue',
      done('2026-10-19T12:05', '2026-10-20T01:05'),
    ),
    item('sendoff', 'Send-off', '2026-10-19T14:30', 15, 'Terrace', 'Venue'),
  ],
};

const SOURCES: readonly Source[] = [
  RAFAEL,
  {
    id: 'ada',
    name: 'Ada & Femi’s wedding',
    wedding: true,
    finished: true,
    city: 'London',
    starts: '2026-06-20T14:00',
    items: [
      item('ada-1', 'Ceremony', '2026-06-20T14:00', 40, null, 'Officiant', { fixed: true }),
      item('ada-2', 'Drinks on the lawn', '2026-06-20T15:00', 90, null, 'Venue'),
      item('ada-3', 'Dinner', '2026-06-20T17:00', 100, null, 'Kitchen'),
      item('ada-4', 'Speeches', '2026-06-20T18:45', 45, null, 'MC'),
      item('ada-5', 'Dancing', '2026-06-20T20:00', 180, null, 'DJ'),
    ],
  },
  {
    id: 'chidi',
    name: 'Chidi’s 30th',
    wedding: false,
    finished: true,
    city: 'London',
    starts: '2026-09-26T19:00',
    items: [
      item(
        'chidi-1',
        'Surprise!',
        '2026-09-26T19:30',
        5,
        null,
        'Host',
        done('2026-09-26T19:41', '2026-09-26T19:44'),
      ),
      item(
        'chidi-2',
        'Toast',
        '2026-09-26T20:00',
        10,
        null,
        'MC',
        done('2026-09-26T20:06', '2026-09-26T20:28'),
      ),
      item('chidi-3', 'Cake', '2026-09-26T21:00', 15, null, 'Venue'),
    ],
  },
  {
    id: 'summer',
    name: 'Ire Events summer party',
    wedding: false,
    finished: false,
    city: 'London',
    starts: '2026-08-22T15:00',
    items: [
      item(
        'summer-1',
        'Lawn games',
        '2026-08-22T15:30',
        60,
        'Garden',
        'Host',
        done('2026-08-22T15:35', '2026-08-22T16:55'),
      ),
      item('summer-2', 'Barbecue', '2026-08-22T17:00', 120, 'Garden', 'Kitchen'),
      item('summer-3', 'Awards', '2026-08-22T19:30', 30, 'Marquee', 'MC'),
    ],
  },
  {
    id: 'week',
    name: 'Obi family week',
    wedding: false,
    finished: true,
    city: 'Porto',
    starts: '2026-05-02T10:00',
    items: [
      item('week-1', 'Boat trip', '2026-05-05T10:00', 180, null, 'Guide'),
      item('week-2', 'Last supper', '2026-05-08T19:00', 120, null, 'Kitchen'),
    ],
  },
];

export const sourceOf = (id: SourceId): Source => SOURCES.find((one) => one.id === id) as Source;

const offsetAt = (instant: number, zone: string): number => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const of = (type: string) => parts.find((one) => one.type === type)?.value ?? '';

  return utc(`${of('year')}-${of('month')}-${of('day')}T${of('hour')}:${of('minute')}`) - instant;
};

/** A wall time a zone skips moves on by the gap, read at the offset before it (RFC 5545 §3.3.5); any other stands. */
export function settledWall(wall: string, zone: string): string {
  const dayBefore = offsetAt(utc(wall) - 86_400_000, zone);
  const instant = utc(wall) - dayBefore;
  const after = offsetAt(instant, zone);
  const stands = offsetAt(utc(wall) - after, zone) === after;

  return stands ? wall : wallAt((instant + after) / 60_000);
}

export function rebased(
  starts: string,
  source: string,
  destination = DESTINATION_STARTS,
  zone = EVENT_ZONE,
): string {
  return settledWall(wallAt(minutesAt(destination) + minutesAt(starts) - minutesAt(source)), zone);
}

/** How long a Done item really ran, in whole minutes, only where the presses can be trusted (AC 7). */
export function ranMinutes(one: SourceItem, source: Source): number | null {
  if (!source.finished || one.status !== 'done' || one.pressed?.to == null) return null;
  if (utc(one.pressed.from) <= utc(source.starts)) return null;
  const ms = utc(one.pressed.to) - utc(one.pressed.from);

  return ms < 60_000 || ms > LONGEST_MS ? null : Math.ceil(ms / 60_000);
}

export type LeftReason = keyof StartWords['reason'];

export interface Line {
  id: string;
  title: string;
  starts: string;
  lasts: number | null;
  place: string | null;
  role: string | null;
  fixed: boolean;
  ran: number | null;
  left: LeftReason | null;
}

function leftBy(one: SourceItem, starts: string): LeftReason | null {
  if (starts < EARLIEST || starts > LATEST) return 'outside';
  const broken =
    one.title.trim() === '' ||
    one.title.length > TITLE_MAX ||
    (one.role?.length ?? 0) > ROLE_MAX ||
    (one.lasts != null && (one.lasts < 0 || one.lasts > LASTS_MAX));

  return broken ? 'limits' : null;
}

export function linesOf(source: Source): Line[] {
  return source.items
    .map((one) => {
      const starts = rebased(one.starts, source.starts);

      return {
        id: one.id,
        title: one.title,
        starts,
        lasts: one.lasts,
        place: one.place,
        role: one.role,
        fixed: one.fixed,
        ran: ranMinutes(one, source),
        left: leftBy(one, starts),
      };
    })
    .sort((a, b) => a.starts.localeCompare(b.starts));
}

export function changedSource(source: Source): Source {
  return {
    ...source,
    items: [
      ...source.items.map((one) =>
        one.id === 'dance' ? { ...one, starts: '2026-10-18T19:00' } : one,
      ),
      item('photo', 'Group photo', '2026-10-18T14:00', 20, null, 'Photographer'),
    ],
  };
}

export interface Choice {
  unticked: ReadonlySet<string>;
  used: ReadonlySet<string>;
}

export const isTicked = (line: Line, choice: Choice): boolean =>
  line.left == null && !choice.unticked.has(line.id);

export const tickedOf = (lines: readonly Line[], choice: Choice): Line[] =>
  lines.filter((line) => isTicked(line, choice));

export const isUsed = (line: Line, choice: Choice): boolean =>
  line.ran != null && choice.used.has(line.id);

const lastsOf = (line: Line, choice: Choice): number | null =>
  isUsed(line, choice) ? line.ran : line.lasts;

export interface Overrun {
  by: number;
  next: string;
}

/** Only an adopted length warns, and only against the next ticked item in its place (AC 8). */
export function overrunOf(line: Line, lines: readonly Line[], choice: Choice): Overrun | null {
  if (!isUsed(line, choice) || !isTicked(line, choice) || line.ran == null) return null;
  const track = tickedOf(lines, choice).filter((one) => placeOfLine(one) === placeOfLine(line));
  const next = track[track.findIndex((one) => one.id === line.id) + 1];
  if (next == null) return null;
  const by = minutesAt(line.starts) + line.ran - minutesAt(next.starts);

  return by > 0 ? { by, next: next.title } : null;
}

/** What the copy saves: never an owner, a note, a course, or Show to guests (AC 9). */
export function itemOfLine(line: Line, choice: Choice): Item {
  return {
    id: `copied-${line.id}`,
    title: line.title,
    starts: line.starts,
    lasts: lastsOf(line, choice),
    place: line.place,
    owner: null,
    role: line.role,
    note: null,
    fixed: line.fixed,
    guests: false,
    course: null,
  };
}

const ALL: Choice = { unticked: new Set(), used: new Set() };
const placeOfLine = (line: Line): string => placeOf(itemOfLine(line, ALL));

export const copiedItems = (lines: readonly Line[], choice: Choice): Item[] =>
  tickedOf(lines, choice).map((line) => itemOfLine(line, choice));

export const sampleCopy = (): Item[] => copiedItems(linesOf(RAFAEL), ALL);

export interface PreviewTable {
  place: string;
  lines: Line[];
}

/** The lines that can come across, by event day (05:00 to 05:00) and place, as Schedule lays them out. */
export function previewDays(lines: readonly Line[]): { day: string; tables: PreviewTable[] }[] {
  const open = lines.filter((line) => line.left == null);
  const items = open.map((line) => itemOfLine(line, ALL));
  const byId = new Map(open.map((line) => [`copied-${line.id}`, line]));
  const days = [...new Set(open.map((line) => dayOf(line.starts)))].sort();

  return days.map((day) => ({
    day,
    tables: tablesOn(items, day).map((table: Table) => ({
      place: table.place,
      lines: table.items.map((one) => byId.get(one.id) as Line),
    })),
  }));
}

export interface SourceGroup {
  name: string | null;
  sources: Source[];
}

const newestFirst = (a: Source, b: Source): number => b.starts.localeCompare(a.starts);

export function sourceGroups(
  words: StartWords,
  typeless: boolean,
  without: SourceId | null = null,
): SourceGroup[] {
  const listed = SOURCES.filter((one) => one.id !== without).sort(newestFirst);
  if (typeless) return [{ name: null, sources: listed }];

  return [
    { name: words.weddings, sources: listed.filter((one) => one.wedding) },
    { name: words.otherEvents, sources: listed.filter((one) => !one.wedding) },
  ];
}

export function sourceLine(source: Source, words: StartWords, reader: Reader): string {
  return [
    sourceDay(source.starts.slice(0, 10), reader.locale),
    source.city,
    words.items(source.items.length),
  ].join(' · ');
}

export type Answer = 'adds' | 'fails' | 'changes' | 'filled' | 'gone';
export type Notice = 'notAdded' | 'changed' | 'gone';

export interface StartAt {
  name: string;
  list: 'ready' | 'loading' | 'failed' | 'none';
  typeless: boolean;
  picked: SourceId | null;
  preview: 'ready' | 'loading' | 'failed';
  unticked: readonly string[];
  used: readonly string[];
  notice: Notice | null;
  /** What the next press of Add gets back. */
  next: Answer;
}

const at = (name: string, over: Partial<StartAt> = {}): StartAt => ({
  name,
  list: 'ready',
  typeless: false,
  picked: null,
  preview: 'ready',
  unticked: [],
  used: [],
  notice: null,
  next: 'adds',
  ...over,
});

const chosen = (name: string, over: Partial<StartAt> = {}): StartAt =>
  at(name, { picked: 'rafael', ...over });

const RAFAEL_OPEN = linesOf(RAFAEL)
  .filter((line) => line.left == null)
  .map((line) => line.id);

const STATES = {
  list: at('The earlier events, weddings first, none chosen'),
  typeOther: at('This event’s type is Other: one list, newest first', { typeless: true }),
  listLoading: at('The list loading', { list: 'loading' }),
  listFailed: at('The list did not load, Try again', { list: 'failed' }),
  noneLeft: at('No earlier schedule left to list', { list: 'none' }),
  previewLoading: chosen('A preview loading', { preview: 'loading' }),
  previewFailed: chosen('A preview that did not load, Try again', { preview: 'failed' }),
  chosen: chosen('An event chosen: days, places, how long each ran, one left out'),
  ranLonger: chosen('Use 47 min pressed: it now runs past First dance', { used: ['speeches'] }),
  ranNoOverlap: chosen('First dance and Cake unticked: the warning is gone', {
    used: ['speeches'],
    unticked: ['dance', 'cake'],
  }),
  oneTicked: chosen('One item ticked: Add 1 item', { unticked: RAFAEL_OPEN.slice(1) }),
  noneTicked: chosen('Nothing ticked: Add is unavailable and says why', { unticked: RAFAEL_OPEN }),
  notFinished: at('An event that is not finished: planned lengths only', { picked: 'summer' }),
  allLeftOut: at('Every item left out', { picked: 'week' }),
  addFails: chosen('Press Add: not added, then Try again adds', { next: 'fails' }),
  notAdded: chosen('Not added, the choices kept', { notice: 'notAdded', unticked: ['cake'] }),
  changesNext: chosen('Press Add: the earlier schedule changed, a new preview', {
    next: 'changes',
  }),
  changed: chosen('The new preview after a change, the choices kept', {
    notice: 'changed',
    unticked: ['cake'],
    used: ['speeches'],
  }),
  filledNext: chosen('Press Add: someone else added to this schedule first', { next: 'filled' }),
  goneNext: chosen('Press Add: the earlier schedule can no longer be opened', { next: 'gone' }),
  gone: at('The earlier schedule can no longer be opened', { notice: 'gone' }),
} as const satisfies Record<string, StartAt>;

export type StartStateName = keyof typeof STATES;

export const START_STATES = Object.keys(STATES) as StartStateName[];

export const startAt = (raw: string | null): StartAt =>
  raw != null && Object.hasOwn(STATES, raw) ? STATES[raw as StartStateName] : STATES.list;

export function startScheduleAt(state?: StartStateName, extra = ''): string {
  const query = [state == null ? null : `state=${state}`, extra === '' ? null : extra]
    .filter(Boolean)
    .join('&');

  return `/demo/events/${SCHEDULE_EVENT}/schedule/start-from${query === '' ? '' : `?${query}`}`;
}

const link = (state: StartStateName): DemoLink => ({
  to: startScheduleAt(state),
  name: STATES[state].name,
});

export const START_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The list of earlier events',
    states: (['list', 'typeOther', 'listLoading', 'listFailed', 'noneLeft'] as const).map(link),
  },
  {
    name: 'The preview',
    states: [
      ...(
        [
          'chosen',
          'ranLonger',
          'ranNoOverlap',
          'oneTicked',
          'noneTicked',
          'notFinished',
          'allLeftOut',
          'previewLoading',
          'previewFailed',
        ] as const
      ).map(link),
      {
        to: startScheduleAt('ranLonger', 'locale=fr-FR'),
        name: 'In French, for 320 CSS px (narrow the window)',
      },
    ],
  },
  {
    name: 'Add, and what can come back',
    states: (
      ['addFails', 'notAdded', 'changesNext', 'changed', 'filledNext', 'goneNext', 'gone'] as const
    ).map(link),
  },
];
