import type { GuestDetails } from '@soirely/api-client';
import { wallDay } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import { TOLD, type Told, wentLive } from '../overviewStages/overviewStagesSample.ts';
import {
  type Visit,
  begun,
  eventOf,
  guestsIn,
  kept,
  listedIn,
  opened,
} from '../overviewStages/overviewStagesVisit.ts';
import { recorded, sectionsOf } from './guestPageRules.ts';
import { HOST, listedAs } from './guestPageSample.ts';
import { changedIn, detailsIn, seatIn, standsIn } from './guestsKept.ts';

const WEDDING = eventOf('planning');
const EVENTS = (['setup', 'planning', 'planningUnsent', 'day', 'dayLarge', 'small'] as const).map(
  (state) => [state, begun(state), eventOf(state)] as const,
);

function listOf(visit: Visit, id: string): readonly Guest[] {
  const guests = guestsIn(visit, id);
  if (guests == null) throw new Error(`${id} has no list`);

  return guests;
}

function toldOf(visit: Visit, id: string): Told {
  const seen = visit.events[id];
  if (seen == null) throw new Error(`${id} is not open`);

  return seen.told;
}

const DATED = /^\d{4}-\d{2}-\d{2}T/u;

function datesIn(value: unknown): string[] {
  if (typeof value === 'string') return DATED.test(value) ? [value] : [];

  return value == null || typeof value !== 'object' ? [] : Object.values(value).flatMap(datesIn);
}

describe('what each guest’s page says, in every event (sc-190519)', () => {
  it.each(EVENTS)('agrees with their row, and with the day it is seen on: %s', (_, visit, id) => {
    const now = Date.parse(toldOf(visit, id).now);

    for (const guest of listOf(visit, id)) {
      const details = detailsIn(visit, id, guest);

      expect(listedAs(guest, details)).toEqual(guest);
      if (guest.reply === 'noReply')
        expect(details, guest.name).toMatchObject({ repliedAt: null, replyReceipts: [] });
      else expect(details.repliedAt, guest.name).not.toBeNull();
      expect(details.invitation != null).toBe(stateOf(guest) !== 'notYetInvited');
      for (const at of datesIn(details)) expect(Date.parse(at), guest.name).toBeLessThan(now);
    }
  });

  it.each(EVENTS)(
    'has a seat for everyone coming but those its Overview counts: %s',
    (_, visit, id) => {
      const { unseated } = toldOf(visit, id);
      const guests = listOf(visit, id);
      const seated = guests.filter((guest) => seatIn(visit, id, guest) != null);

      if (unseated == null) expect(seated).toEqual([]);
      else {
        const coming = guests.filter((guest) => stateOf(guest) === 'coming');

        expect(seated.every((guest) => coming.includes(guest))).toBe(true);
        expect(coming.length - seated.length).toBe(unseated);
        const places = seated.map((guest) => JSON.stringify(seatIn(visit, id, guest)));
        expect(new Set(places).size).toBe(places.length);
      }
    },
  );

  it('has no Seat card where there is no seating plan, as in the app', () => {
    const guest = { reply: 'coming', companions: [] } as unknown as GuestDetails;
    const shown = (told: Told) => sectionsOf(guest, standsIn(told), { conversation: false });

    expect(shown(TOLD.small)).not.toContain('seat');
    expect(shown(TOLD.day)).toContain('seat');
  });
});

