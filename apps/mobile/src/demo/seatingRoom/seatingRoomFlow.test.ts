import { describe, expect, it } from 'vitest';

import { barOf } from './seatingRoomBar.ts';
import { type Act, type Floor, acted, answered } from './seatingRoomFlow.ts';
import { PRESETS, countsOf, deskOf, startedPlan, unseatGuest } from './seatingRoomRules.ts';
import {
  COLLEAGUES_ROOM,
  GUESTS,
  ROW,
  SINGLE,
  WEDDING,
  WITH_ROW_AND_SEAT,
  guestId,
  phonePlan,
  table,
} from './seatingRoomSample.ts';
import { elsewhere, floorOf, played, startOf, without } from './seatingRoomStates.ts';
import { seat, seatOf } from './seatingRoomTesting.ts';
import { speechIn } from './seatingRoomWords.ts';

const named = (n: number) => `Table ${n}`;
const sent = (floor: Floor, ...acts: readonly Act[]) => acts.reduce(acted, floor);
const back = (floor: Floor) => answered(floor, named);
const planOf = ({ plan }: Floor) => plan!;
const amaka = guestId('Amaka Eze');
const marta = guestId('Marta Silva');
const adebayo = guestId('Adebayo Ogunlesi');
const RETRY: Act = { act: 'retry' };
const size: Act = { act: 'draft', draft: { width: '10', length: '15' } };
const START: Act = { act: 'start', locale: 'en' };

describe('a party picked, then the last chair in a table’s Seats', () => {
  const asked = played(
    startOf('party-short', 'en').floor,
    { act: 'seats', placeId: table(3) },
    { act: 'seatAt', chair: { kind: 'table', id: table(3), seat: 10 } },
  );

  it('is asked over those chairs, and Cancel seats nobody', () => {
    expect(asked).toMatchObject({ short: { free: 1, party: 2 }, sheet: { placeId: table(3) } });
    const kept = played(asked, { act: 'notJust' });
    expect(kept).toMatchObject({ short: null, picked: null, sheet: { placeId: table(3) } });
    expect(kept.plan).toBe(asked.plan);
  });

  it('seats the one in that chair on Seat just', () => {
    const just = played(asked, { act: 'seatJust', placeId: null });
    expect(seatOf(planOf(just), 'Adebayo Ogunlesi')).toBe(`${table(3)} 10`);
    expect(just).toMatchObject({ short: null, said: { kind: 'seated' } });
  });
});

