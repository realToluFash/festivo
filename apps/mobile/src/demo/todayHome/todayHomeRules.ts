import {
  type Greeting,
  type RunFigure,
  type TodayRun,
  addDays,
  daysBetween,
  greetingIn,
  needOrder,
  todayRunOf,
  wallDay,
  zonedAt,
} from '@soirely/domain';

import type { Deadline, DeadlineKind, HomeEvent, RunItem } from './todayHomeSample.ts';

export const READER_ZONE = 'Europe/London';
const WINDOW = 7;

export const TASKS: ReadonlySet<DeadlineKind> = new Set([
  'shareTables',
  'finalNumbers',
  'kitchenChanges',
]);
const AUTOMATIC: ReadonlySet<DeadlineKind> = new Set(['repliesClose', 'picksClose']);

const started = (event: HomeEvent, now: Date) => Date.parse(event.startsAt) <= now.getTime();
const over = (event: HomeEvent, now: Date) => Date.parse(event.endsAt) <= now.getTime();

export const isLive = (event: HomeEvent, now: Date) =>
  event.draft !== true && started(event, now) && !over(event, now);

export const todayAt = (now: Date) => wallDay(now, READER_ZONE);
export const greetingNow = (now: Date): Greeting => greetingIn(now, READER_ZONE);

type Dated = Pick<HomeEvent, 'startsAt' | 'endsAt' | 'zone'>;

const firstDay = (event: Dated) => wallDay(event.startsAt, event.zone);
const lastDay = (event: Dated) => wallDay(event.endsAt, event.zone);

export interface DayOf {
  day: number;
  total: number;
}

function dayOf(event: Dated, day: string): DayOf | null {
  const total = daysBetween(firstDay(event), lastDay(event)) + 1;

  return total === 1 ? null : { day: daysBetween(firstDay(event), day) + 1, total };
}

export const dayNow = (event: Dated, now: Date) => dayOf(event, wallDay(now, event.zone));

const byStart = (a: HomeEvent, b: HomeEvent) =>
  Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.name.localeCompare(b.name);

const liveOf = (events: readonly HomeEvent[], now: Date) =>
  events.filter((event) => isLive(event, now)).sort(byStart);

export const leadOf = (events: readonly HomeEvent[], now: Date): HomeEvent | null =>
  liveOf(events, now)[0] ?? null;

export const alsoLiveOf = (events: readonly HomeEvent[], now: Date): HomeEvent[] =>
  liveOf(events, now).slice(1);

/** What leaves Your events between two hours. */
export const endingBy = (events: readonly HomeEvent[], now: Date, to: Date): HomeEvent[] =>
  events.filter((event) => !over(event, now) && over(event, to));

/** Whose end takes Also live away between two hours: another live event's, or the lead's where the one other then leads. */
export function endsAlsoLive(events: readonly HomeEvent[], now: Date, to: Date): HomeEvent | null {
  const others = alsoLiveOf(events, now);
  if (others.length === 0 || alsoLiveOf(events, to).length > 0) return null;
  const ending = endingBy(events, now, to);

  return others.filter((event) => ending.includes(event)).at(-1) ?? ending[0] ?? null;
}

export type Group = 'overdue' | 'soon' | 'later';

export interface Need {
  key: string;
  event: HomeEvent;
  kind: DeadlineKind;
  day: string;
  days: number;
}

const groupOf = ({ days }: Need): Group =>
  days < 0 ? 'overdue' : days < WINDOW ? 'soon' : 'later';

export function needsOf(events: readonly HomeEvent[], now: Date): Need[] {
  return events
    .filter((event) => !started(event, now))
    .flatMap((event) =>
      event.deadlines
        .filter(({ kind }) => TASKS.has(kind))
        .map(({ kind, at }) => {
          const day = wallDay(at, event.zone);
          const days = daysBetween(wallDay(now, event.zone), day);

          return { key: `${event.id}.${kind}`, event, kind, day, days, at };
        }),
    )
    .sort((a, b) =>
      needOrder(
        { at: a.at, title: a.kind, startsAt: a.event.startsAt, name: a.event.name },
        { at: b.at, title: b.kind, startsAt: b.event.startsAt, name: b.event.name },
      ),
    );
}

export function groupsOf(needs: readonly Need[]): { group: Group; needs: Need[] }[] {
  return (['overdue', 'soon', 'later'] as const)
    .map((group) => ({ group, needs: needs.filter((need) => groupOf(need) === group) }))
    .filter((held) => held.needs.length > 0);
}

export type RowKind = 'starts' | 'continues' | 'ends' | DeadlineKind;

export interface AgendaRow {
  key: string;
  event: HomeEvent;
  kind: RowKind;
  day: string;
  at: string | null;
  automatic: boolean;
  passed: boolean;
  dayOf: DayOf | null;
}

