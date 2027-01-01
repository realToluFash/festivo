import type { GuestDetails } from '@soirely/api-client';
import { useSyncExternalStore } from 'react';

import type { Rest } from '../addingGuests/addingGuestsRest.ts';
import type { Unsure } from '../addingGuests/addingGuestsUnsure.ts';
import type { Pair } from '../events/GuestAnswersModel.ts';
import type { Guests } from '../events/GuestCounts.ts';
import { guestsAlone, guestsFrom, peopleOf, seatsFrom } from '../guestList/eventGuests.ts';
import { type Guest, type ListPlace, startFor, stateOf } from '../guestList/guestListRules.ts';
import { type Seats, planFor, seatsAt, withGuests } from '../seatingRoom/eventPlan.ts';
import { type Desk, deskOf } from '../seatingRoom/seatingRoomRules.ts';
import type { Room, RoomTable } from '../service/ServiceRoomModel.ts';
import type { shut } from '../writeToGuests/writeFlow.ts';
import type { Reader, StageState } from './overviewStagesRules.ts';
import {
  BARS,
  type BarStart,
  LISTED,
  OPENS_ALL,
  TOLD,
  type Told,
  VIEWER,
  notGuestsOf,
  owedOf,
  retried,
} from './overviewStagesSample.ts';

/** How an event read offline comes back: by itself or when asked, after so many reads that fail, with one more reply by then. */
export interface Return {
  alone: boolean;
  fails: number;
  replied?: string;
  /** What else had changed by then. */
  finds?: (visit: Visit) => Visit;
}

export interface Seen {
  state: StageState;
  told: Told;
  bar: BarStart | null;
  allOpen: boolean;
  /** Guests is its only area drawn: counted in guests, not people, and with no Overview to open. */
  listOnly?: true;
  returns?: Return | undefined;
  /** What it began as, where a list of events gave it and no state of the stages' has it. */
  first?: Told;
  /** What had changed there by the time an event opened offline is read again. */
  since?: Partial<Told> | undefined;
  /** How many tries to resume it fail before one lands. */
  resumeFails?: number;
  /** Who began it, where a later read found they may do less. */
  begunBy?: Reader;
}

/** An event's two switches: Guests can write is the event's own, and Mute this event is kept for each reader who set it. */
export interface Switches {
  guestsWrite: boolean;
  muted: readonly string[];
}

type Letters = ReturnType<typeof shut>;

/** The list whose events a visit opens one after another, by the state the list was opened in. */
export interface FromList {
  state: string;
}

/** What was done while the demo is open, by event. It stands at one minute, the one the state that began it is seen at. */
export interface Visit {
  now: string | null;
  list?: FromList;
  events: Readonly<Record<string, Seen>>;
  switches: Readonly<Record<string, Switches>>;
  /** What a host has answered for every guest, once the event's settings have shown it. */
  answers: Readonly<Record<string, readonly Pair[]>>;
  service: Readonly<Record<string, readonly RoomTable[]>>;
  /** Only the lists somebody has changed: any other is made from its event's counts. */
  lists: Readonly<Record<string, readonly Guest[]>>;
  /** Only the seating plans somebody has changed, or whose guests have. Null once a plan is deleted. */
  plans: Readonly<Record<string, Desk | null>>;
  pages: Readonly<Record<string, Readonly<Record<string, GuestDetails>>>>;
  places: Readonly<Record<string, ListPlace>>;
  letters: Readonly<Record<string, Letters>>;
  /** Picked contacts no review has reached yet, for as long as the event is open. */
  rests: Readonly<Record<string, Rest | null>>;
  /** Saves left before anybody could confirm them. */
  unsure: Readonly<Record<string, readonly Unsure[]>>;
  /** Saves asked about whose answers are still to come, as they stood when asked. */
  asking: Readonly<Record<string, readonly Unsure[]>>;
  /** Saves found too late for their notice: their guests come with the next read of the list. */
  unread: Readonly<Record<string, readonly Unsure[]>>;
}

export const NO_VISIT: Visit = {
  now: null,
  events: {},
  switches: {},
  answers: {},
  service: {},
  lists: {},
  plans: {},
  pages: {},
  places: {},
  letters: {},
  rests: {},
  unsure: {},
  asking: {},
  unread: {},
};

const PARTS = [
  'events',
  'switches',
  'answers',
  'service',
  'lists',
  'plans',
  'pages',
  'places',
  'letters',
  'rests',
  'unsure',
  'asking',
  'unread',
] as const satisfies readonly (keyof Visit)[];

const AS_SET: Switches = { guestsWrite: true, muted: [] };

export function eventOf(state: StageState): string {
  return TOLD[state].event.id;
}

