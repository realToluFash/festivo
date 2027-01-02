import { formatEventClock, formatEventShortDay, formatEventWeekday } from './datetime.ts';
import type { ServingPlace } from './servingPlaceName.ts';

/** How service went (sc-4029), as the API reads it back: waits in seconds, an item with no name chef's choice. */
export interface HowServiceWentRead {
  startedAt: string;
  endedAt: string;
  /** The fixed retention run cleared who did what (sc-207713): every name is null, and no section has people. */
  staffErased: boolean;
  /** A guest data run erased every guest's details (sc-210687), so `flags` is empty without saying nobody had one. */
  guestsErased: boolean;
  firstDay: string;
  courses: WentCourse[];
  sentBack: WentSentBack[];
  kitchen: { course: WentNamed; items: WentKitchenItem[] }[];
  ranOut: WentRunOut[];
  flags: WentFlag[];
  sections: WentSection[];
  requests: WentRequests[];
  declined: WentDeclined[];
}

export interface ServiceEndedLine {
  at: string;
  fired: number;
  courses: number;
}

interface WentNamed {
  id: string;
  name: string;
}

export interface WentCourse extends WentNamed {
  firedAt: string | null;
  firstServedAt: string | null;
  lastServedAt: string | null;
  served: number;
  due: number;
  medianWait: number | null;
  longestWait: number | null;
  tablesBehind: number;
}

export interface WentSentBack {
  course: WentNamed;
  bringAfter: number;
  toFollow: number;
  wrongDish: number;
  notRight: number;
  dropped: number;
  allergyConcern: number;
}

export interface WentKitchenItem {
  name: string | null;
  station: string;
  times: number;
  longest: number;
  held: number;
}

export interface WentRunOut {
  item: string | null;
  course: string;
  station: string;
  at: string;
  by: string | null;
  availableAt: string | null;
  availableBy: string | null;
  instead: { with: string | null; count: number }[];
  chosen: number;
}

export interface WentFlag {
  kind: 'allergen' | 'diet';
  code: string;
  guests: number;
  served: number;
  ruledOut: number | null;
}

interface WentFigures {
  tables: number;
  served: number;
  trays: number;
  done: number;
  declined: number;
}

export interface WentSection extends WentFigures {
  id: string | null;
  name: string | null;
  medianWait: number | null;
  people: (WentFigures & { name: string })[];
}

export type WentRequestKind = 'table' | 'moment' | 'other' | 'plate';

export interface WentRequests {
  kind: WentRequestKind;
  done: number;
  declined: number;
  open: number;
}

export interface WentDeclined {
  reason: string;
  kind: WentRequestKind;
  table: ServingPlace | null;
  at: string;
  by: string | null;
}

/** What a client says in its own catalogue; `say` reads under `howServiceWent`. */
export interface WentWords {
  say: (key: string, values?: Record<string, string | number>) => string;
  locale: string;
  timeZone: string;
  item: (name: string | null) => string;
  place: (place: ServingPlace) => string;
  flag: (kind: WentFlag['kind'], code: string) => string;
}

export const WENT_COLUMNS = {
  courses: [
    'course',
    'firedAt',
    'firstServed',
    'lastServed',
    'guestsServed',
    'medianWait',
    'longestWait',
    'tablesBehind',
  ],
  sentBack: [
    'course',
    'bringAfter',
    'toFollow',
    'wrongDish',
    'notRight',
    'dropped',
    'allergyConcern',
  ],
  kitchen: ['item', 'station', 'timesPreparing', 'longestPreparing', 'guestsHeld'],
  ranOut: ['item', 'course', 'station', 'runOutAt', 'availableAt', 'gotInstead', 'chosen'],
  flags: ['flag', 'guests', 'served', 'ruledOut'],
  sections: [
    'section',
    'tables',
    'guestsServed',
    'medianWait',
    'trays',
    'requestsDone',
    'requestsDeclined',
  ],
  requests: ['kind', 'done', 'declined', 'stillOpen', 'all'],
  declined: ['reason', 'kind', 'table', 'declinedAt', 'declinedBy'],
} as const;

export type WentCard = keyof typeof WENT_COLUMNS;

/** A row: its first cell names it, and a cell of several lines keeps them apart. */
export type WentCells = readonly (string | readonly string[])[];

export interface WentSectionRows {
  id: string;
  row: WentCells;
  people: WentCells[];
}

/** Half a minute rounds up. */
export function waitMinutes(seconds: number): number {
  return Math.floor(seconds / 60 + 0.5);
}

export function wentColumns(card: WentCard, words: WentWords): string[] {
  return WENT_COLUMNS[card].map((column) => words.say(`column.${column}`));
}

const clock = (at: string, words: WentWords): string =>
  formatEventClock(at, words.timeZone, words.locale);

const clockOrNone = (at: string | null, words: WentWords): string =>
  at == null ? words.say('none') : clock(at, words);

const wait = (seconds: number | null, words: WentWords): string =>
  seconds == null ? words.say('none') : words.say('minutes', { minutes: waitMinutes(seconds) });

function mark(at: string, by: string | null, words: WentWords): string {
  const time = clock(at, words);

  return by == null ? time : words.say('mark', { time, name: by });
}