export interface AgendaDay {
  day: string;
  days: number;
  rows: AgendaRow[];
}

function eventRows(event: HomeEvent, now: Date): AgendaRow[] {
  const [first, last] = [firstDay(event), lastDay(event)];

  return Array.from({ length: daysBetween(first, last) + 1 }, (_, index) => {
    const day = addDays(first, index);
    const kind = day === first ? 'starts' : day === last ? 'ends' : 'continues';
    const at = kind === 'starts' ? event.startsAt : kind === 'ends' ? event.endsAt : null;

    return {
      key: `${event.id}.${kind}.${day}`,
      event,
      kind,
      day,
      at,
      automatic: false,
      passed: at != null && Date.parse(at) <= now.getTime(),
      dayOf: dayOf(event, day),
    };
  });
}

function deadlineStays(event: HomeEvent, { kind }: Deadline, now: Date): boolean {
  if (over(event, now)) return kind === 'tablesShared';

  return !TASKS.has(kind) || !started(event, now);
}

function deadlineRows(event: HomeEvent, now: Date): AgendaRow[] {
  return event.deadlines
    .filter((deadline) => deadlineStays(event, deadline, now))
    .map(({ kind, at, timed = kind === 'tablesShared' }) => ({
      key: `${event.id}.${kind}`,
      event,
      kind,
      day: wallDay(at, event.zone),
      at: timed ? at : null,
      automatic: AUTOMATIC.has(kind),
      passed: timed && kind !== 'tablesShared' && Date.parse(at) <= now.getTime(),
      dayOf: null,
    }));
}

const LAST = Number.MAX_SAFE_INTEGER;
const hourOf = ({ kind, at }: AgendaRow) =>
  kind === 'continues' ? 0 : at == null ? LAST : Date.parse(at);

const rowOrder = (a: AgendaRow, b: AgendaRow) =>
  a.day.localeCompare(b.day) ||
  hourOf(a) - hourOf(b) ||
  Number(b.automatic) - Number(a.automatic) ||
  byStart(a.event, b.event);

/** A row stands until midnight where its event is. */
export function agendaOf(events: readonly HomeEvent[], now: Date): AgendaDay[] {
  const today = todayAt(now);
  const rows = events
    .filter((event) => event.draft !== true)
    .flatMap((event) =>
      [...eventRows(event, now), ...deadlineRows(event, now)].filter(
        ({ day }) => day >= wallDay(now, event.zone),
      ),
    )
    .sort(rowOrder);

  return Array.from({ length: WINDOW }, (_, days) => ({ day: addDays(today, days), days }))
    .map(({ day, days }) => ({ day, days, rows: rows.filter((row) => row.day === day) }))
    .filter(({ days, rows: held }) => days === 0 || held.length > 0);
}

/** Whether today is over on the agenda: something on it has passed, nothing on it is left, and nothing is live. */
export function agendaDone(events: readonly HomeEvent[], [today]: AgendaDay[], now: Date): boolean {
  const scheduled = today?.rows.filter(({ kind }) => kind !== 'tablesShared') ?? [];

  return (
    scheduled.length > 0 &&
    scheduled.every(({ passed }) => passed) &&
    !events.some((event) => isLive(event, now))
  );
}

export interface StripDay {
  day: string;
  dots: HomeEvent[];
}

export interface Bar {
  event: HomeEvent;
  start: number;
  span: number;
  /** Null for an event whose first day is still to come. */
  dayOf: DayOf | null;
  total: number;
}

const several = (event: HomeEvent) => firstDay(event) !== lastDay(event);

export function stripOf(
  agenda: readonly AgendaDay[],
  now: Date,
): { days: StripDay[]; bars: Bar[] } {
  const today = todayAt(now);
  const held = [...new Set(agenda.flatMap(({ rows }) => rows.map(({ event }) => event)))];
  const within = (event: HomeEvent, day: string) =>
    several(event) && day >= firstDay(event) && day <= lastDay(event);

  return {
    days: Array.from({ length: WINDOW }, (_, index) => {
      const day = addDays(today, index);
      const rows = agenda.find((one) => one.day === day)?.rows ?? [];

      return {
        day,
        dots: [...new Set(rows.map(({ event }) => event))].filter((event) => !within(event, day)),
      };
    }),
    bars: held
      .filter(several)
      .map((event) => {
        const first = daysBetween(today, firstDay(event));
        const start = Math.max(0, first);
        const end = Math.min(WINDOW - 1, daysBetween(today, lastDay(event)));

        return {
          event,
          start,
          span: end - start + 1,
          dayOf: first > 0 ? null : dayOf(event, today),
          total: daysBetween(firstDay(event), lastDay(event)) + 1,
        };
      })
      .filter(({ span }) => span > 0)
      .sort((a, b) => byStart(a.event, b.event)),
  };
}

