import type { GuestDetails } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { named } from '../guestList/guestListSample.ts';
import { EMEKA, FEMI, JAMAL, LISTED, detailsOf, withAnotherPlace } from './guestPageSample.ts';
import { heldPlaceLine, speechIn } from './guestPageWords.ts';
import { type PlaceAnswer, givenIn } from './recordRules.ts';
import {
  RECORD_WORDS,
  answersWords,
  comersWords,
  placeWords,
  placesHelp,
  savedWords,
  sectionWords,
  summaryWords,
} from './recordWords.ts';

const guest = (name: string): GuestDetails => {
  const listed = named(name, LISTED);
  if (listed == null) throw new Error(`${name} is not on the list`);

  return detailsOf(listed);
};
const MILLION = 1_000_000;
const plain = (words: string) => words.replaceAll(/[\u00a0\u202f]/gu, ' ');
const inEach = (say: (language: Language) => string) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, plain(say(language))]));
const t = (language: Language) => speechIn(language).t;

describe('the words of Record a reply’s places (sc-202234)', () => {
  it('has every string in all four languages, with the same values to fill', () => {
    const valuesIn = (words: string) => [...words.matchAll(/\{\{(\w+)/gu)].map(([, key]) => key);
    const shape = (language: Language) =>
      Object.fromEntries(
        Object.entries(RECORD_WORDS[language])
          .filter(([key]) => !key.endsWith('_many'))
          .map(([key, words]) => [key, valuesIn(words).toSorted()]),
      );

    for (const language of LANGUAGES) expect(shape(language)).toEqual(shape('en'));
  });

  it('asks each named place by its name', () => {
    expect(inEach((at) => placeWords(t(at), guest(EMEKA), 0).ask)).toEqual({
      en: 'Is Adanna Nwosu coming?',
      es: '¿Viene Adanna Nwosu?',
      fr: 'Est-ce que Adanna Nwosu vient ?',
      pt: 'Adanna Nwosu vem?',
    });
    expect(inEach((at) => placeWords(t(at), guest(EMEKA), 0).needed)).toEqual({
      en: 'Choose whether Adanna Nwosu is coming.',
      es: 'Indique si viene Adanna Nwosu.',
      fr: 'Indiquez si Adanna Nwosu vient.',
      pt: 'Indique se Adanna Nwosu vem.',
    });
    expect(placeWords(t('en'), guest(EMEKA), 0)).toMatchObject({
      legend: null,
      said: 'Is Adanna Nwosu coming?',
    });
  });

  it('puts whose place it is on a line of its own where nobody has named them', () => {
    expect(placeWords(t('en'), guest(FEMI), 0)).toEqual({
      legend: 'Guest of Femi Oyelaran',
      ask: 'Are they coming?',
      said: 'Guest of Femi Oyelaran. Are they coming?',
      needed: 'Choose whether they are coming.',
    });
    expect(inEach((at) => placeWords(t(at), guest(FEMI), 0).ask)).toEqual({
      en: 'Are they coming?',
      es: '¿Viene?',
      fr: 'Cette personne vient-elle ?',
      pt: 'Vem?',
    });
    expect(inEach((at) => placeWords(t(at), guest(FEMI), 0).needed)).toEqual({
      en: 'Choose whether they are coming.',
      es: 'Indique si viene.',
      fr: 'Indiquez si cette personne vient.',
      pt: 'Indique se vem.',
    });
  });

  it.each(LANGUAGES)('tells two of them apart in %s, in the words and aloud', (language) => {
    const two = withAnotherPlace(guest(FEMI));
    const [first, second] = [0, 1].map((at) => placeWords(t(language), two, at));

    expect(first?.legend).not.toBe(second?.legend);
    expect(first?.said).not.toBe(second?.said);
    expect(first?.said).not.toContain(' · ');
  });

  it('says a place is held, and what that means, as one line', () => {
    expect(inEach((at) => heldPlaceLine(t(at)))).toEqual({
      en: 'Held · Comes only if their host accepts.',
      es: 'En espera · Solo viene si se acepta la invitación.',
      fr: 'En attente · Ne vient que si l’invitation est acceptée.',
      pt: 'Em espera · Só vem se o convite for aceite.',
    });
  });

  it('says how the number of places is changed', () => {
    expect(inEach((at) => placesHelp(t(at)))).toEqual({
      en: 'Places change with Edit.',
      es: 'Las plazas se cambian en Editar.',
      fr: 'Pour changer les places, utilisez Modifier.',
      pt: 'Os lugares alteram-se em Editar.',
    });
  });
});

describe('what a Save does, before and after the start (sc-190519)', () => {
  const LINK = { en: 'link', es: 'enlace', fr: 'lien', pt: 'ligação' } as const;

  it.each(LANGUAGES)(
    'promises a change from their link only before the start in %s',
    (language) => {
      const before = savedWords(t(language), 'Inês Duarte', false);
      const after = savedWords(t(language), 'Inês Duarte', true);

      for (const line of ['foot', 'replaces'] as const) {
        expect(before[line]).toContain(LINK[language]);
        expect(after[line]).not.toContain(LINK[language]);
      }
    },
  );
});

describe('the count over the places (sc-202234)', () => {
  const counted = (places: number, coming: number, pending: number) =>
    inEach((language) => sectionWords(t(language), { places, coming, pending }));

  it('says a sole place needs its answer, without a number', () => {
    expect(counted(1, 0, 1)).toEqual({
      en: '1 place · Answer needed',
      es: '1 plaza · Falta responder',
      fr: '1 place · Réponse à saisir',
      pt: '1 lugar · Resposta em falta',
    });
  });

  it('leaves nobody’s coming out while no place is answered', () => {
    expect(counted(2, 0, 2)).toEqual({
      en: '2 places · 2 answers needed',
      es: '2 plazas · faltan 2 respuestas',
      fr: '2 places · 2 réponses à saisir',
      pt: '2 lugares · 2 respostas em falta',
    });
  });

  it('says who comes and what is still needed in a mixed answer', () => {
    expect(counted(2, 1, 1)).toEqual({
      en: '2 places · 1 coming · 1 answer needed',
      es: '2 plazas · viene: 1 · falta 1 respuesta',
      fr: '2 places · présences : 1 · 1 réponse à saisir',
      pt: '2 lugares · vem: 1 · 1 resposta em falta',
    });
  });

  it('says that nobody comes once a decline is recorded, with a place still to answer or not', () => {
    expect(counted(2, 0, 1).en).toBe('2 places · 0 coming · 1 answer needed');
    expect(counted(1, 0, 0)).toEqual({
      en: '1 place · 0 coming',
      es: '1 plaza · vienen: 0',
      fr: '1 place · présences : 0',
      pt: '1 lugar · vêm: 0',
    });
  });

  it('counts a million as each language does', () => {
    expect(counted(MILLION, MILLION, 0)).toEqual({
      en: '1,000,000 places · 1,000,000 coming',
      es: '1.000.000 de plazas · vienen: 1.000.000',
      fr: '1 000 000 de places · présences : 1 000 000',
      pt: '1 000 000 de lugares · vêm: 1 000 000',
    });
  });
});

describe('the line under the bar (sc-202234)', () => {
  const summary = (language: Language, who: GuestDetails, given: PlaceAnswer[], holder = true) =>
    summaryWords(speechIn(language), who, givenIn(who, { companions: given }), holder);
  const crowd = (names: number): GuestDetails => {
    const jamal = guest(JAMAL);
    const [layla] = jamal.companions;
    if (layla == null) throw new Error('Jamal Idris comes alone');

    return {
      ...jamal,
      companions: Array.from({ length: names }, (_, at) => ({
        ...layla,
        id: `companion.${at}`,
        fullName: `Companion ${at + 1}`,
      })),
    };
  };

  it('names the guest, and says one answer is needed, with the Held mark', () => {
    expect(summary('en', guest(EMEKA), [])).toEqual({
      held: true,
      line: '1 coming · Dr Emeka Nwosu',
      waiting: '1 answer needed',
      said: '1 coming. Dr Emeka Nwosu. 1 answer needed.',
    });
  });

  it('names both once both are coming, with nothing left to answer', () => {
    expect(summary('en', guest(EMEKA), ['coming'])).toEqual({
      held: false,
      line: '2 coming · Dr Emeka Nwosu and Adanna Nwosu',
      waiting: null,
      said: '2 coming. Dr Emeka Nwosu and Adanna Nwosu.',
    });
  });

  it('keeps a decline out, with another place pending', () => {
    const two = withAnotherPlace(guest(FEMI));

    expect(summary('en', two, ['notComing'])).toMatchObject({
      held: true,
      line: '1 coming · Femi Oyelaran',
      waiting: '1 answer needed',
    });
  });

  it('names two companions, and counts more than two', () => {
    const all = (names: number) => Array.from({ length: names }, () => 'coming' as const);

    expect(summary('en', crowd(2), all(2)).line).toBe(
      '3 coming · Jamal Idris, Companion 1 and Companion 2',
    );
    expect(summary('en', crowd(3), all(3)).line).toBe('4 coming · Jamal Idris and 3 companions');
  });

  it('says a companion alone, and nobody without a name after it', () => {
    expect(summary('en', guest(EMEKA), ['coming'], false).line).toBe('1 coming · Adanna Nwosu');
    expect(summary('en', guest(EMEKA), ['notComing'], false)).toMatchObject({
      line: '0 coming',
      said: '0 coming.',
    });
  });

  it.each([
    [0, { en: '0 coming', es: 'Vienen 0', fr: 'Présences : 0', pt: 'Vêm 0' }],
    [1, { en: '1 coming · W', es: 'Viene 1 · W', fr: 'Présences : 1 · W', pt: 'Vem 1 · W' }],
    [2, { en: '2 coming · W', es: 'Vienen 2 · W', fr: 'Présences : 2 · W', pt: 'Vêm 2 · W' }],
    [
      MILLION,
      {
        en: '1,000,000 coming · W',
        es: 'Vienen 1.000.000 · W',
        fr: 'Présences : 1 000 000 · W',
        pt: 'Vêm 1 000 000 · W',
      },
    ],
  ])('counts %i people in four languages', (count, words) => {
    expect(inEach((language) => comersWords(t(language), count, 'W'))).toEqual(words);
  });

  it.each([
    [
      1,
      {
        en: '1 answer needed',
        es: 'Falta 1 respuesta',
        fr: '1 réponse à saisir',
        pt: '1 resposta em falta',
      },
    ],
    [
      2,
      {
        en: '2 answers needed',
        es: 'Faltan 2 respuestas',
        fr: '2 réponses à saisir',
        pt: '2 respostas em falta',
      },
    ],
    [
      MILLION,
      {
        en: '1,000,000 answers needed',
        es: 'Faltan 1.000.000 de respuestas',
        fr: '1 000 000 de réponses à saisir',
        pt: '1 000 000 de respostas em falta',
      },
    ],
  ])('counts %i answers still needed in four languages', (count, words) => {
    expect(inEach((language) => answersWords(t(language), count) ?? '')).toEqual(words);
  });

  it('says nothing of answers once none is needed', () => {
    expect(LANGUAGES.map((language) => answersWords(t(language), 0))).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});
