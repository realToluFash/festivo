import type { Answer, Lang, Visit } from './guest.ts';
import { demoWords } from './demoWords.ts';
import { type GuestKitchen, type Person, partyPeople } from './guestKitchen.ts';
import { guestKitchenWordsFor } from './guestKitchenWords.ts';
import type { DemoLink } from './settings.ts';

export interface Companion {
  key: string;
  /** Null for a place the hosts saved and nobody has named (sc-48740). */
  name: string | null;
  by: 'invitation' | 'you' | null;
  coming: boolean;
}

/** sc-3779: the host decides how many places, the guest decides who fills them. Every place is a row (sc-48740). */
export interface Party {
  places: number;
  people: readonly Companion[];
  tried: boolean;
  renaming: string | null;
  draft: string;
  /** sc-5223: the host invited this guest as a household, so the named guest has a toggle of their own. */
  household: boolean;
  /** The named guest's own toggle, read only for a household. */
  own: boolean;
}

export const NO_PLACES: Party = {
  places: 0,
  people: [],
  tried: false,
  renaming: null,
  draft: '',
  household: false,
  own: true,
};

const CHIDI: Companion = {
  key: 'chidi',
  name: 'Chidi Okonkwo-Williams',
  by: 'invitation',
  coming: true,
};
const NNEKA: Companion = { key: 'you-1', name: 'Nneka Okonkwo-Williams', by: 'you', coming: true };
const OBI: Companion = { key: 'obi', name: 'Obi Okonkwo', by: 'invitation', coming: true };

/** The places the hosts saved, named ones first, then one unnamed row for each place left. */
export function partyOf(places: number, named: readonly Companion[] = []): Party {
  const unnamed = Array.from(
    { length: Math.max(0, places - named.length) },
    (_, at): Companion => ({
      key: `place-${String(named.length + at + 1)}`,
      name: null,
      by: null,
      coming: true,
    }),
  );

  return { ...NO_PLACES, places, people: [...named, ...unnamed] };
}

export const SAMPLE_PARTY: Party = partyOf(2, [CHIDI]);
const ONE_PLACE = partyOf(1);
const OBI_AND_TWO = partyOf(3, [OBI]);

export function hasStep(party: Party): boolean {
  return party.places > 0;
}

/** 0 for "Your guest" (one place in all), else the place's position, named first; fixed for the visit, so naming or declining one renumbers none of the others. A household counts the named guest as its first (sc-5223). */
export function placeOf(party: Party, one: Companion): number {
  if (party.household) return party.people.indexOf(one) + 2;

  return party.places === 1 ? 0 : party.people.indexOf(one) + 1;
}

export function labelOf(party: Party, one: Companion, lang: Lang): string {
  if (one.name != null) return one.name;
  const place = placeOf(party, one);
  const words = guestKitchenWordsFor(lang);

  return place === 0 ? words.say('yourGuest') : words.nth(place);
}

export function toggled(party: Party, key: string): Party {
  return {
    ...party,
    people: party.people.map((one) => (one.key === key ? { ...one, coming: !one.coming } : one)),
  };
}

export function renaming(party: Party, key: string): Party {
  const one = party.people.find((each) => each.key === key);

  return one == null ? party : { ...party, renaming: key, draft: one.name ?? '', tried: false };
}

/** A blank name is refused for a named companion; for an unnamed place it leaves the place unnamed (sc-48740). */
export function renamed(party: Party): Party {
  const name = party.draft.trim();
  const one = party.people.find((each) => each.key === party.renaming);

  if (one == null) return party;
  if (name === '' && one.name != null) return { ...party, tried: true };

  return {
    ...party,
    people:
      name === ''
        ? party.people
        : party.people.map((each) => (each === one ? { ...each, name, by: 'you' } : each)),
    renaming: null,
    draft: '',
    tried: false,
  };
}

export function comingWith(party: Party): readonly Companion[] {
  return party.people.filter((one) => one.coming);
}

/** Derived, never stored: Held while the guest is not Coming, then what the guest last chose (sc-3779, 19 Oct). */
export function companionIs(
  guest: Answer | null,
  chosen: boolean,
): 'coming' | 'notComing' | 'held' {
  if (guest !== 'coming') return 'held';

  return chosen ? 'coming' : 'notComing';
}

