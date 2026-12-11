import { describe, expect, it } from 'vitest';

import { matching } from './whoGetsIt.ts';

describe('matching', () => {
  const guests = [
    { id: '1', name: 'Émile Okoro', flag: null, email: 'emile@example.test', language: 'en' },
    { id: '2', name: 'Ada Bello', flag: 'no_address' as const, language: 'fr' },
  ];

  it('matches any part of the name, ignoring case and accents, and the address with guests.manage', () => {
    expect(matching(guests, 'emi', true).map((guest) => guest.id)).toEqual(['1']);
    expect(matching(guests, 'BELL', true).map((guest) => guest.id)).toEqual(['2']);
    expect(matching(guests, 'example.test', true).map((guest) => guest.id)).toEqual(['1']);
    expect(matching(guests, 'example.test', false)).toEqual([]);
    expect(matching(guests, '  ', false)).toHaveLength(2);
  });
});
