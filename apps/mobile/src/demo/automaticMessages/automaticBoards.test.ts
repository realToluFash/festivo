import { describe, expect, it } from 'vitest';

import { AUTOMATIC_BOARDS } from './AutomaticBoards.ts';
import { STATE_KEYS } from './automaticStates.ts';

describe('the demo index', () => {
  it('lists each state once, with the boards it is drawn on', () => {
    const drawn = AUTOMATIC_BOARDS.filter(({ what }) =>
      /\((?:board \d+|boards \d+ and \d+)\)$/u.test(what),
    );

    expect(new Set(AUTOMATIC_BOARDS.map(({ href }) => href)).size).toBe(STATE_KEYS.length);
    expect(drawn).toHaveLength(59);
    expect(drawn.filter(({ what }) => what.includes('boards'))).toHaveLength(4);
    expect(AUTOMATIC_BOARDS.filter(({ what }) => what.endsWith('(not drawn)'))).toHaveLength(
      STATE_KEYS.length - drawn.length,
    );
  });
});