describe('a save whose answer was lost', () => {
  it('adds one table, however often it is sent again', () => {
    const lost = startOf('table-failed', 'en').floor;
    expect(planOf(lost).tables).toHaveLength(3);
    const again = back(sent(lost, RETRY));
    expect(planOf(again).tables).toHaveLength(4);
    expect(again.sheet).toBeNull();
    expect(again.said).toMatchObject({ kind: 'added' });
  });

  const adds = (shape: 'round' | 'rectangular'): Act => ({ act: 'add', shape });
  const shapesOf = (floor: Floor) => planOf(floor).tables.map(({ shape }) => shape);

  it('adds one table when the same shape is pressed instead of Try again', () => {
    const lost = startOf('table-failed', 'en').floor;
    const again = played(lost, adds('round'));
    expect(shapesOf(again)).toEqual(['round', 'round', 'round', 'round']);
    expect(again).toMatchObject({ sheet: null, said: { kind: 'added' } });
  });

  it('adds a different shape as a table of its own, beside the one that had gone through', () => {
    const lost = startOf('table-failed', 'en').floor;
    const other = played(lost, adds('rectangular'));
    expect(shapesOf(other)).toEqual(['round', 'round', 'round', 'round', 'rectangular']);
  });

  it('keeps the failed save when the shape is pressed without a connection', () => {
    const lost = played(startOf('table-failed', 'en').floor, { act: 'online', online: false });
    const back = played(lost, adds('round'), { act: 'online', online: true }, adds('round'));
    expect(planOf(back).tables).toHaveLength(4);
  });

  describe('for Seat here', () => {
    const here = (n: number): Act => ({ act: 'seatHere', placeId: table(n) });
    const lost = played({ ...startOf('picked', 'en').floor, mishap: 'lost' }, here(3));

    it('leaves the guest in the same chair when it is pressed again, and Undo without one', () => {
      expect(lost).toMatchObject({ picked: amaka, failed: { save: { kind: 'seat' } } });
      expect(seatOf(planOf(lost), 'Amaka Eze')).toBeNull();
      const again = played(lost, here(3));
      expect(seatOf(planOf(again), 'Amaka Eze')).toBe(`${table(3)} 9`);
      expect(seatOf(planOf(played(again, { act: 'undo' })), 'Amaka Eze')).toBeNull();
    });

    it('seats them at a different table when that one is pressed', () => {
      const other = played(lost, here(7));
      expect(seatOf(planOf(other), 'Amaka Eze')).toBe(`${table(7)} 1`);
    });
  });

  it('seats once when the guest is picked again for the chair that was chosen first', () => {
    const again = played(startOf('chair-failed', 'en').floor, { act: 'pick', guestId: amaka });
    expect(seatOf(planOf(again), 'Amaka Eze')).toBe(`${table(3)} 9`);
    expect(again.said).toMatchObject({ kind: 'seated' });
  });

  it('seats once in the chair that was chosen, and one Undo takes it back', () => {
    const again = back(sent(startOf('chair-failed', 'en').floor, RETRY));
    expect(seatOf(planOf(again), 'Amaka Eze')).toBe(`${table(3)} 9`);
    expect(again).toMatchObject({ failed: null, picked: null, chair: null });
    const undone = played(again, { act: 'undo' });
    expect(seatOf(planOf(undone), 'Amaka Eze')).toBeNull();
  });

  it('is found saved when the connection comes back', () => {
    const lost = startOf('chair-failed', 'en').floor;
    const online = played(lost, { act: 'online', online: false }, { act: 'online', online: true });
    expect(online.failed).toBeNull();
    expect(online.said).toMatchObject({ kind: 'seated' });
  });

  it('opens the plan that was started, and calls it nobody else’s', () => {
    const lost = played(floorOf(null, { mishap: 'lost' }), { act: 'startPlan' }, size, START);
    expect(lost.plan).toBeNull();
    const again = played(lost, START);
    expect(planOf(again)).toMatchObject({ widthCm: 1000, lengthCm: 1500 });
    expect(again.said).toBeNull();
  });
});

describe('a save that failed', () => {
  it('keeps the form and its sizes, then starts', () => {
    const { floor } = startOf('start-failed', 'en');
    expect(floor.sheet).toMatchObject({ kind: 'start', draft: { width: '10', length: '15' } });
    expect(planOf(played(floor, START)).roomName).toBe('Main hall');
  });

  it.each<[string, Act, object]>([
    [
      'typed over',
      { act: 'draft', draft: { name: 'Annexe', width: '12', length: '20' } },
      { roomName: 'Annexe', widthCm: 1200, lengthCm: 2000 },
    ],
    [
      'filled from a preset',
      { act: 'preset', preset: PRESETS[0], written: (cm) => String(cm / 100) },
      { roomName: 'Main hall', widthCm: 600, lengthCm: 800 },
    ],
  ])('starts the room as it was %s since', (_, change, room) => {
    const { floor } = startOf('start-failed', 'en');
    expect(planOf(played(floor, change, START))).toMatchObject(room);
  });

  it('opens the plan the first try had saved, though the form was changed since', () => {
    const lost = played(floorOf(null, { mishap: 'lost' }), { act: 'startPlan' }, size, START);
    const again = played(lost, { act: 'draft', draft: { width: '12' } }, START);
    expect(planOf(again).widthCm).toBe(1000);
    expect(again.said).toEqual({ kind: 'startedFirst' });
  });

  it('cannot be cancelled once it is on its way', () => {
    const saving = sent(startOf('seat-failed', 'en').floor, RETRY);
    expect(sent(saving, { act: 'cancel' })).toBe(saving);
    const swapping = sent(startOf('swap', 'en').floor, { act: 'swap' });
    expect(sent(swapping, { act: 'keep' })).toBe(swapping);
  });

  it('cannot be sent twice at once', () => {
    const once = sent(startOf('seat-failed', 'en').floor, RETRY);
    expect(sent(once, RETRY)).toBe(once);
    expect(planOf(back(once)).guests.filter(({ seat }) => seat?.id === table(3))).toHaveLength(9);
  });

  it('is let go by Cancel, with the pick, and nothing is sent', () => {
    const { floor } = startOf('chair-failed', 'en');
    const dropped = sent(floor, { act: 'cancel' });
    expect(dropped).toMatchObject({ failed: null, picked: null, chair: null, marks: [] });
    expect(dropped.sending).toBeNull();
    expect(dropped.asked).toBe(floor.asked);
  });

  it('says somebody took the chair, when a retry finds it taken', () => {
    const { floor } = startOf('seat-failed', 'en');
    const onChair = played(
      floor,
      { act: 'cancel' },
      { act: 'seats', placeId: table(3) },
      {
        act: 'seatAGuest',
        seat: 9,
      },
    );
    const failed = played({ ...onChair, mishap: 'fails' }, { act: 'pick', guestId: amaka });
    const taken = elsewhere(failed, (plan) => seat(plan, 'Adaora Nnamdi', table(3), 9));
    const again = back(sent(taken, RETRY));
    expect(again).toMatchObject({ said: { kind: 'race' }, picked: amaka, sheet: null });
    expect(seatOf(planOf(again), 'Amaka Eze')).toBeNull();
  });
});

