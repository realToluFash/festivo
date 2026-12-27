import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { ALL_GUESTS, quickWho } from './guestMessages.ts';
import { chipWords, pickableLabel, savedInOrder } from './whoWords.ts';

const t = ((key: string, values: Record<string, unknown> = {}) =>
  Object.keys(values).length === 0
    ? key
    : `${key}(${Object.entries(values)
        .map(([name, value]) => `${name}=${String(value)}`)
        .join(',')})`) as unknown as TFunction;

const SAVED = [
  { id: 'a1', name: 'Élodie’s friends', conditions: [{ type: 'coming' as const }] },
  { id: 'a2', name: 'coming, with a mobile', conditions: [] },
];

describe('chipWords', () => {
  it('reads All guests and a quick pick with their counts, as before', () => {
    expect(chipWords(ALL_GUESTS, { all: 142 }, [], t, 'en')).toBe('eventMessages.allGuests · 142');
    expect(chipWords(quickWho('coming'), { coming: 96 }, [], t, 'en')).toBe(
      'eventMessages.coming · 96',
    );
  });

  it('names a saved audience while its conditions are kept, and Guests who… once one changes', () => {
    const saved = {
      kind: 'conditions' as const,
      pick: 'saved:a1' as const,
      conditions: [{ type: 'coming' as const }],
    };

    expect(chipWords(saved, { coming: 96 }, SAVED, t, 'en')).toBe(
      'Élodie’s friends · eventMessages.guests(count=96)',
    );
    expect(
      chipWords(
        { ...saved, conditions: [{ type: 'coming' }, { type: 'hasMobile' }] },
        {},
        SAVED,
        t,
        'en',
      ),
    ).toBe('eventMessages.guestsWho');
  });

  it('counts chosen guests as they are ticked', () => {
    expect(chipWords({ kind: 'chosen', ids: [] }, {}, [], t, 'en')).toBe(
      'eventMessages.chooseGuests',
    );
    expect(chipWords({ kind: 'chosen', ids: ['g1', 'g2'] }, {}, [], t, 'en')).toBe(
      'eventMessages.chooseGuests · 2',
    );
  });
});

describe('savedInOrder', () => {
  it('sorts A to Z ignoring case and accents', () => {
    expect(savedInOrder(SAVED, 'en').map((one) => one.id)).toEqual(['a2', 'a1']);
  });
});

describe('pickableLabel', () => {
  const guest = {
    id: 'g1',
    name: 'Dayo Amoah',
    flag: 'bouncing' as const,
    email: 'dayo@example.test',
    language: 'en',
  };

  it('reads the name with why email can’t reach them, and the address only with guests.manage', () => {
    expect(pickableLabel(guest, false, t)).toBe('Dayo Amoah, eventMessages.addressBouncing');
    expect(pickableLabel(guest, true, t)).toBe(
      'Dayo Amoah, dayo@example.test, eventMessages.addressBouncing',
    );
  });
});
