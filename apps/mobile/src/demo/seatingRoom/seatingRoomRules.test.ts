import { type SeatingPlan, type SingleSeat, TABLE_SHAPES } from '@soirely/api-client';
import { guestOf, pickedParty, seatedAt } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { fieldText } from '../../kit/seatingArrange.ts';
import { fitting } from '../../kit/seatingActs.ts';
import { listRows, tabRows } from '../../kit/seatingList.ts';
import {
  type Answer,
  type Done,
  PRESETS,
  type Placement,
  accessCues,
  addTable,
  changeTable,
  clearSeats,
  countsOf,
  deleteTable,
  deskOf,
  duplicateTable,
  findGuests,
  firstWithRoom,
  lastFreeChair,
  nearestFree,
  placementStands,
  readRoom,
  received,
  resizeRoom,
  scrollForPick,
  seatGuest,
  seatsNeeded,
  startedPlan,
  swapGuests,
  undoMoves,
  unseatGuest,
  withPreset,
} from './seatingRoomRules.ts';
import {
  ALL_RIGHTS,
  EVERYONE_SEATED,
  FULL_ROOM,
  NEEDS_LEAD,
  SAVED_NEEDS,
  SMALL_ROOM,
  TOP,
  WEDDING,
  companionId,
  crowd,
  guestId,
  onPhone,
  phonePlan,
  table,
} from './seatingRoomSample.ts';

function ok(answer: Answer): Done {
  if (answer.kind !== 'done') throw new Error(`refused: ${answer.kind}`);

  return answer;
}

const placing = (name: string, placeId: string, chair: number | null = null): Placement => ({
  guestId: guestId(name),
  placeId,
  chair,
  alone: false,
});
const seat = (plan: SeatingPlan, name: string, placeId: string, chair: number | null = null) =>
  ok(seatGuest(plan, placing(name, placeId, chair))).plan;
const seatOf = (plan: SeatingPlan, name: string) => {
  const at = guestOf(plan, guestId(name))?.seat;

  return at == null ? null : `${at.id} ${at.seat}`;
};
const seatsOfMoves = (answer: Done) => answer.moves.map((move) => move.to?.seat);
const party = (plan: SeatingPlan, name: string) => pickedParty(plan, guestId(name))!;

describe('counts', () => {
  it('counts a held chair once, as seated and never as free', () => {
    const plan = seat(WEDDING, 'Alhaji Musa Bello', table(7));

    expect(countsOf(plan)).toMatchObject({
      seated: 58,
      withoutSeat: 38,
      taken: 55,
      held: 3,
      free: 49,
    });
  });

  it('leaves the undecided out of who is coming, and keeps the chair they take', () => {
    const plan = seat(WEDDING, 'Ayo Balogun', table(7));

    expect(countsOf(plan)).toMatchObject({
      coming: 96,
      seated: 56,
      withoutSeat: 40,
      undecided: 30,
      taken: 55,
    });
  });

  it('needs no more seats once the free ones are enough', () => {
    expect(seatsNeeded(countsOf(WEDDING))).toBe(0);
    expect(seatsNeeded(countsOf(EVERYONE_SEATED))).toBe(0);
    expect(seatsNeeded({ ...countsOf(WEDDING), withoutSeat: 96, free: 30 })).toBe(66);
  });
});

describe('Find a guest', () => {
  const found = (search: string, unsure = false, plan = WEDDING) => {
    const both = findGuests(plan, search, unsure);

    return both == null ? null : [both.seated.length, both.waitingPeople];
  };

  it('is not a search until a name is typed', () => {
    expect(found('')).toBeNull();
    expect(found('  ')).toBeNull();
  });

  it('answers with both groups, zero kept', () => {
    expect(found('Marta')).toEqual([1, 0]);
    expect(found('Obi')).toEqual([1, 1]);
    expect(found('Xavier')).toEqual([0, 0]);
    expect(found('jide')).toEqual([0, 1]);
  });

  it('counts a party’s people, and the undecided only when asked', () => {
    expect(found('Williams')).toEqual([0, 0]);
    expect(found('Williams', true)).toEqual([0, 2]);
    expect(found('ines')).toEqual([0, 2]);
  });

  it('moves a guest between the groups when a colleague unseats them', () => {
    const { plan } = unseatGuest(WEDDING, guestId('Marta Silva'));

    expect(found('Marta', false, plan)).toEqual([0, 1]);
    expect(countsOf(plan).withoutSeat).toBe(41);
  });

  it('never names whose companion a held chair is for', () => {
    const heldFor = companionId('Samuel Boateng');
    const guests = WEDDING.guests.map((guest) =>
      guest.id === heldFor ? { ...guest, household: 'Samuel Boateng' } : guest,
    );

    expect(found('Samuel', false, { ...WEDDING, guests })).toEqual([1, 0]);
  });

  it.each([500, 1000])('finds one guest of %i in their own chair', (people) => {
    const plan = crowd(people);
    const last = plan.guests
      .filter((guest) => guest.seat != null && guest.fullName != null)
      .at(-1)!;
    const [first] = findGuests(plan, last.fullName!, false)!.seated;

    expect(first?.id).toBe(last.id);
    expect(seatedAt(plan, first!.seat!.id, first!.seat!.seat)?.id).toBe(last.id);
  });
});

