import { phoneE164 } from '@soirely/domain';

import { NO_NEEDS, type Needs, foldedName, needsOf } from './GuestNeeds.ts';
import type { SampleGuest } from './GuestsSample.ts';

/** sc-202200: Add guest pressed with an email address or a mobile number already on this event's list. */
export const ADD_MATCH_STATES = [
  'addMatchEmail',
  'addMatchMobile',
  'addMatchBoth',
  'addMatchSplit',
  'addMatchShared',
  'addMatchName',
  'addMatchReturned',
  'addMatchEs',
  'addMatchFr',
  'addMatchPt',
] as const;

/** sc-202199: Add guest pressed with nothing but the full name already on the list. */
export const ADD_NAME_STATES = [
  'addNameOne',
  'addNameCompanion',
  'addNameSeveral',
  'addNameRemoved',
  'addNameEs',
  'addNameFr',
  'addNamePt',
] as const;

export type AddMatchState = (typeof ADD_MATCH_STATES)[number];

/** In the form's order, as the warning lists them and as focus looks for the first. */
const FIELDS = ['name', 'email', 'mobile'] as const;

export type MatchField = (typeof FIELDS)[number];

type MatchLocale = 'en' | 'es' | 'fr' | 'pt';

interface NameWords {
  title: (name: string) => string;
  line: string;
  change: string;
  view: string;
  anyway: string;
}

/** The product's name warning in each language, with the linguist's label for the third action (sc-202199, Copy). */
export const NAME_WORDS: Record<MatchLocale, NameWords> = {
  en: {
    title: (name) => `${name} is already on the list`,
    line: 'Two guests can share a name. Save them both, or change this one.',
    change: 'Change the name',
    view: 'View guest details',
    anyway: 'Add anyway',
  },
  es: {
    title: (name) => `${name} ya está en la lista`,
    line: 'Dos invitados pueden tener el mismo nombre. Guarde los dos o cambie este nombre.',
    change: 'Cambiar el nombre',
    view: 'Ver ficha',
    anyway: 'Añadir de todos modos',
  },
  fr: {
    title: (name) => `${name} est déjà sur la liste`,
    line: 'Deux invités peuvent porter le même nom. Enregistrez les deux, ou modifiez ce nom.',
    change: 'Modifier le nom',
    view: 'Voir la fiche',
    anyway: 'Ajouter quand même',
  },
  pt: {
    title: (name) => `${name} já está na lista`,
    line: 'Dois convidados podem ter o mesmo nome. Guarde os dois ou altere este nome.',
    change: 'Alterar o nome',
    view: 'Ver ficha',
    anyway: 'Adicionar mesmo assim',
  },
};

interface MatchWords {
  title: string;
  fields: Record<MatchField, string>;
  back: string;
  anyway: string;
}

/** The linguist's words (sc-202200, Contact warning copy). */
export const MATCH_WORDS: Record<MatchLocale, MatchWords> = {
  en: {
    title: 'These details are already on the guest list',
    fields: { name: 'Full name', email: 'Email address', mobile: 'Mobile number' },
    back: 'Back to editing',
    anyway: 'Add anyway',
  },
  es: {
    title: 'Estos datos ya figuran en la lista de invitados',
    fields: { name: 'Nombre completo', email: 'Correo electrónico', mobile: 'Número de móvil' },
    back: 'Volver a editar',
    anyway: 'Añadir de todos modos',
  },
  fr: {
    title: 'Ces informations figurent déjà sur la liste des invités',
    fields: { name: 'Nom complet', email: 'Adresse e-mail', mobile: 'Numéro de portable' },
    back: 'Revenir au formulaire',
    anyway: 'Ajouter quand même',
  },
  pt: {
    title: 'Estes dados já constam da lista de convidados',
    fields: { name: 'Nome completo', email: 'Endereço de e-mail', mobile: 'Número de telemóvel' },
    back: 'Voltar a editar',
    anyway: 'Adicionar mesmo assim',
  },
};

export interface Typed {
  name: string;
  email: string;
  number: string;
  country: string;
}

/** The contact fields that match anyone on the list: an email address whatever its capitals, as an import matches it, and a number by its E.164 value. */
export function contactMatches(guests: readonly SampleGuest[], typed: Typed): MatchField[] {
  const email = typed.email.trim().toLowerCase();
  const mobile = typed.number.trim() === '' ? null : phoneE164(typed.number, typed.country);
  const same: Partial<Record<MatchField, boolean>> = {
    email: email !== '' && guests.some((g) => g.email?.toLowerCase() === email),
    mobile:
      mobile != null &&
      guests.some((g) => g.phone != null && phoneE164(g.phone, typed.country) === mobile),
  };

  return FIELDS.filter((field) => same[field] === true);
}

