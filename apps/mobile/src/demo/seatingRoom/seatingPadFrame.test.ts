import type { SeatingPlan } from '@soirely/api-client';
import { chairStateOf } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { withOne } from '../../kit/seatingArrange.ts';
import {
  chairAt,
  frameCorners,
  itemBox,
  nameThatFits,
  outlineOf,
  pictureBox,
  turnAt,
  turnsRound,
} from './seatingPadFrame.ts';
import { ALONE, ROW, padStartOf } from './seatingPadStates.ts';
import { chairsIn, initialsIn } from './seatingRoomChairs.ts';
import { placeAt, usableChairs } from './seatingRoomRules.ts';
import { TOP, WEDDING, crowd, table } from './seatingRoomSample.ts';

const S = 0.39;
const at = (id: string, plan: SeatingPlan = WEDDING) => placeAt(plan, id)!;
const VIEW = { s: S, ox: 10, oy: 20 };

describe('the frame round what is chosen', () => {
  it('goes round the chairs too, on the sides that have some', () => {
    const { x0, y0, x1, y1 } = outlineOf(at(table(1)), S);
    expect(x1).toBeCloseTo(-x0);
    expect(y1).toBeCloseTo(-y0, 0);
    expect(x1).toBeGreaterThan(90 * S + 13);
    const top = outlineOf(at(TOP), S);
    expect(top.y1).toBeGreaterThan(-top.y0);
  });

  it('turns with the item', () => {
    const [first] = frameCorners(at(TOP), S);
    const quarter = withOne(at(TOP), { rotation: 90 });
    const [turned] = frameCorners(quarter, S);
    expect(turned!.x).toBeCloseTo(-first!.y);
    expect(turned!.y).toBeCloseTo(first!.x);
    expect(turnAt(at(TOP), S).y).toBeLessThan(first!.y);
    expect(turnAt(quarter, S).x).toBeGreaterThan(turned!.x);
    const [flat, stood] = [itemBox(at(TOP), VIEW), itemBox(quarter, VIEW)];
    expect(stood.width).toBeCloseTo(flat.height);
    expect(stood.height).toBeCloseTo(flat.width);
  });

  it('is turned by hand for everything but a round table and a single seat', () => {
    const { plan } = padStartOf('rows', 'en').pad.floor;
    expect([TOP, table(1), ROW, ALONE].map((id) => turnsRound(at(id, plan!)))).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });
});

describe('a chair in the page', () => {
  it('says which way its table is not', () => {
    const ways = chairsIn(WEDDING, at(table(3))).map(({ seat }) =>
      chairAt(at(table(3)), VIEW, seat),
    );
    expect(ways[2]?.outward).toBe('right');
    expect(ways[7]?.outward).toBe('left');
    expect(chairAt(at(table(3)), VIEW, 99)).toBeNull();
  });

  it('is what the domain says it is, however many guests there are', () => {
    const plan = crowd(1000);
    for (const one of [...WEDDING.tables, ...plan.tables.slice(0, 20)]) {
      const from = WEDDING.tables.includes(one) ? WEDDING : plan;
      const item = at(one.id, from);
      const usable = usableChairs(item);
      for (const { seat, state, guest } of chairsIn(from, item))
        expect({ state, guest }).toEqual(chairStateOf(from, one.id, seat, !usable.includes(seat)));
    }
    expect(initialsIn(WEDDING, at(table(3)))[3]).toBe('MS');
  });
});

describe('a picture of an item', () => {
  it('stops where one gesture could not bring it into sight', () => {
    const plan = padStartOf('rows', 'en').pad.floor.plan!;
    const long = withOne(at(ROW, plan), { seats: 60 } as never);
    const size = { w: 942, h: 754 };
    const whole = pictureBox(long, VIEW, size)!;
    const near = pictureBox(long, { s: 2, ox: 0, oy: 0 }, size)!;
    expect(whole.width).toBeGreaterThan(60 * 50 * S);
    expect(near.width).toBeLessThanOrEqual(3 * size.w + 2);
    expect(pictureBox(at(table(1)), { s: 2, ox: -9000, oy: 0 }, size)).toBeNull();
  });

  it('writes the number when the name does not fit', () => {
    expect(nameThatFits('Table 10', 70, 13)).toBe('Table 10');
    expect(nameThatFits('Table 10', 40, 13)).toBe('10');
    expect(nameThatFits('Family and friends', 70, 13)).toBe('Family and…');
    expect(nameThatFits('Family', 10, 13)).toBe('');
  });
});