export function nextToStart(
  events: readonly HomeEvent[],
  now: Date,
): { event: HomeEvent; day: string; days: number } | null {
  const event = events.filter((one) => one.draft !== true && !started(one, now)).sort(byStart)[0];
  if (event == null) return null;
  const day = firstDay(event);

  return { event, day, days: daysBetween(todayAt(now), day) };
}

export const inSevenDays = (days: number) => days < WINDOW;

export type Count =
  { kind: 'draft' } | { kind: 'live'; dayOf: DayOf | null } | { kind: 'inDays'; days: number };

export type GuestLine =
  | { kind: 'arrivedOf'; arrived: number; coming: number }
  | { kind: 'arrived'; arrived: number }
  | { kind: 'replies'; coming: number; replied: number }
  | { kind: 'notSent' };

export interface Card {
  event: HomeEvent;
  count: Count;
  finalWeek: boolean;
  line: GuestLine | null;
}

type Arrivals = Extract<GuestLine, { kind: 'arrivedOf' | 'arrived' }>;

/** Who has arrived, of how many are coming. With nobody down as coming there is only the count, once there is one. */
export function arrivalsOf(event: HomeEvent, now: Date): Arrivals | null {
  if (event.guests == null || !isLive(event, now)) return null;
  const { coming, arrived = 0 } = event.guests;
  if (coming > 0) return { kind: 'arrivedOf', arrived, coming };

  return arrived > 0 ? { kind: 'arrived', arrived } : null;
}

function guestLine(event: HomeEvent, now: Date): GuestLine | null {
  if (event.draft === true) return null;
  if (event.guests == null) return { kind: 'notSent' };
  const { coming, replied } = event.guests;

  return arrivalsOf(event, now) ?? { kind: 'replies', coming, replied };
}

export const shareOf = (line: GuestLine | null): number | null => {
  if (line?.kind === 'arrivedOf') return line.arrived / line.coming;

  return line?.kind === 'replies' ? line.replied : null;
};

export function cardsOf(events: readonly HomeEvent[], now: Date): Card[] {
  return events
    .filter((event) => !over(event, now))
    .sort(byStart)
    .map((event) => {
      const live = isLive(event, now);
      const days = daysBetween(todayAt(now), firstDay(event));

      return {
        event,
        count: event.draft
          ? { kind: 'draft' }
          : live
            ? { kind: 'live', dayOf: dayNow(event, now) }
            : { kind: 'inDays', days },
        finalWeek: event.draft !== true && !live && days > 0 && inSevenDays(days),
        line: guestLine(event, now),
      };
    });
}

export interface Cue {
  title: string;
  planned: string;
  expected: string;
}

export interface Stop {
  key: string;
  title: string;
  at: string;
  state: 'done' | 'now' | 'next' | 'later';
}

export interface Panel {
  event: HomeEvent;
  dayOf: DayOf | null;
  leads:
    | { kind: 'now'; title: string; until: string | null; over: number }
    | { kind: 'next'; cue: Cue }
    | { kind: 'done' }
    | { kind: 'event' };
  next: Cue | null;
  figure: RunFigure | null;
  stops: Stop[];
  arrivals: Arrivals | null;
}

function leadsOf({ now, next }: TodayRun<RunItem>): Panel['leads'] {
  if (now != null) return { kind: 'now', title: now.item.title, until: now.until, over: now.over };

  return next == null ? { kind: 'done' } : { kind: 'next', cue: cueOf(next) };
}

const cueOf = ({ item, expected }: { item: RunItem; expected: string }): Cue => ({
  title: item.title,
  planned: item.planned,
  expected,
});

const sameMinute = (a: string, b: string) => Date.parse(a) === Date.parse(b);

export const isMoved = ({ planned, expected }: Cue) => !sameMinute(planned, expected);

export function panelOf(events: readonly HomeEvent[], now: Date): Panel | null {
  const event = leadOf(events, now);
  if (event == null) return null;
  const run = todayRunOf(event.run ?? [], zonedAt(now, event.zone), event.zone);
  const held = { event, dayOf: dayNow(event, now), arrivals: arrivalsOf(event, now) };
  if (run == null)
    return { ...held, leads: { kind: 'event' }, next: null, figure: null, stops: [] };

  return {
    ...held,
    leads: leadsOf(run),
    next: run.now != null && run.next != null ? cueOf(run.next) : null,
    figure: run.figure,
    stops: run.rail.map(({ item, state }) => ({
      key: item.id,
      title: item.title,
      at: item.planned,
      state,
    })),
  };
}

/** How far off the day of a time is where the event is: an hour is only said with its day when that is not today. */
export const daysOff = (at: string, event: HomeEvent, now: Date) =>
  daysBetween(wallDay(now, event.zone), wallDay(at, event.zone));
