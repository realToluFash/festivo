import type { GuestDetails } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import { recorded } from '../guestPage/guestPageRules.ts';
import { HOST } from '../guestPage/guestPageSample.ts';
import { seatWords, speechIn } from '../guestPage/guestPageWords.ts';
import { changedIn, detailsIn, seatIn } from '../guestPage/guestsKept.ts';
import { STAGE_STATES, type StageState, hrefOf } from '../overviewStages/overviewStagesRules.ts';
import { TOLD, staged } from '../overviewStages/overviewStagesSample.ts';
import { wayTo } from '../overviewStages/overviewStagesLinks.ts';
import {
  type Visit,
  begun,
  eventOf,
  guestsIn,
  listedIn,
  planIn,
  relisted,
  seatedAs,
} from '../overviewStages/overviewStagesVisit.ts';
import { eventFloor } from './eventFloor.ts';
import { padPlayed, padStartIn } from './seatingPadStates.ts';
import type { Act, Floor } from './seatingRoomFlow.ts';
import { countsOf } from './seatingRoomRules.ts';
import { WEDDING as DRAWN, table } from './seatingRoomSample.ts';
import { played } from './seatingRoomStates.ts';

const ID = eventOf('planning');
const OPEN = begun('planning');

function floorIn(visit: Visit): Floor {
  const floor = eventFloor(visit, ID);
  if (floor == null) throw new Error('the wedding has no plan');

  return floor;
}

/** Seating opened from the event, pressed, and left. */
function pressed(visit: Visit, ...acts: readonly Act[]): Visit {
  return seatedAs(visit, ID, played(floorIn(visit), ...acts).server);
}

const listIn = (visit: Visit) => guestsIn(visit, ID) ?? [];
const toldIn = (visit: Visit) => visit.events[ID]?.told ?? TOLD.setup;
const figureIn = (visit: Visit) =>
  staged(toldIn(visit)).figures.find(({ key }) => key === 'withoutSeat')?.value;
const waitingIn = (visit: Visit) => countsOf(floorIn(visit).plan!).withoutSeat;

function find(visit: Visit, has: (guest: Guest) => boolean): Guest {
  const guest = listIn(visit).find(has);
  if (guest == null) throw new Error('nobody on the list is like that');

  return guest;
}

function pageOf(visit: Visit, guest: Guest): string {
  const { value, help } = seatWords(
    speechIn('en').t,
    { fullName: guest.name, companions: [] } as unknown as GuestDetails,
    seatIn(visit, ID, guest),
  );

  return [value, ...help].join(' / ');
}

const isComing = (guest: Guest) => stateOf(guest) === 'coming';
const waits = (visit: Visit) => (guest: Guest) =>
  isComing(guest) && seatIn(visit, ID, guest) == null;
const sits = (visit: Visit) => (guest: Guest) => seatIn(visit, ID, guest) != null;
const seatAt = (guest: Guest, n: number): Act[] => [
  { act: 'pick', guestId: guest.id },
  { act: 'seatHere', placeId: table(n) },
];

const WAITING = find(OPEN, waits(OPEN));
const SEATED = find(OPEN, sits(OPEN));

describe('the wedding’s own seating plan (sc-190524)', () => {
  it('says of every guest what the list, the Overview and their own page say', () => {
    const plan = floorIn(OPEN).plan!;
    const asked = listIn(OPEN).filter(
      (guest) => !['notComing', 'notYetInvited'].includes(stateOf(guest)),
    );

    expect(plan.guests.map((one) => one.id)).toEqual(
      asked.flatMap((guest) => [guest.id, ...guest.companions.map((one) => one.id)]),
    );
    for (const guest of asked) {
      const own = plan.guests.find((one) => one.id === guest.id);
      const at = plan.tables.find((one) => one.id === own?.seat?.id);
      const page = seatIn(OPEN, ID, guest);

      expect(own).toMatchObject({ fullName: guest.name, reply: guest.reply, leadId: null });
      expect([at?.name, own?.seat?.seat]).toEqual([page?.table, page?.seat]);
    }
    expect([figureIn(OPEN), waitingIn(OPEN)]).toEqual(['40', 40]);
    expect(plan.tables.map(({ id, name }) => [id, name])).toEqual(
      DRAWN.tables.map(({ id, name }) => [id, name]),
    );
  });

  it('gives nobody a chair somebody else has, or one that cannot be used', () => {
    const { guests, tables } = floorIn(OPEN).plan!;
    const chairs = guests.flatMap(({ seat }) => (seat == null ? [] : [`${seat.id} ${seat.seat}`]));

    expect(new Set(chairs).size).toBe(56);
    for (const { seat } of guests) {
      const at = tables.find((one) => one.id === seat?.id);
      if (seat != null) expect(at?.seats).toBeGreaterThanOrEqual(seat.seat);
      if (seat != null) expect(at?.unusableSeats).not.toContain(seat.seat);
    }
  });

  it('keeps a companion with their lead, and one with no name as the lead’s', () => {
    const { guests } = floorIn(OPEN).plan!;
    const named = listIn(OPEN).flatMap((lead) => lead.companions.map((one) => ({ one, lead })));

    expect(named.length).toBeGreaterThan(0);
    for (const { one, lead } of named)
      if (['maybe', 'noReply'].includes(stateOf(lead)))
        expect(guests.find((guest) => guest.id === one.id)).toMatchObject({
          fullName: one.name,
          leadId: lead.id,
          reply: lead.reply,
          household: one.name == null ? lead.name : null,
        });
  });
});

