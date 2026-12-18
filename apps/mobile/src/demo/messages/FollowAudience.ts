import type { Audience } from './ToAudience.ts';
import { BOOK, type Book, GROUPS } from './ToSample.ts';

/** sc-188197: a follow-up to guests matching conditions, and to a group, its locked chip beside one To. */
export const FOLLOW_AUDIENCE_STATES = ['followUpWho', 'followUpGroup'] as const;

export type FollowAudienceState = (typeof FOLLOW_AUDIENCE_STATES)[number];

export function isFollowAudienceState(state: string | null): state is FollowAudienceState {
  return FOLLOW_AUDIENCE_STATES.some((one) => one === state);
}

export const FOLLOW_AUDIENCE_BOARDS: Record<FollowAudienceState, readonly [string, string]> = {
  followUpWho: [
    'a follow-up, guests who have an email address',
    'To, then the locked chip: the conditions and their count; the same after Send, Change it',
  ],
  followUpGroup: [
    'a follow-up, a group with a 60-character name',
    'To, then the locked chip: the whole group name wraps, with its count; the same after Change it',
  ],
};

export const LONG_GROUP = 'The bride’s cousins, aunts and uncles from Lagos and Bristol';

const LONG_GROUP_BOOK: Book = {
  ...BOOK,
  groups: GROUPS.map((group) =>
    group.id === 'oldSchool' ? { ...group, name: LONG_GROUP } : group,
  ),
};

export const FOLLOW_AUDIENCES: Record<FollowAudienceState, { audience: Audience; book: Book }> = {
  followUpWho: { audience: { kind: 'who', conditions: ['hasEmail'], pick: 'who' }, book: BOOK },
  followUpGroup: {
    audience: { kind: 'who', conditions: ['group:oldSchool'], pick: 'who' },
    book: LONG_GROUP_BOOK,
  },
};
