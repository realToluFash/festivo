import { expect, it } from 'vitest';

import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import pt from './locales/pt.json';

it.each(Object.entries({ en, es, fr, pt }))(
  'starts each sentence of the Welcome tagline on its own line, in %s',
  (_, catalogue) => {
    const lines = catalogue.welcome.tagline.split('\n');

    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).toMatch(/^\S.*\.$/);
  },
);

it('breaks the English tagline after “Plan the event.”', () => {
  expect(en.welcome.tagline).toBe('Plan the event.\nRun the day.');
});
