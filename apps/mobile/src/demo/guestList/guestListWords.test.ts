import { describe, expect, it } from 'vitest';

import { LANGUAGES } from '../addingGuests/addingGuestsWords.ts';
import {
  type Companion,
  type Guest,
  STARTS,
  asDraft,
  countsOf,
  foldOpen,
  rowAt,
  startOf,
  totalsOf,
  viewOf,
} from './guestListRules.ts';
import { SORTED, SORTED_DRAFT, named } from './guestListSample.ts';
import { STORY_WORDS, listWords } from './guestListWords.ts';

const {
  aloneSaid,
  barSaid,
  companionName,
  companionSaid,
  foldSaid,
  foldWords,
  guestSaid,
  notYetWords,
  pillWords,
  reminderSaid,
  reminderWords,
  shownWords,
  totalsSaid,
  totalsWords,
} = listWords('en');

const totals = totalsOf(SORTED);
const counts = countsOf(SORTED);

function guest(name: string): Guest {
  const found = named(name);
  if (found == null) throw new Error(`${name} is not in the sample`);

  return found;
}

function aloneSaidOf(host: string, name: string, readsNeeds: boolean): string {
  const of = guest(host);
  const companion = of.companions.find((one) => one.name === name);
  if (companion == null) throw new Error(`${name} is not with ${host}`);

  return aloneSaid(of, companion, readsNeeds);
}

describe('the top line', () => {
  it('gives both totals, then the guests still to invite', () => {
    expect(totalsWords(totals)).toBe('1,000 guests, 1,186 people');
    expect(notYetWords(totals)).toBe('60 not yet invited');
    expect(notYetWords(totalsOf(SORTED_DRAFT))).toBe('1,000 not yet invited');
  });

  it('leaves the figure out at zero, seen and aloud', () => {
    const invited = SORTED.filter((one) => one.invited);
    const all = totalsOf(invited);

    expect(all.notYetInvited).toBe(0);
    expect(notYetWords(all)).toBeNull();
    expect(totalsSaid(all)).toBe('940 guests, 1,123 people.');
  });

  it('is read aloud in the settled form, with the bar', () => {
    expect(totalsSaid(totals)).toBe('1,000 guests, 1,186 people. 60 guests not yet invited.');
    expect(barSaid(counts)).toBe(
      'Replies from invited guests. Coming: 612. Not sure yet: 48. No reply: 214. Not coming: 66. Total invited: 940. Opens the filter.',
    );
  });

  it('says one guest and one person in the singular', () => {
    const one = totalsOf([{ ...guest('Bisi Adewale') }]);

    expect(totalsWords(one)).toBe('1 guest, 1 person');
    expect(totalsSaid(one)).toBe('1 guest, 1 person. 1 guest not yet invited.');
  });
});

describe('the filter and its count line', () => {
  it('words the pill and the narrowed list', () => {
    expect(pillWords('all', counts)).toBe('All · 1,000');
    expect(pillWords('noReply', counts)).toBe('No reply · 214');
    expect(pillWords('held', counts)).toBe('Held · 22');
    expect(shownWords(viewOf(SORTED, 'all', 'nwosu').shown, totals.guests)).toBe(
      '3 of 1,000 shown',
    );
    expect(shownWords(viewOf(SORTED, 'held', '').shown, totals.guests)).toBe('22 of 1,000 shown');
  });

  it('words the reminder, seen and aloud', () => {
    expect(reminderWords(214)).toBe('Prepare reminder (214)');
    expect(reminderSaid(214)).toBe('Prepare reminder for 214 guests');
    expect(reminderSaid(1)).toBe('Prepare reminder for 1 guest');
  });
});