describe('an empty chair first', () => {
  it('takes one guest, and comes back to Seats with the chair marked', () => {
    const { floor } = startOf('chair-picked', 'en');
    const seated = played(floor, { act: 'pick', guestId: amaka });
    expect(seatOf(planOf(seated), 'Amaka Eze')).toBe(`${table(3)} 9`);
    expect(seated.sheet).toMatchObject({ kind: 'seats', placeId: table(3) });
  });

  it('asks before it seats one of a party in the last chair', () => {
    const { floor } = startOf('last-chair', 'en');
    const asked = played(floor, { act: 'pick', guestId: adebayo });
    expect(asked.short).toMatchObject({ free: 1, party: 2 });
    expect(countsOf(planOf(asked)).withoutSeat).toBe(39);
    const kept = played(asked, { act: 'notJust' });
    expect(kept).toMatchObject({ short: null, picked: null, chair: { seat: 10 } });
    expect(kept.plan).toBe(asked.plan);
    const just = played(asked, { act: 'seatJust', placeId: null });
    expect(seatOf(planOf(just), 'Adebayo Ogunlesi')).toBe(`${table(3)} 10`);
    expect(countsOf(planOf(just)).withoutSeat).toBe(38);
  });
});

describe('a pick and what the list shows', () => {
  const search = (typed: string): Act => ({ act: 'filter', filter: { search: typed } });

  it('stays while the guest is still listed, and goes when a search or a group leaves them out', () => {
    const picked = played(floorOf(WEDDING), search('Amaka'), { act: 'pick', guestId: amaka });
    expect(played(picked, search('')).picked).toBe(amaka);
    expect(played(picked, search('Adebayo'))).toMatchObject({ picked: null, said: null });
    expect(
      played(picked, search(''), { act: 'filter', filter: { groups: ['Work'] } }).picked,
    ).toBeNull();
  });

  it('goes with the switch that brought them in', () => {
    const { floor } = startOf('needs', 'en');
    expect(played(floor, { act: 'filter', filter: { unsure: false } }).picked).toBeNull();
  });

  it('keeps the chair that was chosen first', () => {
    const { floor } = startOf('chair-picked', 'en');
    expect(played(floor, search('Marta')).chair).toMatchObject({ seat: 9 });
  });
});

