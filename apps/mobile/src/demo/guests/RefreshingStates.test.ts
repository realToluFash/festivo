import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  areaStart,
  guestReloadOf,
  guestsStateOf,
  refreshingAt,
  titleRowOf,
} from './GuestsModel.ts';
import { GUESTS_BOARDS } from './GuestsBoards.ts';

const frame = readFileSync(join('src', 'demo', 'events', 'EventFrame.tsx'), 'utf8');

describe('Refreshing… held on screen (sc-71821)', () => {
  it('opens its two states with Refreshing… held on screen, English and Portuguese', () => {
    for (const state of ['refreshing', 'refreshingPt'] as const) {
      expect(guestsStateOf(state)).toBe(state);
      expect(refreshingAt(state)).toBe(true);
      expect(GUESTS_BOARDS.some((b) => b.href === `/demo/guests?state=${state}`)).toBe(true);
    }
    expect(titleRowOf('refreshing')).toEqual({ locale: 'en', export: true });
    expect(titleRowOf('refreshingPt')).toEqual({ locale: 'pt', export: true });
    expect(refreshingAt('inUse')).toBe(false);
    expect(refreshingAt('exportPt')).toBe(false);
    expect(refreshingAt(null)).toBe(false);
  });
});

describe('Refreshing… on a guest’s page (sc-215926)', () => {
  it('opens a loaded guest at rest and reloading, in English and Portuguese', () => {
    for (const [state, reload] of [
      ['guestAtRest', { locale: 'en', showing: false }],
      ['guestAtRestPt', { locale: 'pt', showing: false }],
      ['guestRefreshing', { locale: 'en', showing: true }],
      ['guestRefreshingPt', { locale: 'pt', showing: true }],
    ] as const) {
      expect(guestsStateOf(state)).toBe(state);
      expect(guestReloadOf(state)).toEqual(reload);
      expect(refreshingAt(state)).toBe(false);
      expect(areaStart(state)).toMatchObject({ open: 'kwame', guestPhase: 'ok', overlay: null });
      expect(GUESTS_BOARDS.some((b) => b.href === `/demo/guests?state=${state}`)).toBe(true);
    }
  });

  it('keeps no room on any other state, first load and not found included', () => {
    for (const state of ['guest', 'guestLoading', 'notFound', 'refreshing', null] as const)
      expect(guestReloadOf(state)).toBeNull();
  });
});

describe('BackSlot draws Refreshing… out of the row’s flow (sc-74113)', () => {
  it('places the drawn status inside styles.atEnd', () => {
    expect(frame).toMatch(
      /\{fits && <View style=\{\[styles\.offBell, styles\.atEnd\]\}>\{capped\(beside\.node\)\}<\/View>\}/u,
    );
  });

  it('keeps styles.atEnd absolute, so a late-growing Back is never squeezed', () => {
    expect(frame).toMatch(/\n {2}atEnd: \{ position: 'absolute', top: 0, right: 0, bottom: 0,/u);
  });
});
