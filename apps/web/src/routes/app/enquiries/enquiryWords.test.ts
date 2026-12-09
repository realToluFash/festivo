import { describe, expect, it } from 'vitest';

import {
  changedWords,
  erasedTitle,
  hasEnquiries,
  moneyWords,
  shortDay,
  whatLine,
  whatsAppLink,
} from './enquiryWords.ts';

const NOW = new Date('2026-11-18T10:00:00Z');

describe('the list’s words (sc-31226)', () => {
  it('shows Enquiries only where the plan lists it', () => {
    expect(hasEnquiries({ features: ['enquiries'] })).toBe(true);
    expect(hasEnquiries({ features: [] })).toBe(false);
    expect(hasEnquiries(null)).toBe(false);
  });

  it('says the type and the date, or No date yet', () => {
    const type = (one: string) => (one === 'wedding' ? 'Wedding' : one);

    expect(whatLine({ eventType: 'wedding', date: null }, type, 'No date yet', NOW, 'en-GB')).toBe(
      'Wedding · No date yet',
    );
    expect(whatLine({ eventType: null, date: null }, type, 'No date yet', NOW, 'en-GB')).toBe(
      'No date yet',
    );
    expect(
      whatLine({ eventType: 'wedding', date: '2027-06-12' }, type, 'No date yet', NOW, 'en-GB'),
    ).toBe('Wedding · Saturday, 12 Jun 2027');
  });

  it('says when a row changed as a relative time', () => {
    expect(changedWords('2026-11-18T08:00:00Z', NOW, 'en')).toBe('2 hours ago');
    expect(changedWords('2026-11-17T10:00:00Z', NOW, 'en')).toBe('Yesterday');
  });

  it('writes a budget in its own currency, with its minor unit only when it has one', () => {
    expect(moneyWords({ amount: '30000', currency: 'GBP' }, 'en-GB')).toBe('£30,000');
    expect(moneyWords({ amount: '120.5', currency: 'GBP' }, 'en-GB')).toBe('£120.50');
  });

  it('opens WhatsApp on the number’s digits', () => {
    expect(whatsAppLink('+447400123456')).toBe('https://wa.me/447400123456');
  });
});

describe('an erased enquiry’s words (sc-31235)', () => {
  const type = (one: string) => (one === 'wedding' ? 'Wedding' : one);

  it('leaves out a part it never had with its separator, and never says No date yet', () => {
    const title = (eventType: string | null, month: string | null) =>
      erasedTitle({ eventType, month }, 'Erased enquiry', type, 'en-US');

    expect(title('wedding', '2027-06')).toBe('Erased enquiry · Wedding · June 2027');
    expect(title('wedding', null)).toBe('Erased enquiry · Wedding');
    expect(title(null, '2027-06')).toBe('Erased enquiry · June 2027');
    expect(title(null, null)).toBe('Erased enquiry');
  });

  it('says the month in the reader’s language', () => {
    const month = (locale: string) =>
      erasedTitle({ eventType: null, month: '2027-06' }, 'x', type, locale);

    expect([month('es'), month('fr'), month('pt')]).toEqual([
      'x · junio de 2027',
      'x · juin 2027',
      'x · junho de 2027',
    ]);
  });

  it('writes a day as it is, and a timestamp as its day where the reader is', () => {
    expect(shortDay('2026-12-10', 'en-US')).toBe('Dec 10, 2026');
    expect(shortDay(new Date(2026, 11, 9, 23, 30).toISOString(), 'en-US')).toBe('Dec 9, 2026');
    expect(shortDay(new Date(2026, 11, 10, 0, 30).toISOString(), 'en-US')).toBe('Dec 10, 2026');
  });
});
