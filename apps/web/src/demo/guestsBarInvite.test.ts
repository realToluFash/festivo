import { describe, expect, it } from 'vitest';

import { WALK_IN, WEDDING, sampleGuests } from './guests.ts';
import { barInvites, inviteesOf } from './guestsBarInvite.ts';
import { openInvitation } from './guestsInviteOpen.ts';
import { openReminder } from './guestsRemindOpen.ts';
import { BALANCE } from './messages.ts';
import { choseAudience, idOf } from './messagesChoose.ts';
import { INVITE_TICKS, inviteCheckOf } from './messagesInvite.ts';

const LIST = [...sampleGuests(WEDDING), WALK_IN];
const BOTH = { messages: true, invites: true };

describe('the bar’s Send invitations (sc-166734)', () => {
  it('holds every selected guest but a walk-in, invited or not', () => {
    const chosen = inviteesOf(LIST, new Set(['bisi', 'sophie', 'ngozi', WALK_IN.id]));

    expect(chosen.map((one) => one.id).sort()).toEqual(['bisi', 'ngozi', 'sophie']);
  });

  it('never holds a guest who was not selected', () => {
    expect(inviteesOf(LIST, new Set(['bisi'])).map((one) => one.id)).toEqual(['bisi']);
  });

  it('shows with both permissions on a live event, once a guest who is not a walk-in is ticked', () => {
    expect(barInvites(BOTH, LIST, new Set(['sophie']))).toBe(true);
    expect(barInvites(BOTH, LIST, new Set([WALK_IN.id]))).toBe(false);
    expect(barInvites(BOTH, LIST, new Set([WALK_IN.id, 'yusuf']))).toBe(true);
  });

  it('does not show without messages.manage, or while the event cannot invite', () => {
    expect(barInvites({ messages: false, invites: true }, LIST, new Set(['bisi']))).toBe(false);
    expect(barInvites({ messages: true, invites: false }, LIST, new Set(['bisi']))).toBe(false);
  });

  it('counts a guest Send reminder brought into the picker as already invited', () => {
    const sophie = LIST.find((one) => one.id === 'sophie');
    const bisi = LIST.find((one) => one.id === 'bisi');
    if (sophie == null || bisi == null) throw new Error('no Sophie or Bisi');

    openReminder([sophie]);
    openInvitation([bisi]);
    const check = inviteCheckOf(
      choseAudience([idOf(sophie.name), idOf(bisi.name)]),
      INVITE_TICKS,
      false,
      { counts: { email: 0, sms: 0, whatsApp: 0 }, cantTell: 0, names: [] },
      BALANCE,
    );

    expect(check.kind === 'check' && check.already).toBe(1);
  });
});
