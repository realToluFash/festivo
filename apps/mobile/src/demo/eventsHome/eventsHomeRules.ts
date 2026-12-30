import {
  type EventPhase,
  type EventsFilters,
  type EventsHome,
  type EventsTab,
  EVENTS_TABS,
  type Milestone,
  addDays,
  daysBetween,
  eventPhase,
  eventsHome,
  filtered,
  nextUp,
  searching,
  todayRunOf,
  wallDay,
  whenSpan,
  zonedAt,
} from '@soirely/domain';

import type { DeadlineKind, RunItem } from '../todayHome/todayHomeSample.ts';
import type { ListEvent } from './eventsHomeSample.ts';

export const READER_ZONE = 'Europe/London';
export const PAST_PAGE = 10;

export interface Can {
  create: boolean;
  edit: boolean;
  runs: boolean;
  guests: boolean;
}

export type Tab = EventsTab;
export type Listed = ListEvent & { phase: EventPhase };

export interface Home {
  on: number;
  upcoming: Listed[];
  drafts: Listed[];
  past: Listed[];
}

export function homeOf(events: readonly ListEvent[], now: Date, locale: string): Home {
  const listed = events.map((event) => ({ ...event, phase: eventPhase(event, now) }));
  const home: EventsHome<Listed> = eventsHome(
    { unfinished: listed, past: [], pastTotal: 0, at: now },
    now,
    locale,
  );

  return {
    on: home.happeningNow.length,
    upcoming: [...home.happeningNow, ...home.upcoming],
    drafts: home.drafts,
    past: home.past,
  };
}

const daysTo = (at: string, zone: string, now: Date) =>
  daysBetween(wallDay(now, zone), wallDay(at, zone));

export const daysAway = (event: ListEvent, now: Date) => daysTo(event.startsAt, event.zone, now);

export function dayOf(event: ListEvent, now: Date): { day: number; total: number } | null {
  const first = wallDay(event.startsAt, event.zone);
  const total = daysBetween(first, wallDay(event.endsAt, event.zone)) + 1;

  return total === 1 ? null : { day: daysBetween(first, wallDay(now, event.zone)) + 1, total };
}

export function tileDays(event: ListEvent): string[] {
  const first = wallDay(event.startsAt, event.zone);
  const total = daysBetween(first, wallDay(event.endsAt, event.zone)) + 1;

  return total < 2 || total > 4
    ? []
    : Array.from({ length: total }, (_, index) => addDays(first, index));
}

const YOURS: ReadonlySet<DeadlineKind> = new Set(['shareTables', 'finalNumbers', 'kitchenChanges']);

export const AREA: Partial<Record<DeadlineKind, string>> = {
  shareTables: 'seating',
  finalNumbers: 'menu',
  kitchenChanges: 'menu',
};

export type Next =
  | { of: 'start' }
  | { of: 'end' }
  | { of: 'item'; title: string }
  | { of: 'due'; kind: DeadlineKind; yours: boolean };

export type Step =
  | { kind: 'draft'; ended: boolean; acts: boolean }
  | { kind: 'paused'; acts: boolean }
  | {
      kind: 'next';
      next: Next;
      at: string;
      /** False for a date somebody set with no hour. */
      timed: boolean;
      days: number;
      late: boolean;
    };

type Entry = Milestone & { next: Next; timed: boolean };

function entriesOf(event: ListEvent, can: Can): Entry[] {
  const entry = (
    at: string,
    next: Next,
    timed = true,
    owner: Milestone['owner'] = 'event',
  ): Entry => ({
    at,
    title: '',
    note: null,
    owner,
    area: 'event',
    action: null,
    next,
    timed,
  });
  const days = new Set<string>();
  const items = [...event.run]
    .sort((a, b) => a.planned.localeCompare(b.planned))
    .filter(({ planned, fixedTime }) => {
      const day = wallDay(planned, event.zone);
      const first = !days.has(day);
      days.add(day);

      return first || fixedTime;
    });

  return [
    ...event.due.map(({ kind, at, timed }) =>
      entry(
        at,
        { of: 'due', kind, yours: YOURS.has(kind) },
        timed === true,
        YOURS.has(kind) ? 'you' : 'event',
      ),
    ),
    entry(event.startsAt, { of: 'start' }),
    ...(can.runs ? items.map(({ planned, title }) => entry(planned, { of: 'item', title })) : []),
    ...(dayOf(event, new Date(event.startsAt)) == null ? [] : [entry(event.endsAt, { of: 'end' })]),
  ];
}

