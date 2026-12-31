import type { Audience } from './ToAudience.ts';
import { BOOK, type Book, GROUPS } from './ToSample.ts';

/** sc-188197: a follow-up to guests matching conditions, and to a group, its locked chip beside one To; sc-199213: three conditions, which wrap on an iPhone SE, and guests chosen by name. */
export const FOLLOW_AUDIENCE_STATES = [
  'followUpWho',
  'followUpGroup',
  'followUpLong',
  'followUpChosen',
] as const;

export type FollowAudienceState = (typeof FOLLOW_AUDIENCE_STATES)[number];

/** sc-191106: a sent message to a group whose guests have all since been removed, on opening and after Soirely's refusal. */
export const FOLLOW_NOBODY_STATES = ['followGroupGone', 'followGroupRefused'] as const;

export type FollowNobodyState = (typeof FOLLOW_NOBODY_STATES)[number];

export function isFollowNobodyState(state: string | null): state is FollowNobodyState {
  return FOLLOW_NOBODY_STATES.some((one) => one === state);
}

export const FOLLOW_NOBODY_BOARDS: Record<FollowNobodyState, readonly [string, string]> = {
  followGroupGone: [
    'a follow-up to a group, nobody left',
    'To, then the locked chip: the whole group name, with no count; No recipients remain on the guest list',
  ],
  followGroupRefused: [
    'a follow-up to a group refused, nobody left',
    'The reason over the composer, the draft kept; the chip names the group with no count',
  ],
};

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
  followUpLong: [
    'a follow-up, guests who are coming with an email address and a mobile number',
    'To, then the locked chip: three conditions wrap on an iPhone SE, the dot and count on one line',
  ],
  followUpChosen: [
    'a follow-up, three guests picked through Choose guests',
    'To, then the locked chip: Choose guests and its count on one line; the same after Change it',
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
  followUpLong: {
    audience: { kind: 'who', conditions: ['coming', 'hasEmail', 'hasMobile'], pick: 'who' },
    book: BOOK,
  },
  followUpChosen: {
    audience: { kind: 'who', conditions: [], pick: 'chosen', chosen: ['g1', 'g2', 'g3'] },
    book: BOOK,
  },
};
