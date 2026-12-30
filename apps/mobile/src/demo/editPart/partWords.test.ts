import { describe, expect, it } from 'vitest';

import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { onOneLine, zoneShown } from './partLines.ts';
import { draftOf } from './partRules.ts';
import { STORY_WORDS, type StoryKey, cityTime, listWords, said } from './partWords.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';

const LANGUAGES: readonly Language[] = ['en', 'es', 'fr', 'pt'];
const gaps = (words: string) => (words.match(/\{\{\w+\}\}/gu) ?? []).sort();

describe('the words the app has none of yet', () => {
  it.each(LANGUAGES)('are all there, with the same gaps: %s', (language) => {
    const english = STORY_WORDS.en;
    for (const key of Object.keys(english) as StoryKey[]) {
      expect(STORY_WORDS[language][key]).not.toBe('');
      expect(gaps(STORY_WORDS[language][key])).toEqual(gaps(english[key]));
      if (language !== 'en') expect(STORY_WORDS[language][key]).not.toBe(english[key]);
    }
  });

  it.each([
    ['en', 'Use Paris time'],
    ['es', 'Usar la hora de París'],
    ['fr', 'Utiliser l’heure de Paris'],
    ['pt', 'Usar a hora de Paris'],
  ] as const)('name a city’s time as %s does', (language, words) => {
    const speech = speechIn(language);

    expect(said(speech, 'useZone', { cityTime: cityTime(speech, 'Europe/Paris') })).toBe(words);
  });

  it.each(LANGUAGES)('leave no gap open in a list of hosts: %s', (language) => {
    const words = listWords(speechIn(language));

    expect([words.undoNamed('Ada'), words.removeNamed('Ada'), words.moveUpNamed('Ada')]).toEqual([
      expect.stringContaining('Ada'),
      expect.stringContaining('Ada'),
      expect.stringContaining('Ada'),
    ]);
  });
});

it('says how far the zone is from UTC on the day the event starts', () => {
  const draft = draftOf(TOLD.planning.event);

  expect(zoneShown(speechIn('en'), draft)).toBe('London (UTC+00:00)');
  expect(zoneShown(speechIn('en'), { ...draft, startDate: '2027-06-05' })).toBe(
    'London (UTC+01:00)',
  );
});

it('takes what is pasted into a name or an address as one line', () => {
  expect(onOneLine('14 Wrenfield Square\r\nLondon\n\nW1')).toBe('14 Wrenfield Square London W1');
});
