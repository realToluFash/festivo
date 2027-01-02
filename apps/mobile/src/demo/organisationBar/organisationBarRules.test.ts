import { describe, expect, it } from 'vitest';

import { ORGANISATION_BAR_BOARDS } from './OrganisationBarBoards.ts';
import {
  barStep,
  countryNameRoom,
  inputGrowth,
  nameBasis,
  pageTail,
  readingOf,
  scrollsWhole,
  signOutRoom,
  stepCap,
} from './organisationBarRules.ts';

describe('Your organisation bar demo (sc-190530)', () => {
  it('reads only in the loading state, and holds the read when asked', () => {
    expect(readingOf(undefined, undefined)).toBe('none');
    expect(readingOf('withdrawn', '1')).toBe('none');
    expect(readingOf('loading', undefined)).toBe('timed');
    expect(readingOf('loading', '1')).toBe('held');
  });

  it('keeps the step count the sign-up came with', () => {
    expect(barStep(false)).toEqual([3, 4]);
    expect(barStep(true)).toEqual([1, 2]);
  });

  it('moves the bar, Terms and Continue into the page from the first accessibility size, and no sooner', () => {
    expect(scrollsWhole(1)).toBe(false);
    expect(scrollsWhole(1.353)).toBe(false);
    expect(scrollsWhole(1.786)).toBe(true);
    expect(scrollsWhole(3.119)).toBe(true);
  });

  it('keeps the name more room beside Sign out as the text grows', () => {
    expect(nameBasis(1)).toBe(120);
    expect(nameBasis(1.5)).toBe(180);
  });

  it('allows for the wider sides of Sign out, and never a room under none', () => {
    expect(signOutRoom(335)).toBe(327);
    expect(signOutRoom(0)).toBe(0);
  });

  it('grows the words to 38 at the first accessibility size and 43 at the largest, and caps none below', () => {
    expect(stepCap(1.353)).toBeNull();
    expect(stepCap(1.786)).toBe(38);
    expect(stepCap(3.119)).toBe(43);
  });

  it('holds what is typed to the same size as the words around it', () => {
    expect(inputGrowth(17, 1)).toBeUndefined();
    expect(17 * inputGrowth(17, 3.119)!).toBeCloseTo(43);
  });

  it('ends the page 34 above the edge over a home indicator and 16 without one or in a sheet, its own 16 counted', () => {
    expect(16 + pageTail(34, false)).toBe(34);
    expect(16 + pageTail(0, false)).toBe(16);
    expect(16 + pageTail(34, true)).toBe(16);
  });

  it('leaves the country name what the field keeps beside its chevron', () => {
    const field = { borderWidth: 1, paddingHorizontal: 12, gap: 8, chevron: 14 };

    expect(countryNameRoom(343, field)).toBe(295);
    expect(countryNameRoom(0, field)).toBe(0);
  });

  it('links each state the Design section names, the held loading state among them', () => {
    expect(ORGANISATION_BAR_BOARDS.map(({ href }) => href)).toEqual([
      '/demo/organisation?state=loading&hold=1',
      '/demo/organisation?state=loading',
      '/demo/organisation',
      '/demo/organisation?via=google',
      '/demo/invited',
      '/demo/organisation?state=waiting',
    ]);
  });
});
