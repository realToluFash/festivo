import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  HELD_BOARDS,
  heldBehind,
  heldBoardOf,
  heldHref,
  LONG_NIGHT_EVENT,
  NIGHT_EVENT,
  opensBehindFirst,
  showsBehind,
} from './heldBackModel.ts';

describe('an event held from outside, opened over another screen (sc-113614)', () => {
  it('names Your night by its event and goes back to it', () => {
    expect(heldBehind(heldBoardOf({ over: 'night' }))).toEqual({
      name: NIGHT_EVENT,
      href: '/demo/my-night?state=app',
    });
  });

  it("names a staff link by the person's full name", () => {
    expect(heldBehind(heldBoardOf({ over: 'link' }))?.name).toBe('Ada Obi');
  });

  it('reads Back over a screen with no title', () => {
    expect(heldBehind(heldBoardOf({ over: 'untitled' }))?.name).toBeNull();
  });

  it('shows no ‹ on the event the account landed on (sc-71)', () => {
    expect(heldBehind(heldBoardOf({ over: 'landing' }))).toBeNull();
  });

  it('carries a 40-character name for the fit check', () => {
    expect([...LONG_NIGHT_EVENT]).toHaveLength(40);
    expect(heldBehind(heldBoardOf({ over: 'night', long: '1' }))?.name).toBe(LONG_NIGHT_EVENT);
  });

  it('lists every level over each screen, and the landing', () => {
    expect(HELD_BOARDS).toHaveLength(12);
    expect(new Set(HELD_BOARDS.map((board) => board.href)).size).toBe(HELD_BOARDS.length);
  });

  it('opens the screen behind first, then pushes the event over it', () => {
    const board = heldBoardOf({ over: 'night' });

    expect(opensBehindFirst(board)).toBe(true);
    expect(heldHref({ ...board, pushed: true })).toBe(
      '/demo/held-back?over=night&level=view&pushed=1',
    );
    expect(opensBehindFirst(heldBoardOf({ over: 'night', pushed: '1' }))).toBe(false);
    expect(opensBehindFirst(heldBoardOf({ over: 'landing' }))).toBe(false);
  });

  it('draws ‹ on Overview with something behind, on a phone and upright', () => {
    expect(showsBehind('phone', 'overview', true)).toBe(true);
    expect(showsBehind('tabletPortrait', 'overview', true)).toBe(true);
  });

  it('draws no ‹ on People, in landscape, or with nothing behind', () => {
    expect(showsBehind('phone', 'people', true)).toBe(false);
    expect(showsBehind('tabletPortrait', 'people', true)).toBe(false);
    expect(showsBehind('tabletLandscape', 'overview', true)).toBe(false);
    expect(showsBehind('phone', 'overview', false)).toBe(false);
  });

  it("gates the event's ‹ row by that rule", () => {
    const inside = readFileSync(
      fileURLToPath(new URL('../doorCode/Inside.tsx', import.meta.url)),
      'utf8',
    );

    expect(inside).toContain(
      'const backRow = behind != null && !onDates && showsBehind(kind, at, true);',
    );
    expect(inside).toContain('{backRow && (');
    expect(inside).toContain('testID="inside.behind.back"');
  });
});
