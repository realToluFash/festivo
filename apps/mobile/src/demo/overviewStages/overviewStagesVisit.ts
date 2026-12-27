import { useSyncExternalStore } from 'react';

import type { Guests } from '../events/GuestCounts.ts';
import type { Room, RoomTable } from '../service/ServiceRoomModel.ts';
import type { Reader, StageState } from './overviewStagesRules.ts';
import { BARS, type BarStart, LISTED, OPENS_ALL, TOLD, type Told } from './overviewStagesSample.ts';

export interface Seen {
  state: StageState;
  told: Told;
  bar: BarStart | null;
  allOpen: boolean;
}

/** An event's two switches: Guests can write is the event's own, and Mute this event is kept for each reader who set it. */
export interface Switches {
  guestsWrite: boolean;
  muted: readonly string[];
}

/** What was done while the demo is open, by event. It stands at one minute, the one the state that began it is seen at. */
export interface Visit {
  now: string | null;
  events: Readonly<Record<string, Seen>>;
  switches: Readonly<Record<string, Switches>>;
  service: Readonly<Record<string, readonly RoomTable[]>>;
}

export const NO_VISIT: Visit = { now: null, events: {}, switches: {}, service: {} };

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
  const seen = sampleOf(state);

  return { ...NO_VISIT, now: seen.told.now, events: { [seen.told.event.id]: seen } };
}

/** The visit's list of events: the ones seen, as they were left, then the sample's other events whose own page stands at the visit's minute. */
export function listedIn(visit: Visit): readonly Seen[] {
  const others = LISTED.map(sampleOf).filter(
    (one) => one.told.now === visit.now && visit.events[one.told.event.id] == null,
  );

  return [...Object.values(visit.events), ...others];
}

export function opened(visit: Visit, id: string): Visit {
  if (visit.events[id] != null) return visit;
  const first = listedIn(visit).find((one) => one.told.event.id === id);

  return first == null ? visit : { ...visit, events: { ...visit.events, [id]: first } };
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

/** What a page behind This event is told: the event as the visit left it when the visit began from the same state, and the state's sample otherwise. */
export function toldFor(visit: Visit, state: StageState): Told {
  const seen = visit.events[eventOf(state)];

  return seen?.state === state ? seen.told : TOLD[state];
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

export function tablesOf(visit: Visit, id: string): readonly RoomTable[] | null {
  return visit.service[id] ?? null;
}

export function served(visit: Visit, id: string, tables: readonly RoomTable[]): Visit {
  return { ...visit, service: { ...visit.service, [id]: tables } };
}

export function roomAsLeft(seed: Room, tables: readonly RoomTable[] | null): Room {
  return tables == null ? seed : { ...seed, tables: [...tables] };
}

export function listGuests(listed: readonly Seen[]): Record<string, Guests> {
  return Object.fromEntries(
    listed
      .filter(({ told }) => told.guests.invited > 0)
      .map(({ told }) => [
        told.event.id,
        {
          invited: told.guests.invited,
          coming: told.guests.coming,
          replied: told.guests.invited - told.guests.noReply,
        },
      ]),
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

export function visitOr(state: StageState): Visit {
  if (visit.now == null) visit = begun(state);

  return visit;
}

export function arrive(state: StageState, event: string | null): { seen: Seen; fresh: boolean } {
  const { visit: next, seen, fresh } = arrived(visit, state, event);
  visit = next;

  return { seen, fresh };
}

function onVisit(heard: () => void): () => void {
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
