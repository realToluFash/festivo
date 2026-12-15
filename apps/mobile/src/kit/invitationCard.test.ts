import type { GuestMessageDetails, GuestMessagePreview } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { invitationAround, invitationCardOf } from './invitationCard.ts';

const TEXT = [
  'Adaeze et Tunde',
  'vendredi 15 novembre 2030',
  'Chère Ada Obi,',
  'Vous êtes invitée à Adaeze et Tunde le vendredi 15 novembre 2030.',
  'Je serai là\nhttps://soirely.test/i/…?answer=coming',
  'Je ne pourrai pas\nhttps://soirely.test/i/…?answer=notComing',
  'Je ne sais pas encore\nhttps://soirely.test/i/…?answer=maybe',
  'Chaque réponse ouvre votre propre page.',
  'Ne plus recevoir d’e-mails\nhttps://soirely.test/your-messages#…',
].join('\n\n');

function preview(notices: GuestMessagePreview['notices']): GuestMessagePreview {
  return {
    guest: { id: 'g-1', name: 'Ada Obi', greetAs: null, language: 'fr', languageFrom: 'chose' },
    notices,
  };
}

describe('the invitation’s card in the app (sc-152467)', () => {
  it('is the email’s subject, its lines and its three answers on one line, in the guest’s language', () => {
    expect(
      invitationCardOf(
        preview([{ channel: 'email', subject: 'Adaeze et Tunde : une invitation', text: TEXT }]),
      ),
    ).toEqual({
      kind: 'filled',
      language: 'fr',
      title: 'Adaeze et Tunde : une invitation',
      lines: [
        'Chère Ada Obi,',
        'Vous êtes invitée à Adaeze et Tunde le vendredi 15 novembre 2030.',
        'Je serai là · Je ne pourrai pas · Je ne sais pas encore',
      ],
    });
  });

  it('is Invitation alone when the preview has no email', () => {
    expect(
      invitationCardOf(
        preview([{ channel: 'whatsapp', subject: null, text: 'Bonjour', button: 'Ouvrir' }]),
      ),
    ).toEqual({ kind: 'plain' });
  });
});

describe('what the invitation’s conversation draws around the card (sc-152467)', () => {
  const sent = { goes: 'now', message: '', state: 'sent', reached: 3 } as const;

  it('has Make live’s line and no hosts’ bubble for Make live’s send', () => {
    expect(invitationAround(sent)).toEqual({ live: true, note: null, nowInvited: true });
  });

  it('has no Make live line for the composer’s send, and its note as typed', () => {
    const note = 'We can’t wait.\n\nAdaeze & Tunde';

    expect(invitationAround({ ...sent, goes: 'countdown', message: note })).toEqual({
      live: false,
      note,
      nowInvited: true,
    });
  });

  it('draws no bubble for a note of only spaces', () => {
    expect(invitationAround({ ...sent, goes: 'countdown', message: '  \n ' }).note).toBeNull();
  });

  describe('the now Invited line, counting the guests reached so far', () => {
    const going = (
      sending: boolean,
      reached: number,
    ): Pick<GuestMessageDetails, 'goes' | 'message' | 'state' | 'sending' | 'reached'> => ({
      ...sent,
      sending,
      reached,
    });

    it('shows with guests reached while a text waits for the morning', () => {
      expect(invitationAround(going(false, 2)).nowInvited).toBe(true);
    });

    it('shows while it is still sending, once one guest is reached', () => {
      expect(invitationAround(going(true, 1)).nowInvited).toBe(true);
    });

    it('does not show with nobody reached, sending or not', () => {
      expect(invitationAround(going(false, 0)).nowInvited).toBe(false);
      expect(invitationAround(going(true, 0)).nowInvited).toBe(false);
      expect(invitationAround({ ...sent, state: 'countdown', reached: 0 }).nowInvited).toBe(false);
    });
  });
});
