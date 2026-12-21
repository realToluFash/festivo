import { describe, expect, it } from 'vitest';

import { countKept } from './CountKept.ts';
import { startOf } from './MessagesModel.ts';
import { allFollowChip } from './Reach.ts';
import { changeFollowOf } from './TellKinds.ts';

describe('a follow-up chip wraps its dot and count as one (sc-199213)', () => {
  it('joins the dot to its count, leaving the conditions’ dots free to wrap', () => {
    expect(countKept('Guests who… Is coming · Has a mobile number', 1204)).toBe(
      'Guests who… Is coming · Has a mobile number\u00a0·\u00a01,204',
    );
  });

  it('leaves all guests with nobody left with no count', () => {
    expect(allFollowChip(0)).toBe('All guests');
  });

  it('keeps all guests’ and a change’s count with its dot', () => {
    expect(allFollowChip(undefined)).toMatch(/^All guests\u00a0·\u00a0\d/u);
    expect(changeFollowOf(startOf('changeSent', false))?.to).toMatch(/\u00a0·\u00a0130$/u);
  });
});
