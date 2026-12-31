import { describe, expect, it } from 'vitest';

import { FINDER_GAP, HINT, PHONE_FINDER_LEAST } from '../../kit/scanLayout.ts';
import { crowdsName, finderIn, headMost, resultMost } from './scanCodeRoom.ts';

const PHONE = { width: 393, height: 852, insets: { top: 59, bottom: 34 } };
const SMALL = { width: 375, height: 667, insets: { top: 20, bottom: 0 } };
const UPRIGHT = { width: 834, height: 1194, insets: { top: 24, bottom: 20 } };
const SIDE = { width: 774, height: 834, insets: { top: 24, bottom: 20 } };

describe('where the brackets stand', () => {
  it.each([
    ['phone', PHONE, 183, { left: 72.5, top: 332.5, side: 248 }],
    ['portrait', UPRIGHT, 106, { left: 247, top: 440, side: 340 }],
    ['landscape', SIDE, 0, { left: 207, top: 281, side: 360 }],
  ] as const)('at rest as the boards draw them: %s', (layout, window, headEnd, at) => {
    expect(finderIn({ layout, ...window, headEnd })).toEqual(at);
  });

  it('gives up size on a small phone, and never the room under the notice', () => {
    const { top, side } = finderIn({ layout: 'phone', ...SMALL, headEnd: 142, noticeEnd: 370 });

    expect(top).toBe(386);
    expect(side).toBeLessThan(248);
    expect(top + side + FINDER_GAP + HINT).toBeLessThanOrEqual(SMALL.height);
  });

  it('never gets too small to hold a code in', () => {
    const { side } = finderIn({ layout: 'phone', ...SMALL, headEnd: 142, noticeEnd: 500 });

    expect(side).toBe(PHONE_FINDER_LEAST);
  });
});

it('leaves the brackets, or a result, their room under a head of any text size', () => {
  for (const { height, insets } of [PHONE, SMALL, UPRIGHT]) {
    const end = insets.top + headMost(height, insets, null);

    expect(height - end - 16).toBeGreaterThanOrEqual(PHONE_FINDER_LEAST);
    expect(resultMost('phone', height, end)).toBeGreaterThanOrEqual(Math.floor(height * 0.4) - 1);
  }
});

it('keeps a result out of the notice’s place, and closer to it beside the camera', () => {
  expect(resultMost('phone', 667, 322)).toBe(667 - 322 - 16);
  expect(resultMost('landscape', 834, 430, 16)).toBe(834 - 430 - 16 - 4);
});

it('drops Check in under a companion’s name before it does under their host’s', () => {
  const inFrench = { row: 335, action: 157 };

  expect(crowdsName(inFrench, 52, 1)).toBe(false);
  expect(crowdsName(inFrench, 52 + 24, 1)).toBe(true);
  expect(crowdsName({ row: 335, action: 118 }, 52 + 24, 1)).toBe(false);
  expect(crowdsName({ row: 0, action: 157 }, 52, 1)).toBe(false);
});
