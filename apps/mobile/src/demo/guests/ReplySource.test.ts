import { describe, expect, it } from 'vitest';

import { guestOf, guestsAt, replyLine, rowsOf } from './GuestsModel.ts';
import { replyByOf } from './GuestsSample.ts';
import { conversationRowOf } from './GuestConversation.ts';

const REPLY_BY = replyByOf('evt-wed-4');
const guests = guestsAt('replyFromLink');
const line = (key: string) => {
  const guest = guests.find((one) => one.key === key);
  if (guest == null) throw new Error(`no ${key}`);
  return replyLine(guest, 'en-US', REPLY_BY);
};

describe('where a reply came from (sc-1291)', () => {
  it('names the email answer link a reply was confirmed from, and nothing for the page itself', () => {
    expect(line('sophie')).toBe('Coming · replied Oct 12 · from the email link');
    expect(line('camille')).toBe('Not coming · replied Oct 20');
    expect(line('kwame')).toBe('Coming · replied Oct 2');
  });

  it('keeps the source with the reply on the host’s row, before the group', () => {
    const row = rowsOf(guests, 'all', '', 'en-US', REPLY_BY).find((one) => one.key === 'sophie');
    expect(row?.line).toMatch(/^Coming · replied Oct 12 · from the email link · Work/);
  });

  it('opens on Sophie Laurent', () => {
    expect(guestOf('replyFromLink')).toBe('sophie');
  });
});

describe('where a reply came from: WhatsApp (sc-46343)', () => {
  const tapped = guestsAt('replyFromWhatsApp');
  const of = (key: string) => {
    const guest = tapped.find((one) => one.key === key);
    if (guest == null) throw new Error(`no ${key}`);
    return replyLine(guest, 'en-US', REPLY_BY);
  };

  it('names the WhatsApp button and the WhatsApp link', () => {
    expect(of('kwame')).toBe('Not coming · replied Nov 3 · from the WhatsApp button');
    expect(of('sophie')).toBe('Coming · replied Oct 12 · from the WhatsApp link');
    expect(of('camille')).toBe('Not coming · replied Oct 20');
  });

  it('opens on Kwame Mensah, his conversation started by the tap', () => {
    expect(guestOf('replyFromWhatsApp')).toBe('kwame');
    expect(conversationRowOf('replyFromWhatsApp')).toEqual({
      title: '2 messages',
      line: 'Thank you. We have told Adaeze Obi and Tunde Bakare that you are not coming. · WhatsApp · Read',
    });
  });
});

describe('where a reply came from: the WhatsApp reminder (sc-187551)', () => {
  const of = (state: Parameters<typeof guestsAt>[0], key: string) => {
    const guest = guestsAt(state).find((one) => one.key === key);
    if (guest == null) throw new Error(`no ${key}`);
    return replyLine(guest, 'en-US', REPLY_BY);
  };

  it('names the reminder’s button and the reminder’s link', () => {
    expect(of('replyFromReminderButton', 'kwame')).toBe(
      'Not coming · replied Nov 3 · from the WhatsApp reminder button',
    );
    expect(of('replyFromReminderLink', 'sophie')).toBe(
      'Coming · replied Oct 12 · from the WhatsApp reminder link',
    );
  });

  it('says both in Spanish, the longest translation', () => {
    expect(of('replyFromReminderButtonEs', 'kwame')).toBe(
      'No viene · respondió el 3 nov · desde el botón del recordatorio de WhatsApp',
    );
    expect(of('replyFromReminderLinkEs', 'sophie')).toBe(
      'Viene · respondió el 12 oct · desde el enlace del recordatorio de WhatsApp',
    );
  });

  it('opens on the guest whose answer it shows', () => {
    expect(guestOf('replyFromReminderButton')).toBe('kwame');
    expect(guestOf('replyFromReminderButtonEs')).toBe('kwame');
    expect(guestOf('replyFromReminderLink')).toBe('sophie');
    expect(guestOf('replyFromReminderLinkEs')).toBe('sophie');
  });
});
