import { describe, expect, it } from 'vitest';

import {
  type Change,
  type Inbox,
  type MarksAt,
  FOLLOW_UP,
  MESSAGES_PAGES,
  NEW_ADDRESS,
  TICKS,
  changed,
  draftOf,
  flyingOf,
  outsIn,
  resendOf,
  seedOf,
  whoOf,
} from './messages.ts';
import { RECEIPTS_GROUP, RECEIPT_STATES } from './messagesReceipts.ts';
import { GROUPS } from './messagesTo.ts';

const FIRST: MarksAt = 'new';
const FOLLOW: MarksAt = 'new+1';
const FOLLOW_UP_BODY = [{ kind: 'text' as const, text: FOLLOW_UP }];
const two = seedOf('twoReceipts');

const whoAt = (inbox: Inbox, at: MarksAt) => whoOf(inbox, 'new', 'new', GROUPS, at);
const reachedAt = (inbox: Inbox, at: MarksAt) => whoAt(inbox, at).reach.reached;
const openAt = (inbox: Inbox, at: MarksAt) =>
  changed(inbox, { kind: 'reached', of: 'new', thread: 'new', at });
const linesOf = (inbox: Inbox, at: MarksAt, id: string) =>
  whoAt(inbox, at)
    .groups.flatMap((group) => group.people)
    .find((one) => one.id === id)
    ?.lines.map((line) => line.word);
const missed = (inbox: Inbox, at: MarksAt) =>
  whoAt(inbox, at)
    .groups.filter((group) => group.key !== 'told' && group.key !== 'reached')
    .flatMap((group) => group.people.map((one) => one.id));
const did = (inbox: Inbox, at: MarksAt, ...changes: Change[]) =>
  changes.reduce(changed, openAt(inbox, at));
const lands = (inbox: Inbox) =>
  flyingOf(inbox).reduce((now, one) => changed(now, { kind: 'landed', ...one }), inbox);

const BOTH: readonly [MarksAt, MarksAt][] = [
  [FIRST, FOLLOW],
  [FOLLOW, FIRST],
];

