import { describe, expect, it } from 'vitest';

import { beforeInsetOf, beforeLineOf, beforeLines } from './beforeYouCome.ts';

const line = (
  channel: string,
  state: string,
  reason: string | null = null,
  held: string | null = null,
) => ({ guestId: 'g_ada', channel, state, reason, held });

describe('Before you come in Who it reached (sc-4329)', () => {
  it('reads a text held for credits as Held, with why under it, and the inset over the list', () => {
    const held = line('sms', 'queued', null, 'credits');

    expect(beforeLineOf(held)).toEqual({ kind: 'held', under: 'heldNoCredits' });
    expect(beforeInsetOf([line('email', 'delivered'), held])).toEqual({
      kind: 'held',
      line: 'heldNoCredits',
    });
  });

  it('says the credits ran out only for a text dropped after waiting for them', () => {
    const ranOut = line('sms', 'not_sent', 'too_late', 'credits');

    expect(beforeLineOf(ranOut)).toEqual({ kind: 'tooLate', under: 'tooLateNoCredits' });
    expect(beforeInsetOf([ranOut])).toEqual({ kind: 'tooLate', line: 'tooLateNoCredits' });
  });

  it('reads a text dropped after waiting for the morning or a pause as plain Not sent: too late', () => {
    const late = line('sms', 'not_sent', 'too_late');

    expect(beforeLineOf(late)).toEqual({ kind: 'tooLate', under: null });
    expect(beforeInsetOf([line('email', 'delivered'), late])).toBeNull();
  });

  it('prefers the held inset when one text waits and another ran out', () => {
    expect(
      beforeInsetOf([
        line('sms', 'not_sent', 'too_late', 'credits'),
        line('whatsapp', 'queued', null, 'credits'),
      ]),
    ).toMatchObject({ kind: 'held' });
  });

  it('reads a guest it could only fail to email as Not reached, and a texted one by the texts alone', () => {
    const noEmail = line('email', 'not_sent', 'no_address');
    const texted = line('whatsapp', 'delivered');

    expect(beforeLineOf(noEmail)).toEqual({ kind: 'notReached', under: null });
    expect(beforeLineOf(line('sms', 'not_sent', 'no_address'))).toBeNull();
    expect(beforeLineOf(texted)).toBeNull();
    expect(beforeLines([noEmail])).toEqual([noEmail]);
    expect(beforeLines([noEmail, texted])).toEqual([texted]);
  });
});
