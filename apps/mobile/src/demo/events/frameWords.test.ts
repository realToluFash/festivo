import { describe, expect, it } from 'vitest';

import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { AREAS } from './EventsSample.ts';
import { type FrameKey, frameWordOf } from './frameWords.ts';

const tOf = (catalogue: object) => (key: string) => {
  const found = key
    .split('.')
    .reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], catalogue);
  return typeof found === 'string' ? found : key;
};

const KEYS: readonly FrameKey[] = [...AREAS, 'more', 'closeMore', 'events', 'backToEvents'];

describe('the event frame’s words follow its locale (sc-3983, qa3’s #187391, #7553)', () => {
  it('draws every area, More and ‹ Events from the French and Portuguese catalogues', () => {
    for (const [frameIn, catalogue] of [
      ['fr', fr],
      ['pt', pt],
    ] as const) {
      const word = frameWordOf(frameIn, tOf(catalogue));
      for (const key of KEYS)
        expect(word(key), `${frameIn} ${key}`).not.toMatch(/^[a-zA-Z]+\.[a-zA-Z.]+$/u);
    }
  });

  it('reads the French tablet frame in French', () => {
    const word = frameWordOf('fr', tOf(fr));

    expect([word('overview'), word('seating'), word('events'), word('more')]).toEqual([
      'Aperçu',
      'Plan de table',
      'Événements',
      'Plus',
    ]);
  });

  it('keeps main’s English words in English', () => {
    const word = frameWordOf('en', () => 'never');

    expect([word('seating'), word('events'), word('backToEvents')]).toEqual([
      'Seating',
      'Events',
      'Back to Events',
    ]);
  });
});
