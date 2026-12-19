import type { Guest } from '@soirely/api-client';
import { shownReply } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { BLANK, inputOf } from './guestMessages.ts';
import {
  leavesToGuest,
  remindOffered,
  returnsTo,
  reminderCancelled,
  reminderWent,
  stillFrom,
} from './guestReminder.ts';

const NOW = new Date('2026-11-03T09:41:00Z');
const ENDS = '2026-11-07T15:00:00Z';

const guest = (over: Partial<Guest> = {}) =>
  ({
    id: 'g_emeka',
    fullName: 'Dr Emeka Nwosu',
    reply: 'noReply',
    invitation: { at: '2026-10-01T09:00:00Z', how: 'email' },
    companions: [],
    ...over,
  }) as unknown as Guest;

const event = (phase = 'planning', permissions = ['guests.read', 'messages.manage']) =>
  ({ permissions, phase, concludedAt: null, endsAt: ENDS }) as Parameters<typeof remindOffered>[1];

describe('Send reminder on a guest’s details (sc-155983)', () => {
  it('is offered for an invited guest who has not replied', () => {
    expect(remindOffered(guest(), event(), NOW)).toBe(true);
  });

  it('is not offered for a guest who replied, whichever of the three ways', () => {
    for (const reply of ['coming', 'maybe', 'notComing'] as const)
      expect(remindOffered(guest({ reply }), event(), NOW), reply).toBe(false);
  });

  it('is not offered for a guest not yet invited, nor a walk-in', () => {
    const notYet = guest({ invitation: null });

    expect(shownReply(notYet)).toBe('notYetInvited');
    expect(remindOffered(notYet, event(), NOW)).toBe(false);
    expect(remindOffered(guest({ walkIn: true }), event(), NOW)).toBe(false);
  });

  it('is not offered without messages.manage, even to a member who manages guests', () => {
    const permissions = ['guests.read', 'guests.manage', 'messages.read'];

    expect(remindOffered(guest(), event('planning', permissions), NOW)).toBe(false);
  });

  it('is not offered on a Draft, nor on an event finished more than 30 days ago', () => {
    expect(remindOffered(guest(), event('draft'), NOW)).toBe(false);
    expect(remindOffered(guest(), event('finished'), new Date('2026-12-08T09:41:00Z'))).toBe(false);
  });

  it('is offered on a paused event, and on one finished up to 30 days ago', () => {
    expect(remindOffered(guest(), event('paused'), NOW)).toBe(true);
    expect(remindOffered(guest(), event('finished'), new Date('2026-12-07T14:59:00Z'))).toBe(true);
  });

  it('is offered once replies have closed at the Reply by date', () => {
    const closed = { ...event(), replyBy: '2026-11-01', repliesClosedOn: '2026-11-01' };

    expect(remindOffered(guest(), closed, NOW)).toBe(true);
  });

  it('goes to the guest chosen and nobody else, however they reply while it is written', () => {
    const to = { kind: 'chosen', ids: ['g_emeka'] } as const;

    expect(inputOf({ ...BLANK, to, message: 'See you there' })).toMatchObject({
      audience: 'chosen',
      guestIds: ['g_emeka'],
    });
  });
});

describe('the way back from a reminder (sc-155983)', () => {
  const writing = { at: 'draft' } as const;
  const sent = { at: 'message', id: 'm_1' } as const;

  it('returns to the guest from the reminder, before it is sent and after', () => {
    expect(leavesToGuest(writing, { kind: 'new' }, null)).toBe(true);
    expect(leavesToGuest(reminderWent(writing, 'm_1'), { kind: 'message' }, 'm_1')).toBe(true);
  });

  it('returns to Messages from the list, another message, and a New message begun after it went', () => {
    expect(leavesToGuest(writing, null, null)).toBe(false);
    expect(leavesToGuest(writing, { kind: 'message' }, 'm_2')).toBe(false);
    expect(leavesToGuest(sent, { kind: 'message' }, 'm_2')).toBe(false);
    expect(leavesToGuest(sent, { kind: 'new' }, null)).toBe(false);
    expect(leavesToGuest(null, { kind: 'new' }, null)).toBe(false);
  });

  it('goes back through the message from who it reached', () => {
    expect(leavesToGuest(sent, { kind: 'reached' }, 'm_1')).toBe(false);
  });

  it('keeps the reminder as it was when another message goes', () => {
    expect(reminderWent(sent, 'm_2')).toBe(sent);
    expect(reminderWent(null, 'm_2')).toBeNull();
  });

  it('is writing the reminder again once its ten seconds are cancelled', () => {
    expect(reminderCancelled(sent, 'm_1')).toEqual(writing);
    expect(reminderCancelled(sent, 'm_2')).toBe(sent);
  });

  it('ends when another message cancelled takes the reminder’s place in the box', () => {
    expect(reminderCancelled(writing, 'm_2')).toBeNull();
  });

  it('opens Guests on the same guest until the host closes them or opens another', () => {
    const from = { guestId: 'g_emeka', since: undefined };

    expect(stillFrom(from, 'g_emeka')).toBe(from);
    expect(stillFrom(from, null)).toBeNull();
    expect(stillFrom(from, 'g_nadia')).toBeNull();
    expect(stillFrom(null, 'g_emeka')).toBeNull();
    expect(returnsTo(from, undefined)).toBe('g_emeka');
    expect(returnsTo(null, undefined)).toBeUndefined();
  });

  it('opens Guests on who changed, not the guest, once the bell asks for that', () => {
    const from = { guestId: 'g_emeka', since: undefined };

    expect(returnsTo(from, '2026-11-02T09:00:00Z')).toBeUndefined();
    expect(returnsTo({ ...from, since: 'all' }, 'all')).toBe('g_emeka');
  });

  it('opens Guests on the guest again when the sidebar clears the bell’s look', () => {
    expect(returnsTo({ guestId: 'g_emeka', since: '2026-11-02T09:00:00Z' }, undefined)).toBe(
      'g_emeka',
    );
  });
});
