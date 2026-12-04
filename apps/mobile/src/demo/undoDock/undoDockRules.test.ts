import { describe, expect, it } from 'vitest';

import {
  bandTextMax,
  footRoom,
  tabLabelSize,
  tabLanguageOf,
  tabSlot,
  undoDocks,
  undoScale,
  undoSizeOf,
  wholeSize,
} from './undoDockRules.ts';

const AX5 = 3.571;
const SEVENTH = 1.353;

describe('where the Undo line sits', () => {
  it('stays under the strip at the default size and the sixth step, and on a tablet', () => {
    expect(undoDocks(true, 1)).toBe(false);
    expect(undoDocks(true, 1.235)).toBe(false);
    expect(undoDocks(false, AX5)).toBe(false);
  });

  it('docks above the tabs on a phone from the seventh step', () => {
    expect(undoDocks(true, SEVENTH)).toBe(true);
    expect(undoDocks(true, 1.786)).toBe(true);
    expect(undoDocks(true, AX5)).toBe(true);
  });

  it('keeps the band to half the room, the words scrolling past it', () => {
    expect(bandTextMax(717, 74, 36)).toBe(248);
    expect(bandTextMax(100, 74, 36)).toBe(0);
  });

  it('holds the tallest band at the list’s foot, never less', () => {
    expect(footRoom(0, 298.4)).toBe(299);
    expect(footRoom(299, 120)).toBe(299);
    expect(footRoom(299, 512)).toBe(512);
  });
});

describe('every word whole', () => {
  it('keeps the chosen size while the widest word fits', () => {
    expect(wholeSize(15, AX5, 206, 362)).toBeCloseTo(53.565);
  });

  it('steps down to the largest size that fits, never under the default', () => {
    expect(wholeSize(15, AX5, 724, 362)).toBe(26);
    expect(wholeSize(15, AX5, 4000, 362)).toBe(15);
  });

  it('draws at the chosen size until the room is known', () => {
    expect(wholeSize(13, 2, 0, 0)).toBe(26);
  });
});

describe('the tabs read whole', () => {
  it('share a tab’s room after the gaps and padding', () => {
    expect(tabSlot(386, 3, 4, 8)).toBe(110);
    expect(tabSlot(0, 3, 4, 8)).toBe(0);
  });

  it('draw Service and Suivant whole at AX5 at one smaller size', () => {
    expect(tabLabelSize(AX5, 191, 110)).toBe(30);
    expect(tabLabelSize(AX5, 197, 110)).toBe(29);
  });

  it('keep the chosen size where every label fits', () => {
    expect(tabLabelSize(1.786, 99, 110)).toBeCloseTo(26.79);
    expect(tabLabelSize(1, 55, 110)).toBe(15);
  });
});

describe('the stand-ins', () => {
  it('read the size and language from the route, the device by default', () => {
    expect(undoSizeOf('ax5')).toBe('ax5');
    expect(undoSizeOf('nope')).toBe('device');
    expect(undoScale('ax5', 1)).toBe(AX5);
    expect(undoScale('device', 1.2)).toBe(1.2);
    expect(tabLanguageOf('fr')).toBe('fr');
    expect(tabLanguageOf(undefined)).toBe('en');
  });
});
