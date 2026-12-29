import { describe, expect, it } from 'vitest';

import {
  SWITCH,
  filterColumns,
  nameBeside,
  scrollClear,
  shareRow,
  underFade,
  whosPage,
} from './overviewStagesFit.ts';
import { TOLD } from './overviewStagesSample.ts';
import { peopleOf } from './overviewStagesWhosHere.ts';

describe('Who’s here on an iPad at the accessibility sizes, the rules under it (sc-190512)', () => {
  const page = (textScale: number, narrow: boolean, tablet = true) =>
    whosPage({ narrow, tablet, textScale });

  it('has one pane from the first accessibility size on, on an iPad alone', () => {
    expect([1, 1.353, 1.786, 3.571].map((scale) => page(scale, false))).toEqual([
      'pad',
      'pad',
      'onePane',
      'onePane',
    ]);
    expect([1.353, 1.786].map((scale) => page(scale, true))).toEqual(['phone', 'onePane']);
    expect(page(3.571, true, false)).toBe('phone');
  });

  it('puts the filters four, two or one to a row by the widest and the track', () => {
    const SIDE = 1138;
    const UPRIGHT = 770;
    const NARROW = 475;
    const LARGEST = 370;
    const FIRST = 240;

    expect(filterColumns({ track: SIDE, widest: FIRST })).toBe(4);
    expect(filterColumns({ track: UPRIGHT, widest: FIRST })).toBe(2);
    expect(filterColumns({ track: SIDE, widest: LARGEST })).toBe(2);
    expect(filterColumns({ track: UPRIGHT, widest: LARGEST })).toBe(2);
    expect(filterColumns({ track: NARROW, widest: LARGEST })).toBe(1);
    expect(filterColumns({ track: 410, widest: 100 })).toBe(4);
    expect(filterColumns({ track: 409, widest: 100 })).toBe(2);
    expect(filterColumns({ track: 206, widest: 100 })).toBe(2);
    expect(filterColumns({ track: 205, widest: 100 })).toBe(1);
  });

  it('puts Stations under People once either word would break in its half', () => {
    const beside = (track: number) => shareRow({ track, widest: 176.2, of: SWITCH });

    expect([475, 364, 363].map(beside)).toEqual([true, true, false]);
  });

  it('keeps the event’s name beside Staff until its longest word would break there', () => {
    const beside = (across: number) => nameBeside({ across, staff: 180, words: [60, 167.4] });

    expect([475, 360, 359].map(beside)).toEqual([true, true, false]);
  });

  it('counts a button as under the fade once any part of it is', () => {
    expect(underFade({ bottom: 786.4, fade: 786 })).toBe(false);
    expect(underFade({ bottom: 787, fade: 786 })).toBe(true);
  });

  it('scrolls for a button only what it is short of', () => {
    expect(scrollClear({ bottom: 1000, fade: 786, room: 28 })).toBe(242);
    expect(scrollClear({ bottom: 700, fade: 786, room: 28 })).toBe(0);
  });

  it('knows whose station has nobody on it', () => {
    const on = (state: keyof typeof TOLD) => {
      const { staff, now, event } = TOLD[state];

      return peopleOf(staff, now, event.timeZone, false).notHere.map((one) => one.nobodyOn);
    };

    expect(on('day')).toEqual([null, 'Bar']);
    expect(on('dayVacated')).toEqual([null, null]);
    expect(on('daySameName')).toEqual([null, 'Bar', null]);
  });
});
