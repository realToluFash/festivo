import type { SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { showCounts, filtersOn, placesShown, sectionChoices } from './seatingRoomFilter.ts';
import { type Change, arrangedPlan, rowLabel } from './seatingRoomLayout.ts';
import { type Refusal, placeAt } from './seatingRoomRules.ts';
import { TOP, WEDDING, guestId, table } from './seatingRoomSample.ts';
import { ROW, padStartOf } from './seatingPadStates.ts';
import { namesIn, speechIn } from './seatingRoomWords.ts';

const names = namesIn(speechIn('en'));
let made = 0;

function changed(plan: SeatingPlan, change: Change) {
  made += 1;
  const answer = arrangedPlan(plan, change, `made-${made}`, names);
  if (answer.kind !== 'done') throw new Error(`refused: ${answer.kind}`);

  return { plan: answer.plan, id: `made-${made}`, moves: answer.moves };
}

const refused = (plan: SeatingPlan, change: Change) =>
  arrangedPlan(plan, change, 'never', names) as Refusal;
const rows = () => padStartOf('rows', 'en').pad.floor.plan!;

describe('rows', () => {
  it('are lettered on from Z', () => {
    expect([1, 26, 27, 52, 53].map(rowLabel)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA']);
  });

  it('take the first letter free, and a copy stands beside with nobody in it', () => {
    const copy = changed(rows(), { kind: 'duplicate', id: ROW });
    expect(placeAt(copy.plan, copy.id)?.one).toMatchObject({
      label: 'B',
      seats: 10,
      sectionId: 'garden',
      seated: [],
    });
  });

  it('are not cut shorter than whoever sits furthest along', () => {
    const plan = rows();
    expect(refused(plan, { kind: 'row', id: ROW, changes: { seats: 2 } })).toEqual({
      kind: 'pastEnd',
      guestId: guestId('Amaka Eze'),
      seat: 3,
    });
    const { plan: shorter } = changed(plan, { kind: 'row', id: ROW, changes: { seats: 3 } });
    expect(placeAt(shorter, ROW)?.one).toMatchObject({ seats: 3 });
    expect(refused(plan, { kind: 'row', id: ROW, changes: { unusableSeats: [3] } })).toMatchObject({
      kind: 'inUse',
    });
  });
});

describe('what stands in the room', () => {
  it('is moved inside the walls, and refused past them', () => {
    const { plan } = changed(WEDDING, { kind: 'move', id: table(10), at: [1200, 1550] });
    expect(placeAt(plan, table(10))?.one).toMatchObject({ xCm: 1200, yCm: 1550 });
    expect(refused(WEDDING, { kind: 'move', id: table(10), at: [1200, 1790] })).toEqual({
      kind: 'outside',
      ids: [table(10)],
    });
  });

  it('is not made to grow through a wall', () => {
    expect(
      refused(WEDDING, { kind: 'table', id: table(1), changes: { widthCm: 700 } }),
    ).toMatchObject({ kind: 'outside' });
  });

  it('is deleted with everyone at it back without a seat', () => {
    const { plan, moves } = changed(WEDDING, { kind: 'delete', id: TOP });
    expect(moves).toHaveLength(6);
    expect(placeAt(plan, TOP)).toBeNull();
    expect(plan.guests.some((guest) => guest.seat?.id === TOP)).toBe(false);
    expect(placeAt(changed(rows(), { kind: 'delete', id: ROW }).plan, ROW)).toBeNull();
  });
});

describe('sections', () => {
  it('are added, renamed and taken away, and what stood in them stays', () => {
    const { plan, id } = changed(WEDDING, {
      kind: 'addSection',
      name: ' Terrace ',
      colour: 'rose',
    });
    expect(plan.sections.at(-1)).toMatchObject({ id, name: 'Terrace', colour: 'rose' });
    expect(refused(plan, { kind: 'section', id, name: 'by the garden', colour: 'rose' })).toEqual({
      kind: 'nameTaken',
    });
    const gone = changed(WEDDING, { kind: 'deleteSection', id: 'garden' }).plan;
    expect(gone.tables).toHaveLength(11);
    expect(gone.tables.filter((one) => one.sectionId == null)).toHaveLength(5);
  });

  it('are each counted for the filter, with what stands in none said once there is some', () => {
    expect(sectionChoices(WEDDING).map(({ name, count }) => [name, count])).toEqual([
      ['Top table', 1],
      ['Near the stage', 5],
      ['By the garden', 5],
    ]);
    const gone = changed(WEDDING, { kind: 'table', id: TOP, changes: { sectionId: null } }).plan;
    expect(sectionChoices(gone).at(-1)).toMatchObject({ id: 'none', name: null, count: 1 });
  });
});

describe('the filter', () => {
  it('counts each way of showing in the section that is chosen', () => {
    expect(showCounts(WEDDING, null)).toEqual({ all: 11, space: 8, full: 3 });
    expect(showCounts(WEDDING, 'stage')).toEqual({ all: 5, space: 2, full: 3 });
  });

  it('is counted on its badge, one for each part', () => {
    expect(filtersOn({ show: 'all', section: null })).toBe(0);
    expect(filtersOn({ show: 'full', section: 'stage' })).toBe(2);
    expect(placesShown(WEDDING, { show: 'full', section: 'stage' }).map((row) => row.id)).toEqual([
      table(1),
      table(2),
      table(4),
    ]);
  });
});