function sampleOf(state: StageState): Seen {
  return {
    state,
    told: TOLD[state],
    bar: BARS[state] ?? null,
    allOpen: OPENS_ALL.includes(state),
  };
}

export function begun(state: StageState): Visit {
  return begunAt(sampleOf(state));
}

export function begunAt(seen: Seen): Visit {
  return { ...NO_VISIT, now: seen.told.now, events: { [seen.told.event.id]: seen } };
}

/** The visit's list of events: the ones seen, as they were left, then the sample's other events whose own page stands at the visit's minute. One visit has one reader, so those are read by whoever reads the first. */
export function listedIn(visit: Visit): readonly Seen[] {
  const reader = readerOf(visit);
  if (visit.list != null) return Object.values(visit.events);
  const others = LISTED.map(sampleOf)
    .filter((one) => one.told.now === visit.now && visit.events[one.told.event.id] == null)
    .map((one) =>
      reader == null || one.told.reader === reader
        ? one
        : { ...one, told: { ...one.told, reader } },
    );

  return [...Object.values(visit.events), ...others];
}

export function opened(visit: Visit, id: string): Visit {
  if (visit.events[id] != null) return visit;
  const first = listedIn(visit).find((one) => one.told.event.id === id);

  return first == null ? visit : { ...visit, events: { ...visit.events, [id]: first } };
}

/** What an event is begun as, and nothing done on it changes: another answer is another visit to it. */
export function begunAs({ state, told, begunBy }: Seen): string {
  return `${state} ${startFor({ ...told, reader: begunBy ?? told.reader }).member}`;
}

export function readerOf(visit: Visit): Reader | null {
  return Object.values(visit.events)[0]?.told.reader ?? null;
}

export function kept(visit: Visit, id: string, change: Partial<Omit<Seen, 'state'>>): Visit {
  const seen = visit.events[id];

  return seen == null
    ? visit
    : { ...visit, events: { ...visit.events, [id]: { ...seen, ...change } } };
}

/** What a page behind This event is told: the event named, or the state's own, as the visit left it when the visit began from the same state. The state's sample otherwise. */
export function toldFor(visit: Visit, state: StageState, event: string | null = null): Told {
  const seen = visit.events[event ?? eventOf(state)];

  return seen != null && (event != null || seen.state === state) ? seen.told : TOLD[state];
}

export function switchesOf(
  visit: Visit,
  id: string,
  reader: Reader,
): { guestsWrite: boolean; muted: boolean } {
  const { guestsWrite, muted } = visit.switches[id] ?? AS_SET;

  return { guestsWrite, muted: muted.includes(reader.id) };
}

export type Switch = 'guestsWrite' | 'muted';

export function switched(
  visit: Visit,
  id: string,
  reader: Reader,
  key: Switch,
  on: boolean,
): Visit {
  const was = visit.switches[id] ?? AS_SET;
  const others = was.muted.filter((one) => one !== reader.id);
  const next =
    key === 'guestsWrite'
      ? { ...was, guestsWrite: on }
      : { ...was, muted: on ? [...others, reader.id] : others };

  return { ...visit, switches: { ...visit.switches, [id]: next } };
}

export function answeredIn(visit: Visit, id: string, answers: readonly Pair[]): Visit {
  return { ...visit, answers: { ...visit.answers, [id]: answers } };
}

/** The same person with a viewer's role: their own mute stays theirs. */
export function roleLostIn(visit: Visit, id: string): Visit {
  const seen = visit.events[id];
  if (seen == null || !seen.told.reader.edits) return visit;
  const { told, begunBy = told.reader } = seen;

  return kept(visit, id, { told: { ...told, reader: { ...VIEWER, id: told.reader.id } }, begunBy });
}

export function tablesOf(visit: Visit, id: string): readonly RoomTable[] | null {
  return visit.service[id] ?? null;
}

export function served(visit: Visit, id: string, tables: readonly RoomTable[]): Visit {
  return { ...visit, service: { ...visit.service, [id]: tables } };
}

const made = new WeakMap<Told, readonly Guest[]>();
const seated = new WeakMap<Told, Seats>();
const planned = new WeakMap<Told, Desk>();

/** An event's own guests: as they were left, or as many as its counts say. What is saved on the event itself, its name or its hosts, changes nobody on it. */
export function guestsIn(visit: Visit, id: string): readonly Guest[] | null {
  const left = visit.lists[id];
  if (left != null) return left;
  const seen = listedIn(visit).find((one) => one.told.event.id === id);
  if (seen == null) return null;

  return firstGuests(firstOf(seen));
}

