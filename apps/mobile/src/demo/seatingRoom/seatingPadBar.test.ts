import { describe, expect, it } from 'vitest';

import { padActed } from './seatingPad.ts';
import { padBarOf } from './seatingPadBar.ts';
import {
  besideCard,
  besideChair,
  besideTable,
  boundsOf,
  type Box,
  chipPush,
  nextMost,
  underChair,
  underRow,
} from './seatingPadBeside.ts';
import { type PadKey, padPlayed, padStartOf } from './seatingPadStates.ts';
import { ROW } from './seatingRoomSample.ts';
import { type Hit, PANEL } from './seatingRoomSight.ts';
import { speechIn } from './seatingRoomWords.ts';

const BOX = { w: 942, h: 754 };
const [BESIDE, ALONE] = [630 - 32, 942 - 32];
const barIn = (key: PadKey, room = BESIDE, scale = 1) =>
  padBarOf(speechIn('en'), padStartOf(key, 'en').pad, { room, scale });

describe('the bar', () => {
  it('stands over the room for a line that fits beside its one press', () => {
    expect(barIn('picked')).toMatchObject({
      at: 'top',
      stays: true,
      words: 'Now pick a table for Amaka Eze.',
      presses: [{ press: 'cancel' }],
    });
    expect(barIn('party-seated')).toMatchObject({
      at: 'top',
      words: 'Adebayo Ogunlesi and 1 guest are at Table 5, seats 9 and 10.',
      presses: [{ press: 'undo' }],
    });
    for (const key of ['swapped', 'undone'] as const) expect(barIn(key, ALONE)?.at).toBe('top');
  });

  it('goes to the foot for a line that is longer, or was begun from a chair', () => {
    for (const key of [
      'needs',
      'apart',
      'party-short',
      'last-chair',
      'chair-picked',
      'chair-seated',
      'taken-first',
      'seat-failed',
      'pick-cleared',
      'deleted',
      'undo-refused',
    ] as const)
      expect(barIn(key)?.at, key).toBe('foot');
    expect(barIn('picked', BESIDE, 2)?.at).toBe('foot');
    const { pad } = padStartOf('picked', 'en');
    for (const view of ['tables', 'list'] as const)
      expect(padBarOf(speechIn('en'), { ...pad, view }, { room: ALONE, scale: 1 })?.at, view).toBe(
        'foot',
      );
  });

  it('asks for no table while a guest let go over one is saved, and does over the floor', () => {
    const { pad } = padStartOf('dragging', 'en');
    const guestId = pad.floor.plan!.guests.find(({ fullName }) => fullName === 'Amaka Eze')!.id;
    const barAfter = (on: Hit) =>
      padBarOf(speechIn('en'), padActed(pad, { pad: 'drop', guestId, on }), {
        room: BESIDE,
        scale: 1,
      });
    expect(barAfter({ kind: 'place', placeId: 'table-7' })).toBeNull();
    expect(barAfter({ kind: 'floor' })?.words).toBe('Now pick a table for Amaka Eze.');
  });

  it('says the board’s words', () => {
    expect(barIn('party-short')).toMatchObject({
      words: 'Table 3 has 1 free seat. Adebayo Ogunlesi’s party is 2.',
      presses: [{ label: 'Seat just Adebayo Ogunlesi' }, { label: 'Cancel' }],
    });
    expect(barIn('last-chair')?.words).toBe(
      'Choose a guest for Table 3, seat 10. This is the last free seat here.',
    );
    expect(barIn('deleted')).toMatchObject({
      words: 'Table 3 deleted. 8 guests are back in Without a seat.',
      presses: [],
    });
    const rowGone = padPlayed(padStartOf('row-and-seat', 'en').pad, {
      pad: 'save',
      change: { kind: 'delete', id: ROW },
    });
    expect(padBarOf(speechIn('en'), rowGone, { room: BESIDE, scale: 1 })?.words).toBe(
      'Row A deleted. 3 guests are back in Without a seat.',
    );
    expect(barIn('seat-failed')).toMatchObject({
      words: 'This change was not saved.',
      detail: 'Amaka Eze · Table 3, seat 9',
      presses: [{ press: 'retry' }, { press: 'cancel' }],
    });
    expect(barIn('undone', ALONE)?.words).toBe('Undone. Everything is back as it was.');
    expect(barIn('room')).toBeNull();
  });
});