describe('without the right, or the connection', () => {
  const presses: Act[] = [
    { act: 'pick', guestId: amaka },
    { act: 'openAdd' },
    { act: 'move', guestId: marta },
    { act: 'unseat', guestId: marta },
  ];

  it.each([
    ['view', startOf('view', 'en').floor],
    ['offline', startOf('offline', 'en').floor],
  ])('%s changes nothing', (_name, floor) => {
    for (const press of presses) {
      const now = played(floor, press);
      expect(now.plan).toBe(floor.plan);
      expect(now).toMatchObject({ picked: null, sheet: null, sending: null });
    }
  });

  it('keeps the form while the connection is gone, and starts once it is back', () => {
    const { floor } = startOf('start-offline', 'en');
    expect(played(floor, START).sheet).toEqual(floor.sheet);
    const online = played(floor, { act: 'online', online: true }, START);
    expect(planOf(online).widthCm).toBe(1000);
  });
});

describe('what a colleague did meanwhile', () => {
  it('opens the plan that was already there', () => {
    const server = deskOf(startedPlan('theirs', COLLEAGUES_ROOM, GUESTS));
    const joined = played(floorOf(null, { server }), { act: 'startPlan' }, size, START);
    expect(planOf(joined)).toMatchObject({ roomName: 'Garden room', widthCm: 2000 });
    expect(joined.said).toEqual({ kind: 'startedFirst' });
  });

  it('puts a new table where the plan as it stands now has room', () => {
    const adding = played(floorOf(phonePlan(1)), { act: 'openAdd' });
    const filled = elsewhere(adding, () => phonePlan(3));
    const added = played(filled, { act: 'add', shape: 'round' });
    expect(planOf(added).tables.map(({ name }) => name)).toEqual([
      'Table 1',
      'Table 2',
      'Table 3',
      'Table 4',
    ]);
  });

  it('lets go of a pick they seated, and says where', () => {
    const picked = played(floorOf(WEDDING), { act: 'pick', guestId: amaka });
    const seated = elsewhere(picked, (plan) => seat(plan, 'Amaka Eze', table(7)));
    const now = acted(seated, { act: 'online', online: true });
    expect(now).toMatchObject({ picked: null, said: { kind: 'seatedElsewhere' } });
  });
});

it('keeps a guest picked by Move to… when a colleague takes them out of their seat', () => {
  const moving = played(
    floorOf(WEDDING),
    { act: 'seats', placeId: table(3) },
    { act: 'move', guestId: marta },
    { act: 'online', online: false },
  );
  const unseated = elsewhere(moving, (plan) => unseatGuest(plan, marta).plan);
  const online = played(unseated, { act: 'online', online: true });
  expect(seatOf(planOf(online), 'Marta Silva')).toBeNull();
  expect(online).toMatchObject({ picked: marta, said: null });
  const seated = played(online, { act: 'seatHere', placeId: table(7) });
  expect(seatOf(planOf(seated), 'Marta Silva')).toBe(`${table(7)} 1`);
});

