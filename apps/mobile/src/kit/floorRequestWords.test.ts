import type { FloorRead, FloorTable, GuestRequestRead, RequestForm } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { refusalWords, routeWords } from './floorRequestWords.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: Object.fromEntries(
      Object.entries({ en, es, fr, pt }).map(([code, translation]) => [code, { translation }]),
    ),
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

const read = {
  floorLead: 'Ifeoma Nduka',
  courses: [],
  yours: [],
  manage: false,
} as unknown as FloorRead;
const form: RequestForm = { kind: 'table', seat: null, words: 'A high chair' };

function table(...people: { name: string; you?: boolean }[]): FloorTable {
  return {
    section: { id: 's', name: 'Section B' },
    people: people.map((one, at) => ({ id: String(at), ...one })),
  } as unknown as FloorTable;
}

describe('routeWords', () => {
  it('joins the section’s people as a list in the shown language', async () => {
    const three = table({ name: 'Ada' }, { name: 'Bisi' }, { name: 'Grace' });

    await i18n.changeLanguage('en');
    expect(routeWords(i18n.t, read, three, form, 'en')).toBe(
      'Goes to Section B: Ada, Bisi and Grace. Whoever takes it first has it.',
    );
    await i18n.changeLanguage('es');
    expect(routeWords(i18n.t, read, three, form, 'es')).toContain('Ada, Bisi y Grace');
  });

  it('names you with the catalogue’s word for you, in each language', async () => {
    const two = table({ name: 'Bisi Lawal', you: true }, { name: 'Grace Udo' });

    for (const locale of ['en', 'es', 'fr', 'pt']) {
      await i18n.changeLanguage(locale);
      const you = i18n.t('service.floor.requests.youInRoute');
      const line = routeWords(i18n.t, read, two, form, locale);

      expect(line).toContain(you);
      expect(line).not.toContain('Bisi Lawal');
    }
  });
});

describe('refusalWords', () => {
  const taken = '2026-11-29T19:05:00';
  const open = { takenBy: null, takenAt: null } as unknown as GuestRequestRead;
  const grace = {
    takenBy: { name: 'Grace Udo', you: false },
    takenAt: taken,
  } as unknown as GuestRequestRead;

  it('says a take needs a connection when the device is offline', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'offline', 'en')).toBe(
      'Needs a connection to take, finish or decline a request. Nothing is kept to send later.',
    );
  });

  it('names who took the request, and when on the 24-hour clock, once the re-read says', async () => {
    await i18n.changeLanguage('en');

    expect(refusalWords(i18n.t, grace, 'notTaken', 'en')).toBe(
      'Not taken. Grace Udo took this request at 19:05.',
    );
  });

  it('says a take that failed was not taken, and to try again', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'failed', 'en')).toBe(
      'The request was not taken. Try again.',
    );
  });

  it('shows no line for a refused take before the re-read names who has it', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'notTaken', 'en')).toBeNull();
    expect(refusalWords(i18n.t, grace, undefined, 'en')).toBeNull();
  });
});