/** An event as its visit began, before anything was done on it. */
export function firstOf({ first, state }: Seen): Told {
  return first ?? TOLD[state];
}

function firstGuests(told: Told): readonly Guest[] {
  const { id, type } = told.event;
  const guests =
    made.get(told) ?? guestsFrom({ id, type, counts: told.guests, without: notGuestsOf(told) });
  made.set(told, guests);

  return guests;
}

function firstSeats(told: Told): Seats | null {
  if (told.unseated == null) return null;
  const seats = seated.get(told) ?? seatsFrom(firstGuests(told), told.unseated);
  seated.set(told, seats);

  return seats;
}

/** The event's own seating plan as it was left, or null where it has none to open. */
export function planIn(visit: Visit, id: string): Desk | null {
  const left = visit.plans[id];
  if (left !== undefined) return left;
  const seen = visit.events[id];
  if (seen == null || seen.listOnly) return null;
  const told = firstOf(seen);
  const seats = told.seatingDemo ? firstSeats(told) : null;
  if (seats == null) return null;
  const desk = planned.get(told) ?? deskOf(planFor(firstGuests(told), seats));
  planned.set(told, desk);

  return desk;
}

/** Where an event's guests sit, as many of them as its Overview says, or null where it has no seating plan. */
export function seatsIn(visit: Visit, id: string): Seats | null {
  const desk = planIn(visit, id);
  if (desk != null) return seatsAt(desk.plan);
  const seen = visit.events[id];

  return seen == null || seen.listOnly || visit.plans[id] === null
    ? null
    : firstSeats(firstOf(seen));
}

function unseatedAmong(guests: readonly Guest[], seats: Seats): number {
  return guests
    .filter((guest) => stateOf(guest) === 'coming')
    .flatMap((guest) => [guest, ...guest.companions.filter((one) => one.away !== true)])
    .filter(({ id }) => !seats.has(id)).length;
}

/** What was saved in Seating. The Overview's count without a seat is read off the plan again. */
export function seatedAs(visit: Visit, id: string, desk: Desk | null): Visit {
  const seen = visit.events[id];
  const guests = guestsIn(visit, id);
  if (seen == null || guests == null) return visit;
  const unseated = desk == null ? null : unseatedAmong(guests, seatsAt(desk.plan));
  const next = kept(visit, id, { told: { ...seen.told, unseated } });

  return { ...next, plans: { ...next.plans, [id]: desk } };
}

/** The event's guests as they now are. Its counts are read off them again, so no page of it is left with the old ones. */
export function relisted(visit: Visit, id: string, guests: readonly Guest[]): Visit {
  const first = opened(visit, id);
  const seen = first.events[id];
  if (seen == null || visit.lists[id] === guests) return visit;
  const counts = seen.listOnly ? guestsAlone(guests) : peopleOf(guests);
  const was = planIn(first, id);
  const desk = was == null ? null : { ...was, plan: withGuests(was.plan, guests) };
  const seats = desk == null ? seatsIn(first, id) : seatsAt(desk.plan);
  const unseated = seats == null ? seen.told.unseated : unseatedAmong(guests, seats);

  return {
    ...kept(first, id, { told: { ...seen.told, guests: counts, unseated } }),
    lists: { ...first.lists, [id]: guests },
    ...(desk == null ? {} : { plans: { ...first.plans, [id]: desk } }),
  };
}

export function backOnline(visit: Visit, id: string): Visit {
  const seen = visit.events[id];
  if (seen == null || seen.told.offlineAsOf == null) return visit;
  const read = kept(visit, id, { told: readAgain(seen, seen.told), returns: undefined });
  const online = seen.returns?.finds?.(read) ?? read;
  const guests = guestsIn(online, id);
  const replied = guests?.find((one) => one.name === seen.returns?.replied);

  return guests == null || replied == null
    ? online
    : relisted(
        online,
        id,
        guests.map((one) => (one === replied ? { ...one, reply: 'coming' } : one)),
      );
}

export const readAgain = ({ since }: Seen, told: Told): Told => ({ ...retried(told), ...since });

/** One try at reading an offline event again. A try that fails leaves everything as it was last read. */
export function triedAgain(visit: Visit, id: string): Visit {
  const returns = visit.events[id]?.returns;

  return returns == null || returns.fails === 0
    ? backOnline(visit, id)
    : kept(visit, id, { returns: { ...returns, fails: returns.fails - 1 } });
}

export function placeIn(visit: Visit, id: string): ListPlace | null {
  return visit.places[id] ?? null;
}

export function placed(visit: Visit, id: string, place: ListPlace): Visit {
  return visit.events[id] == null ? visit : { ...visit, places: { ...visit.places, [id]: place } };
}

