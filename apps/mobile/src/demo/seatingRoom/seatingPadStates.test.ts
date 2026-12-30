import { describe, expect, it } from 'vitest';

import type { Pad } from './seatingPad.ts';
import { padBarOf } from './seatingPadBar.ts';
import {
  PAD_KEYS,
  type PadKey,
  padKeyOf,
  padLooksOnly,
  padPlayed,
  padStartOf,
} from './seatingPadStates.ts';
import { countsOf, findGuests, placeAt } from './seatingRoomRules.ts';
import { ROW, SINGLE, TOP, guestId, table } from './seatingRoomSample.ts';
import { phoneHas } from './seatingRoomStates.ts';
import { seatOf } from './seatingRoomTesting.ts';
import { LANGUAGES, speechIn } from './seatingRoomWords.ts';

const padAt = (state: PadKey) => padStartOf(state, 'en').pad;
const planAt = (state: PadKey) => {
  const { plan } = padAt(state).floor;
  if (plan == null) throw new Error(`${state} has no plan`);

  return plan;
};

/** Everything that stands over the room, in the order it covers. */
function standing({ floor, open, settings, ask, chosen }: Pad): string[] {
  return [
    floor.sheet?.kind === 'start' ? 'the form' : null,
    floor.sheet?.kind === 'current' ? 'current' : null,
    settings == null ? null : 'settings',
    ask == null ? null : `asks ${ask.kind}`,
    floor.swap == null ? null : 'asks swap',
    open == null
      ? null
      : open.kind === 'item'
        ? `item ${chosen}`
        : open.kind === 'chair'
          ? `chair ${open.chair.id} ${open.chair.seat}`
          : open.kind,
    floor.tray ? 'guests' : null,
  ].filter((one) => one != null);
}

describe('what stands open on each board', () => {
  it.each<[PadKey, string[]]>([
    ['room', []],
    ['table', [`item ${TOP}`]],
    ['add', ['add']],
    ['key', ['key']],
    ['taken-chair', [`chair ${table(3)} 4`]],
    ['dragging', ['guests']],
    ['picked', ['guests']],
    ['settings', ['settings']],
    ['settings-refused', ['settings']],
    ['no-plan', []],
    ['tables', [`item ${TOP}`]],
    ['list-opened', []],
    ['list-chosen', [`item ${TOP}`]],
    ['filter', ['filter']],
    ['delete-ask', ['asks delete']],
    ['deleted', []],
    ['party-short', ['guests']],
    ['empty-chair', [`chair ${table(3)} 10`]],
    ['last-chair', ['guests']],
    ['swap', ['asks swap']],
    ['show-seat', ['guests']],
    ['held-chair', [`chair ${table(5)} 8`]],
    ['unusable', [`chair ${table(10)} 10`]],
    ['pick-cleared', ['guests']],
    ['view', []],
    ['offline', []],
    ['empty', []],
    ['start', ['the form']],
    ['table-small', [`item ${table(2)}`]],
    ['undo-refused', []],
    ['current-seats', ['current']],
    ['current-shown', ['current']],
    ['space-made', [`chair ${table(3)} 10`]],
    ['space-room', []],
  ])('%s', (state, open) => {
    expect(standing(padAt(state))).toEqual(open);
  });
});

describe('what each board holds', () => {
  it('has the pair where its board has them', () => {
    const pair = (state: PadKey) =>
      ['Marta Silva', 'Halima Yusuf'].map((name) => seatOf(planAt(state), name));

    expect(pair('swapped')).toEqual([`${table(5)} 1`, `${table(3)} 4`]);
    expect(pair('undone')).toEqual([`${table(3)} 4`, `${table(5)} 1`]);
    expect(pair('undo-refused')).toEqual([`${table(5)} 9`, `${table(3)} 4`]);
  });

  it('refuses the Undo pressed after a colleague has moved one of them', () => {
    const { floor } = padPlayed(padAt('undo-late'), { act: 'undo' });

    expect(floor.said?.kind).toBe('undoRefused');
    expect(seatOf(floor.plan!, 'Marta Silva')).toBe(`${table(5)} 9`);
  });

  it('rings the chair of the one whose seat is shown', () => {
    const { marks } = padAt('current-shown').floor;

    expect(marks.map(({ id, seat }) => `${id} ${seat}`)).toEqual([`${table(5)} 9`]);
  });

  it('has a wheelchair space at a table that keeps its ten seats', () => {
    for (const state of ['space-made', 'space-room'] as const) {
      expect(placeAt(planAt(state), table(3))?.one).toMatchObject({
        seats: 10,
        wheelchairSpaces: [10],
      });
    }
  });

  it.each<[PadKey, number]>([
    ['room', 40],
    ['deleted', 48],
    ['party-seated', 37],
    ['everyone-seated', 0],
    ['empty', 96],
  ])('%s counts the guests without a seat', (state, waiting) => {
    expect(countsOf(planAt(state)).withoutSeat).toBe(waiting);
  });

  it('has a row and a single seat, each found by a guest who is there', () => {
    const plan = planAt('row-and-seat');
    const { search, unsure } = padAt('row-and-seat').floor.filter;
    const { seated } = findGuests(plan, search, unsure)!;

    expect(placeAt(plan, ROW)).not.toBeNull();
    expect(placeAt(plan, SINGLE)).not.toBeNull();
    expect(new Set(seated.map(({ seat }) => seat?.id))).toEqual(new Set([ROW, SINGLE]));
  });

  it.each<[PadKey, number, boolean]>([
    ['nobody-coming', 0, false],
    ['unsure-included', 2, true],
    ['nobody', 0, true],
    ['no-reply-included', 1, true],
    ['view-nobody-coming', 0, false],
  ])('%s finds this many without a seat, with the switch as drawn', (state, waiting, on) => {
    const { search, unsure } = padAt(state).floor.filter;
    const found = findGuests(planAt(state), search, unsure);

    expect([found?.seated, found?.waitingPeople, unsure]).toEqual([[], waiting, on]);
  });

  it('lets nobody who may only view pick a guest', () => {
    const pads = PAD_KEYS.filter(padLooksOnly).map(padAt);

    expect(pads.length).toBeGreaterThan(0);
    for (const pad of pads) {
      expect(pad.floor.may.manageSeating).toBe(false);
      expect(pad.floor.picked).toBeNull();
    }
  });

  it('starts nobody on their way who is not there to be seated', () => {
    for (const key of PAD_KEYS) {
      const { carried } = padStartOf(key, 'en');
      if (carried != null) expect(carried.guestId).toBe(guestId('Amaka Eze'));
    }
  });
});

describe('a link', () => {
  it('opens every state in every language, with nothing on its way and no key read out', () => {
    for (const code of LANGUAGES)
      for (const key of PAD_KEYS) {
        const { pad } = padStartOf(key, code);
        const bar = padBarOf(speechIn(code), pad, { room: 598, scale: 1 });

        expect(pad.floor.sending, key).toBeNull();
        expect(pad.saving, key).toBeNull();
        expect(`${bar?.words}${bar?.detail}`, key).not.toMatch(/seatingRoom\.|seating\.|\{\{/);
      }
  });

  it('opens on one device or on both, and an unknown one on no plan', () => {
    expect(padKeyOf('row-and-seat')).toBe('row-and-seat');
    expect(phoneHas('row-and-seat')).toBe(true);
    expect(phoneHas('dragging-chair')).toBe(false);
    expect(padKeyOf('nothing')).toBeNull();
    expect(padStartOf('nothing', 'en').pad.floor.plan).toBeNull();
  });
});