const ENGLISH = {
  title: 'Who’s coming with you?',
  places_one: '{{hosts}} have saved places for you and up to {{count}} other.',
  places_other: '{{hosts}} have saved places for you and up to {{count}} others.',
  you: 'That’s you',
  coming: 'Coming',
  notComing: 'Not coming',
  invitation: 'Named on your invitation',
  byYou: 'Named by you',
  unnamed: 'No name yet',
  name: 'Add a name for {{label}}',
  theirName: 'Their name',
  typeTheirName: 'Type their name',
  rename: 'Change {{name}}’s name',
  isComing: '{{name}} is coming',
  done: 'Done',
  next: 'Next',
  row: 'Coming',
  youWord: 'You',
  people_one: '{{names}} · {{count}} person',
  people_other: '{{names}} · {{count}} people',
  change: 'Change who is coming',
};

type Key = keyof typeof ENGLISH;

/** The board's English, and bracketed samples for l10n to settle: a fit test, not the translation. */
const SAMPLES: Record<Exclude<Lang, 'en'>, Record<Key, string>> = {
  fr: {
    title: '[Qui vient avec vous ?]',
    places_one:
      '[{{hosts}} vous ont réservé des places, pour vous et jusqu’à {{count}} autre personne.]',
    places_other:
      '[{{hosts}} vous ont réservé des places, pour vous et jusqu’à {{count}} autres personnes.]',
    you: '[C’est vous]',
    coming: '[Présent]',
    notComing: '[Absent]',
    invitation: '[Nommé sur votre invitation]',
    byYou: '[Nommé par vous]',
    unnamed: '[Pas encore de nom]',
    name: '[Ajouter un nom pour {{label}}]',
    theirName: '[Son nom]',
    typeTheirName: '[Saisissez son nom]',
    rename: '[Modifier le nom de {{name}}]',
    isComing: '[{{name}} vient]',
    done: '[OK]',
    next: '[Suivant]',
    row: '[Présents]',
    youWord: '[Vous]',
    people_one: '[{{names}} · {{count}} personne]',
    people_other: '[{{names}} · {{count}} personnes]',
    change: '[Modifier qui vient]',
  },
  es: {
    title: '[¿Quién viene con usted?]',
    places_one: '[{{hosts}} le han reservado plazas, para usted y hasta {{count}} persona más.]',
    places_other: '[{{hosts}} le han reservado plazas, para usted y hasta {{count}} personas más.]',
    you: '[Es usted]',
    coming: '[Asistirá]',
    notComing: '[No asistirá]',
    invitation: '[Nombrado en su invitación]',
    byYou: '[Nombrado por usted]',
    unnamed: '[Aún sin nombre]',
    name: '[Añadir un nombre para {{label}}]',
    theirName: '[Su nombre]',
    typeTheirName: '[Escriba su nombre]',
    rename: '[Cambiar el nombre de {{name}}]',
    isComing: '[{{name}} asistirá]',
    done: '[Listo]',
    next: '[Siguiente]',
    row: '[Asistirán]',
    youWord: '[Usted]',
    people_one: '[{{names}} · {{count}} persona]',
    people_other: '[{{names}} · {{count}} personas]',
    change: '[Cambiar quién asiste]',
  },
  pt: {
    title: '[Quem vem consigo?]',
    places_one: '[{{hosts}} reservaram lugares para si e até mais {{count}} pessoa.]',
    places_other: '[{{hosts}} reservaram lugares para si e até mais {{count}} pessoas.]',
    you: '[É você]',
    coming: '[Vou]',
    notComing: '[Não vou]',
    invitation: '[Indicado no seu convite]',
    byYou: '[Indicado por si]',
    unnamed: '[Ainda sem nome]',
    name: '[Adicionar um nome para {{label}}]',
    theirName: '[O nome]',
    typeTheirName: '[Escreva o nome]',
    rename: '[Alterar o nome de {{name}}]',
    isComing: '[{{name}} vem]',
    done: '[Concluído]',
    next: '[Seguinte]',
    row: '[Vêm]',
    youWord: '[Você]',
    people_one: '[{{names}} · {{count}} pessoa]',
    people_other: '[{{names}} · {{count}} pessoas]',
    change: '[Alterar quem vem]',
  },
};

const LOCALES: Record<Lang, string> = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', pt: 'pt-PT' };

