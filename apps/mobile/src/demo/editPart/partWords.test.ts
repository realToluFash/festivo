import { describe, expect, it } from 'vitest';

import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { currencyShown, onOneLine, timesIn, zoneShown } from './partLines.ts';
import { draftOf } from './partRules.ts';
import { hostSaid } from '../repeatingList/hostWords.ts';
import { type ListWords, LIST_WORDS } from '../repeatingList/repeatingListRules.ts';
import { STORY_WORDS, type StoryKey, cityTime, listWords, said } from './partWords.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';

const LANGUAGES: readonly Language[] = ['en', 'es', 'fr', 'pt'];
const saidBy = (words: ListWords): string[] =>
  Object.values(words).map((one: string | ((...gaps: unknown[]) => string)) =>
    typeof one === 'string' ? one : one('Ada', 2, 3),
  );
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

  it.each([
    ['en', 'Reorder Ada, 2 of 3', 'Undo removing Ada', 'Ada is back'],
    [
      'es',
      'Mover a Ada, posición 2 de 3',
      'Deshacer la retirada de Ada',
      'Ada vuelve a estar en la lista',
    ],
    [
      'fr',
      'Déplacer Ada, position 2 sur 3',
      'Annuler le retrait de la liste pour Ada',
      'Ada figure de nouveau dans la liste',
    ],
    ['pt', 'Mover Ada, posição 2 de 3', 'Anular a remoção de Ada', 'Ada voltou à lista'],
  ] as const)('say a list of hosts whole: %s', (language, reorder, undo, back) => {
    const words = listWords(speechIn(language));

    expect([words.reorder('Ada', 2, 3), words.undoNamed('Ada'), words.back('Ada')]).toEqual([
      reorder,
      undo,
      back,
    ]);
    expect(saidBy(words).filter((one) => one === '' || /[{}]/u.test(one))).toEqual([]);
  });

  it.each([
    ['en', 'Host’s name, 2 of 3'],
    ['es', 'Nombre del anfitrión, posición 2 de 3'],
    ['fr', 'Nom de l’hôte, position 2 sur 3'],
    ['pt', 'Nome do anfitrião, posição 2 de 3'],
  ] as const)('say which host a field is for: %s', (language, words) => {
    expect(hostSaid(language, 'field', { position: 2, count: 3 })).toBe(words);
  });

  it('say a list of hosts in English as the list itself does', () => {
    expect(saidBy(listWords(speechIn('en')))).toEqual(saidBy(LIST_WORDS));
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

it.each([
  ['es', 'Asia/Aden', 'Horas en Adén'],
  ['en', 'Asia/Aden', 'Times in Aden'],
  ['es', 'Europe/Lisbon', 'Horas en Lisboa'],
  ['es', 'America/Argentina/Rio_Gallegos', 'Horas en Rio Gallegos'],
] as const)('names the city as the field does: %s %s (DR-190508-03)', (language, zone, words) => {
  const speech = speechIn(language);
  const field = zoneShown(speech, { ...draftOf(TOLD.planning.event), zone });

  expect(timesIn(speech, zone)).toBe(words);
  expect(words).toContain(field.replace(/ \(UTC.*$/u, ''));
});

it('names no city without a zone', () => {
  expect(timesIn(speechIn('en'), '')).toBeNull();
});

it('names a currency with its code once, and a code nothing names by itself', () => {
  expect(currencyShown(speechIn('fr'), 'NGN')).toBe('naira nigérian (NGN)');
  expect(currencyShown(speechIn('en'), 'ZWL')).toBe('ZWL (no longer in use)');
});
