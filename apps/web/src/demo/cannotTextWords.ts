import { demoWords } from './demoWords.ts';

/** The words for guests whose country Soirely cannot text (sc-201616), pm's of #201903. */
export const CTW = {
  closed_one: '{{count, number}} in a country we can’t text',
  closed_other: '{{count, number}} in countries we can’t text',
  unavailable: 'Texts to {{country}} are unavailable',
  refused: 'Texts to {{country}} are unavailable ({{code}})',
  noneReached_one: 'This guest cannot be reached. Add an email address for them in Guests.',
  noneReached_other:
    'None of the {{count, number}} guests can be reached. Add an email address for them in Guests.',
  andMore_one: 'and {{count, number}} more',
  andMore_other: 'and {{count, number}} more',
  early:
    'Tue, Nov 3 at 08:20 London time, so a text to the United Kingdom waits. In the sample, texts to the United States and Nigeria are unavailable.',
  shuts:
    'In the sample, texts to the United Kingdom also become unavailable while this is open, so the server finds it when you press Send.',
} as const;

export const ctw = demoWords(CTW);