export function partyWords(lang: Lang) {
  const table = lang === 'en' ? ENGLISH : SAMPLES[lang];
  const { filled, many, listed } = demoWords(table, { locale: LOCALES[lang] });

  return {
    title: table.title,
    places: (hosts: string, count: number) => many('places', count, { hosts }),
    you: table.you,
    coming: table.coming,
    notComing: table.notComing,
    invitation: table.invitation,
    byYou: table.byYou,
    unnamed: table.unnamed,
    name: (label: string) => filled(table.name, { label }),
    theirName: table.theirName,
    typeTheirName: table.typeTheirName,
    rename: (name: string) => filled(table.rename, { name }),
    isComing: (name: string) => filled(table.isComing, { name }),
    done: table.done,
    next: table.next,
    row: table.row,
    people: (names: readonly string[]) =>
      many('people', names.length + 1, { names: listed([table.youWord, ...names]) }),
    change: table.change,
  };
}

export type PartyWords = ReturnType<typeof partyWords>;

const ALONE = toggled(toggled(toggled(OBI_AND_TWO, 'obi'), 'place-2'), 'place-3');
const UNNAMED_OFF = toggled(OBI_AND_TWO, 'place-3');

/** With Coming the product always goes through the kitchen step, so Check and send carries For the kitchen, a first reply (sc-3778). */
export function firstKitchen(
  party: Party,
  picks: Record<string, Partial<Person>> = {},
  own = true,
): GuestKitchen {
  const coming = comingWith(party).map((one) => ({
    key: one.key,
    name: one.name,
    place: one.name == null ? placeOf(party, one) : null,
  }));

  return {
    people: partyPeople([], coming, null, own).map((one) => ({ ...one, ...picks[one.key] })),
    record: null,
    tried: false,
    alert: null,
    meals: false,
    refuses: false,
    from: 'answer',
    saved: false,
  };
}

const ANSWERED = { recorded: { answer: 'coming', on: '2026-10-27' } } as const;
const STEP = { view: { kind: 'withYou', from: 'answer' } } as const;
const CHECK = {
  kind: 'check',
  busy: false,
  failed: false,
  refused: false,
  from: 'answer',
} as const;

