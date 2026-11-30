import { describe, expect, it } from 'vitest';

import {
  HELD_BOARDS,
  heldBehind,
  heldBoardOf,
  LONG_NIGHT_EVENT,
  NIGHT_EVENT,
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
});