describe('the first table with room', () => {
  const rows = tabRows(listRows(WEDDING), 'space');

  it('takes the whole party', () => {
    expect(firstWithRoom(rows, party(WEDDING, 'Amaka Eze'))?.id).toBe(TOP);
    const { plan } = ok(seatGuest(WEDDING, placing('Amaka Eze', TOP)));
    const pair = party(plan, 'Adebayo Ogunlesi');

    expect(firstWithRoom(listRows(plan), pair)?.id).toBe(table(3));
    expect(fitting(listRows(plan), pair)).not.toContain(TOP);
  });

  it('is the first with any free chair when none takes them all', () => {
    const plan = PEOPLE_AT_TABLE_9.reduce(
      (now, name) => seat(now, name, table(9)),
      ok(changeTable(WEDDING, table(9), { unusableSeats: [] })).plan,
    );
    const only = listRows(plan).filter((row) => row.id === table(1) || row.id === table(9));

    expect(only.find((row) => row.id === table(9))?.free).toBe(1);
    expect(firstWithRoom(only, party(plan, 'Inês Duarte'))?.id).toBe(table(9));
    expect(firstWithRoom(only.slice(0, 1), party(plan, 'Inês Duarte'))).toBeNull();
  });
});

const PEOPLE_AT_TABLE_9 = [
  'Amaka Eze',
  'Anjali Mehta',
  'Ayodele Fashola',
  'Ifeanyi Obi',
  'Imani Njoroge',
  'Isabel Carvalho',
  'Jide Akintola',
  'João Almeida',
  'Kosi Nnamdi',
];

describe('the scroll after a pick', () => {
  const seen = { top: 100, bottom: 600 };

  it('goes just far enough for the table’s whole Seat here', () => {
    const to = scrollForPick({
      offset: 0,
      seen,
      picked: { top: 300, bottom: 360 },
      target: { top: 560, bottom: 640 },
    });

    expect(to).toBe(40);
  });

  it('goes further when the keyboard takes more of the screen', () => {
    const to = scrollForPick({
      offset: 0,
      seen: { top: 100, bottom: 450 },
      picked: { top: 300, bottom: 360 },
      target: { top: 560, bottom: 640 },
    });

    expect(to).toBe(190);
  });

  it('stays when the table already shows, or no table has a chair', () => {
    const picked = { top: 300, bottom: 360 };

    expect(
      scrollForPick({ offset: 0, seen, picked, target: { top: 500, bottom: 600 } }),
    ).toBeNull();
    expect(scrollForPick({ offset: 0, seen, picked, target: null })).toBeNull();
  });

  it('stays rather than push the picked row out, notes and all', () => {
    const target = { top: 900, bottom: 960 };

    expect(scrollForPick({ offset: 0, seen, picked: { top: 460, bottom: 560 }, target })).toBe(360);
    expect(
      scrollForPick({ offset: 0, seen, picked: { top: 459, bottom: 560 }, target }),
    ).toBeNull();
  });
});