const bounds = boundsOf(BOX, 0, 0);
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
});

describe('where a popover stands', () => {
  it('is right of its table, left of it by the right wall, and over it where neither fits', () => {
    const menu = { w: 300, h: 460 };
    expect(besideTable(box(360, 176, 190, 31), menu, bounds, false)).toMatchObject({
      left: 581,
      top: 84,
    });
    expect(besideTable(box(700, 400, 60, 60), menu, bounds, false)).toMatchObject({ left: 369 });
    expect(besideTable(box(300, 300, 300, 300), menu, bounds, false).left).toBe(630);
    expect(besideTable(box(320, 300, 300, 300), menu, bounds, false).left).toBe(630);
    expect(besideTable(box(200, 300, 560, 300), menu, bounds, false).left).toBe(630);
  });

  it('is level with its table where the iPad stands upright', () => {
    const tall = boundsOf({ w: 834, h: 1040 }, 0, 0);
    const menu = { w: 300, h: 460 };
    expect(besideTable(box(325, 311, 184, 30), menu, tall, true)).toMatchObject({ top: 271 });
    expect(besideTable(box(276, 650, 60, 60), menu, tall, true)).toMatchObject({ top: 568 });
  });

  it('is on the outer side of a chair, or the other where that is past the edge', () => {
    const small = { w: 264, h: 200 };
    const chair = { x: 395, y: 270, r: 22 };
    expect(besideChair(chair, 'left', small, bounds)).toMatchObject({ left: 91, top: 212 });
    expect(besideChair({ ...chair, x: 200 }, 'left', small, bounds).left).toBe(240);
    expect(underChair(chair, { w: 200, h: 70 }, bounds)).toMatchObject({ left: 203, top: 304 });
  });

  it('is under a row, over a low one, and beside a card', () => {
    const menu = { w: 300, h: 460 };
    expect(underRow(box(32, 124, 878, 56), 296, menu, bounds)).toMatchObject({
      left: 296,
      top: 188,
    });
    expect(underRow(box(32, 640, 878, 56), 296, menu, bounds).top).toBe(172);
    expect(besideCard(box(32, 80, 282, 113), menu, bounds)).toMatchObject({ left: 326, top: 92 });
  });

  it('keeps clear of the guests and of the keyboard', () => {
    const tight = boundsOf(BOX, PANEL + 12, 300);
    const at = besideTable(box(280, 380, 60, 60), { w: 300, h: 460 }, tight, false);
    expect(at.left + 300).toBeLessThanOrEqual(BOX.w - PANEL - 24);
    expect(at).toMatchObject({ top: 84, most: 358 });
  });

  it('stands over the bar where the largest words and the keyboard leave no room under it', () => {
    const typing = boundsOf(BOX, 0, 400, 12);
    const at = besideTable(box(360, 176, 190, 31), { w: 420, h: 260 }, typing, false);
    expect(at.top).toBeLessThan(84);
    expect(at.most).toBeGreaterThanOrEqual(260);
  });
});

describe('the bars where the words are longer or larger (sc-190524)', () => {
  it('keeps the room’s name in the middle until the zoom bar reaches it', () => {
    expect(chipPush({ across: 834, wide: 222, beside: 290 })).toBe(0);
    expect(chipPush({ across: 834, wide: 250, beside: 336 })).toBe(44);
    expect(chipPush({ across: 834, wide: 0, beside: 336 })).toBe(0);
  });

  it('lets the bar’s words step down to the usual size and no further', () => {
    expect(nextMost(1.2, 700, 760)).toBe(1.2);
    expect(nextMost(1.2, 800, 760)).toBeCloseTo(1.15);
    expect(nextMost(1.02, 800, 760)).toBe(1);
    expect(nextMost(1, 800, 760)).toBe(1);
  });
});