describe('a fold’s words', () => {
  it('counts companions, and those with an allergy once each', () => {
    expect(foldWords(guest('Adebayo Ogunlesi'), true)).toBe('+1');
    expect(foldWords(guest('Jamal Idris'), true)).toBe('+2 · 1 with an allergy');
    expect(foldSaid(guest('Jamal Idris'), true)).toBe(
      'Jamal Idris: 2 companions, 1 with an allergy',
    );
    expect(foldSaid(guest('Adebayo Ogunlesi'), true)).toBe('Adebayo Ogunlesi: 1 companion');
  });

  it('counts a companion with two allergies once, and says allergies for two companions', () => {
    const jamal = guest('Jamal Idris');
    const two = {
      ...jamal,
      companions: jamal.companions.map((one) => ({ ...one, allergies: ['Milk', 'Eggs'] })),
    };
    const first = { ...jamal, companions: two.companions.slice(0, 1) };

    expect(foldWords(first, true)).toBe('+1 · 1 with an allergy');
    expect(foldWords(two, true)).toBe('+2 · 2 with allergies');
    expect(foldSaid(two, true)).toBe('Jamal Idris: 2 companions, 2 with allergies');
  });

  it('says no allergy to a member who reads no needs', () => {
    expect(foldWords(guest('Jamal Idris'), false)).toBe('+2');
    expect(foldSaid(guest('Jamal Idris'), false)).toBe('Jamal Idris: 2 companions');
  });

  it('says a companion found alone, and whose guest they are', () => {
    expect(aloneSaidOf('Dr Emeka Nwosu', 'Adanna Nwosu', true)).toBe(
      'Adanna Nwosu. Held. Guest of Dr Emeka Nwosu. Comes only if their host accepts. Opens guest details for Dr Emeka Nwosu.',
    );
  });

  it('says the allergies of a companion found alone, to a member who reads needs', () => {
    expect(aloneSaidOf('Jamal Idris', 'Layla Idris', true)).toBe(
      'Layla Idris. Coming. Needs: Milk. Guest of Jamal Idris. Opens guest details for Jamal Idris.',
    );
    expect(aloneSaidOf('Jamal Idris', 'Layla Idris', false)).toBe(
      'Layla Idris. Coming. Guest of Jamal Idris. Opens guest details for Jamal Idris.',
    );
  });
});

describe('companions with no name', () => {
  const bola = guest('Alhaji Musa Bello');
  const [blank] = bola.companions;
  if (blank == null) throw new Error('nobody is with Alhaji Musa Bello');
  const [first, layla, second] = [
    { ...blank, id: 'c1' },
    { ...blank, id: 'c2', name: 'Layla Bello' },
    { ...blank, id: 'c3', allergies: ['Milk'] },
  ];
  const host = { ...bola, companions: [first, layla, second] };

  it('are told apart from the second, as the app numbers them', () => {
    const { companionName } = listWords('en');

    expect(host.companions.map((one) => companionName(host, one))).toEqual([
      'Guest of Alhaji Musa Bello',
      'Layla Bello',
      'Guest of Alhaji Musa Bello · 2',
    ]);
  });

  it('are told apart aloud too, under their guest and alone, in every language', () => {
    for (const language of LANGUAGES) {
      const words = listWords(language);
      const name = words.companionName(host, second);

      expect(name).toBe(`${words.guestOf(host.name)} · 2`);
      expect(words.companionSaid(host, second, true).startsWith(name)).toBe(true);
      expect(words.aloneSaid(host, second, true).startsWith(`${name}.`)).toBe(true);
    }
  });
});

describe('a row, aloud', () => {
  const jamal = guest('Jamal Idris');
  const [with_] = jamal.companions;
  if (with_ == null) throw new Error('Jamal Idris comes with nobody');
  const full: Guest = {
    ...jamal,
    name: 'Bayo Ade',
    group: 'Work',
    allergies: ['Tree nuts', 'Sesame'],
    needs: ['Halal'],
  };
  const beside = (part: Partial<Companion>): [Guest, Companion] => {
    const one = { ...with_, ...part };

    return [{ ...full, companions: [one] }, one];
  };

  it('names a companion with no name by their guest', () => {
    expect(companionName(...beside({ name: null }))).toBe('Guest of Bayo Ade');
    expect(companionName(...beside({ name: 'Tola Ade' }))).toBe('Tola Ade');
  });

  it('says which value is the group and which are needs', () => {
    expect(guestSaid(full, true, true)).toBe(
      'Bayo Ade. Coming. Needs: Tree nuts, Sesame, Halal. Group: Work',
    );
    expect(companionSaid(...beside({ name: 'Tola Ade', allergies: ['Milk'] }), true)).toBe(
      'Tola Ade. Needs: Milk',
    );
  });

  it('leaves out the name of a value the guest has not, or the member may not read', () => {
    expect(guestSaid(full, false, true)).toBe('Bayo Ade. Coming. Group: Work');
    expect(guestSaid({ ...full, group: null, allergies: [], needs: [] }, true, true)).toBe(
      'Bayo Ade. Coming',
    );
  });

  it.each([
    ['es', 'Grupo: Work'],
    ['fr', 'Groupe\u00a0: Work'],
    ['pt', 'Grupo: Work'],
  ] as const)('names the group in %s', (language, said) => {
    expect(listWords(language).guestSaid(full, false, false)).toBe(`Bayo Ade. ${said}`);
  });
});