describe('seating', () => {
  it('takes the first chairs side by side, and says when there are none', () => {
    const together = ok(seatGuest(WEDDING, placing('Adebayo Ogunlesi', table(5))));
    expect([seatsOfMoves(together), together.apart]).toEqual([[9, 10], false]);

    const four = ['Adaora Nnamdi', 'Anjali Mehta', 'Ayodele Fashola', 'Ifeanyi Obi'];
    const chairs = [6, 7, 9, 10];
    const plan = four.reduce((now, name, at) => seat(now, name, table(6), chairs[at]), WEDDING);
    const apart = ok(seatGuest(plan, placing('Alhaji Musa Bello', table(6))));
    expect([seatsOfMoves(apart), apart.apart]).toEqual([[5, 8], true]);
  });

  it('starts from a chosen chair and goes on round the table', () => {
    const chosen = ok(seatGuest(WEDDING, placing('Adebayo Ogunlesi', table(7), 10)));
    expect([seatsOfMoves(chosen), chosen.apart]).toEqual([[10, 1], false]);

    const past = ok(seatGuest(WEDDING, placing('Adebayo Ogunlesi', table(10), 9)));
    expect([seatsOfMoves(past), past.apart]).toEqual([[9, 1], true]);
  });

  it('opens the choice at a table one seat short, and seats just the one asked for', () => {
    const plan = seat(WEDDING, 'Amaka Eze', table(3), 9);
    const pair = placing('Adebayo Ogunlesi', table(3), 10);

    expect(lastFreeChair(plan, { kind: 'table', id: table(3), seat: 10 })).toBe(true);
    expect(lastFreeChair(WEDDING, { kind: 'table', id: table(3), seat: 10 })).toBe(false);
    expect(seatGuest(plan, pair)).toEqual({ kind: 'short', free: 1, party: 2 });
    const just = ok(seatGuest(plan, { ...pair, alone: true }));
    expect(seatOf(just.plan, 'Adebayo Ogunlesi')).toBe(`${table(3)} 10`);
    expect(seatOf(just.plan, 'Funmi Ogunlesi')).toBeNull();
  });

  it('gives no other chair for one somebody has, one held, or one unusable', () => {
    for (const [placeId, chair] of [
      [table(3), 4],
      [table(5), 8],
      [table(10), 10],
    ] as const)
      expect(seatGuest(WEDDING, placing('Amaka Eze', placeId, chair)).kind).toBe('taken');
    expect(seatGuest(WEDDING, placing('Amaka Eze', table(1)))).toEqual({ kind: 'full' });
  });

  it('moves a seated guest on their own', () => {
    const moved = ok(seatGuest(WEDDING, placing('Samuel Boateng', table(7))));

    expect(moved.moves).toHaveLength(1);
    expect(listRows(moved.plan).find((row) => row.id === table(2))?.taken).toBe(9);
  });

  it('keeps a held chair where it is when others sit down', () => {
    const plan = seat(WEDDING, 'Adebayo Ogunlesi', table(5));

    expect(seatedAt(plan, table(5), 8)).toMatchObject({ fullName: null });
  });

  it('clears a kept pick once its chair or its guest has gone', () => {
    const pick = placing('Amaka Eze', table(3), 9);

    expect(placementStands(WEDDING, pick, null)).toBe(true);
    expect(placementStands(seat(WEDDING, 'Adaora Nnamdi', table(3), 9), pick, null)).toBe(false);
    expect(placementStands(seat(WEDDING, 'Amaka Eze', table(7)), pick, null)).toBe(false);
  });
});

describe('a swap and its Undo', () => {
  const swapped = ok(swapGuests(WEDDING, guestId('Marta Silva'), guestId('Halima Yusuf')));

  it('changes the two chairs over, and Undo puts back exactly those', () => {
    expect(seatOf(swapped.plan, 'Marta Silva')).toBe(`${table(5)} 1`);
    expect(seatOf(swapped.plan, 'Halima Yusuf')).toBe(`${table(3)} 4`);
    expect(ok(undoMoves(swapped.plan, swapped.moves)).plan.guests).toEqual(WEDDING.guests);
  });

  it('undoes nothing once a colleague has moved one of them', () => {
    const plan = seat(swapped.plan, 'Marta Silva', table(5), 9);

    expect(undoMoves(plan, swapped.moves)).toEqual({ kind: 'stale' });
    expect(seatOf(plan, 'Halima Yusuf')).toBe(`${table(3)} 4`);
  });

  it('undoes nothing once an old chair is somebody’s or unusable', () => {
    const moved = ok(seatGuest(WEDDING, placing('Marta Silva', table(7))));
    const taken = seat(moved.plan, 'Amaka Eze', table(3), 4);
    const unusable = ok(changeTable(moved.plan, table(3), { unusableSeats: [4] })).plan;

    expect(undoMoves(taken, moved.moves)).toEqual({ kind: 'stale' });
    expect(undoMoves(unusable, moved.moves)).toEqual({ kind: 'stale' });
  });

  it('takes a whole party back out together', () => {
    const both = ok(seatGuest(WEDDING, placing('Adebayo Ogunlesi', table(5))));

    expect(ok(undoMoves(both.plan, both.moves)).plan.guests).toEqual(WEDDING.guests);
  });

  it('sends whoever sat there back without a seat when the other had none', () => {
    const { plan } = ok(swapGuests(WEDDING, guestId('Amaka Eze'), guestId('Marta Silva')));

    expect(seatOf(plan, 'Amaka Eze')).toBe(`${table(3)} 4`);
    expect(seatOf(plan, 'Marta Silva')).toBeNull();
  });
});