describe('a change saved in Seating (sc-190524)', () => {
  it('seats a guest: one fewer on the Overview, and their page has the table', () => {
    const after = pressed(OPEN, ...seatAt(WAITING, 8));

    expect([figureIn(after), waitingIn(after)]).toEqual(['39', 39]);
    expect(pageOf(OPEN, WAITING)).toBe('Not seated yet');
    expect(pageOf(after, WAITING)).toBe('Table 8, seat 1 / By the garden · Round table');
  });

  it('frees a chair: one more on the Overview, and their page has none', () => {
    const after = pressed(OPEN, { act: 'unseat', guestId: SEATED.id });

    expect([figureIn(after), waitingIn(after)]).toEqual(['41', 41]);
    expect(pageOf(after, SEATED)).toBe('Not seated yet');
  });

  it('swaps two guests on both of their pages, and moves no count', () => {
    const other = find(OPEN, (guest) => seatIn(OPEN, ID, guest)?.table === 'Table 2');
    const swap: Act[] = [
      { act: 'move', guestId: SEATED.id },
      { act: 'askSwap', otherId: other.id },
      { act: 'swap' },
    ];
    const after = pressed(OPEN, ...swap);

    expect(pageOf(after, SEATED)).toBe(pageOf(OPEN, other));
    expect(pageOf(after, other)).toBe(pageOf(OPEN, SEATED));
    expect(figureIn(after)).toBe('40');
  });

  it('is taken back by Undo, everywhere', () => {
    const undone = pressed(OPEN, ...seatAt(WAITING, 8), { act: 'undo' });

    expect(figureIn(undone)).toBe('40');
    expect(pageOf(undone, WAITING)).toBe('Not seated yet');
  });

  it('is not made when the server refuses it', () => {
    const tried = played({ ...floorIn(OPEN), mishap: 'fails' }, ...seatAt(WAITING, 8));

    expect(tried.failed).not.toBeNull();
    expect(tried.server?.plan).toBe(planIn(OPEN, ID)?.plan);
  });

  it('is there when Seating is opened again, and the next one is made as well', () => {
    const next = find(OPEN, (guest) => waits(OPEN)(guest) && guest !== WAITING);
    const once = pressed(OPEN, ...seatAt(WAITING, 8));
    const twice = pressed(once, ...seatAt(next, 8));

    expect(figureIn(twice)).toBe('38');
    expect([pageOf(twice, WAITING), pageOf(twice, next)]).toEqual([
      'Table 8, seat 1 / By the garden · Round table',
      'Table 8, seat 2 / By the garden · Round table',
    ]);
  });

  it('takes the seats of a table deleted on an iPad, and all of them with the plan', () => {
    const onPad = (...steps: Parameters<typeof padPlayed>[1][]) =>
      seatedAs(OPEN, ID, padPlayed(padStartIn(floorIn(OPEN)).pad, ...steps).floor.server);
    const without = onPad({ pad: 'save', change: { kind: 'delete', id: table(3) } });
    const gone = onPad({ pad: 'ask', ask: { kind: 'deletePlan' } }, { pad: 'delete' });

    expect([figureIn(without), waitingIn(without)]).toEqual(['48', 48]);
    expect(pageOf(without, SEATED)).toBe('Not seated yet');
    expect(figureIn(gone)).toBeUndefined();
    expect(wayTo('seating', toldIn(gone))).toBe(hrefOf('seating', null, ID));
    expect([eventFloor(gone, ID), seatIn(gone, ID, SEATED)]).toEqual([null, null]);
  });
});

