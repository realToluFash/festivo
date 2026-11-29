import type { FloorRead, FloorTable, RequestForm } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { routeWords } from './floorRequestWords.ts';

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
