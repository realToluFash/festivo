import type { SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { arrivedLine, hereName } from './hereNow.ts';
import { type Pad, offering, padActed } from './seatingPad.ts';
import { type PadKey, padStartOf } from './seatingPadStates.ts';
import { barOf } from './seatingRoomBar.ts';
import { type Act, type Floor, hereIn, pickedNeeds } from './seatingRoomFlow.ts';
import { countsOf } from './seatingRoomRules.ts';
import { HERE, LUCIA, arrives, guestId, hereId, table } from './seatingRoomSample.ts';
import {
  type StateKey,
  WALKED_IN,
  elsewhere,
  floorOf,
  onTheDay,
  pickHere,
  played,
  startOf,
} from './seatingRoomStates.ts';
import { LANGUAGES, speechIn, story } from './seatingRoomWords.ts';

const english = speechIn('en');
const floorAt = (state: StateKey) => startOf(state, 'en').floor;
const names = (floor: Floor) => hereIn(floor).map((guest) => hereName(english, floor.plan!, guest));
const words = (floor: Floor) => barOf(english, floor)?.words ?? null;
const live = (floor: Floor, change: ((plan: SeatingPlan) => SeatingPlan) | null) =>
  played(floor, { act: 'live', change: change! });
const SEVEN = [
  'Lucía Ortega',
  'Adebayo Ogunlesi',
  'Funmi Ogunlesi',
  'Tobi Adeoye',
  'Kemi Bassey',
  'Zoë Martin',
  'Guest of Zoë Martin',
];
const seat = (n: number): Act => ({ act: 'seatHere', placeId: table(n) });

describe('who stands in Here now', () => {
  it('is everyone let in without a seat, whatever they replied, in the order they came', () => {
    expect(names(floorAt('here-now'))).toEqual(SEVEN);
    expect(hereIn(floorAt('here-now')).map((guest) => arrivedLine(english, guest))[0]).toBe(
      'Arrived at 17:52',
    );
  });

  it('is nobody outside check-in, with nobody in a chair, or for a member who may only view', () => {
    const { plan } = floorAt('here-now');
    const emptied = { ...plan!, guests: plan!.guests.map((guest) => ({ ...guest, seat: null })) };

    expect(names(floorOf(plan))).toEqual([]);
    expect(names(onTheDay(emptied))).toEqual([]);
    expect(names(floorAt('here-now-view'))).toEqual([]);
  });

  it('leaves Without a seat its own counts, and out of it a guest who replied Not coming', () => {
    expect(countsOf(floorAt('here-now').plan!).withoutSeat).toBe(
      countsOf(floorAt('plan').plan!).withoutSeat,
    );
    expect(countsOf(floorAt('here-now-walk-in').plan!).withoutSeat).toBe(0);
  });

  it('is left as it is by the search', () => {
    const searched = played(
      floorAt('here-now-picked'),
      { act: 'tray', open: true },
      { act: 'filter', filter: { search: 'Marta' } },
    );

    expect(names(searched)).toEqual(SEVEN);
    expect(searched.picked).toBe(guestId('Adebayo Ogunlesi'));
  });
});

describe('a pick in Here now', () => {
  it('takes those of the party who are here, and no other', () => {
    const alone = onTheDay(arrives(guestId('Inês Duarte'), '18:00')(WALKED_IN));
    const waiting = onTheDay(arrives(guestId('Adebayo Ogunlesi'), '18:00')(floorAt('plan').plan!));

    expect(words(floorAt('here-now-picked'))).toBe(
      'Now pick a table for Adebayo Ogunlesi and 1 guest.',
    );
    expect(words(played(waiting, pickHere('Adebayo Ogunlesi')))).toBe(
      'Now pick a table for Adebayo Ogunlesi.',
    );
    expect(names(alone)).toEqual(['Kemi Bassey']);
  });

  it('seats them together, whatever they replied, and Undo puts them back in their place', () => {
    const seated = played(floorAt('here-now-picked'), seat(6));

    expect(names(seated)).toEqual(SEVEN.filter((name) => !name.endsWith('Ogunlesi')));
    expect(names(played(seated, { act: 'undo' }))).toEqual(SEVEN);
    expect(words(played(onTheDay(), pickHere(HERE.NOT_COMING), seat(6)))).toBe(
      'Tobi Adeoye is at Table 6, seat 5.',
    );
  });

  it('asks where the table is short, and can seat only the one who was pressed', () => {
    const short = floorAt('here-now-short');

    expect(short.short).toMatchObject({ free: 1, party: 2 });
    expect(names(played(short, { act: 'seatJust', placeId: null }))).toContain('Funmi Ogunlesi');
    expect(names(played(short, { act: 'seatJust', placeId: null }))).not.toContain(
      'Adebayo Ogunlesi',
    );
  });

  it('offers on an iPad the tables with room for those who are here', () => {
    const { pad } = padStartOf('here-now-picked', 'en');

    expect(offering(pad).has(table(3))).toBe(true);
    expect(offering(pad).has(table(1))).toBe(false);
  });

  it('shows what each of them needs', () => {
    expect(pickedNeeds(floorAt('here-now-needs')).map(({ needs }) => needs)).toEqual([
      ['near_exit'],
      ['wheelchair_space'],
    ]);
  });
});

describe('a press on what has changed since', () => {
  it.each<[StateKey, string, boolean]>([
    ['here-now-taken', 'Someone just took that seat. Lucía Ortega is still without a seat.', true],
    ['here-now-has-seat', 'Kemi Bassey is at Table 7, seat 1.', false],
    [
      'here-now-not-coming',
      'Tobi Adeoye is not coming or is off the list, so they can’t have a seat.',
      false,
    ],
  ])('%s is refused in words, and the group is as it now is', (state, said, stays) => {
    const floor = floorAt(state);

    expect(words(floor)).toBe(said);
    expect(floor.picked != null).toBe(stays);
    expect(floor.plan).toBe(floor.server?.plan);
  });

  it('seats none of a party when one of them has a seat already', () => {
    const picked = floorAt('here-now-picked');
    const raced = elsewhere(picked, (plan) => ({
      ...plan,
      guests: plan.guests.map((guest) =>
        guest.fullName === 'Funmi Ogunlesi'
          ? { ...guest, seat: { kind: 'table' as const, id: table(7), seat: 1 } }
          : guest,
      ),
    }));

    expect(names(played(raced, seat(6)))).toEqual(
      SEVEN.filter((name) => !name.startsWith('Funmi')),
    );
  });
});

describe('another device', () => {
  it('adds an arrival at the end, and leaves the pick', () => {
    const before = floorAt('here-now-arrives');
    const after = live(before, startOf('here-now-arrives', 'en').live);

    expect(names(after)).toEqual([...SEVEN, 'Peter Igwe']);
    expect(after.picked).toBe(before.picked);
    expect(names(live(before, arrives(guestId('Peter Igwe'), '17:00')))).toEqual([
      ...SEVEN,
      'Peter Igwe',
    ]);
  });

  it('lets go of a pick whose guest it has seated', () => {
    const floor = live(
      played(floorAt('here-now-last'), pickHere(HERE.WALK_IN)),
      startOf('here-now-last', 'en').live,
    );

    expect(names(floor)).toEqual([]);
    expect(words(floor)).toBe('Kemi Bassey is at Table 9, seat 9.');
  });

  it('is not heard offline, and is once back', () => {
    const offline = played(floorAt('here-now-last'), { act: 'online', online: false });
    const heard = live(offline, startOf('here-now-last', 'en').live);

    expect(names(heard)).toEqual(['Kemi Bassey']);
    expect(played(heard, pickHere(HERE.WALK_IN)).picked).toBeNull();
    expect(names(played(heard, { act: 'online', online: true }))).toEqual([]);
  });

  it.each<[PadKey, Pad['view'], number]>([
    ['here-now-tables-first', 'tables', 1],
    ['here-now-list-last', 'list', 0],
  ])('%s leaves the view that is open', (state, view, after) => {
    const { pad, start } = padStartOf(state, 'en');
    const now = padActed(pad, { act: 'live', change: start.live! });

    expect(hereIn(pad.floor)).toHaveLength(1 - after);
    expect(now.view).toBe(view);
    expect(hereIn(now.floor)).toHaveLength(after);
  });
});

it('drops one guest from Here now, not the party they are waiting with', () => {
  const { pad } = padStartOf('here-now', 'en');
  const zoe = guestId('Zoë Martin');
  const drop = (here: boolean) =>
    padActed(pad, { pad: 'drop', guestId: zoe, on: { kind: 'floor' }, here }).floor;

  expect(drop(true).fromHere).toBe(true);
  expect(drop(false).fromHere).toBe(false);
  expect(hereId(LUCIA)).toBe(guestId(LUCIA));
});

it('heads the group in the words settled for each language, with the count', () => {
  expect(LANGUAGES.map((one) => story(speechIn(one).t, 'hereNow', { count: 7 }))).toEqual([
    'Here now · 7',
    'Ya en el evento · 7',
    'Déjà sur place · 7',
    'Já no local · 7',
  ]);
});
