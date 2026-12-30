import { describe, expect, it } from 'vitest';

import { type Draft, draftOf, sample } from './roster.ts';
import { draftChanged } from './rosterErasure.ts';

const blank = draftOf(null);

describe('a draft the erased update takes (sc-213640)', () => {
  it.each<Partial<Draft>>([
    { name: 'Funmi' },
    { number: '07700' },
    { email: 'f' },
    { country: 'NG' },
    { job: 'Waiter' },
  ])('is changed by %o', (typed) => {
    expect(draftChanged({ ...blank, ...typed }, blank)).toBe(true);
  });

  it('is untouched as it opened, and once cleared again', () => {
    expect(draftChanged(draftOf(null), blank)).toBe(false);
    expect(draftChanged({ ...blank, name: '' }, blank)).toBe(false);
  });

  it('is compared with the person it opened on', () => {
    const opened = draftOf(sample()[0] ?? null);
    expect(draftChanged({ ...opened }, opened)).toBe(false);
    expect(draftChanged({ ...opened, name: 'Ada N' }, opened)).toBe(true);
  });
});
