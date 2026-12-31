import { describe, expect, it } from 'vitest';

import { AUTOMATIC_BOARDS } from './AutomaticBoards.ts';
import { EVENT_FORMS_BOARD_OF, STATE_KEYS } from './automaticStates.ts';

describe('the demo index', () => {
  it('lists each state once, with the boards it is drawn on', () => {
    const drawn = AUTOMATIC_BOARDS.filter(({ what }) =>
      /\((?:board \d+|boards [\d, ]+ and \d+)\)$/u.test(what),
    );

    expect(new Set(AUTOMATIC_BOARDS.map(({ href }) => href)).size).toBe(STATE_KEYS.length);
    expect(drawn).toHaveLength(89);
    expect(drawn.filter(({ what }) => what.includes('boards'))).toHaveLength(11);
    const forms = AUTOMATIC_BOARDS.filter(({ what }) => / \(Event forms, .+\)$/u.test(what));
    expect(forms).toHaveLength(Object.keys(EVENT_FORMS_BOARD_OF).length);
    expect(AUTOMATIC_BOARDS.filter(({ what }) => what.endsWith('(not drawn)'))).toHaveLength(
      STATE_KEYS.length - drawn.length - forms.length,
    );
  });
});