describe('a save sent again', () => {
  it('adds one table though the first save went through unheard', () => {
    const add = (plan: SeatingPlan, id: string) => addTable(plan, 'round', onPhone(id));
    const first = received(deskOf(phonePlan(0)), 'add-1', add);
    const again = received(first.desk, 'add-1', add);

    expect(again.desk.plan.tables).toHaveLength(1);
    expect(ok(again.answer).tableId).toBe(ok(first.answer).tableId);
    expect(received(again.desk, 'add-2', add).desk.plan.tables).toHaveLength(2);
  });

  it('seats a guest once, and answers with the plan as it is now', () => {
    const act = (plan: SeatingPlan) => seatGuest(plan, placing('Amaka Eze', table(3), 9));
    const first = received(deskOf(WEDDING), 'seat-1', act);
    const later = { ...first.desk, plan: seat(first.desk.plan, 'Anjali Mehta', table(7)) };
    const again = received(later, 'seat-1', act);

    expect(ok(again.answer).plan).toBe(later.plan);
    expect(countsOf(again.desk.plan).withoutSeat).toBe(38);
  });

  it('tries again for real after a refusal', () => {
    const act = (plan: SeatingPlan) => seatGuest(plan, placing('Amaka Eze', table(1)));
    const refused = received(deskOf(WEDDING), 'seat-1', act);
    const { plan } = unseatGuest(refused.desk.plan, guestId('Bola Adeyemi'));

    expect(refused.answer.kind).toBe('full');
    expect(received({ ...refused.desk, plan }, 'seat-1', act).answer.kind).toBe('done');
  });

  it('never gives a deleted table’s id out again', () => {
    const add = (plan: SeatingPlan, id: string) => addTable(plan, 'cocktail', onPhone(id));
    const one = received(deskOf(phonePlan(0)), 'a', add);
    const gone = received(one.desk, 'b', (plan) => deleteTable(plan, ok(one.answer).tableId!));
    const two = received(gone.desk, 'c', add);

    expect(ok(two.answer).tableId).not.toBe(ok(one.answer).tableId);
    expect(two.desk.plan.tables[0]?.name).toBe('Table 1');
  });
});

