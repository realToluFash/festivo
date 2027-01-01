import { describe, expect, it } from 'vitest';

import { stateOf } from '../guestList/guestListRules.ts';
import { VIEWER, staged } from '../overviewStages/overviewStagesSample.ts';
import {
  backOnline,
  begunAt,
  guestsIn,
  planIn,
  readAgain,
} from '../overviewStages/overviewStagesVisit.ts';
import { leastOnPill } from './cardWash.ts';
import { cueOf, figuresOf, homeOf, repliesOf } from './eventsHomeRules.ts';
import { COVERS } from './eventsHomeSample.ts';
import { STATES, type StateName, startOf } from './eventsHomeStates.ts';
import { seenOf } from './eventsHomeTold.ts';

const WEDDING = 'evt-wed-4';
const DINNER = 'evt-halden-dinner-1';

function rowsOf(state: StateName) {
  const { events, at, reads, can } = startOf(state);
  const now = new Date(at);
  const { upcoming, drafts, past } = homeOf(events, now, 'en-GB');

  return [...upcoming, ...drafts, ...past].map((event) => ({
    ...{ event, now, can },
    seen: seenOf(event, { now, reads, can }),
  }));
}

function rowOf(state: StateName, id: string) {
  const found = rowsOf(state).find(({ event }) => event.id === id);
  if (found == null) throw new Error(`${id} is not on the list`);

  return found;
}

const figure = (state: StateName, id: string, key: string) =>
  staged(rowOf(state, id).seen.told).figures.find((one) => one.key === key);

describe('an event opened from its row on Events (sc-204075)', () => {
  it.each(Object.keys(STATES) as StateName[])('is the row’s own booking in %s', (state) => {
    for (const { event, now, seen } of rowsOf(state)) {
      const page = staged(seen.told);
      const { startsAt, endsAt, hosts, status } = page.event;
      expect({ id: page.event.id, name: page.name, startsAt, endsAt, zone: page.zone }).toEqual({
        ...{ id: event.id, name: event.name, zone: event.zone },
        ...{ startsAt: event.startsAt, endsAt: event.endsAt },
      });
      expect([hosts, status]).toEqual([event.hosts, event.status]);
      expect(page.venue).toBe(event.venue == null ? null : `${event.venue}, ${event.city}`);
      expect(Date.parse(page.now)).toBe(Math.floor(now.getTime() / 60_000) * 60_000);

      const replies = repliesOf(event);
      if (replies?.kind === 'replies') {
        expect(page.guests.coming).toBe(replies.coming);
        expect(page.guests.noReply + page.guests.heldNoReply).toBe(replies.waiting);
      }
    }
  });

  it.each(Object.keys(STATES) as StateName[])(
    'has had guests at every finished event people were coming to in %s',
    (state) => {
      const emptyParties = rowsOf(state)
        .filter(({ event, can }) => event.phase === 'finished')
        .filter(({ seen }) => seen.told.guests.coming > 0 && !seen.told.arrived)
        .map(({ event }) => event.name);

      expect(emptyParties).toEqual([]);
    },
  );

  it('has as many guests to remind as the row said had not replied', () => {
    const { seen } = rowOf('upcomingTab', WEDDING);
    const guests = guestsIn(begunAt(seen), WEDDING) ?? [];

    expect(guests).toHaveLength(154);
    expect(guests.filter((one) => stateOf(one) === 'noReply')).toHaveLength(21);
    expect(guests.filter((one) => stateOf(one) === 'coming')).toHaveLength(96);
    expect(planIn(begunAt(seen), WEDDING)).not.toBeNull();
  });

  it.each(['upcomingTab', 'draftsTab', 'twoOn', 'noProgramme', 'longest'] as const)(
    'has a guest list of its own to open in %s',
    (state) => {
      const { upcoming, drafts } = homeOf(startOf(state).events, new Date(startOf(state).at), 'en');
      const listed = new Set([...upcoming, ...drafts].map(({ id }) => id));
      for (const { event, seen } of rowsOf(state).filter((one) => listed.has(one.event.id))) {
        const guests = guestsIn(begunAt(seen), event.id) ?? [];
        const owing = guests.filter((one) => stateOf(one) === 'noReply');
        expect(owing).toHaveLength(event.people?.waiting ?? 0);
      }
    },
  );

  it.each([WEDDING, DINNER])('has the same arrivals and programme as the row: %s', (id) => {
    const { event, now, seen } = rowOf('twoOn', id);
    const known = now.getTime();
    const cue = cueOf(event, known, now);
    const { run } = seen.told;

    expect(figuresOf(event, known)).toEqual({
      ...{ kind: 'arrivedOf', arrived: seen.told.arrived, coming: seen.told.guests.coming },
    });
    expect([run?.now ?? null, run?.next ?? null]).toEqual([
      cue?.now?.title ?? null,
      cue?.next?.title ?? null,
    ]);
  });

  it('opens the wedding at 19:10 with 96 of 118 in and the entrance next', () => {
    const { run } = rowOf('twoOn', WEDDING).seen.told;

    expect(figure('twoOn', WEDDING, 'arrived')).toMatchObject({ value: '96', line: 'of 118' });
    expect(run).toMatchObject({ now: null, next: 'Grand entrance', behind: 0 });
  });

  it('opens an event of nobody invited with how many came, and out of nobody', () => {
    expect(figure('noProgramme', 'evt-open-evening-1', 'arrived')).toMatchObject({
      ...{ value: '37', line: null },
    });
  });

  it('opens one with only what the list still holds of it offline, as old as the older of its own two reads', () => {
    const { seen } = rowOf('offlineTwo', DINNER);

    expect(seen.told).toMatchObject({ offlineAsOf: '19:10', arrived: 38 });
    expect(seen.told.run?.now).toBe('Drinks reception');
    expect(rowOf('countKeptOvernight', WEDDING).seen.told.offlineAsOf).toBe('2026-11-05T23:50');
  });

  it('is on the event’s own colours, and the wedding on its drawn cover', () => {
    const { seen } = rowOf('upcomingTab', 'evt-ireti-2');

    expect(seen.told.cover).toEqual(['#086B4F', '#0A7558', '#0A7F5E']);
    expect(rowOf('upcomingTab', WEDDING).seen.told.cover).toBeUndefined();
  });

  it.each(Object.entries(COVERS))(
    'ends its cover at the row’s %s, where white is read',
    (own, cover) => {
      const [deep, , last] = cover;

      expect(last).toBe(own);
      expect(leastOnPill([deep, last], 0.3, 1)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('is up to date once it is read again', () => {
    const { seen } = rowOf('offlineTwo', DINNER);
    const online = { offlineAsOf: null, arrived: 41 };

    expect(readAgain(seen, seen.told)).toMatchObject(online);
    expect(backOnline(begunAt(seen), DINNER).events[DINNER]?.told).toMatchObject(online);
  });

  it('gives somebody who may only look a page to look at', () => {
    expect(rowOf('givenOne', WEDDING).seen.told.reader).toBe(VIEWER);
  });
});