describe('A receipt under each message sent (sc-205047)', () => {
  it('counts and names each message’s own guests', () => {
    expect(whoAt(two, FIRST).reach).toMatchObject({ reached: 93, of: 96 });
    expect(whoAt(two, FOLLOW).reach).toMatchObject({ reached: 91, of: 96 });
    expect(missed(two, FIRST).sort()).toEqual(['priyanka', 'sophie', 'tomas']);
    expect(missed(two, FOLLOW).sort()).toEqual(['amaka', 'joaquin', 'sophie', 'tomas', 'yuki']);
  });

  it.each(BOTH)('marks and unmarks a guest in both on %s only', (at, other) => {
    const told = did(two, at, { kind: 'toldInPerson', id: 'tomas', thread: 'new' });

    expect(reachedAt(told, at)).toBe(reachedAt(two, at) + 1);
    expect(whoAt(told, other)).toEqual(whoAt(two, other));
    expect(whoAt(changed(told, { kind: 'undoTold', id: 'tomas', thread: 'new' }), at)).toEqual(
      whoAt(two, at),
    );
  });

  it.each(BOTH)('sends again to a new address from %s only, then delivers there', (at, other) => {
    const fixed = did(two, at, {
      kind: 'fixed',
      id: 'tomas',
      thread: 'new',
      fix: 'fixEmail',
      address: NEW_ADDRESS,
    });
    const again = changed(fixed, { kind: 'sendAgain', id: 'tomas', thread: 'new' });

    expect(flyingOf(again)).toEqual([{ at, ids: ['tomas'] }]);
    expect(reachedAt(again, at)).toBe(reachedAt(two, at));

    const landed = lands(again);

    expect(reachedAt(landed, at)).toBe(reachedAt(two, at) + 1);
    expect(linesOf(landed, at, 'tomas')).toContain('Email · Delivered');
    expect(reachedAt(landed, other)).toBe(reachedAt(two, other));
    expect(linesOf(landed, other, 'tomas')).toContain('Email · Bounced');
    expect(flyingOf(landed)).toEqual([]);

    const later = did(landed, other, { kind: 'sendAgain', id: 'tomas', thread: 'new' });

    expect(reachedAt(lands(later), other)).toBe(reachedAt(two, other) + 1);
  });

  it.each([
    [FIRST, FOLLOW, ['priyanka'], 1],
    [FOLLOW, FIRST, ['yuki', 'amaka'], 1],
  ] as const)('resends to %s’s own guests, and only there', (at, other, ids, credits) => {
    const open = changed(openAt(two, at), { kind: 'resend', resend: TICKS, of: 'new', at });
    const check = resendOf(open, 'new', TICKS, GROUPS);
    const sent = changed(open, { kind: 'resent', thread: 'new', ticks: TICKS });

    expect(check).toMatchObject({ waiting: missed(two, at).length, count: ids.length, credits });
    expect(sent.balance).toBe(two.balance - credits);
    expect(flyingOf(sent)).toEqual([{ at, ids: [...ids] }]);
    expect(reachedAt(lands(sent), at)).toBe(reachedAt(two, at) + ids.length);
    expect(whoAt(lands(sent), other)).toEqual(whoAt(two, other));
  });

  it('holds a resend’s texts with no credits, and does not count them', () => {
    const open = openAt({ ...two, balance: 0 }, FIRST);
    const sent = changed(open, { kind: 'resent', thread: 'new', ticks: TICKS });

    expect(linesOf(sent, FIRST, 'priyanka')).toContain('SMS · Held');
    expect(flyingOf(sent)).toEqual([]);
  });

  it('starts a later follow-up with nothing marked, and keeps the earlier marks through a Cancel', () => {
    const told = did(two, FOLLOW, { kind: 'toldInPerson', id: 'amaka', thread: 'new' });
    const draft = { ...draftOf(outsIn(told, 'new')[0]!.to, 'check', false), body: [] };
    const gone = changed(
      { ...told, pane: { kind: 'compose' }, draft: { ...draft, subject: FOLLOW_UP } },
      { kind: 'go' },
    );

    expect(outsIn(gone, 'new')).toHaveLength(3);
    expect(whoAt(gone, FOLLOW)).toEqual(whoAt(told, FOLLOW));
    expect(whoAt(gone, 'new+2').groups.find((group) => group.key === 'told')?.count).toBe(0);
    expect(whoAt(changed(gone, { kind: 'cancel' }), FOLLOW)).toEqual(whoAt(told, FOLLOW));
  });

  describe('with a check open to resend Parking', () => {
    const wrote: Inbox = {
      ...seedOf('conversation'),
      pane: { kind: 'compose' },
      draft: { ...draftOf({ kind: 'all' }, 'check', false, 'parking'), body: FOLLOW_UP_BODY },
    };
    const counting = changed(wrote, { kind: 'go' });
    const checking = [
      { kind: 'reached', of: 'parking', thread: 'parking', at: 'parking' } as const,
      { kind: 'resend', resend: TICKS } as const,
    ].reduce<Inbox>(changed, counting);

    it('closes it when the follow-up’s Cancel brings its words back', () => {
      expect(checking.resend?.thread).toBe('parking');

      const back = changed(checking, { kind: 'cancel' });

      expect(back.resend).toBeNull();
      expect(back.pane).toEqual({ kind: 'compose' });
      expect(back.draft).toMatchObject({ thread: 'parking', body: FOLLOW_UP_BODY });
      expect(changed(back, { kind: 'open', id: 'parking' }).pane).toEqual({ kind: 'compose' });
    });

    it('closes it when Parking opens on words cancelled while the host was elsewhere', () => {
      const away: Inbox = {
        ...checking,
        outs: [],
        pane: { kind: 'idle' },
        followUps: [{ ...wrote.draft!, step: 'write', cancelled: { at: '10:05' } }],
      };
      const back = changed(away, { kind: 'open', id: 'parking' });

      expect(back.resend).toBeNull();
      expect(back.draft).toMatchObject({ thread: 'parking', body: FOLLOW_UP_BODY });
    });
  });

  it('links its states from the demo home once', () => {
    const page = MESSAGES_PAGES.find((one) => one.name === RECEIPTS_GROUP);

    expect(page?.states.map((one) => one.to.split('state=')[1])).toEqual(
      RECEIPT_STATES.map((one) => one.key),
    );
  });
});
