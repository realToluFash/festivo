import { floorItems } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { percentOf } from '../../kit/seatingRoom.ts';
import { placeAt } from './seatingRoomRules.ts';
import { TOP, WEDDING, crowd, table } from './seatingRoomSample.ts';
import {
  WHOLE,
  areaOf,
  chairSpots,
  hitAt,
  middleAt,
  sightOf,
  stepped,
  viewFor,
} from './seatingRoomSight.ts';

const ON_SIDE = { w: 942, h: 754 };
const UPRIGHT = { w: 834, h: 1054 };
const alone = areaOf(ON_SIDE, false, false);
const beside = areaOf(ON_SIDE, false, true);
const upright = areaOf(UPRIGHT, true, false);
const above = areaOf(UPRIGHT, true, true);

describe('the whole room', () => {
  it('stands where the boards have it, alone and with the guests open', () => {
    const at = [alone, beside, upright, above].map((area) => {
      const { s, ox, oy } = viewFor(WHOLE, WEDDING, area);

      return [percentOf(s), Math.round(ox), Math.round(oy)];
    });

    expect(at).toEqual([
      [68, 63, 90],
      [50, 9, 150],
      [62, 45, 240],
      [50, 117, 148],
    ]);
  });

  it('starts at its first tables where even the smallest zoom cannot hold it', () => {
    const plan = crowd(1000);
    const views = [alone, beside, upright, above].map((area) => ({
      area,
      view: viewFor(WHOLE, plan, area),
    }));
    const over = views.filter(
      ({ area, view }) => plan.lengthCm * view.s > area.box.h - area.pad[0] - area.pad[2],
    );

    expect(over.length).toBeGreaterThan(0);
    for (const { area, view } of over) expect(view.oy).toBe(area.pad[0]);
  });
});

describe('what is looked at', () => {
  it('puts one table in the middle, close enough to press its chairs', () => {
    const view = viewFor({ kind: 'places', ids: [table(3)] }, WEDDING, beside);

    expect(percentOf(view.s)).toBe(200);
    expect(middleAt(placeAt(WEDDING, table(3))!, view)).toEqual(beside.middle);
  });

  it('holds two tables as close as both fit: 150% on its side and 135% upright', () => {
    const both = { kind: 'places', ids: [table(3), table(5)] } as const;

    expect(percentOf(viewFor(both, WEDDING, alone).s)).toBe(150);
    expect(percentOf(viewFor(both, WEDDING, upright).s)).toBe(135);
  });

  it('keeps the same spot of the room in the middle through a turn', () => {
    const near = viewFor({ kind: 'places', ids: [table(8)] }, WEDDING, alone);
    const turned = viewFor(sightOf(near, alone), WEDDING, upright);
    const { x, y } = middleAt(placeAt(WEDDING, table(8))!, turned);

    expect([Math.round(x), Math.round(y)]).toEqual([417, 527]);
  });

  it('goes back to the whole room when the place it showed is gone', () => {
    expect(viewFor({ kind: 'places', ids: ['nowhere'] }, WEDDING, alone)).toEqual(
      viewFor(WHOLE, WEDDING, alone),
    );
  });

  it('steps from the fitted room to the round numbers either side', () => {
    const view = viewFor(WHOLE, WEDDING, alone);
    const after = (up: boolean) => percentOf(viewFor(stepped(view, up, alone), WEDDING, alone).s);

    expect([after(false), after(true)]).toEqual([67, 75]);
  });
});

describe('the chairs', () => {
  it('stay apart from each other and off the table, however far off', () => {
    for (const item of [...floorItems(WEDDING), ...floorItems(crowd(1000)).slice(0, 5)])
      for (const s of [0.25, 0.34, 0.65, 0.75, 1, 2]) {
        const { r, spots } = chairSpots(item, s);
        const near = spots.map((one, index) =>
          Math.min(
            ...spots.flatMap((other, at) =>
              at === index ? [] : [Math.hypot(one.x - other.x, one.y - other.y)],
            ),
          ),
        );

        expect(Math.min(...near), `${item.one.id} at ${s}`).toBeGreaterThanOrEqual(2 * r);
        if (item.kind === 'table' && item.one.shape === 'round')
          expect(Math.hypot(spots[0]!.x, spots[0]!.y) - r - 90 * s).toBeGreaterThanOrEqual(4);
      }
  });

  it('are wide enough for initials from 130%, where the boards show them', () => {
    const wide = (percent: number) => chairSpots(placeAt(WEDDING, table(3))!, percent / 200).r;

    expect([62, 135, 200].map((percent) => Math.round(wide(percent)))).toEqual([7, 16, 22]);
  });

  it('keep their number as a table turns', () => {
    const top = placeAt(WEDDING, TOP)!;
    if (top.kind !== 'table') throw new Error('not a table');
    const turned = { ...top, one: { ...top.one, rotation: 180 } };
    const [before, after] = [chairSpots(top, 1).spots[0]!, chairSpots(turned, 1).spots[0]!];

    expect([after.x, after.y].map(Math.round)).toEqual([-before.x, -before.y].map(Math.round));
  });
});

describe('what is under a guest let go', () => {
  const items = floorItems(WEDDING);
  const three = placeAt(WEDDING, table(3))!;

  it('is the table while the chairs are too small to press', () => {
    const view = viewFor(WHOLE, WEDDING, beside);
    const { r, spots } = chairSpots(three, view.s);
    const middle = middleAt(three, view);
    const onChair = { x: middle.x + spots[8]!.x, y: middle.y + spots[8]!.y };

    expect(r).toBeLessThan(10);
    expect(hitAt(WEDDING, items, view, onChair)).toEqual({ kind: 'place', placeId: table(3) });
  });

  it('is one chair from 150%, and the table in its middle', () => {
    const view = viewFor({ kind: 'places', ids: [table(3)] }, WEDDING, beside);
    const { spots } = chairSpots(three, view.s);
    const middle = middleAt(three, view);
    const onChair = { x: middle.x + spots[8]!.x + 10, y: middle.y + spots[8]!.y };

    expect(hitAt(WEDDING, items, view, onChair)).toEqual({
      kind: 'chair',
      placeId: table(3),
      seat: 9,
    });
    expect(hitAt(WEDDING, items, view, middle)).toEqual({ kind: 'place', placeId: table(3) });
  });

  it('is the floor between the tables', () => {
    const view = viewFor({ kind: 'places', ids: [table(3)] }, WEDDING, beside);
    const middle = middleAt(three, view);

    expect(hitAt(WEDDING, items, view, { x: middle.x + 220, y: middle.y })).toEqual({
      kind: 'floor',
    });
  });
});