describe('tables', () => {
  it('lands in the middle, then below, above and to the right', () => {
    const at = phonePlan(4).tables.map((one) => [one.xCm, one.yCm]);

    expect(at).toEqual([
      [500, 750],
      [500, 1080],
      [500, 420],
      [830, 750],
    ]);
  });

  it('refuses a table with nowhere to go on a phone, and centres it on an iPad', () => {
    const snug = phonePlan(1, SMALL_ROOM);
    for (const shape of TABLE_SHAPES)
      expect(addTable(snug, shape, onPhone('a'))).toEqual({ kind: 'noFit' });

    expect(addTable(FULL_ROOM, 'round', onPhone('a'))).toEqual({ kind: 'noFit' });
    expect(addTable(FULL_ROOM, 'head', onPhone('a')).kind).toBe('done');
    const forced = ok(addTable(FULL_ROOM, 'round', { ...onPhone('a'), mustFit: false }));
    expect(forced.plan.tables.at(-1)).toMatchObject({ xCm: 300, yCm: 400 });
  });

  it('takes one round table in the smallest preset, since the first stands in the middle', () => {
    const { widthCm, lengthCm } = PRESETS[0];
    const plan = phonePlan(1, { roomName: null, widthCm, lengthCm });

    expect(addTable(plan, 'round', onPhone('a'))).toEqual({ kind: 'noFit' });
  });

  it('gives the lowest free number, whatever its case', () => {
    const renamed = ok(changeTable(phonePlan(3), table(2), { name: 'Family' })).plan;
    const next = ok(addTable(renamed, 'cocktail', onPhone('x'))).plan;

    expect(next.tables.at(-1)?.name).toBe('Table 2');
    expect(changeTable(next, table(1), { name: 'family' })).toEqual({ kind: 'nameTaken' });
  });

  it('copies a table with nobody at it', () => {
    const { plan } = ok(duplicateTable(WEDDING, table(10), onPhone('copy')));
    const copy = plan.tables.at(-1)!;

    expect(copy).toMatchObject({
      name: 'Table 11',
      sectionId: 'garden',
      unusableSeats: [10],
      seated: [],
    });
    expect(countsOf(plan).seated).toBe(56);
  });

  it('sends everyone at a deleted table back, held companions too', () => {
    expect(ok(deleteTable(WEDDING, table(3))).moves).toHaveLength(8);
    expect(countsOf(ok(deleteTable(WEDDING, table(3))).plan).withoutSeat).toBe(48);
    const five = ok(deleteTable(WEDDING, table(5)));
    expect(five.moves).toHaveLength(8);
    expect(countsOf(five.plan)).toMatchObject({ withoutSeat: 48, held: 1 });
    expect(clearSeats(WEDDING, table(5)).moves).toHaveLength(8);
  });

  it('moves whoever sat past the last chair, and keeps a table as large as its guests', () => {
    const { plan, moves } = ok(changeTable(WEDDING, table(5), { seats: 8 }));
    expect(moves).toEqual([]);
    const late = seat(plan, 'Marta Silva', table(7), 10);
    const fewer = ok(changeTable(late, table(7), { seats: 6 }));

    expect(seatOf(fewer.plan, 'Marta Silva')).toBe(`${table(7)} 1`);
    expect(changeTable(WEDDING, table(3), { seats: 7 })).toEqual({
      kind: 'belowSeated',
      seated: 8,
      keep: 8,
    });
    expect(changeTable(WEDDING, table(3), { unusableSeats: [4] })).toEqual({
      kind: 'inUse',
      guestId: guestId('Marta Silva'),
    });
  });

  it('starts a new shape from its own size and no turn', () => {
    const turned = ok(changeTable(WEDDING, TOP, { rotation: 45 })).plan;
    const round = ok(changeTable(turned, TOP, { shape: 'round', seats: 10 })).plan;

    expect(round.tables[0]).toMatchObject({ widthCm: 180, lengthCm: 180, rotation: 0, seats: 10 });
  });
});

describe('where the API’s own tests put things', () => {
  const room = (widthCm: number, lengthCm: number) =>
    startedPlan('p', { roomName: null, widthCm, lengthCm }, []);
  const single = (id: string, xCm: number, yCm: number): SingleSeat => ({
    id,
    name: id,
    sectionId: null,
    xCm,
    yCm,
    unusable: false,
    version: 1,
    changedBy: null,
    seated: [],
  });
  const beside = (widthCm: number, at: number) => {
    const plan = { ...room(widthCm, 100), singleSeats: [single('there', at, 50)] };

    return nearestFree(plan, { kind: 'seat', one: single('new', 0, 0) }, [at, 50]);
  };
  const withStage = {
    ...room(2400, 1800),
    features: [{ ...WEDDING.features[0]!, xCm: 1200, yCm: 900, widthCm: 600, lengthCm: 300 }],
  };

  it('keeps a single seat’s name clear, then settles for no overlap, then has no spot', () => {
    expect(beside(1000, 500)).toEqual([750, 50]);
    expect(beside(500, 250)).toEqual([300, 50]);
    expect(beside(60, 30)).toBeNull();
  });

  it('keeps a table and its copy thirty centimetres off a stage', () => {
    const added = ok(addTable(withStage, 'round', onPhone('a'))).plan;
    expect(added.tables[0]).toMatchObject({ xCm: 1200, yCm: 1220 });

    const moved = { ...added, tables: [{ ...added.tables[0]!, xCm: 1200, yCm: 300 }] };
    const copied = ok(duplicateTable(moved, 'a', onPhone('b'))).plan;
    expect(copied.tables[1]).toMatchObject({ xCm: 1530, yCm: 580 });
  });
});

