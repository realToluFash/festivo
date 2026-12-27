import { describe, expect, it } from 'vitest';

import { WRITE_BOARDS } from './WriteBoards.ts';
import { BOARD_OF, STATE_KEYS } from './writeStates.ts';

describe('the demo index', () => {
  it('lists each state once, with the board it is drawn on', () => {
    const boards = Object.values(BOARD_OF).filter((board) => board != null);

    expect(new Set(WRITE_BOARDS.map(({ href }) => href)).size).toBe(STATE_KEYS.length);
    expect(new Set(boards).size).toBe(41);
    expect(WRITE_BOARDS.filter(({ what }) => /\(board \d+\)$/u.test(what))).toHaveLength(41);
  });
});