export function stepOf(event: Listed, now: Date, can: Can): Step | null {
  if (event.phase === 'finished') return null;
  if (event.phase === 'paused') return { kind: 'paused', acts: can.edit };
  if (event.phase === 'draft')
    return { kind: 'draft', ended: Date.parse(event.endsAt) <= now.getTime(), acts: can.edit };
  const entry = nextUp(entriesOf(event, can), now) as Entry | null;
  if (entry == null) return null;

  return {
    kind: 'next',
    next: entry.next,
    at: entry.at,
    timed: entry.timed,
    days: daysTo(entry.at, event.zone, now),
    late: Date.parse(entry.at) < now.getTime(),
  };
}

/** A row has its event's days already, so it leaves out a step that is only its start or its end. */
export const rowStepOf = (event: Listed, now: Date, can: Can): Step | null => {
  const step = stepOf(event, now, can);

  return step?.kind === 'next' && (step.next.of === 'start' || step.next.of === 'end')
    ? null
    : step;
};

export interface Cue {
  now: { title: string; until: string | null; over: number } | null;
  next: { title: string; at: string; days: number } | null;
}

const by = (at: string | null, known: number) =>
  at != null && Date.parse(at) <= known ? at : null;

const asKnown = (run: readonly RunItem[], known: number): RunItem[] =>
  run.map((item) => ({
    ...item,
    startedAt: by(item.startedAt, known),
    endedAt: by(item.endedAt, known),
  }));

/** What the event's run of show has on, as far as its last read `known` tells and by the clock as it is. Null where it has none for today, or none is left. */
export function cueOf(event: Listed, known: number | null, now: Date, can: Can): Cue | null {
  if (event.phase !== 'happening_now' || known == null || !can.runs) return null;
  const run = todayRunOf(asKnown(event.run, known), zonedAt(now, event.zone), event.zone);
  if (run == null || (run.now == null && run.next == null)) return null;

  return {
    now:
      run.now == null
        ? null
        : { title: run.now.item.title, until: run.now.until, over: run.now.over },
    next:
      run.next == null
        ? null
        : {
            title: run.next.item.title,
            at: run.next.expected,
            days: daysTo(run.next.expected, event.zone, now),
          },
  };
}

export type Figures =
  | { kind: 'arrivedOf'; arrived: number; coming: number }
  | { kind: 'arrived'; arrived: number }
  | { kind: 'replies'; coming: number; waiting: number };

/** The replies alone, which a chosen tile's rows give for an event under way too: the tile counts them. */
export function repliesOf({ people, phase }: Listed, can: Can): Figures | null {
  if (people == null || !can.guests || phase === 'draft' || phase === 'finished') return null;
  const { invited, coming, waiting } = people;

  return invited > 0 ? { kind: 'replies', coming, waiting } : null;
}

export function figuresOf(event: Listed, known: number | null, can: Can): Figures | null {
  const { people, phase } = event;
  if (phase === 'happening_now' && people != null && can.guests) {
    const { coming } = people;
    if (known == null) return null;
    const arrived = event.arrivals.findLast(([at]) => Date.parse(at) <= known)?.[1] ?? 0;
    if (coming > 0) return { kind: 'arrivedOf', arrived, coming };
    if (arrived > 0) return { kind: 'arrived', arrived };
  }

  return repliesOf(event, can);
}

export type Tile = 'invited' | 'replied';

export interface Totals {
  invited: number;
  coming: number;
  replied: number;
  waiting: number;
}

