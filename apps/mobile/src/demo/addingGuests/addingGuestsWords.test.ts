import { describe, expect, it } from 'vitest';

import type { Match, Summary } from './addingGuestsRules.ts';
import { EMPTY_DRAFT, type GuestDraft } from '../addGuest/guestFormRules.ts';
import type { ReadAt, Unsure, UnsureBatch, UnsureGuest } from './addingGuestsUnsure.ts';
import {
  LANGUAGES,
  type Language,
  STORY_WORDS,
  addLabel,
  entryOf,
  introOf,
  noticeOf,
  partWords,
  peopleLine,
  placeOf,
  removeWords,
  removedWords,
  restWords,
  speechIn,
  story,
  summaryLine,
  toldAs,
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

  it('says who a review that is left lets go, in each number’s own form', () => {
    const said = (count: number) =>
      inEach((language) => story(speechIn(language).t, 'leaveWaiting', { count }));

    expect(said(1)).toEqual([
      'If you leave, 1 contact still to review will be removed from your selection.',
      'Si sale, se quitará de la selección 1 contacto pendiente de revisar.',
      'Si vous quittez, 1 contact restant à vérifier sera retiré de votre sélection.',
      'Se sair, 1 contacto por rever será retirado da seleção.',
    ]);
    expect(said(62)).toEqual([
      'If you leave, 62 contacts still to review will be removed from your selection.',
      'Si sale, se quitarán de la selección 62 contactos pendientes de revisar.',
      'Si vous quittez, 62 contacts restant à vérifier seront retirés de votre sélection.',
      'Se sair, 62 contactos por rever serão retirados da seleção.',
    ]);
    expect(said(1_000_000).map((words) => words.replace(/[\u00a0\u202f]/gu, ' '))).toEqual([
      'If you leave, 1,000,000 contacts still to review will be removed from your selection.',
      'Si sale, se quitarán de la selección 1.000.000 de contactos pendientes de revisar.',
      'Si vous quittez, 1 000 000 de contacts restant à vérifier seront retirés de votre sélection.',
      'Se sair, 1 000 000 de contactos por rever serão retirados da seleção.',
    ]);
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

describe('a pick longer than one review (AG-04)', () => {
  const people = Array.from({ length: 312 }, () => ({ name: '', numbers: [], email: null }));
  const rest = { people, from: 250, added: 249, leftOut: 1 };

  it('says who was added, who was left out and who is still to review', () => {
    expect(
      LANGUAGES.map((language) => {
        const { title, action, line } = restWords(speechIn(language).t, rest);

        return [title, action, line];
      }),
    ).toEqual([
      [
        '249 guests added',
        'Review the next 62',
        '1 reviewed row left out. 62 of the 312 you picked are still to review. You can review the rest while this event is open on this device.',
      ],
      [
        '249 invitados añadidos',
        'Revisar las 62 siguientes',
        'Se ha omitido 1 fila revisada. Quedan por revisar 62 de las 312 personas que eligió. Puede revisar el resto mientras este evento siga abierto en este dispositivo.',
      ],
      [
        '249 invités ajoutés',
        'Vérifier les 62 suivantes',
        '1 ligne vérifiée a été écartée. Il reste 62 personnes à vérifier sur les 312 choisies. Vous pouvez vérifier le reste tant que cet événement est ouvert sur cet appareil.',
      ],
      [
        '249 convidados adicionados',
        'Rever as 62 seguintes',
        'Ficou de fora 1 linha revista. Faltam rever 62 das 312 pessoas que escolheu. Pode rever o resto enquanto este evento estiver aberto neste dispositivo.',
      ],
    ]);
  });

  it('leaves out a row left out where there is none', () => {
    const { t } = speechIn('en');

    expect(restWords(t, { ...rest, added: 250, leftOut: 0 }).line).toMatch(/^62 of the 312/u);
  });

  it('has nothing to say about a pick that one review holds, or its first review in a line', () => {
    const { t } = speechIn('en');

    expect(partWords(t, { people: people.slice(0, 250), from: 0 })).toBeNull();
    expect(partWords(t, { people, from: 250 })).toEqual({
      title: null,
      line: 'The last 62 of the 312 you picked.',
    });
  });
});

describe('a save nobody confirmed (AG-03)', () => {
  const rows = Array.from({ length: 5 }) as UnsureBatch['batch']['rows'];
  const lost: UnsureBatch = {
    batch: { key: 'a', rows },
    source: 'contacts',
    sentAt: '2026-10-24T08:32:00Z',
    checkedAt: null,
    stands: 'unsure',
    draft: null,
    answers: [],
  };
  const SAME_DAY: ReadAt = { now: '2026-10-24T09:00:00Z', timeZone: 'Europe/London' };
  const told = (language: Language, ...all: Unsure[]) =>
    toldAs(speechIn(language).t, language, all, SAME_DAY);
  const calledIn = (language: Language, ...all: Unsure[]) =>
    told(language, ...all).map(({ called }) => called);
  const said = (one: Partial<UnsureBatch>, language: Language = 'en') =>
    told(language, { ...lost, ...one }).flatMap(({ title, lines, action }) => [
      title,
      ...lines,
      action,
    ]);

  it('says what was sent and when, and when it was last looked for', () => {
    expect(said({})).toEqual([
      'Soirely could not confirm a save.',
      '5 guests from contacts, sent at 09:32.',
      'Check now',
    ]);
    expect(said({ source: 'pasted', checkedAt: '2026-10-24T08:38:00Z' })).toEqual([
      'Soirely could not confirm a save.',
      '5 guests from a pasted list, sent at 09:32.',
      'Checked at 09:38. Still unconfirmed.',
      'Check again',
    ]);
    expect(said({ stands: 'checking' }).at(-1)).toBe('Checking…');
  });

  it('says nothing was saved, and offers the rows only while they are held', () => {
    expect(said({ stands: 'notSaved' })).toEqual([
      'Those 5 guests were not added.',
      'From contacts, sent at 09:32. Nothing was saved.',
      'Add guest',
    ]);
    expect(said({ stands: 'notSaved', draft: {} as UnsureBatch['draft'] }).at(-1)).toBe(
      'Review again',
    );
  });

  it('says a save is past its day with what it was and when, and lets it be dismissed', () => {
    expect(LANGUAGES.map((language) => said({ stands: 'expired' }, language))).toEqual([
      [
        'Soirely could not confirm this save.',
        '5 guests from contacts, sent at 09:32.',
        'Check the guest list before adding anyone again.',
        'Dismiss',
      ],
      [
        'Soirely no ha podido confirmar si se han guardado los datos.',
        '5 invitados de sus contactos. Envío a las 09:32.',
        'Compruebe la lista de invitados antes de volver a añadir a nadie.',
        'Descartar',
      ],
      [
        'Soirely n’a pas pu confirmer cet ajout.',
        '5 invités issus des contacts. Envoi à 09:32.',
        'Vérifiez la liste des invités avant d’ajouter à nouveau qui que ce soit.',
        'Écarter',
      ],
      [
        'A Soirely não conseguiu confirmar se os dados foram guardados.',
        '5 convidados dos contactos. Envio às 09:32.',
        'Consulte a lista de convidados antes de voltar a adicionar alguém.',
        'Dispensar',
      ],
    ]);
  });

  it('names the save each button is for, by itself (AG-12)', () => {
    const button = (one: Partial<UnsureBatch>) => calledIn('en', { ...lost, ...one })[0];
    const six = { rows: Array.from({ length: 6 }) as typeof rows, key: 'b' };

    expect([
      button({}),
      button({ batch: six, source: 'pasted', sentAt: '2026-10-24T08:20:00Z' }),
      button({ checkedAt: '2026-10-24T08:38:00Z' }),
      button({ stands: 'checking' }),
      button({ stands: 'notSaved', draft: {} as UnsureBatch['draft'] }),
      button({ stands: 'expired' }),
    ]).toEqual([
      'Check now, 5 guests from contacts, sent at 09:32',
      'Check now, 6 guests from a pasted list, sent at 09:20',
      'Check again, 5 guests from contacts, sent at 09:32',
      'Checking…, 5 guests from contacts, sent at 09:32',
      'Review again, 5 guests from contacts, sent at 09:32',
      'Dismiss, 5 guests from contacts, sent at 09:32',
    ]);
  });

  const NBS = '\u202f';
  const inWords = {
    en: ['Check now', 'Check again', 'Dismiss'],
    es: ['Comprobar ahora', 'Volver a comprobar', 'Descartar'],
    fr: ['Vérifier maintenant', 'Vérifier à nouveau', 'Écarter'],
    pt: ['Verificar agora', 'Voltar a verificar', 'Dispensar'],
  } as const;
  const COUNTED = {
    en: [
      '1 guest from contacts, sent at 09:32',
      '2 guests from a pasted list, sent at 09:32',
      '1,000,000 guests from a pasted list, sent at 09:32',
      'Add guest, no companions, sent at 09:32',
      'Add guest, 1 companion, sent at 09:32',
      'Add guest, 2 companions, sent at 09:32',
      'Add guest, 1,000,000 companions, sent at 09:32',
      'Kelechi Nwosu, sent at 09:32',
      'Kelechi Nwosu and 1 companion, sent at 09:32',
      'Kelechi Nwosu and 2 companions, sent at 09:32',
      'Kelechi Nwosu and 1,000,000 companions, sent at 09:32',
    ],
    es: [
      '1 invitado de sus contactos, envío a las 09:32',
      '2 invitados de una lista pegada, envío a las 09:32',
      '1.000.000 de invitados de una lista pegada, envío a las 09:32',
      'Añadir invitado, sin acompañantes, envío a las 09:32',
      'Añadir invitado, 1 acompañante, envío a las 09:32',
      'Añadir invitado, 2 acompañantes, envío a las 09:32',
      'Añadir invitado, 1.000.000 de acompañantes, envío a las 09:32',
      'Kelechi Nwosu, envío a las 09:32',
      'Kelechi Nwosu y 1 acompañante, envío a las 09:32',
      'Kelechi Nwosu y 2 acompañantes, envío a las 09:32',
      'Kelechi Nwosu y 1.000.000 de acompañantes, envío a las 09:32',
    ],
    fr: [
      '1 invité issu des contacts, envoi à 09:32',
      '2 invités issus d’une liste collée, envoi à 09:32',
      `1${NBS}000${NBS}000 d’invités issus d’une liste collée, envoi à 09:32`,
      'Ajouter un invité, sans accompagnant, envoi à 09:32',
      'Ajouter un invité, 1 accompagnant, envoi à 09:32',
      'Ajouter un invité, 2 accompagnants, envoi à 09:32',
      `Ajouter un invité, 1${NBS}000${NBS}000 d’accompagnants, envoi à 09:32`,
      'Kelechi Nwosu, envoi à 09:32',
      'Kelechi Nwosu et 1 accompagnant, envoi à 09:32',
      'Kelechi Nwosu et 2 accompagnants, envoi à 09:32',
      `Kelechi Nwosu et 1${NBS}000${NBS}000 d’accompagnants, envoi à 09:32`,
    ],
    pt: [
      '1 convidado dos contactos, envio às 09:32',
      '2 convidados de uma lista colada, envio às 09:32',
      `1${NB}000${NB}000 de convidados de uma lista colada, envio às 09:32`,
      'Adicionar convidado, sem acompanhantes, hora de envio: 09:32',
      'Adicionar convidado, 1 acompanhante, hora de envio: 09:32',
      'Adicionar convidado, 2 acompanhantes, hora de envio: 09:32',
      `Adicionar convidado, 1${NB}000${NB}000 de acompanhantes, hora de envio: 09:32`,
      'Kelechi Nwosu, envio às 09:32',
      'Kelechi Nwosu e 1 acompanhante, envio às 09:32',
      'Kelechi Nwosu e 2 acompanhantes, envio às 09:32',
      `Kelechi Nwosu e 1${NB}000${NB}000 de acompanhantes, envio às 09:32`,
    ],
  } as const;
  const STANDS = [
    { stands: 'unsure', checkedAt: null },
    { stands: 'unsure', checkedAt: '2026-10-24T08:38:00Z' },
    { stands: 'expired', checkedAt: null },
  ] as const;

  it.each(LANGUAGES)(
    'calls every button by its word, a comma, and its own save, at each count, in %s',
    (language) => {
      const of = (length: number) => ({ key: 'a', rows: Array.from({ length }) as typeof rows });
      const guest = (length: number, named: boolean): UnsureGuest => {
        const { batch: _batch, source: _source, draft: _draft, ...asked } = lost;
        const items = Array.from({ length }) as GuestDraft['companions']['items'];
        const draft = { ...EMPTY_DRAFT, fullName: ' Kelechi Nwosu ' };

        return {
          ...asked,
          named,
          sent: {
            event: 'wedding',
            key: 'a',
            draft: { ...draft, companions: { ...draft.companions, items } },
          },
        };
      };
      const all: readonly Unsure[] = [
        { ...lost, batch: of(1) },
        { ...lost, batch: of(2), source: 'pasted' },
        { ...lost, batch: of(1_000_000), source: 'pasted' },
        ...[false, true].flatMap((named) =>
          [0, 1, 2, 1_000_000].map((companions) => guest(companions, named)),
        ),
      ];

      STANDS.forEach((stands, at) =>
        expect(all.flatMap((one) => calledIn(language, { ...one, ...stands }))).toEqual(
          COUNTED[language].map((which) => `${inWords[language][at]}, ${which}`),
        ),
      );
    },
  );

  it.each([
    ['en', 'Dismiss, 3 guests from contacts, sent at 09:32', 'notice', 'of'],
    ['es', 'Descartar, 3 invitados de sus contactos, envío a las 09:32', 'aviso', 'de'],
    ['fr', 'Écarter, 3 invités issus des contacts, envoi à 09:32', 'avis', 'sur'],
    ['pt', 'Dispensar, 3 convidados dos contactos, envio às 09:32', 'aviso', 'de'],
  ] as const)(
    'says which of the buttons called the same each one is, and nothing where one is not, in %s',
    (language, name, notice, of) => {
      const three = { key: 'a', rows: Array.from({ length: 3 }) as typeof rows };
      const past: Unsure = { ...lost, batch: three, stands: 'expired' };
      const later: Unsure = { ...past, sentAt: '2026-10-24T08:33:00Z' };
      const called = (...all: Unsure[]) => calledIn(language, ...all);
      const which = (position: number, total: number) =>
        `${name}, ${notice} ${position} ${of} ${total}`;

      expect(called(past)).toEqual([name]);
      expect(called(past, later)).toEqual([name, name.replace('09:32', '09:33')]);
      expect(called(past, later, past)).toEqual([
        which(1, 2),
        name.replace('09:32', '09:33'),
        which(2, 2),
      ]);
      expect(called(past, past, past)).toEqual([which(1, 3), which(2, 3), which(3, 3)]);
    },
  );

  it.each([
    [
      '2026-10-24T20:00:00Z',
      [
        ['Sent at 09:25', 'sent at 09:25'],
        ['Envío a las 09:25', 'envío a las 09:25'],
        ['Envoi à 09:25', 'envoi à 09:25'],
        ['Envio às 09:25', 'envio às 09:25', 'Hora de envio: 09:25', 'hora de envio: 09:25'],
      ],
    ],
    [
      '2026-10-24T23:00:00Z',
      [
        ['Sent yesterday at 09:25', 'sent yesterday at 09:25'],
        ['Envío ayer a las 09:25', 'envío ayer a las 09:25'],
        ['Envoi hier à 09:25', 'envoi hier à 09:25'],
        ['Envio ontem às 09:25', 'envio ontem às 09:25'],
      ],
    ],
    [
      '2026-10-25T23:00:00Z',
      [
        ['Sent on 24 Oct 2026 at 09:25', 'sent on 24 Oct 2026 at 09:25'],
        ['Envío el 24 oct 2026 a las 09:25', 'envío el 24 oct 2026 a las 09:25'],
        ['Envoi le 24 oct. 2026 à 09:25', 'envoi le 24 oct. 2026 à 09:25'],
        ['Envio em 24/10/2026 às 09:25', 'envio em 24/10/2026 às 09:25'],
      ],
    ],
  ] as const)('says the day of the send by the event’s clock: %s', (now, sends) => {
    const at = { now, timeZone: 'Africa/Lagos' };
    const { batch: _batch, source: _source, draft: _draft, ...was } = lost;
    const one = { ...was, sentAt: '2026-10-24T08:25:00Z', checkedAt: '2026-10-24T23:10:00Z' };
    const draft = { ...EMPTY_DRAFT, fullName: 'Kelechi Nwosu' };
    const kelechi = { ...one, named: true, sent: { event: 'wedding', key: 'a', draft } };
    const rows = { batch: { key: 'b', rows: Array.from({ length: 5 }) as typeof lost.batch.rows } };
    const list: Unsure = { ...one, ...rows, source: 'contacts', draft: null };

    LANGUAGES.forEach((language, nth) => {
      const [sent, said, sentAlone = sent, saidAlone = said] = sends[nth] ?? [];
      const all = [list, kelechi, { ...kelechi, named: false }];
      const told = toldAs(speechIn(language).t, language, all, at);
      const lines = told.map(({ lines: [first] }) => first);

      expect(lines[0]).toContain(`${language === 'en' ? said : sent}.`);
      expect(lines[1]).toBe(`Kelechi Nwosu · ${sent}`);
      expect(lines[2]?.endsWith(` · ${sentAlone}`)).toBe(true);
      expect(told.map(({ called }) => called.endsWith(`, ${said}`))).toEqual([
        true,
        true,
        said === saidAlone,
      ]);
      expect(told[2]?.called.endsWith(`, ${saidAlone}`)).toBe(true);
      expect(told.map(({ lines: [, checked] }) => checked?.includes(' 00:10.'))).toEqual([
        true,
        true,
        true,
      ]);
    });
  });

  it('names a refusal’s button with its day, in every language', () => {
    const next = { now: '2026-10-25T09:00:00Z', timeZone: 'Europe/London' };
    const refused = { ...lost, stands: 'notSaved', draft: {} as UnsureBatch['draft'] } as const;
    const each = LANGUAGES.map(
      (language) => toldAs(speechIn(language).t, language, [refused], next)[0],
    );

    expect(each.map((one) => one?.called)).toEqual([
      'Review again, 5 guests from contacts, sent yesterday at 09:32',
      'Revisar de nuevo, 5 invitados de sus contactos, envío ayer a las 09:32',
      'Reprendre la vérification, 5 invités issus des contacts, envoi hier à 09:32',
      'Voltar a rever, 5 convidados dos contactos, envio ontem às 09:32',
    ]);
    expect(each.map((one) => one?.lines[0])).toEqual([
      'From contacts, sent yesterday at 09:32. Nothing was saved.',
      'Envío desde sus contactos ayer a las 09:32. No se ha guardado nada.',
      'Envoi depuis les contacts hier à 09:32. Rien n’a été ajouté.',
      'Envio a partir dos contactos ontem às 09:32. Não foi guardado nada.',
    ]);
  });

  it('names a refused guest once, and Add guest once where the name is gone', () => {
    const next = { now: '2026-10-25T09:00:00Z', timeZone: 'Europe/London' };
    const items = Array.from({ length: 2 }) as never[];
    const draft = {
      ...EMPTY_DRAFT,
      fullName: 'Kelechi Nwosu',
      companions: { ...EMPTY_DRAFT.companions, items },
    };
    const { batch: _batch, source: _source, draft: _draft, ...was } = lost;
    const sent = { event: 'e', key: 'a', draft };
    const refused = { ...was, sent, named: false, stands: 'notSaved' } as const;
    const called = (language: Language, all: UnsureGuest[]) =>
      toldAs(speechIn(language).t, language, all, next).map((one) => one.called);

    expect(LANGUAGES.flatMap((language) => called(language, [refused]))).toEqual([
      'Add guest, 2 companions, sent yesterday at 09:32',
      'Añadir invitado, 2 acompañantes, envío ayer a las 09:32',
      'Ajouter un invité, 2 accompagnants, envoi hier à 09:32',
      'Adicionar convidado, 2 acompanhantes, envio ontem às 09:32',
    ]);
    expect(called('en', [{ ...refused, named: true }])[0]).toMatch(/^Add guest, Kelechi Nwosu/u);
    expect(called('en', [refused, refused])).toEqual([
      'Add guest, 2 companions, sent yesterday at 09:32, notice 1 of 2',
      'Add guest, 2 companions, sent yesterday at 09:32, notice 2 of 2',
    ]);
  });

  it('says one thing of a check that found nothing, and one as the day ends', () => {
    const draft = {
      ...EMPTY_DRAFT,
      fullName: 'Dr. Oluwakemi Adebola Adebayo',
      companions: { ...EMPTY_DRAFT.companions, items: Array.from({ length: 2 }) as never[] },
    };
    const { batch: _batch, source: _source, draft: _draft, ...was } = lost;
    const one = { ...was, sentAt: '2026-10-24T08:25:00Z', sent: { event: 'e', key: 'a', draft } };
    const at = { now: '2026-10-25T08:26:00Z', timeZone: 'Europe/London' };
    const heard = (language: Language) => {
      const { t } = speechIn(language);
      const [checked] = toldAs(t, language, [{ ...one, named: true }], at);
      const [up] = toldAs(t, language, [{ ...one, named: false, stands: 'expired' }], at);

      return [checked?.checked, up?.whole];
    };

    expect(LANGUAGES.map(heard)).toEqual([
      [
        'Dr. Oluwakemi Adebola Adebayo and 2 companions, sent yesterday at 09:25. Still unconfirmed.',
        'Soirely could not confirm this save. Add guest, 2 companions, sent yesterday at 09:25. Check the guest list before adding anyone again.',
      ],
      [
        'Dr. Oluwakemi Adebola Adebayo y 2 acompañantes, envío ayer a las 09:25. El guardado sigue sin confirmarse.',
        'Soirely no ha podido confirmar si se han guardado los datos. Añadir invitado, 2 acompañantes, envío ayer a las 09:25. Compruebe la lista de invitados antes de volver a añadir a nadie.',
      ],
      [
        'Dr. Oluwakemi Adebola Adebayo et 2 accompagnants, envoi hier à 09:25. L’ajout reste à confirmer.',
        'Soirely n’a pas pu confirmer cet ajout. Ajouter un invité, 2 accompagnants, envoi hier à 09:25. Vérifiez la liste des invités avant d’ajouter à nouveau qui que ce soit.',
      ],
      [
        'Dr. Oluwakemi Adebola Adebayo e 2 acompanhantes, envio ontem às 09:25. Ainda não há confirmação.',
        'A Soirely não conseguiu confirmar se os dados foram guardados. Adicionar convidado, 2 acompanhantes, envio ontem às 09:25. Consulte a lista de convidados antes de voltar a adicionar alguém.',
      ],
    ]);
  });

  it('gives the hour as each language writes it', () => {
    expect(LANGUAGES.map((language) => said({}, language)[1])).toEqual([
      '5 guests from contacts, sent at 09:32.',
      '5 invitados de sus contactos. Envío a las 09:32.',
      '5 invités issus des contacts. Envoi à 09:32.',
      '5 convidados dos contactos. Envio às 09:32.',
    ]);
  });
});
