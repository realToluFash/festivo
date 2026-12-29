import { describe, expect, it } from 'vitest';

import { WRITE_BOARDS } from './WriteBoards.ts';
import { BOARD_OF, STATE_KEYS } from './writeStates.ts';

describe('the demo index', () => {
  it('lists each state once, with the board it is drawn on', () => {
    const boards = Object.values(BOARD_OF).filter((board) => board != null);

    expect(new Set(WRITE_BOARDS.map(({ href }) => href)).size).toBe(STATE_KEYS.length);
    expect(new Set(boards).size).toBe(60);
    expect(WRITE_BOARDS.filter(({ what }) => /\(board \d+\)$/u.test(what))).toHaveLength(56);
    expect(
      WRITE_BOARDS.flatMap(({ what }) => /\((boards \d+ and \d+)\)$/u.exec(what)?.[1] ?? []),
    ).toEqual(['boards 11 and 51', 'boards 12 and 52', 'boards 16 and 64', 'boards 34 and 58']);
  });
});
