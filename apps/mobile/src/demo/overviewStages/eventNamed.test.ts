import { describe, expect, it } from 'vitest';

import { eventNamed, staysUnderBar } from './eventNamed.ts';

const wedding = {
  name: 'Adaeze & Tunde’s wedding',
  startsAt: '2026-11-05T18:00:00Z',
  timeZone: 'Europe/London',
};

describe('the event a page is about (sc-190524)', () => {
  it('says the full name and the first day, which never splits', () => {
    expect(eventNamed(wedding, 'en')).toBe('Adaeze & Tunde’s wedding\u00a0· Thu\u00a05\u00a0Nov');
  });

  it('says the day in the reader’s language', () => {
    expect(eventNamed(wedding, 'es')).toContain('jue');
    expect(eventNamed(wedding, 'fr')).toContain('jeu.');
    expect(eventNamed(wedding, 'pt')).toContain('quinta');
  });

  it('says the day it is where the event is', () => {
    expect(eventNamed({ ...wedding, timeZone: 'Pacific/Auckland' }, 'en')).toContain('Fri');
  });

  it('is the name alone while the event has no day', () => {
    expect(eventNamed({ ...wedding, startsAt: null }, 'en')).toBe(wedding.name);
  });

  it('stays under the bar only while a row of the list fits below it', () => {
    expect(staysUnderBar(22, 420, 1)).toBe(true);
    expect(staysUnderBar(22, 171, 1)).toBe(false);
    expect(staysUnderBar(250, 420, 3.571)).toBe(false);
  });

  it('needs less of a list whose rows are shorter', () => {
    expect(staysUnderBar(22, 171, 1, 65.5)).toBe(true);
    expect(staysUnderBar(22, 87, 1, 65.5)).toBe(false);
  });
});
