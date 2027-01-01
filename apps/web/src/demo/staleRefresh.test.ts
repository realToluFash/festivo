import { describe, expect, it } from 'vitest';

import { type Values, valuesOf } from './guests.ts';
import { alreadyHeld, compared, erasedSince, keptMine } from './staleRefresh.ts';

const opened: Values = {
  ...valuesOf(null),
  name: 'Tariq Hassan',
  greetAs: 'Tariq',
  companions: [
    { id: 'c1', name: 'Amira Hassan' },
    { id: 'c2', name: '   ' },
    { id: 'c3', name: 'Bilal Hassan' },
  ],
};

const draft: Values = {
  ...opened,
  name: 'Tariq A. Hassan',
  companions: [
    { id: 'c1', name: 'Amira N. Hassan' },
    { id: 'c2', name: '' },
    { id: 'c3', name: 'Bilal O. Hassan' },
  ],
};

describe('a 412 refresh (sc-191694)', () => {
  it('counts only a place erased since Edit opened as an erasure', () => {
    const erased = { id: 'c3', name: '', erased: true };
    const latest = {
      ...opened,
      companions: [opened.companions[0]!, opened.companions[1]!, erased],
    };

    expect(erasedSince(opened, latest)).toBe(true);
    expect(erasedSince(latest, latest)).toBe(false);
  });

  it('compares each changed field and renamed place the latest guest holds differently', () => {
    const latest: Values = {
      ...opened,
      name: 'Tariq Al-Hassan',
      greetAs: 'The Hassans',
      companions: [
        { id: 'c1', name: 'Amira Hassan-Ali' },
        opened.companions[1]!,
        opened.companions[2]!,
      ],
    };

    expect(compared(draft, opened, latest)).toEqual({ differs: ['name'], renamed: ['c1', 'c3'] });
  });

  it('asks nothing when the latest guest already holds every change', () => {
    expect(alreadyHeld(compared(draft, opened, draft))).toBe(true);
  });

  it('keeps the colleague’s other changes under Keep mine', () => {
    const latest: Values = { ...opened, name: 'Tariq Al-Hassan', greetAs: 'The Hassans' };
    const sent = keptMine(draft, opened, latest);

    expect(sent.name).toBe('Tariq A. Hassan');
    expect(sent.greetAs).toBe('The Hassans');
    expect(sent.companions.map((one) => one.name)).toEqual([
      'Amira N. Hassan',
      '',
      'Bilal O. Hassan',
    ]);
  });
});