it.each([
  ['en', 'Offline · as of 09:36', 'Offline · as of Friday 23 Oct at 23:58'],
  ['es', 'Sin conexión · actualizado: 09:36', 'Sin conexión · actualizado: viernes, 23 oct, 23:58'],
  ['fr', 'Hors ligne · mis à jour à 09:36', 'Hors ligne · mis à jour le vendredi 23 oct. à 23:58'],
  ['pt', 'Sem ligação · atualizado: 09:36', 'Sem ligação · atualizado: sexta-feira, 23/10, 23:58'],
] as const)(
  'says the day the list was read when it was not today (%s)',
  (language, today, earlier) => {
    const { offlineWords } = listWords(language);

    expect([offlineWords('09:36'), offlineWords('2026-10-23T23:58')]).toEqual([today, earlier]);
  },
);

describe('a draft’s guests', () => {
  it('keep their companions’ places, with no reply, name or need given yet', () => {
    const draft = asDraft([guest('Jamal Idris'), guest('Dr Emeka Nwosu')]);

    expect(draft.map((one) => one.companions.length)).toEqual([2, 1]);
    expect(draft.flatMap((one) => one.companions.map((with_) => with_.name))).toEqual([
      null,
      null,
      null,
    ]);
    expect(draft.every((one) => one.allergies.length === 0 && one.needs.length === 0)).toBe(true);
  });
});

describe('where a state opens', () => {
  it('is the board’s moment on each device', () => {
    expect(startOf('scrolled', 'phone').opened).toEqual(['Inês Duarte', 'Jamal Idris']);
    expect(startOf('scrolled', 'landscape').opened).toEqual(['Inês Duarte']);
    expect(startOf('scrolledClosed', 'phone')).toMatchObject({
      at: 'Adebayo Ogunlesi',
      opened: [],
    });
    expect(startOf('scrolledClosed', 'portrait')).toMatchObject({
      at: 'Adaora Nnamdi',
      opened: ['Adebayo Ogunlesi'],
    });
    expect(startOf('fromCompanion', 'phone').typed).toBe('adanna');
    expect(startOf('fromCompanion', 'portrait').typed).toBe('adanna');
    expect(startOf('fromCompanion', 'landscape')).toMatchObject({
      typed: '',
      at: 'Bisi Adewale',
      guest: 'Dr Emeka Nwosu',
      companion: 'Adanna Nwosu',
    });
    expect(startOf('top', 'phone')).toBe(STARTS.top);
    expect(startOf('top', 'landscape').opened).toEqual(['Adebayo Ogunlesi']);
    expect(startOf('view', 'portrait').opened).toEqual(['Adebayo Ogunlesi']);
    expect(startOf('draft', 'portrait').opened).toEqual([]);
  });

  it('finds the row a list opens at among the rows shown', () => {
    const all = viewOf(SORTED, 'all', '');

    expect(all.rows[rowAt(all, 'Ifeanyi Obi') ?? -1]?.guest.name).toBe('Ifeanyi Obi');
    expect(rowAt(all, null)).toBeNull();
    expect(rowAt(viewOf(SORTED, 'held', ''), 'Ifeanyi Obi')).toBeNull();
  });

  it('opens the fold of the guest in hand beside their page, unless it was shut', () => {
    const row = viewOf(SORTED, 'all', '').rows.find((one) => one.guest.name === 'Inês Duarte');
    if (row == null) throw new Error('Inês Duarte is not shown');

    expect(foldOpen(row, 'all', new Map())).toBe(false);
    expect(foldOpen(row, 'all', new Map(), true)).toBe(true);
    expect(foldOpen(row, 'all', new Map([[row.guest.id, false]]), true)).toBe(false);
  });
});

it.each([
  ['en', 'Adebayo Ogunlesi: 1 companion', 'Jamal Idris: 2 companions', ', 1 with an allergy'],
  ['es', 'Adebayo Ogunlesi: 1 acompañante', 'Jamal Idris: 2 acompañantes', ', 1 con alergia'],
  [
    'fr',
    'Adebayo Ogunlesi\u00a0: 1 accompagnant',
    'Jamal Idris\u00a0: 2 accompagnants',
    ', dont 1 avec une allergie',
  ],
  ['pt', 'Adebayo Ogunlesi: 1 acompanhante', 'Jamal Idris: 2 acompanhantes', ', 1 com alergia'],
] as const)(
  'says whose companions a fold holds before how many, and their allergies only to who reads them (%s)',
  (language, one, two, allergic) => {
    const words = listWords(language);
    const folds = [guest('Adebayo Ogunlesi'), guest('Jamal Idris')];

    expect(folds.map((of) => words.foldSaid(of, true))).toEqual([one, `${two}${allergic}`]);
    expect(folds.map((of) => words.foldSaid(of, false))).toEqual([one, two]);
  },
);