describe('access needs', () => {
  const both = party(WEDDING, NEEDS_LEAD);

  it('sit with the person who asked', () => {
    expect(accessCues(both, SAVED_NEEDS, ALL_RIGHTS)).toMatchObject([
      { guest: { id: guestId(NEEDS_LEAD) }, needs: ['near_exit'] },
      { guest: { id: companionId(NEEDS_LEAD), fullName: null }, needs: ['wheelchair_space'] },
    ]);
    const one = { [companionId(NEEDS_LEAD)]: ['wheelchair_space'] } as const;
    expect(accessCues(both, one, ALL_RIGHTS)).toHaveLength(1);
  });

  it.each([
    [true, false],
    [false, true],
    [false, false],
  ])('say nothing with seating %s and guests %s', (manageSeating, manageGuests) => {
    expect(accessCues(both, SAVED_NEEDS, { manageSeating, manageGuests })).toEqual([]);
  });
});

describe('the room’s size', () => {
  const read = (width: string, system: 'metric' | 'us' = 'metric') =>
    readRoom({ name: ' ', width, length: '12' }, system, 'en').width;

  it('reads metres and feet as the app does', () => {
    expect(read('3.75')).toEqual({ kind: 'cm', cm: 375 });
    expect(read('3,75')).toEqual({ kind: 'cm', cm: 375 });
    expect(read('6 ft 7 in', 'us')).toEqual({ kind: 'cm', cm: 201 });
    expect(read('1640 ft 5 in', 'us').kind).toBe('cm');
    expect(read('12.5 ft', 'us')).toEqual({ kind: 'cm', cm: 381 });
  });

  it('refuses what it cannot read or build', () => {
    expect(read('')).toEqual({ kind: 'blank' });
    expect(read('wide')).toEqual({ kind: 'unreadable' });
    expect(read('375 cm')).toEqual({ kind: 'unreadable' });
    expect(read('1.99')).toEqual({ kind: 'outOfRange' });
    expect(read('2000 ft', 'us')).toEqual({ kind: 'outOfRange' });
    expect(read('1640 ft 6 in', 'us')).toEqual({ kind: 'outOfRange' });
    expect(readRoom({ name: 'Hall', width: 'wide', length: '12' }, 'metric', 'en').room).toBeNull();
  });

  it('keeps no name when none is typed', () => {
    expect(readRoom({ name: ' ', width: '8', length: '12' }, 'metric', 'en').room).toEqual({
      roomName: null,
      widthCm: 800,
      lengthCm: 1200,
    });
  });

  const words = ((_key: string, { feet, inches }: { feet: string; inches: string }) =>
    `${feet} ${inches}`) as unknown as Parameters<typeof fieldText>[0];

  it.each([
    ['metric', ['6 × 8', '10 × 15', '18 × 24']],
    ['us', ['19 ft 8 in × 26 ft 3 in', '32 ft 10 in × 49 ft 3 in', '59 ft 1 in × 78 ft 9 in']],
  ] as const)('fills both fields from a preset, in %s, and reads them back', (system, sizes) => {
    const written = (cm: number) => fieldText(words, 'en', 'room', cm, system);
    const drafts = PRESETS.map((preset) =>
      withPreset({ name: 'Main hall', width: '7.5', length: '12' }, preset, written),
    );

    expect(drafts.map((draft) => `${draft.width} × ${draft.length}`)).toEqual(sizes);
    for (const draft of drafts) expect(readRoom(draft, system, 'en').room).not.toBeNull();
    expect(withPreset(drafts[1]!, PRESETS[2], written)).toEqual({ ...drafts[2] });
  });

  it('refuses a wall that would cut through the furniture, and keeps the plan', () => {
    const smaller = { roomName: 'Main hall', widthCm: 1000, lengthCm: 1500 };
    const refused = resizeRoom(WEDDING, smaller);

    expect(refused.kind === 'outside' && refused.ids).toHaveLength(10);
    expect(ok(resizeRoom(WEDDING, { ...smaller, widthCm: 3000, lengthCm: 1800 })).plan.guests).toBe(
      WEDDING.guests,
    );
  });
});