describe('a change on a guest’s page (sc-190519)', () => {
  const answered =
    (answer: 'coming' | 'notComing', companions: ReadonlySet<string>) => (guest: GuestDetails) =>
      recorded(guest, { answer, how: 'phone', companions, holder: true }, HOST, TOLD.planning.now);
  const visit = begun('planning');
  const bringing = listOf(visit, WEDDING).find(
    (guest) => stateOf(guest) === 'noReply' && guest.companions.length === 1,
  );
  if (bringing == null) throw new Error('nobody who has not replied brings a companion');

  it('counts a companion who comes with them, and one said not to come', () => {
    const { guests } = toldOf(visit, WEDDING);
    const all = new Set(bringing.companions.map((one) => one.id));
    const both = changedIn(visit, WEDDING, bringing.id, answered('coming', all));
    const alone = changedIn(visit, WEDDING, bringing.id, answered('coming', new Set()));

    expect(toldOf(both, WEDDING).guests).toEqual({
      ...guests,
      coming: guests.coming + 2,
      noReply: guests.noReply - 1,
      held: guests.held - 1,
      heldNoReply: guests.heldNoReply - 1,
    });
    expect(toldOf(alone, WEDDING).guests).toEqual({
      ...guests,
      coming: guests.coming + 1,
      notComing: guests.notComing + 1,
      noReply: guests.noReply - 1,
      held: guests.held - 1,
      heldNoReply: guests.heldNoReply - 1,
    });
    expect([toldOf(both, WEDDING), toldOf(alone, WEDDING)].map((told) => told.unseated)).toEqual([
      42, 41,
    ]);
    const row = listOf(alone, WEDDING).find((one) => one.id === bringing.id);
    expect(row?.companions).toEqual(bringing.companions.map((one) => ({ ...one, away: true })));
    expect(detailsIn(alone, WEDDING, bringing).companions[0]?.state).toBe('notComing');
  });

  it('is kept for its own event alone, and what is saved on the event moves nobody', () => {
    const day = begun('day');
    const id = eventOf('day');
    const gala = eventOf('dayLarge');
    const [guest] = listOf(day, id).filter(
      (one) => stateOf(one) === 'coming' && seatIn(day, id, one) != null,
    );
    if (guest == null) throw new Error('nobody is seated');
    const after = changedIn(day, id, guest.id, answered('notComing', new Set()));
    const both = opened(after, gala);

    expect(toldOf(after, id)).toMatchObject({
      unseated: 2,
      guests: { coming: 117, notComing: 25 },
    });
    expect(toldOf(both, gala)).toBe(TOLD.dayLarge);
    expect(listedIn(both).map((one) => one.told.guests.coming)).toEqual([117, 431]);

    const { told } = day.events[id] ?? {};
    if (told == null) throw new Error('the wedding is not open');
    const renamed = kept(day, id, {
      told: { ...told, event: { ...told.event, name: 'Ours', hosts: [] } },
    });
    expect(guestsIn(renamed, id)).toBe(guestsIn(day, id));
  });

  it('asks nobody anything when a draft is made live', () => {
    const draft = begun('setup');
    const id = eventOf('setup');
    const live = kept(draft, id, { told: wentLive(toldOf(draft, id)) });

    expect(standsIn(toldOf(live, id)).phase).toBe('live');
    expect(listOf(live, id).map((guest) => detailsIn(live, id, guest))).toEqual(
      listOf(draft, id).map((guest) => detailsIn(draft, id, guest)),
    );
  });
});

describe('what a reader may do there (sc-190519)', () => {
  it('follows who they are on the event, and the day replies close', () => {
    expect(standsIn(TOLD.planning)).toMatchObject({ manages: true, seats: true, closedOn: null });
    expect(standsIn(TOLD.canView)).toMatchObject({ manages: false, messages: false });
    expect(standsIn(TOLD.day).closedOn).toBe(TOLD.day.replyBy);
    expect(standsIn({ ...TOLD.day, now: '2026-11-04T22:59:00Z' }).closedOn).toBeNull();
  });

  it('knows the event’s first day and its start from the event’s own clock', () => {
    const { startsAt, timeZone } = TOLD.day.event;
    const at = (now: string) => standsIn({ ...TOLD.day, now });

    expect(at(startsAt)).toMatchObject({ onDay: true, startedOn: wallDay(startsAt, timeZone) });
    expect(at(new Date(Date.parse(startsAt) - 1).toISOString()).startedOn).toBeUndefined();
    expect(standsIn(TOLD.planning).onDay).toBeUndefined();
  });
});
