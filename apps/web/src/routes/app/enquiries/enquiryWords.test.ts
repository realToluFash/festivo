import { describe, expect, it } from 'vitest';

import { changedWords, hasEnquiries, moneyWords, whatLine, whatsAppLink } from './enquiryWords.ts';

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
