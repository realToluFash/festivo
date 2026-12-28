import { describe, expect, it } from 'vitest';

import type { Match, Summary } from './addingGuestsRules.ts';
import {
  LANGUAGES,
  type Language,
  STORY_WORDS,
  addLabel,
  entryOf,
  introOf,
  noticeOf,
  peopleLine,
  placeOf,
  removeWords,
  removedWords,
  speechIn,
  story,
  summaryLine,
} from './addingGuestsWords.ts';

const NB = '\u00a0';
const count = (part: Partial<Summary>): Summary => ({
  fix: 0,
  listed: 0,
  same: 0,
  guests: 0,
  places: 0,
  people: 0,
  ...part,
});
const inEach = (say: (language: Language) => string) => LANGUAGES.map(say);
const LISTED: Match = { kind: 'list', entries: [] };

describe('the words of the review', () => {
  it.each(LANGUAGES)('lets the sidebar beside a page in %s ask for its words in English', (at) => {
    const frame = speechIn(at).i18n.cloneInstance({ lng: 'en', initAsync: false });

    expect(frame.t('invitations.count', { count: 2 })).toBe('2 invitations');
    expect(frame.t('todayScreen.tab.settings')).toBe('Settings');
  });

  it('has every string in all four languages, English without the form for a million', () => {
    const keys = (language: Language) =>
      Object.keys(STORY_WORDS[language])
        .filter((key) => !key.endsWith('_many'))
        .sort();

    for (const language of LANGUAGES) expect(keys(language)).toEqual(keys('en'));
  });

  it('opens with how many were picked and what adds them', () => {
    expect(inEach((language) => introOf(speechIn(language).t, 'contacts', 6, 5))).toEqual([
      '6 people from your contacts. Nothing is added until you tap ‘Add 5 guests’.',
      '6 personas de sus contactos. No se añadirá a nadie hasta que pulse «Añadir 5 invitados».',
      `6 personnes de vos contacts. L’ajout se fait uniquement lorsque vous appuyez sur «${NB}Ajouter 5 invités${NB}».`,
      '6 pessoas dos seus contactos. Nada é adicionado até tocar em «Adicionar 5 convidados».',
    ]);
  });

  it('opens a pasted list the same way', () => {
    expect(inEach((language) => introOf(speechIn(language).t, 'pasted', 6, 6))).toEqual([
      '6 guests from your pasted list. Nothing is added until you tap ‘Add 6 guests’.',
      '6 invitados en la lista pegada. No se añadirá a nadie hasta que pulse «Añadir 6 invitados».',
      `6 invités dans la liste collée. L’ajout se fait uniquement lorsque vous appuyez sur «${NB}Ajouter 6 invités${NB}».`,
      '6 convidados na lista colada. Nada é adicionado até tocar em «Adicionar 6 convidados».',
    ]);
  });

  it('says only the first sentence with nobody to add, and the button’s own words at one', () => {
    const { t } = speechIn('en');

    expect(introOf(t, 'contacts', 1, 0)).toBe('1 person from your contacts.');
    expect(introOf(t, 'contacts', 2, 1)).toBe(
      '2 people from your contacts. Nothing is added until you tap ‘Add guest’.',
    );
    expect([addLabel(t, 0), addLabel(t, 1), addLabel(t, 249)]).toEqual([
      'Add guest',
      'Add guest',
      'Add 249 guests',
    ]);
  });

  it('counts the people only when somebody brings somebody', () => {
    const party = count({ guests: 5, places: 2, people: 7 });

    expect(inEach((language) => peopleLine(speechIn(language).t, party) ?? '')).toEqual([
      '7 people: 5 guests and 2 places for companions.',
      '7 personas: 5 invitados y 2 plazas para acompañantes.',
      `7 personnes${NB}: 5 invités et 2 places pour les accompagnants.`,
      '7 pessoas: 5 convidados e 2 lugares para acompanhantes.',
    ]);
    const { t } = speechIn('en');
    expect(peopleLine(t, count({ guests: 1, places: 1, people: 2 }))).toBe(
      '2 people: 1 guest and 1 place for a companion.',
    );
    expect(peopleLine(t, count({ guests: 5, people: 5 }))).toBeNull();
  });

  it('sums up what needs looking at, and nothing at zero', () => {
    expect(
      inEach((language) => summaryLine(speechIn(language).t, count({ fix: 3, listed: 1 })) ?? ''),
    ).toEqual([
      '3 to fix · Guest list matches: 1',
      'Por corregir: 3 · Coincidencias con la lista: 1',
      `À corriger${NB}: 3 · Noms trouvés sur la liste${NB}: 1`,
      'Por corrigir: 3 · Nomes encontrados na lista: 1',
    ]);
    expect(
      inEach((language) => summaryLine(speechIn(language).t, count({ same: 1 })) ?? ''),
    ).toEqual([
      'Same name in this pick: 1',
      'Mismo nombre en la selección: 1',
      `Même nom dans la sélection${NB}: 1`,
      'Mesmo nome na seleção: 1',
    ]);
    expect(summaryLine(speechIn('en').t, count({}))).toBeNull();
  });

  it('says a match is left out, or added as a separate guest', () => {
    const { t } = speechIn('en');
    const pick: Match = { kind: 'pick', firstRow: 1 };

    expect([true, false].flatMap((on) => [noticeOf(t, LISTED, on), noticeOf(t, pick, on)])).toEqual(
      [
        'This name appears on the guest list. This contact will be added as a separate guest.',
        'Row 1 has the same name. This contact will be added as a separate guest.',
        'This name appears on the guest list. This contact is left out unless you tick ‘Include anyway’.',
        'Row 1 has the same name. Tick ‘Include anyway’ to add this contact.',
      ],
    );
  });

  it('leaves out a group a guest has none of, and its dot', () => {
    const { t } = speechIn('en');
    const ada = { kind: 'guest', name: 'Dr. Ada Okafor', state: 'coming', group: null } as const;

    expect(entryOf(t, ada)).toEqual({ name: null, line: 'On the list: Dr. Ada Okafor · Coming' });
    expect(
      entryOf(t, { kind: 'companion', name: 'Dr. Ada Okafor', host: 'Chief Bola Adeyemi' }),
    ).toEqual({ name: 'Dr. Ada Okafor', line: 'Guest of Chief Bola Adeyemi' });
  });

  it('calls Remove by its name, its name and row, or its row', () => {
    expect(
      inEach((language) => removeWords(speechIn(language).t, { kind: 'row', row: 6 })),
    ).toEqual(['Remove row 6', 'Quitar la fila 6', 'Retirer la ligne 6', 'Remover a linha 6']);
    expect(
      inEach((language) =>
        removeWords(speechIn(language).t, { kind: 'nameAndRow', name: 'Ifeoma Chukwu', row: 2 }),
      ),
    ).toEqual([
      'Remove Ifeoma Chukwu, row 2',
      'Quitar a Ifeoma Chukwu, fila 2',
      'Retirer Ifeoma Chukwu, ligne 2',
      'Remover Ifeoma Chukwu, linha 2',
    ]);
    expect(removeWords(speechIn('en').t, { kind: 'name', name: 'Sade Okonkwo' })).toBe(
      'Remove Sade Okonkwo',
    );
  });

  it('names the button in the way to retry', () => {
    expect(
      inEach((language) => {
        const { t } = speechIn(language);

        return story(t, 'retry', { addLabel: addLabel(t, 5) });
      }),
    ).toEqual([
      'Tap ‘Add 5 guests’ again to retry the same save. Nobody will be added twice.',
      'Vuelva a pulsar «Añadir 5 invitados» para repetir el mismo envío. No se añadirá a nadie dos veces.',
      `Appuyez à nouveau sur «${NB}Ajouter 5 invités${NB}» pour relancer le même ajout. Personne ne sera ajouté deux fois.`,
      'Volte a tocar em «Adicionar 5 convidados» para repetir o mesmo envio. Ninguém será adicionado duas vezes.',
    ]);
  });

  it('says who was removed, and what Undo puts back', () => {
    const { t } = speechIn('en');

    expect(
      [
        { kind: 'name', name: 'Dr Kofi Asante' } as const,
        { kind: 'row', row: 1250 } as const,
        { kind: 'nameAndRow', name: 'Ifeoma Chukwu', row: 2 } as const,
      ].map((said) => removedWords(t, said)),
    ).toEqual([
      { line: 'Dr Kofi Asante removed.', undo: 'Undo removing Dr Kofi Asante' },
      { line: 'Row 1,250 removed.', undo: 'Undo removing row 1,250' },
      { line: 'Ifeoma Chukwu, row 2, removed.', undo: 'Undo removing Ifeoma Chukwu, row 2' },
    ]);
  });
});

describe('whose a field is, in one column (AG-01)', () => {
  it('follows its label on one line, and starts its spoken name', () => {
    const places = LANGUAGES.map((at) => placeOf(speechIn(at).t, ' Hannah Weber ', 3, 6));

    expect(places.map(({ shown }) => shown)).toEqual(
      ['3 of 6', '3 de 6', '3 sur 6', '3 de 6'].map((at) => `${NB}· ${at.replaceAll(' ', NB)}`),
    );
    expect(places[0]?.said('Mobile number')).toBe('Mobile number, 3 of 6, Hannah Weber');
  });

  it('leaves out a name that is blank', () => {
    expect(placeOf(speechIn('en').t, ' ', 6, 6).said('Full name')).toBe('Full name, 6 of 6');
  });
});