describe('a change to the guest list (sc-190524)', () => {
  it('has a guest added since without a seat in the plan', () => {
    const added: Guest = { ...WAITING, id: 'added.1', name: 'Zuri Abara' };
    const after = relisted(OPEN, ID, [...listIn(OPEN), added]);

    expect([figureIn(after), waitingIn(after)]).toEqual(['41', 41]);
    expect(floorIn(after).plan?.guests.find((one) => one.id === 'added.1')).toMatchObject({
      fullName: 'Zuri Abara',
      seat: null,
    });
  });

  it.each([
    ['is taken off the list', (guests: readonly Guest[]) => guests.filter((one) => one !== SEATED)],
    [
      'is no longer coming',
      (guests: readonly Guest[]) =>
        guests.map((one) => (one === SEATED ? { ...one, reply: 'notComing' as const } : one)),
    ],
  ])('frees the chair of a guest who %s', (_, change) => {
    const after = relisted(OPEN, ID, change(listIn(OPEN)));
    const { plan } = floorIn(after);

    expect(plan?.guests.some((one) => one.id === SEATED.id)).toBe(false);
    expect(plan?.guests.filter(({ seat }) => seat != null)).toHaveLength(55);
    expect(seatIn(after, ID, SEATED)).toBeNull();
    expect([figureIn(after), waitingIn(after)]).toEqual(['40', 40]);
  });

  it('counts a lead and their companion as two, before they are seated and after', () => {
    const lead = find(OPEN, (one) => stateOf(one) === 'noReply' && one.companions.length === 1);
    const all = new Set(lead.companions.map((one) => one.id));
    const answered = changedIn(OPEN, ID, lead.id, (guest) =>
      recorded(
        guest,
        { answer: 'coming', how: 'phone', companions: all, holder: true },
        HOST,
        TOLD.planning.now,
      ),
    );
    const seated = pressed(answered, ...seatAt(lead, 8));

    expect([answered, seated].map(figureIn)).toEqual(['42', '40']);
    expect([answered, seated].map(waitingIn)).toEqual([42, 40]);
    expect(
      floorIn(seated)
        .plan?.guests.filter(({ seat }) => seat?.id === table(8))
        .map(({ id }) => id),
    ).toEqual([lead.id, ...all]);
  });
});

describe('who can open it, and for which event (sc-190524)', () => {
  const opens = (state: StageState) =>
    wayTo('seating', TOLD[state]) !==
    hrefOf('seating', TOLD[state].serviceDemo, TOLD[state].event.id);

  it('is the wedding while it is planned, and every other stage and event keeps the notice', () => {
    expect(STAGE_STATES.filter(opens)).toEqual([
      'planning',
      'planningInOrder',
      'planningStatic',
      'canView',
      'loading',
      'failed',
      'partFailed',
    ]);
    for (const state of STAGE_STATES)
      expect(eventFloor(begun(state), eventOf(state)) != null, state).toBe(opens(state));
    for (const { told } of listedIn(begun('day')))
      expect(wayTo('seating', told)).toBe(hrefOf('seating', null, told.event.id));
  });

  it('is only looked at by a reader who cannot edit the event', () => {
    const visit = begun('canView');
    const floor = floorIn(visit);
    const tried = played(floor, ...seatAt(WAITING, 8), { act: 'unseat', guestId: SEATED.id });

    expect(floor).toMatchObject({
      tab: 'all',
      may: { manageSeating: false, manageGuests: false },
    });
    expect(tried.server).toBe(floor.server);
    expect(floorIn(OPEN).may).toEqual({ manageSeating: true, manageGuests: true });
  });

  it('is not opened for a reader who cannot see seating', () => {
    const seen = OPEN.events[ID]!;
    const told = { ...seen.told, reader: { ...seen.told.reader, seating: false } };

    expect(eventFloor({ ...OPEN, events: { [ID]: { ...seen, told } } }, ID)).toBeNull();
    expect(wayTo('seating', told)).toBe(hrefOf('seating', null, ID));
  });

  it('cues only the access needs the guests’ own pages have', () => {
    const { needs } = floorIn(OPEN);
    const near = listIn(OPEN).filter((guest) =>
      detailsIn(OPEN, ID, guest).needs?.access.includes('near_exit'),
    );

    expect(near.length).toBeGreaterThan(0);
    expect(needs).toEqual(Object.fromEntries(near.map((guest) => [guest.id, ['near_exit']])));
  });
});
