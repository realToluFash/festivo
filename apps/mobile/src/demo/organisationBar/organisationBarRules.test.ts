import { describe, expect, it } from 'vitest';

import { ORGANISATION_BAR_BOARDS } from './OrganisationBarBoards.ts';
import {
  barStep,
  nameBasis,
  readingOf,
  scrollsWhole,
  signOutRoom,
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
