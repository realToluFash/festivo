import { formattingLocale } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { areaStart, guestOf, guestsAt, roleOf } from './GuestsModel.ts';
import { receiptLines, receiptShown } from './ReplyReceipt.ts';

const at = (state: Parameters<typeof guestsAt>[0], key: string) => {
  const guest = guestsAt(state).find((one) => one.key === key);
  if (guest == null) throw new Error(`no ${key}`);
  return guest;
};
const lines = (state: Parameters<typeof guestsAt>[0], key = 'kwame') => {
  const guest = at(state, key);
  return receiptLines(guest.receipts ?? [], guest.receiptLang).map((one) => [one.line, one.why]);
};

describe('Reply received under the answer row (sc-4328)', () => {
  it('words each of sc-3942’s states with the day and the 24-hour time', () => {
    expect(lines('receiptSending')).toEqual([['Sending… · Nov 3, 09:41', null]]);
    expect(lines('receiptDelivered')).toEqual([['Delivered · Nov 3, 09:36', null]]);
    expect(lines('receiptBounced')).toEqual([
      ['Bounced · Nov 3, 09:36', 'This address doesn’t exist (5.1.1)'],
    ]);
    expect(lines('receiptFailed')).toEqual([['Failed · Nov 3, 09:36', null]]);
  });

  it('writes the day as the phone’s region writes it, as the app does (sc-8421)', () => {
    const kwame = at('receiptDelivered', 'kwame');
    const on = (tag: string) =>
      receiptLines(kwame.receipts ?? [], 'en', formattingLocale('en', tag)).map((one) => one.line);

    expect(on('en-NG')).toEqual(['Delivered · 3 Nov, 09:36']);
    expect(on('en-US')).toEqual(['Delivered · Nov 3, 09:36']);
  });

  it('words the provider’s reports with Who it reached’s shapes', () => {
    expect(lines('receiptSent')).toEqual([['Sent · Nov 3, 09:36', null]]);
    expect(lines('receiptRead')).toEqual([['Read · Nov 3, 09:38', null]]);
    expect(lines('receiptSpam')).toEqual([['Reported as spam · Nov 3, 09:39', null]]);
    expect(lines('receiptSpamFr')).toEqual([['Signalé comme spam · 3 nov., 09:39', null]]);
    const marks = (state: Parameters<typeof guestsAt>[0]) =>
      receiptLines(at(state, 'kwame').receipts ?? []).map((one) => one.mark);
    expect(marks('receiptSent')).toEqual(['sent']);
    expect(marks('receiptRead')).toEqual(['delivered']);
    expect(marks('receiptSpam')).toEqual(['delivered']);
  });

  it('keeps a row for a receipt not sent, with the reason Who it reached gives', () => {
    expect(lines('receiptOptedOut')).toEqual([['Not sent · Nov 3, 09:36', 'Unsubscribed']]);
    expect(at('receiptOptedOut', 'kwame').optOuts?.email).not.toBeNull();
    expect(guestOf('receiptNoEmail')).toBe('lucia');
    expect(lines('receiptNoEmail', 'lucia')).toEqual([
      ['Not sent · Oct 18, 20:17', 'No email address'],
    ]);
  });

  it('gives each receipt its own row, newest first, and none while one waits', () => {
    expect(lines('receiptTwo')).toEqual([
      ['Delivered · Nov 3, 09:36', null],
      ['Delivered · Oct 2, 18:27', null],
    ]);
    expect(lines('receiptWaiting')).toEqual([['Delivered · Oct 2, 18:27', null]]);
    expect(at('receiptWaiting', 'kwame').receiptDue).toBe('09:44');
  });

  it('opens Kwame Mensah, and loads him for receiptLoading', () => {
    expect(guestOf('receiptDelivered')).toBe('kwame');
    expect(areaStart('receiptLoading').guestPhase).toBe('loading');
  });

  it('speaks French and Portuguese at their length', () => {
    expect(lines('receiptFr')).toEqual([
      ['Non envoyé · 3 nov., 09:36', 'L’adresse rejette les e-mails'],
      ['Rejeté · 2 oct., 18:27', 'Cette adresse n’existe pas (5.1.1)'],
    ]);
    expect(lines('receiptPt')[0]).toEqual([
      'Não enviado · 3 de nov., 09:36',
      'O endereço está a devolver os e-mails',
    ]);
  });

  it('shows nothing of the receipt to somebody who can only view guests', () => {
    const kwame = at('guestViewer', 'kwame');
    expect(kwame.receipts).not.toBeUndefined();
    expect(roleOf('guestViewer')).toBe('viewer');
    expect(receiptShown(kwame, roleOf('guestViewer') === 'owner')).toEqual({
      receipts: null,
      due: null,
    });
    const waiting = at('receiptWaiting', 'kwame');
    expect(receiptShown(waiting, true)).toEqual({ receipts: waiting.receipts, due: '09:44' });
  });
});