export const GUEST_PARTY_STATES = {
  withYou: {
    name: 'Coming, then Who’s coming with you?: one named, one place unnamed',
    starts: { ...STEP, party: SAMPLE_PARTY, want: 'withYouHead' },
  },
  withYouToggle: {
    name: 'A companion marked Not coming',
    starts: { ...STEP, party: toggled(SAMPLE_PARTY, 'chidi') },
  },
  withYouRename: {
    name: 'Renaming a companion the host named',
    starts: {
      ...STEP,
      party: { ...SAMPLE_PARTY, renaming: 'chidi', draft: 'Chidi Okonkwo' },
      want: 'renameField',
    },
  },
  withYouRenameBlank: {
    name: 'Renaming a named companion to nothing: Type their name',
    starts: {
      ...STEP,
      party: { ...SAMPLE_PARTY, renaming: 'chidi', draft: '', tried: true },
      want: 'renameField',
    },
  },
  withYouFull: {
    name: 'Every place named',
    starts: { ...STEP, party: { ...SAMPLE_PARTY, people: [CHIDI, NNEKA] } },
  },
  withYouOnePlace: {
    name: 'One place in all, unnamed: Your guest (sc-48740)',
    starts: { ...STEP, party: ONE_PLACE, want: 'withYouHead' },
  },
  withYouUnnamed: {
    name: 'Obi named, two places unnamed: Your guest 2 and 3 (sc-48740)',
    starts: { ...STEP, party: OBI_AND_TWO, want: 'withYouHead' },
  },
  withYouUnnamedOff: {
    name: 'An unnamed place marked Not coming (sc-48740)',
    starts: { ...STEP, party: toggled(OBI_AND_TWO, 'place-3') },
  },
  withYouNaming: {
    name: 'Naming an unnamed place, a name typed (sc-48740)',
    starts: {
      ...STEP,
      party: { ...OBI_AND_TWO, renaming: 'place-2', draft: 'Ifeoma Okonkwo' },
      want: 'renameField',
    },
  },
  withYouNamedOne: {
    name: 'Your guest 2 named by the guest, Your guest 3 keeps its number (sc-48740)',
    starts: {
      ...STEP,
      party: {
        ...OBI_AND_TWO,
        people: OBI_AND_TWO.people.map((one) =>
          one.key === 'place-2' ? { ...one, name: 'Ifeoma Okonkwo', by: 'you' as const } : one,
        ),
      },
    },
  },
  withYouAlone: {
    name: 'Coming alone: every place marked Not coming (sc-48740)',
    starts: { ...STEP, party: ALONE },
  },
  withYouNoPlaces: {
    name: 'No places: Coming goes straight on, with no step',
    starts: { party: NO_PLACES, companionsComing: 0 },
  },
  checkWithCompanions: {
    name: 'Check and send, listing who is coming',
    starts: {
      view: CHECK,
      party: { ...SAMPLE_PARTY, people: [CHIDI, NNEKA] },
      companionsComing: 2,
      want: 'checkHead',
    },
  },
  checkUnnamed: {
    name: 'Check and send counting an unnamed place, another declined (sc-48740)',
    starts: {
      view: CHECK,
      party: UNNAMED_OFF,
      kitchen: firstKitchen(UNNAMED_OFF, { 'place-2': { diet: ['vegetarian'] } }),
      companionsComing: 2,
      want: 'checkHead',
    },
  },
  checkAlone: {
    name: 'Check and send, coming alone: You · 1 person (sc-48740)',
    starts: {
      view: CHECK,
      party: ALONE,
      kitchen: firstKitchen(ALONE),
      companionsComing: 0,
      want: 'checkHead',
    },
  },
  heldNotSure: {
    name: 'Not sure yet: every companion held',
    starts: {
      recorded: { answer: 'notSure', on: '2026-10-27' },
      view: { kind: 'recorded', same: false },
      party: { ...SAMPLE_PARTY, people: [CHIDI, { ...NNEKA, coming: false }] },
    },
  },
  heldNotComing: {
    name: 'Not coming: companions not coming either',
    starts: {
      recorded: { answer: 'notComing', on: '2026-10-27' },
      view: { kind: 'recorded', same: false },
      party: { ...SAMPLE_PARTY, people: [CHIDI, NNEKA] },
    },
  },
  heldThenBack: {
    name: 'Back to Coming from Not sure yet: each as last chosen',
    starts: {
      recorded: { answer: 'notSure', on: '2026-10-27' },
      view: { kind: 'withYou', from: 'changing' },
      party: { ...SAMPLE_PARTY, people: [CHIDI, { ...NNEKA, coming: false }] },
      want: 'withYouHead',
    },
  },
  heldUnnamedThenBack: {
    name: 'Back to Coming from Not sure yet: unnamed places as last chosen (sc-48740)',
    starts: {
      recorded: { answer: 'notSure', on: '2026-10-27' },
      view: { kind: 'withYou', from: 'changing' },
      party: toggled(OBI_AND_TWO, 'place-3'),
      want: 'withYouHead',
    },
  },
  comingWithCompanions: {
    name: 'Answered Coming with companions',
    starts: {
      ...ANSWERED,
      view: { kind: 'recorded', same: false },
      party: { ...SAMPLE_PARTY, people: [CHIDI, NNEKA] },
    },
  },
  comingUnnamed: {
    name: 'Answered Coming: the line counts an unnamed place (sc-48740)',
    starts: {
      ...ANSWERED,
      view: { kind: 'recorded', same: false },
      party: toggled(OBI_AND_TWO, 'place-3'),
      companionsComing: 2,
    },
  },
} satisfies Record<string, { name: string; starts: Partial<Visit> }>;

export type GuestPartyState = keyof typeof GUEST_PARTY_STATES;

export function isGuestPartyState(value: string | null): value is GuestPartyState {
  return value != null && Object.hasOwn(GUEST_PARTY_STATES, value);
}

export function guestPartyStarts(state: GuestPartyState): Partial<Visit> {
  return GUEST_PARTY_STATES[state].starts as Partial<Visit>;
}

export const GUEST_PARTY_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Who’s coming with you (sc-3779)',
    states: (Object.keys(GUEST_PARTY_STATES) as GuestPartyState[]).map((state) => ({
      to: `/demo/guest?state=${state}`,
      name: GUEST_PARTY_STATES[state].name,
    })),
  },
];

/** Every place left Coming, named or not; a place marked Not coming is neither listed nor counted (sc-48740). */
export function partyLine(party: Party, lang: Lang): string {
  return partyWords(lang).people(comingWith(party).map((one) => labelOf(party, one, lang)));
}

/** The held line under Not sure yet or Not coming: only when a companion is held by the guest's own answer. */
export function holdsCompanions(visit: Visit): boolean {
  const answer = visit.recorded?.answer ?? null;

  return hasStep(visit.party)
    ? visit.party.people.some((one) => companionIs(answer, one.coming) === 'held')
    : visit.companionsComing > 0;
}