describe('a guest a colleague took off the guest list', () => {
  const goes = (floor: Floor, name = 'Amaka Eze') => elsewhere(floor, without(name));
  const reconnects = (floor: Floor) =>
    played(floor, { act: 'online', online: false }, { act: 'online', online: true });
  const words = (floor: Floor) => barOf(speechIn('en'), floor)?.words;
  const GONE = 'Amaka Eze is no longer on the guest list.';
  const NOTHING_HELD = { picked: null, chair: null, failed: null, short: null, swap: null };
  const picked = startOf('picked', 'en').floor;
  const failed = startOf('seat-failed', 'en').floor;
  const lost = startOf('chair-failed', 'en').floor;
  const here: Act = { act: 'seatHere', placeId: table(3) };

  it.each<[string, Floor]>([
    ['a pick, on reconnect', reconnects(goes(picked))],
    ['a seat not saved, on reconnect', reconnects(goes(failed))],
    ['a seat whose answer was lost, on reconnect', reconnects(goes(lost))],
    ['Try again', played(goes(failed), RETRY)],
    ['Try again after a lost answer', played(goes(lost), RETRY)],
    ['Seat here', played(goes(picked), here)],
  ])('is named and let go: %s', (_, floor) => {
    expect(words(floor)).toBe(GONE);
    expect(floor).toMatchObject(NOTHING_HELD);
  });

  it('is named when Unseat finds them gone', () => {
    const seats = played(floorOf(WEDDING), { act: 'seats', placeId: table(3) });
    const unseated = played(goes(seats, 'Marta Silva'), { act: 'unseat', guestId: marta });
    expect(words(unseated)).toBe('Marta Silva is no longer on the guest list.');
  });

  it.each<[string, (floor: Floor) => Floor]>([
    ['on reconnect', reconnects],
    ['on Swap', (floor) => played(floor, { act: 'swap' })],
  ])('drops the swap and keeps the other one picked, %s', (_, then) => {
    const asked = played(
      picked,
      { act: 'seats', placeId: table(3) },
      { act: 'askSwap', otherId: marta },
    );
    const now = then(goes(asked, 'Marta Silva'));
    expect(words(now)).toBe('Marta Silva is no longer on the guest list.');
    expect(now).toMatchObject({ swap: null, picked: amaka });
  });

  const seated = played(picked, here);
  const swapped = played(
    picked,
    { act: 'seats', placeId: table(3) },
    { act: 'askSwap', otherId: marta },
    { act: 'swap' },
  );
  const unseated = played(seated, { act: 'unseat', guestId: amaka });
  const showsAnother: Act = { act: 'showSeat', guestId: adebayo };

  it.each<[string, string, Floor]>([
    ['a seat', 'seated', seated],
    ['a swap', 'swapped', swapped],
    ['Unseat', 'unseated', unseated],
  ])('takes the result of %s off the bar, with its Undo', (_, kind, floor) => {
    expect(floor.said).toMatchObject({ kind });
    expect(barOf(speechIn('en'), reconnects(goes(floor)))).toBeNull();
    expect(barOf(speechIn('en'), played(goes(floor), showsAnother))).toBeNull();
  });

  it('leaves a result about somebody else on the bar', () => {
    expect(reconnects(goes(seated, 'Marta Silva')).said).toBe(seated.said);
  });

  it('is not said of a guest who is still on it', () => {
    expect(reconnects(goes(picked, 'Marta Silva'))).toMatchObject({ picked: amaka, said: null });
  });
});

describe('adding tables', () => {
  it('starts with a name nobody has, after one is added and lost', () => {
    const first = played(
      startOf('empty', 'en').floor,
      { act: 'openAdd' },
      { act: 'add', shape: 'round' },
    );
    const second = played(first, { act: 'openAdd' }, { act: 'add', shape: 'cocktail' });
    expect(planOf(second).tables.map(({ id }) => id)).toHaveLength(2);
    expect(new Set(planOf(second).tables.map(({ id }) => id)).size).toBe(2);
    expect(second.tab).toBe('space');
  });

  it('keeps the shapes open, and the plan as it was, when one does not fit', () => {
    const { floor } = startOf('no-fit', 'en');
    expect(floor.sheet).toEqual({ kind: 'add', failed: null, noFit: true });
    expect(planOf(floor).tables).toHaveLength(1);
  });
});

it('moves a seated guest, and only them, by Move to… and Seat here', () => {
  const moving = played(
    floorOf(WEDDING),
    { act: 'seats', placeId: table(3) },
    {
      act: 'move',
      guestId: marta,
    },
  );
  expect(moving).toMatchObject({ sheet: null, picked: marta });
  const moved = played(moving, { act: 'seatHere', placeId: table(7) });
  expect(seatOf(planOf(moved), 'Marta Silva')).toBe(`${table(7)} 1`);
  expect(countsOf(planOf(moved)).seated).toBe(countsOf(WEDDING).seated);
});

it('puts a chair out of use, and refuses one somebody is in', () => {
  const seats = played(floorOf(WEDDING), { act: 'seats', placeId: table(3) });
  const free = countsOf(WEDDING).free;
  const out = played(seats, { act: 'mark', seat: 9 });
  expect(countsOf(planOf(out)).free).toBe(free - 1);
  expect(countsOf(planOf(played(out, { act: 'mark', seat: 9 }))).free).toBe(free);
  expect(played(seats, { act: 'mark', seat: 4 }).said).toEqual({ kind: 'inUse', guestId: marta });
});

