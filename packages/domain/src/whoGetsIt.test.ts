import { describe, expect, it } from 'vitest';

import {
  conditionsKey,
  conditionsOfKey,
  deletedGroups,
  groupsOf,
  matching,
  sameConditions,
} from './whoGetsIt.ts';

describe('matching', () => {
  const guests = [
    { id: '1', name: 'Émile Okoro', flag: null, email: 'emile@example.test', language: 'en' },
    { id: '2', name: 'Ada Bello', flag: 'no_address' as const, language: 'fr' },
  ];

  it('matches any part of the name, ignoring case and accents, and the address with guests.manage', () => {
    expect(matching(guests, 'emi', true).map((guest) => guest.id)).toEqual(['1']);
    expect(matching(guests, 'BELL', true).map((guest) => guest.id)).toEqual(['2']);
    expect(matching(guests, 'example.test', true).map((guest) => guest.id)).toEqual(['1']);
    expect(matching(guests, 'example.test', false)).toEqual([]);
    expect(matching(guests, '  ', false)).toHaveLength(2);
  });
});

describe('conditionsKey', () => {
  it('reads back the conditions it was made from, No group included', () => {
    const conditions = [
      { type: 'coming' as const },
      { type: 'inGroup' as const, groupId: 'g1' },
      { type: 'inGroup' as const, groupId: null },
    ];

    expect(conditionsOfKey(conditionsKey(conditions))).toEqual(conditions);
  });
});

describe('deletedGroups', () => {
  it('names a group the book no longer has by the name the API read back', () => {
    const groups = groupsOf({ audiences: [], groups: [{ id: 'g2', name: 'Work' }] }, [
      { type: 'inGroup', groupId: 'g1', group: { name: 'Family', deleted: true } },
    ]);
    const who = {
      kind: 'conditions' as const,
      pick: 'who' as const,
      conditions: [
        { type: 'inGroup' as const, groupId: 'g1' },
        { type: 'inGroup' as const, groupId: 'g2' },
      ],
    };

    expect(deletedGroups(who, groups)).toEqual(['Family']);
    expect(deletedGroups({ kind: 'all' }, groups)).toEqual([]);
  });
});

describe('sameConditions', () => {
  it('ignores the order, and a group’s name', () => {
    const named = { type: 'inGroup' as const, groupId: 'g_1', group: { name: 'Family' } };

    expect(
      sameConditions(
        [{ type: 'coming' }, named],
        [{ groupId: 'g_1', type: 'inGroup' }, { type: 'coming' }],
      ),
    ).toBe(true);
    expect(sameConditions([named], [{ type: 'inGroup', groupId: 'g_2' }])).toBe(false);
    expect(sameConditions([named], [named, { type: 'coming' }])).toBe(false);
  });
});