/** What Add stops on: nothing, the name alone in its own warning, or the one contact warning, with the name listed when it matches too. */
export function matchedFields(contacts: readonly MatchField[], nameMatches: boolean): MatchField[] {
  return nameMatches ? ['name', ...contacts] : [...contacts];
}

export const nameOnly = (fields: readonly MatchField[]): boolean =>
  fields.length === 1 && fields[0] === 'name';

/** Everyone on the list with this name, guest or companion, each as the guest whose details they open: a companion's are the guest they come with. */
export function peopleNamed(guests: readonly SampleGuest[], name: string): SampleGuest[] {
  const typed = foldedName(name);
  if (typed === '') return [];

  return guests.flatMap((g) =>
    [g.name, ...g.companions.map((c) => c.name)]
      .filter((one) => foldedName(one) === typed)
      .map(() => g),
  );
}

/** What is still matched once the list has changed under the warning: a name nobody has any more is dropped. */
export function stillMatched(
  found: readonly MatchField[],
  named: readonly SampleGuest[],
): readonly MatchField[] {
  return nameOnly(found) && named.length === 0 ? [] : found;
}

/** The guest the warning can open: only when the name is all that matches, and it is one person's. */
export function guestToView(
  fields: readonly MatchField[],
  named: readonly SampleGuest[],
): SampleGuest | null {
  const [one, ...others] = named;

  return nameOnly(fields) && others.length === 0 ? (one ?? null) : null;
}

export interface MatchDraft {
  name: string;
  email: string;
  number: string;
  group: string;
  companions: readonly string[];
  needs: Needs;
  companionNeeds: readonly Needs[];
}

/** Kwame Mensah's household: his own address and number, the number typed the national way. */
const ADJOA: MatchDraft = {
  name: 'Adjoa Mensah',
  email: '',
  number: '',
  group: 'Groom’s side',
  companions: ['Kojo Mensah', 'Esi Mensah'],
  needs: needsOf({ allergies: ['peanuts'], note: 'Arrives after the ceremony.' }),
  companionNeeds: [NO_NEEDS, needsOf({ diet: ['vegetarian'] })],
};
const KWAME_EMAIL = 'kwame.mensah@outlook.com';
const KWAME_NUMBER = '07700 900412';
const MARTA = 'Marta Silva';
const MARTA_EMAIL = 'marta.silva@gmail.com';

export interface MatchStart {
  draft: MatchDraft;
  /** False once Back to editing was pressed: the draft whole, with focus on the first matched field. */
  open: boolean;
  locale: MatchLocale;
}

export function matchStartOf(state: string | null): MatchStart | null {
  const start = (
    draft: Partial<MatchDraft>,
    rest: Partial<Omit<MatchStart, 'draft'>> = {},
  ): MatchStart => ({ draft: { ...ADJOA, ...draft }, open: true, locale: 'en', ...rest });
  const all = { name: 'Marta Silva', email: MARTA_EMAIL, number: KWAME_NUMBER };

  switch (state) {
    case 'addMatchEmail':
      return start({ email: KWAME_EMAIL });
    case 'addMatchMobile':
    case 'addMatchShared':
      return start({ number: KWAME_NUMBER });
    case 'addMatchBoth':
      return start({ email: KWAME_EMAIL, number: KWAME_NUMBER });
    case 'addMatchSplit':
      return start({ email: MARTA_EMAIL, number: KWAME_NUMBER });
    case 'addMatchName':
      return start({ name: 'Marta Silva', email: MARTA_EMAIL });
    case 'addMatchReturned':
      return start({ email: KWAME_EMAIL, number: KWAME_NUMBER }, { open: false });
    case 'addNameOne':
    case 'addNameSeveral':
    case 'addNameRemoved':
      return start({ name: MARTA });
    case 'addNameCompanion':
      return start({ name: 'Rui Duarte' });
    case 'addNameEs':
      return start({ name: MARTA }, { locale: 'es' });
    case 'addNameFr':
      return start({ name: MARTA }, { locale: 'fr' });
    case 'addNamePt':
      return start({ name: MARTA }, { locale: 'pt' });
    case 'addMatchEs':
      return start(all, { locale: 'es' });
    case 'addMatchFr':
      return start(all, { locale: 'fr' });
    case 'addMatchPt':
      return start(all, { locale: 'pt' });
    default:
      return null;
  }
}

/** addMatchShared: Efua Mensah is on the list with Kwame Mensah's number too. addNameSeveral: she brings a second Marta Silva. */
export function matchList(state: string | null, guests: readonly SampleGuest[]): SampleGuest[] {
  const kwame = guests.find((g) => g.key === 'kwame');
  if (kwame == null) return [...guests];
  const efua = { ...kwame, key: 'efua', name: 'Efua Mensah', email: null };
  if (state === 'addNameSeveral')
    return [...guests, { ...efua, phone: null, companions: [{ name: MARTA, kind: 'coming' }] }];
  if (state !== 'addMatchShared') return [...guests];

  return [...guests, efua];
}
