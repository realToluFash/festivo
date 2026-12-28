import { describe, expect, it } from 'vitest';

import { SORTED } from '../guestList/guestListSample.ts';
import { groupsOf } from './guestGroups.ts';

describe('the event’s groups', () => {
  it('count everybody in them, companions too, and leave out who has none', () => {
    const groups = groupsOf(SORTED);
    const inOne = SORTED.filter((one) => one.group != null);

    expect(new Set(groups.map((one) => one.name)).size).toBe(groups.length);
    expect(groups.reduce((sum, one) => sum + one.people, 0)).toBe(
      inOne.reduce((sum, one) => sum + 1 + one.companions.length, 0),
    );
    expect(groupsOf([])).toEqual([]);
  });
});