export function roomAsLeft(seed: Room, tables: readonly RoomTable[] | null): Room {
  return tables == null ? seed : { ...seed, tables: [...tables] };
}

/** Events counts people, as the API does: a companion held behind a guest who owes an answer has not replied either (sc-23284). */
export function listGuests(listed: readonly Seen[]): Record<string, Guests> {
  return Object.fromEntries(
    listed
      .filter(({ told }) => told.guests.invited > 0)
      .map(({ told }) => {
        const { invited, coming } = told.guests;
        const { guests, companions } = owedOf(told.guests);

        return [told.event.id, { invited, coming, replied: invited - guests - companions }];
      }),
  );
}

let visit = NO_VISIT;
const listeners = new Set<() => void>();

export function visitNow(): Visit {
  return visit;
}

export function keepVisit(next: Visit): void {
  if (next === visit) return;
  visit = next;
  listeners.forEach((heard) => heard());
}

/** Where a list stands is read only as the list opens, so nobody is told of it at every row that passes. */
export function keepPlace(id: string, place: ListPlace): void {
  visit = placed(visit, id, place);
}

export function keepLetters(id: string, letters: Letters): void {
  visit = { ...visit, letters: { ...visit.letters, [id]: letters } };
}

export function visitOr(state: StageState): Visit {
  if (visit.now == null) visit = begun(state);

  return visit;
}

/** Starts the visit again at an event that is not one of the stages', with its own list and what was already done on it. */
export function startVisit(
  seen: Seen,
  guests: readonly Guest[],
  done: (visit: Visit) => Visit = (as) => as,
): Seen {
  const { id } = seen.told.event;
  visit = done(relisted(begunAt(seen), id, guests));

  return visit.events[id] ?? seen;
}

/** An event by its id alone. One the visit does not list starts it again, at the first of the stages' that is this event's. */
export function openEvent(id: string): Seen {
  const listed = opened(visit, id);
  const at = LISTED.find((state) => eventOf(state) === id) ?? 'day';
  visit = listed.events[id] == null ? begun(at) : listed;

  return visit.events[id] ?? sampleOf(at);
}

/** An event as a list has it at the minute it is pressed. The list's own visit goes on, with what was already done on the event; any other ends. */
export function openListed(list: FromList, seen: Seen & { first: Told }): Seen {
  const { id } = seen.told.event;
  const { now, arrived, run, offlineAsOf } = seen.first;
  const mine = visit.list === list ? visit : { ...NO_VISIT, list };
  const was = mine.events[id];
  const next: Seen =
    was == null
      ? seen
      : { ...was, since: seen.since, told: { ...was.told, now, arrived, run, offlineAsOf } };
  visit = { ...mine, now, events: { ...mine.events, [id]: next } };

  return next;
}

/** A page's event where another demo has begun the visit since: as the page first had it. */
export function beginAgain(state: StageState, first: Told | undefined): Seen {
  if (first == null) return arrive(state, null).seen;
  const seen: Seen = { state, told: first, first, bar: null, allOpen: false };
  visit = begunAt(seen);

  return seen;
}

/** A list's visit with an event made over that list in it, which began a visit of its own. */
export function joined(was: Visit, made: Visit): Visit {
  const both = PARTS.map((part) => [part, { ...was[part], ...made[part] }]);

  return { ...was, ...(Object.fromEntries(both) as Pick<Visit, (typeof PARTS)[number]>) };
}

export function arrive(state: StageState, event: string | null): { seen: Seen; fresh: boolean } {
  const { visit: next, seen, fresh } = arrived(visit, state, event);
  visit = next;

  return { seen, fresh };
}

/** Starts the visit again at a state, with its event changed from the first. */
export function arriveAs(state: StageState, change: (told: Told) => Told): void {
  const seen = sampleOf(state);
  visit = begunAt({ ...seen, told: change(seen.told) });
}

export function onVisit(heard: () => void): () => void {
  listeners.add(heard);

  return () => listeners.delete(heard);
}

export function useVisit(): Visit {
  return useSyncExternalStore(onVisit, visitNow);
}

/** A state's own link starts the visit again; an event named by the visit's list is opened as the visit left it. An event the visit does not know starts it again too. */
export function arrived(
  visit: Visit,
  state: StageState,
  event: string | null,
): { visit: Visit; seen: Seen; fresh: boolean } {
  const resumed = event == null ? null : opened(visit, event);
  const seen = resumed == null || event == null ? undefined : resumed.events[event];
  if (resumed != null && seen != null) return { visit: resumed, seen, fresh: false };

  return { visit: begun(state), seen: sampleOf(state), fresh: true };
}