export function courseCells(course: WentCourse, words: WentWords): WentCells {
  const none = words.say('none');
  if (course.firedAt == null)
    return [course.name, words.say('notFired'), none, none, none, none, none, none];

  return [
    course.name,
    clock(course.firedAt, words),
    clockOrNone(course.firstServedAt, words),
    clockOrNone(course.lastServedAt, words),
    words.say('servedOf', { served: course.served, due: course.due }),
    wait(course.medianWait, words),
    wait(course.longestWait, words),
    String(course.tablesBehind),
  ];
}

export function sentBackCells(row: WentSentBack): WentCells {
  return [
    row.course.name,
    String(row.bringAfter),
    String(row.toFollow),
    String(row.wrongDish),
    String(row.notRight),
    String(row.dropped),
    String(row.allergyConcern),
  ];
}

export function kitchenCells(item: WentKitchenItem, words: WentWords): WentCells {
  return [
    words.item(item.name),
    item.station,
    String(item.times),
    wait(item.longest, words),
    String(item.held),
  ];
}

export function ranOutCells(row: WentRunOut, words: WentWords): WentCells {
  const item = words.item(row.item);

  return [
    item,
    row.course,
    row.station,
    mark(row.at, row.by, words),
    row.availableAt == null ? words.say('notAgain') : mark(row.availableAt, row.availableBy, words),
    row.instead.map((group) =>
      group.with == null
        ? words.say('withoutItem', { item, guests: group.count })
        : words.say('insteadItem', { item: words.item(group.with), guests: group.count }),
    ),
    String(row.chosen),
  ];
}

export function flagCells(flag: WentFlag, words: WentWords): WentCells {
  return [
    words.flag(flag.kind, flag.code),
    String(flag.guests),
    String(flag.served),
    flag.ruledOut == null ? words.say('none') : String(flag.ruledOut),
  ];
}

export function noFlagsLine(
  read: Pick<HowServiceWentRead, 'guestsErased'>,
  words: WentWords,
): string {
  return words.say(read.guestsErased ? 'guestsErased' : 'empty.flags');
}

/** A person has no median wait: the wait is their section's. */
export function sectionRows(section: WentSection, words: WentWords): WentSectionRows {
  const figures = (one: WentFigures, name: string, median: string): WentCells => [
    name,
    String(one.tables),
    String(one.served),
    median,
    String(one.trays),
    String(one.done),
    String(one.declined),
  ];

  return {
    id: section.id ?? 'none',
    row: figures(section, section.name ?? words.say('noSection'), wait(section.medianWait, words)),
    people: section.people.map((person) => figures(person, person.name, '')),
  };
}

export function requestCells(row: WentRequests, words: WentWords): WentCells {
  return countCells(words.say(`kind.${row.kind}`), [row]);
}

export function requestTotal(rows: readonly WentRequests[], words: WentWords): WentCells {
  return countCells(words.say('allRequests'), rows);
}

function countCells(name: string, rows: readonly WentRequests[]): WentCells {
  const sum = (pick: (row: WentRequests) => number) => rows.reduce((n, row) => n + pick(row), 0);
  const [done, declined, open] = [
    sum((row) => row.done),
    sum((row) => row.declined),
    sum((row) => row.open),
  ];

  return [name, String(done), String(declined), String(open), String(done + declined + open)];
}

export function declinedCells(row: WentDeclined, words: WentWords): WentCells {
  return [
    words.say('quoted', { reason: row.reason }),
    words.say(`kind.${row.kind}`),
    row.table == null ? words.say('none') : words.place(row.table),
    clock(row.at, words),
    row.by ?? words.say('none'),
  ];
}

/** Once staff names are erased nobody can be named under Declined by, so its column goes. */
export function declinedTable(
  read: Pick<HowServiceWentRead, 'staffErased' | 'declined'>,
  words: WentWords,
): { columns: string[]; rows: WentCells[] } {
  const end = read.staffErased ? WENT_COLUMNS.declined.indexOf('declinedBy') : undefined;

  return {
    columns: wentColumns('declined', words).slice(0, end),
    rows: read.declined.map((row) => declinedCells(row, words).slice(0, end)),
  };
}

/** Whether to say nobody worked a section: never where it has figures, since whoever made them is erased. */
export function nobodyWorked(
  read: Pick<HowServiceWentRead, 'staffErased'>,
  section: WentSection,
): boolean {
  const did = [section.served, section.trays, section.done, section.declined];

  return !read.staffErased && section.people.length === 0 && did.every((figure) => figure === 0);
}

/** "Started 19:32 · ended 22:05 · 3 of 4 courses fired". */
export function wentHeader(read: HowServiceWentRead, words: WentWords): string {
  return words.say('header', {
    start: clock(read.startedAt, words),
    end: clock(read.endedAt, words),
    fired: read.courses.filter((course) => course.firedAt != null).length,
    count: read.courses.length,
  });
}

/** The Overview row's line: the time on the day service ended, the day from the next one on, both the event's. */
export function serviceEndedLine(
  ended: ServiceEndedLine,
  now: Date,
  words: Pick<WentWords, 'say' | 'locale' | 'timeZone'>,
): string {
  const { locale, timeZone } = words;
  const dayOf = (at: string) => formatEventShortDay(at, timeZone, locale, true);
  const values = { fired: ended.fired, count: ended.courses };

  return dayOf(ended.at) === dayOf(now.toISOString())
    ? words.say('endedAt', { ...values, time: formatEventClock(ended.at, timeZone, locale) })
    : words.say('endedOn', { ...values, day: formatEventWeekday(ended.at, timeZone, locale) });
}
