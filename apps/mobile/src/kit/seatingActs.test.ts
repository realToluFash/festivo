import { ApiError, type SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  cardChairTargets,
  fitting,
  inTheWay,
  moveTargets,
  seatRefusal,
  seatedKey,
  sheetChairs,
  toggledUnusable,
  undoRefusal,
} from './seatingActs.ts';
import { listRows } from './seatingList.ts';

const guest = (id: string, place: string | null, seat = 1) => ({
  id,
  fullName: id,
  leadId: null,
  position: 1,
  reply: 'coming' as const,
  groupId: null,
  groupName: null,
  seat: place == null ? null : { kind: 'table' as const, id: place, seat },
});

const table = (id: string, xCm: number, seats: number, unusableSeats: number[] = []) => ({
  id,
  name: id,
  sectionId: null,
  shape: 'round' as const,
  seats,
  widthCm: 180,
  lengthCm: 180,
  endSeats: 0,
  rotation: 0,
  xCm,
  yCm: 300,
  unusableSeats,
  wheelchairSpaces: [],
  version: 3,
  changedBy: null,
  seated: [],
});

const plan = {
  tables: [table('t1', 100, 3, [3]), table('t2', 500, 1), table('t3', 900, 4)],
  rows: [],
  singleSeats: [],
  guests: [guest('ada', 't1', 2), guest('bo', 't2')],
} as unknown as SeatingPlan;

const rows = listRows(plan);
const party = { lead: guest('cy', null), companions: [guest('di', null)] };

const refused = (code: string, extra: Record<string, unknown> = {}) =>
  new ApiError({ type: code, title: code, status: 409, ...extra } as never);

describe('a refused Seat here', () => {
  it('asks the party choice with the free chairs and the party', () => {
    expect(seatRefusal(refused('seating_table_short', { free: 1, party: 2 }), party)).toEqual({
      kind: 'short',
      free: 1,
      party: 2,
    });
  });

  it.each([
    ['seating_table_full', 'seating.tableFull'],
    ['seating_seat_taken', 'seating.race'],
    ['seating_guest_not_waiting', 'seating.notSaved'],
  ])('says %s', (code, key) => {
    expect(seatRefusal(refused(code), party)).toEqual({ kind: 'said', key });
  });

  it('says where a colleague has seated the guest (sc-145506)', () => {
    const nowAt = { kind: 'row', id: 'r1', seat: 3, name: 'B' };

    expect(seatRefusal(refused('seating_seat_taken', { nowAt }), party)).toEqual({
      kind: 'said',
      key: 'seating.raceSeated',
      nowAt,
    });
  });

  it('says a lost connection did not save', () => {
    expect(seatRefusal(new TypeError('Network request failed'), party)).toEqual({
      kind: 'said',
      key: 'seating.notSaved',
    });
  });

  it('says a stale Undo changed nothing', () => {
    expect(undoRefusal(refused('seating_undo_stale'))).toBe('seating.undoRefused');
    expect(undoRefusal(new Error('gone'))).toBe('seating.notSaved');
  });

  it('says who sat down, with companions and whether side by side', () => {
    expect(seatedKey({ moves: [1], apart: true })).toBe('seating.seatedOne');
    expect(seatedKey({ moves: [1, 2], apart: false })).toBe('seating.seatedParty');
    expect(seatedKey({ moves: [1, 2], apart: true })).toBe('seating.seatedApart');
  });

  it('says nothing when nobody moved, as for a guest picked onto their own seat', () => {
    expect(seatedKey({ moves: [], apart: false })).toBeNull();
  });
});

describe("a table's sheet", () => {
  it('shows its guests in chair order with each state', () => {
    expect(sheetChairs(plan, rows[0]!).map((chair) => [chair.seat, chair.state])).toEqual([
      [1, 'empty'],
      [2, 'taken'],
      [3, 'unusable'],
    ]);
  });

  it('names all five colleagues on one chair, uncapped', () => {
    const ring = (name: string, chair: number) => ({
      userId: name,
      name,
      initials: name.slice(0, 1),
      tone: 0,
      editor: true,
      chair,
    });
    const rings = ['Priya', 'Ana', 'Julien', 'Tom', 'Ngozi'].map((name) => ring(name, 1));

    expect(
      sheetChairs(plan, rows[0]!, [...rings, ring('Olu', 2)]).map((chair) =>
        chair.choosers.map((one) => one.name),
      ),
    ).toEqual([['Priya', 'Ana', 'Julien', 'Tom', 'Ngozi'], ['Olu'], []]);
  });

  it('gives a Tables card a target on each taken chair only while someone is picked (sc-187723)', () => {
    const t1 = rows.find((row) => row.id === 't1')!;
    const both = {
      ...plan,
      guests: [...plan.guests, guest('ed', 't1', 1)],
    } as unknown as SeatingPlan;
    const t1Both = listRows(both).find((row) => row.id === 't1')!;

    expect(cardChairTargets(plan, t1, null, false)).toEqual([]);
    expect(cardChairTargets(plan, t1, null, true)).toEqual([{ seat: 2, mine: false }]);
    expect(cardChairTargets(both, t1Both, { kind: 'table', id: 't1', seat: 2 }, true)).toEqual([
      { seat: 2, mine: true },
      { seat: 1, mine: false },
    ]);
    expect(cardChairTargets(both, t1Both, { kind: 'table', id: 't1', seat: 2 }, false)).toEqual([
      { seat: 2, mine: true },
    ]);
    expect(cardChairTargets(plan, t1, { kind: 'table', id: 't2', seat: 1 }, true)).toEqual([
      { seat: 2, mine: false },
    ]);
  });

  it('moves only to another place with a free chair', () => {
    expect(moveTargets(rows, 't1').map((row) => row.id)).toEqual(['t3']);
  });

  it('lights the places a picked party fits at whole', () => {
    expect(fitting(rows, party)).toEqual(['t3']);
  });

  it('refuses Mark unusable on a taken chair, and toggles the others', () => {
    expect(inTheWay(plan, rows[0]!, 2)?.fullName).toBe('ada');
    expect(inTheWay(plan, rows[0]!, 1)).toBeNull();
    expect(toggledUnusable(rows[0]!, 1)).toEqual([1, 3]);
    expect(toggledUnusable(rows[0]!, 3)).toEqual([]);
  });
});