it.each([
  ['a row', ROW, 5, 1],
  ['a single seat', SINGLE, 1, 1],
])('puts a chair in %s out of use once nobody is in it', (_, placeId, seatN, occupied) => {
  const plan =
    placeId === SINGLE
      ? unseatGuest(WITH_ROW_AND_SEAT, guestId('Kosi Nnamdi')).plan
      : WITH_ROW_AND_SEAT;
  const mark = (on: typeof plan, n: number) =>
    played(floorOf(on), { act: 'seats', placeId }, { act: 'mark', seat: n });
  expect(countsOf(planOf(mark(plan, seatN))).free).toBe(countsOf(plan).free - 1);
  expect(mark(WITH_ROW_AND_SEAT, occupied).said).toMatchObject({ kind: 'inUse' });
});

describe('a swap', () => {
  const picking = played(
    floorOf(WEDDING),
    { act: 'tray', open: true },
    { act: 'pick', guestId: amaka },
    { act: 'seats', placeId: table(3) },
    { act: 'askSwap', otherId: marta },
  );

  it('gives a guest without a seat the chair, and the other one goes without', () => {
    const { plan, said, picked } = played(picking, { act: 'swap' });
    expect(seatOf(plan!, 'Amaka Eze')).toBe(`${table(3)} 4`);
    expect(seatOf(plan!, 'Marta Silva')).toBeNull();
    expect(said).toMatchObject({ kind: 'swapped', first: marta, second: amaka });
    expect(picked).toBeNull();
  });

  it('moves nobody when either chair changed meanwhile, and keeps the pick', () => {
    const moved = elsewhere(picking, (plan) => seat(plan, 'Marta Silva', table(5), 9));
    const { plan, said, picked } = played(moved, { act: 'swap' });
    expect(seatOf(plan!, 'Marta Silva')).toBe(`${table(5)} 9`);
    expect(seatOf(plan!, 'Amaka Eze')).toBeNull();
    expect(said).toEqual({ kind: 'race', guestId: amaka });
    expect(picked).toBe(amaka);
  });
});

describe('while there is no connection', () => {
  const offline = (floor: Floor) => played(floor, { act: 'online', online: false });
  const chair = { kind: 'table', id: table(3), seat: 10 } as const;
  const picked = startOf('picked', 'en').floor;
  const moving = startOf('swap', 'en').floor;
  const inSeats = startOf('empty-chair', 'en').floor;
  const adding = startOf('add', 'en').floor;

  it.each<[string, Floor, Act]>([
    ['a table', adding, { act: 'add', shape: 'round' }],
    ['a pick', { ...picked, picked: null }, { act: 'pick', guestId: amaka }],
    ['Seat here', picked, { act: 'seatHere', placeId: table(3) }],
    ['Seat here at one chair', picked, { act: 'seatAt', chair }],
    ['Seat just', picked, { act: 'seatJust', placeId: table(3) }],
    ['Seat a guest', inSeats, { act: 'seatAGuest', seat: 10 }],
    ['Move to', inSeats, { act: 'move', guestId: marta }],
    ['Unseat', inSeats, { act: 'unseat', guestId: marta }],
    ['Mark unusable', inSeats, { act: 'mark', seat: 10 }],
    ['the question before a swap', { ...moving, swap: null }, { act: 'askSwap', otherId: marta }],
    ['Swap', moving, { act: 'swap' }],
    ['Undo', startOf('seated', 'en').floor, { act: 'undo' }],
    ['Try again', startOf('seat-failed', 'en').floor, RETRY],
  ])('%s changes nothing', (_, floor, act) => {
    const before = offline(floor);
    const after = acted(before, act);

    expect(after).toMatchObject({
      sending: null,
      picked: before.picked,
      chair: before.chair,
      swap: before.swap,
    });
    expect(back(after).server?.plan).toBe(before.server?.plan);
    expect(acted(floor, act)).not.toEqual(floor);
  });
});
