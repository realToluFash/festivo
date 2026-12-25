import { type StayedGuest } from '@soirely/api-client';
import i18next from 'i18next';
import { afterAll, describe, expect, it } from 'vitest';

import '../i18n/index.ts';
import { type Line as ProductLine, lineWords } from '../routes/app/events/guestSelect.ts';
import { type Line, type Stay } from './guestsMany.ts';
import { removalWords } from './useRemovedWords.ts';

const twelve: Stay[] = Array.from({ length: 12 }, (_, i) => ({
  name: `Guest ${i + 1}`,
  why: i % 2 === 0 ? 'arrived' : 'companionArrived',
}));

const asStayed = (stays: Stay[]): StayedGuest[] =>
  stays.map((one, i) => ({ id: String(i), fullName: one.name, why: one.why }));

const cases: [string, Line, ProductLine][] = [
  [
    'removed, twelve kept',
    { kind: 'removed', guests: 3, companions: 2, stayed: twelve },
    {
      kind: 'removed',
      removed: { removal: 'r', guests: 3, companions: 2, gone: 0, stayed: asStayed(twelve) },
    },
  ],
  [
    'removed, none kept',
    { kind: 'removed', guests: 1, companions: 0, stayed: [] },
    { kind: 'removed', removed: { removal: 'r', guests: 1, companions: 0, gone: 0, stayed: [] } },
  ],
  [
    'nothing removed',
    { kind: 'nothingRemoved', stayed: twelve.slice(0, 2) },
    {
      kind: 'removed',
      removed: {
        removal: null,
        guests: 0,
        companions: 0,
        gone: 0,
        stayed: asStayed(twelve.slice(0, 2)),
      },
    },
  ],
  ['undone', { kind: 'undone', guests: 4 }, { kind: 'undone', guests: 4 }],
];

describe('the removal line in the demo says what the product says', () => {
  afterAll(() => i18next.changeLanguage('en'));

  for (const lng of ['en', 'es', 'fr', 'pt']) {
    for (const [name, demo, product] of cases) {
      it(`${name}, in ${lng}`, async () => {
        await i18next.changeLanguage(lng);
        const t = i18next.getFixedT(lng);

        expect(removalWords(t, lng, demo)).toEqual(lineWords(t, product));
      });
    }
  }
});