const counted = (event: Listed) => (event.people?.invited ?? 0) > 0;

export function totalsOf({ upcoming }: Home, can: Can): Totals | null {
  const held = upcoming.filter(counted).flatMap(({ people }) => people ?? []);
  if (held.length === 0 || !can.guests) return null;
  const sum = (of: 'invited' | 'coming' | 'waiting') =>
    held.reduce((all, people) => all + people[of], 0);

  return {
    invited: sum('invited'),
    coming: sum('coming'),
    waiting: sum('waiting'),
    replied: sum('invited') - sum('waiting'),
  };
}

export const eventsOfTile = ({ upcoming }: Home, tile: Tile): Listed[] =>
  upcoming.filter(
    (event) => counted(event) && (tile === 'invited' || (event.people?.waiting ?? 0) > 0),
  );

const foldedLetter = (letter: string) =>
  letter === '’' || letter === '‘'
    ? "'"
    : (letter.normalize('NFD')[0]?.toLocaleLowerCase('en')[0] ?? letter);

const folded = (text: string) => [...text].map(foldedLetter);

export interface Piece {
  words: string;
  match: boolean;
}

/** A name in pieces, its matches apart, in its own spelling: lucia finds Lucía. */
export function piecesOf(text: string, query: string): Piece[] {
  const [letters, among, sought] = [[...text], folded(text), folded(query.trim())];
  const pieces: Piece[] = [];
  const add = (from: number, to: number, match: boolean) => {
    if (to > from) pieces.push({ words: letters.slice(from, to).join(''), match });
  };
  let done = 0;
  for (let at = 0; sought.length > 0 && at + sought.length <= among.length;) {
    if (sought.every((letter, index) => among[at + index] === letter)) {
      add(done, at, false);
      add(at, at + sought.length, true);
      at += sought.length;
      done = at;
    } else at += 1;
  }
  add(done, letters.length, false);

  return pieces;
}

const matches = (text: string | null, query: string) =>
  text != null && piecesOf(text, query).some(({ match }) => match);

const FIRST_DAY = 1;

function isIn(event: ListEvent, { types, when, hosts }: EventsFilters, today: string): boolean {
  if (types.length > 0 && !types.includes(event.type)) return false;
  if (hosts.length > 0 && !event.hosts.some((host) => hosts.includes(host))) return false;
  const span = whenSpan(when, today, FIRST_DAY);

  return (
    span == null ||
    (wallDay(event.startsAt, event.zone) <= span.to &&
      wallDay(event.endsAt, event.zone) >= span.from)
  );
}

export interface Results {
  count: number;
  groups: { tab: Tab; events: Listed[] }[];
}

export function resultsOf(
  events: readonly ListEvent[],
  query: string,
  filters: EventsFilters,
  now: Date,
  locale: string,
): Results | null {
  const asked = searching(query);
  if (!asked && !filtered(filters)) return null;
  const today = wallDay(now, READER_ZONE);
  const home = homeOf(
    events.filter(
      (event) =>
        (!asked || matches(event.name, query) || matches(event.venue, query)) &&
        isIn(event, filters, today),
    ),
    now,
    locale,
  );
  const groups = EVENTS_TABS.map((tab) => ({ tab, events: home[tab] })).filter(
    (group) => group.events.length > 0,
  );

  return { count: groups.reduce((all, group) => all + group.events.length, 0), groups };
}

export function hostsOf(events: readonly ListEvent[], locale: string): string[] {
  const { compare } = new Intl.Collator(locale);

  return [...new Set(events.flatMap(({ hosts }) => hosts))].sort(compare);
}

export type RangeFault = 'unfinished' | 'backwards';

export const rangeFault = (from: string, to: string): RangeFault | null =>
  from === '' || to === '' ? 'unfinished' : to < from ? 'backwards' : null;

export function pageOf(total: number, shown: number): { shown: number; more: number } {
  const here = Math.min(total, shown);

  return { shown: here, more: Math.min(PAST_PAGE, total - here) };
}