describe('the list in the other languages (sc-202234)', () => {
  const jamal = guest('Jamal Idris');
  const [first] = jamal.companions;
  if (first == null) throw new Error('Jamal Idris comes with nobody');
  const milk = { ...first, allergies: ['Milk'] };
  const two = { ...jamal, companions: [milk, { ...milk, id: 'another' }] };

  it.each([
    [
      'es',
      '1000 invitados, 1186 personas',
      '60 sin invitar',
      '+2 · 1 con alergia',
      '+2 · 2 con alergia',
    ],
    [
      'fr',
      '1\u202f000 invités, 1\u202f186 personnes',
      '60 sans invitation',
      '+2 · dont 1 avec une allergie',
      '+2 · dont 2 avec des allergies',
    ],
    [
      'pt',
      '1000 convidados, 1186 pessoas',
      '60 sem convite',
      '+2 · 1 com alergia',
      '+2 · 2 com alergia',
    ],
  ] as const)('counts in %s as the linguist settled it', (language, all, notYet, one, both) => {
    const words = listWords(language);

    expect(words.totalsWords(totals)).toBe(all);
    expect(words.notYetWords(totals)).toBe(notYet);
    expect(words.foldWords(jamal, true)).toBe(one);
    expect(words.foldWords(two, true)).toBe(both);
    expect(words.foldWords(jamal, false)).toBe('+2');
  });

  it.each([
    ['es', 1, 'Preparar recordatorio para 1 invitado'],
    ['es', 1_000_000, 'Preparar recordatorio para 1.000.000 de invitados'],
    ['fr', 0, 'Préparer un rappel pour 0 invité'],
    ['fr', 2, 'Préparer un rappel pour 2 invités'],
    ['pt', 1_000_000, 'Preparar lembrete para 1\u00a0000\u00a0000 de convidados'],
  ] as const)('says the reminder in %s for %d', (language, count, said) => {
    expect(listWords(language).reminderSaid(count)).toBe(said);
  });

  it.each([
    [
      'es',
      'Estado',
      ' Abre la ficha de Dr Emeka Nwosu.',
      'Respuestas de los invitados. Viene: 2. Por confirmar: 1. Sin respuesta: 0. No viene: 1.000.000. Total con invitación: 1.000.003. Abre el filtro.',
    ],
    [
      'fr',
      'Statut',
      ' Ouvre la fiche de Dr Emeka Nwosu.',
      'Réponses des invités. Vient\u00a0: 2. À confirmer\u00a0: 1. Sans réponse\u00a0: 0. Ne vient pas\u00a0: 1\u202f000\u202f000. Total avec invitation\u00a0: 1\u202f000\u202f003. Ouvre le filtre.',
    ],
    [
      'pt',
      'Estado',
      ' Abre a ficha de Dr Emeka Nwosu.',
      'Respostas dos convidados. Vem: 2. Por confirmar: 1. Sem resposta: 0. Não vem: 1\u00a0000\u00a0000. Total com convite: 1\u00a0000\u00a0003. Abre o filtro.',
    ],
  ] as const)(
    'says the bar, the status and what a row opens in %s',
    (language, status, opens, bar) => {
      const words = listWords(language);
      const some = { coming: 2, maybe: 1, noReply: 0, notComing: 1_000_000, invited: 1_000_003 };

      expect(words.COLUMNS.status).toBe(status);
      expect(words.opensGuest(guest('Dr Emeka Nwosu'))).toBe(opens);
      expect(words.barSaid({ ...counts, ...some })).toBe(bar);
    },
  );

  it('names what a guest needs in the reader’s language', () => {
    const { allergyWords, needWords } = listWords('pt');

    expect(allergyWords(['Tree nuts', 'Sesame'])).toHaveLength(2);
    expect(allergyWords(['Tree nuts'])).not.toEqual(['Tree nuts']);
    expect(needWords(['Step-free access'])).not.toEqual(['Step-free access']);
    expect(listWords('en').allergyWords(['Tree nuts', 'Sesame'])).toEqual(['Tree nuts', 'Sesame']);
    expect(listWords('en').needWords(['A seat near an exit', 'Halal'])).toEqual([
      'A seat near an exit',
      'Halal',
    ]);
  });

  it('leaves no key and no gap in any language', () => {
    for (const language of ['en', 'es', 'fr', 'pt'] as const) {
      const words = listWords(language);
      const all = [words.WORDS, words.COLUMNS, words.STANDING, words.CHOICE].flatMap((one) =>
        Object.values(one),
      );

      expect(all.filter((one) => one === '' || /^[a-zA-Z]+\.[a-zA-Z.]+$/u.test(one))).toEqual([]);
      expect(Object.keys(STORY_WORDS[language]).filter((key) => !key.endsWith('_many'))).toEqual(
        Object.keys(STORY_WORDS.en),
      );
    }
  });
});
