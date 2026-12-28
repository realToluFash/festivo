import {
  type ContactNumber,
  GUEST_NAME_MAXIMUM,
  followNumberLocales,
  followPluralLocales,
  followValueStops,
} from '@soirely/domain';
import { type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { contactNumberLabel } from '../../contactNumberLabel.ts';
import type { ListEntry, Match, Problems, RemoveSaid, Row, Summary } from './addingGuestsRules.ts';
import { ORG_COUNTRY } from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';

export const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

export function languageOf(value: string | undefined): Language {
  return LANGUAGES.find((language) => language === value) ?? 'en';
}

/** The story's words. Everything else on these screens is the app's own and is read from its catalogue. */
const STORY = {
  en: {
    include: 'Include anyway',
    includeSaid: 'Include {{name}} anyway',
    listedOut:
      'This name appears on the guest list. This contact is left out unless you tick ‘Include anyway’.',
    listedIn:
      'This name appears on the guest list. This contact will be added as a separate guest.',
    fromContacts_one: '{{count, number}} person from your contacts.',
    fromContacts_other: '{{count, number}} people from your contacts.',
    fromPaste_one: '{{count, number}} guest from your pasted list.',
    fromPaste_other: '{{count, number}} guests from your pasted list.',
    nothingUntil: 'Nothing is added until you tap ‘{{addLabel}}’.',
    showing:
      'Showing the first {{shown, number}} of {{picked, number}}. Still to pick: {{left, number}}.',
    onTheList: 'On the list: {{details}}',
    same: 'Same name',
    sameCount: 'Same name in this pick: {{count, number}}',
    sameOut: 'Row {{row, number}} has the same name. Tick ‘Include anyway’ to add this contact.',
    sameIn:
      'Row {{row, number}} has the same name. This contact will be added as a separate guest.',
    people: '{{people}}: {{guests}} and {{places}}.',
    peopleCount_one: '{{count, number}} person',
    peopleCount_other: '{{count, number}} people',
    guestCount_one: '{{count, number}} guest',
    guestCount_other: '{{count, number}} guests',
    placeCount_one: '{{count, number}} place for a companion',
    placeCount_other: '{{count, number}} places for companions',
    next: 'Next',
    nextSaid: 'Next row to fix',
    skip: 'Skip to end of list',
    unconfirmed: 'Soirely could not confirm the save.',
    retry: 'Tap ‘{{addLabel}}’ again to retry the same save. Nobody will be added twice.',
    noRetry: 'You can return to Guests without sending another save request.',
    returnToGuests: 'Return to Guests',
    leaveTitle: 'Leave this review?',
    leaveLine:
      'Soirely still cannot confirm the save. Leaving this review sends no further save request.',
    onList: 'Name on guest list',
    listedCount: 'Guest list matches: {{count, number}}',
    removeNameAndRow: 'Remove {{name}}, row {{row, number}}',
    removeRow: 'Remove row {{row, number}}',
  },
  es: {
    include: 'Incluir de todos modos',
    includeSaid: 'Incluir a {{name}} de todos modos',
    listedOut:
      'Este nombre figura en la lista de invitados. Si no marca «Incluir de todos modos», se omitirá este contacto.',
    listedIn:
      'Este nombre figura en la lista de invitados. Este contacto se añadirá como un invitado más.',
    fromContacts_one: '{{count, number}} persona de sus contactos.',
    fromContacts_other: '{{count, number}} personas de sus contactos.',
    fromPaste_one: '{{count, number}} invitado en la lista pegada.',
    fromPaste_other: '{{count, number}} invitados en la lista pegada.',
    nothingUntil: 'No se añadirá a nadie hasta que pulse «{{addLabel}}».',
    showing:
      'Se muestran las primeras {{shown, number}} de {{picked, number}}. Por elegir: {{left, number}}.',
    onTheList: 'En la lista: {{details}}',
    same: 'Mismo nombre',
    sameCount: 'Mismo nombre en la selección: {{count, number}}',
    sameOut:
      'La fila {{row, number}} tiene el mismo nombre. Marque «Incluir de todos modos» para añadir este contacto.',
    sameIn:
      'La fila {{row, number}} tiene el mismo nombre. Este contacto se añadirá como un invitado más.',
    people: '{{people}}: {{guests}} y {{places}}.',
    peopleCount_one: '{{count, number}} persona',
    peopleCount_other: '{{count, number}} personas',
    guestCount_one: '{{count, number}} invitado',
    guestCount_other: '{{count, number}} invitados',
    placeCount_one: '{{count, number}} plaza para un acompañante',
    placeCount_other: '{{count, number}} plazas para acompañantes',
    next: 'Siguiente',
    nextSaid: 'Siguiente fila por corregir',
    skip: 'Ir al final de la lista',
    unconfirmed: 'Soirely no ha podido confirmar si se ha guardado la lista.',
    retry:
      'Vuelva a pulsar «{{addLabel}}» para repetir el mismo envío. No se añadirá a nadie dos veces.',
    noRetry: 'Puede volver a Invitados sin volver a enviar la solicitud.',
    returnToGuests: 'Volver a Invitados',
    leaveTitle: '¿Salir de la revisión?',
    leaveLine:
      'Soirely sigue sin poder confirmar si se ha guardado la lista. Salir de la revisión no enviará otra solicitud.',
    onList: 'Nombre en la lista',
    listedCount: 'Coincidencias con la lista: {{count, number}}',
    removeNameAndRow: 'Quitar a {{name}}, fila {{row, number}}',
    removeRow: 'Quitar la fila {{row, number}}',
  },
  fr: {
    include: 'Inclure quand même',
    includeSaid: 'Inclure {{name}} quand même',
    listedOut:
      'Ce nom figure sur la liste des invités. Ce contact sera ignoré sauf si vous cochez «\u00a0Inclure quand même\u00a0».',
    listedIn:
      'Ce nom figure sur la liste des invités. Ce contact sera ajouté comme un nouvel invité.',
    fromContacts_one: '{{count, number}} personne de vos contacts.',
    fromContacts_other: '{{count, number}} personnes de vos contacts.',
    fromPaste_one: '{{count, number}} invité dans la liste collée.',
    fromPaste_other: '{{count, number}} invités dans la liste collée.',
    nothingUntil: 'L’ajout se fait uniquement lorsque vous appuyez sur «\u00a0{{addLabel}}\u00a0».',
    showing:
      'Les {{shown, number}} premières sur {{picked, number}} sont affichées. Reste à choisir\u00a0: {{left, number}}.',
    onTheList: 'Sur la liste\u00a0: {{details}}',
    same: 'Même nom',
    sameCount: 'Même nom dans la sélection\u00a0: {{count, number}}',
    sameOut:
      'La ligne {{row, number}} porte le même nom. Cochez «\u00a0Inclure quand même\u00a0» pour ajouter ce contact.',
    sameIn:
      'La ligne {{row, number}} porte le même nom. Ce contact sera ajouté comme un nouvel invité.',
    people: '{{people}}\u00a0: {{guests}} et {{places}}.',
    peopleCount_one: '{{count, number}} personne',
    peopleCount_other: '{{count, number}} personnes',
    guestCount_one: '{{count, number}} invité',
    guestCount_other: '{{count, number}} invités',
    placeCount_one: '{{count, number}} place pour un accompagnant',
    placeCount_other: '{{count, number}} places pour les accompagnants',
    next: 'Suivante',
    nextSaid: 'Ligne suivante à corriger',
    skip: 'Aller en fin de liste',
    unconfirmed: 'Soirely n’a pas pu confirmer l’ajout.',
    retry:
      'Appuyez à nouveau sur «\u00a0{{addLabel}}\u00a0» pour relancer le même ajout. Personne ne sera ajouté deux fois.',
    noRetry: 'Vous pouvez revenir à la liste des invités sans relancer l’ajout.',
    returnToGuests: 'Revenir aux invités',
    leaveTitle: 'Quitter la vérification\u00a0?',
    leaveLine:
      'Soirely ne peut toujours pas confirmer l’ajout. Quitter la vérification ne relancera pas l’ajout.',
    onList: 'Nom sur la liste',
    listedCount: 'Noms trouvés sur la liste\u00a0: {{count, number}}',
    removeNameAndRow: 'Retirer {{name}}, ligne {{row, number}}',
    removeRow: 'Retirer la ligne {{row, number}}',
  },
  pt: {
    include: 'Incluir na mesma',
    includeSaid: 'Incluir {{name}} na mesma',
    listedOut:
      'Este nome consta da lista de convidados. Este contacto fica de fora se não marcar «Incluir na mesma».',
    listedIn:
      'Este nome consta da lista de convidados. Este contacto será adicionado como um novo convidado.',
    fromContacts_one: '{{count, number}} pessoa dos seus contactos.',
    fromContacts_other: '{{count, number}} pessoas dos seus contactos.',
    fromPaste_one: '{{count, number}} convidado na lista colada.',
    fromPaste_other: '{{count, number}} convidados na lista colada.',
    nothingUntil: 'Nada é adicionado até tocar em «{{addLabel}}».',
    showing:
      'São apresentadas as primeiras {{shown, number}} de {{picked, number}}. Por escolher: {{left, number}}.',
    onTheList: 'Na lista: {{details}}',
    same: 'Mesmo nome',
    sameCount: 'Mesmo nome na seleção: {{count, number}}',
    sameOut:
      'A linha {{row, number}} tem o mesmo nome. Marque «Incluir na mesma» para adicionar este contacto.',
    sameIn:
      'A linha {{row, number}} tem o mesmo nome. Este contacto será adicionado como um novo convidado.',
    people: '{{people}}: {{guests}} e {{places}}.',
    peopleCount_one: '{{count, number}} pessoa',
    peopleCount_other: '{{count, number}} pessoas',
    guestCount_one: '{{count, number}} convidado',
    guestCount_other: '{{count, number}} convidados',
    placeCount_one: '{{count, number}} lugar para um acompanhante',
    placeCount_other: '{{count, number}} lugares para acompanhantes',
    next: 'Seguinte',
    nextSaid: 'Próxima linha a corrigir',
    skip: 'Ir para o fim da lista',
    unconfirmed: 'A Soirely não conseguiu confirmar se a lista foi guardada.',
    retry:
      'Volte a tocar em «{{addLabel}}» para repetir o mesmo envio. Ninguém será adicionado duas vezes.',
    noRetry: 'Pode voltar a Convidados sem voltar a enviar o pedido.',
    returnToGuests: 'Voltar a Convidados',
    leaveTitle: 'Sair da revisão?',
    leaveLine:
      'A Soirely continua sem poder confirmar se a lista foi guardada. Sair da revisão não volta a enviar o pedido.',
    onList: 'Nome na lista',
    listedCount: 'Nomes encontrados na lista: {{count, number}}',
    removeNameAndRow: 'Remover {{name}}, linha {{row, number}}',
    removeRow: 'Remover a linha {{row, number}}',
  },
} as const;

export const STORY_WORDS = STORY;

/** The single form's own words, which are sc-190516's: neither the story nor the catalogue has them in another language. */
export const FORM_WORDS = {
  who: 'Who',
  contact: 'Contact',
  add: 'Add',
  paste: 'Paste',
  nameHelp: 'A full name is enough. Adding a guest sends them nothing.',
  allergiesFirst: 'Allergies show first on every list.',
  showAll: (count: number) => `Show all ${count}`,
} as const;

const APP = { en, es, fr, pt } as const;

export type Say = (key: string, values?: Record<string, unknown>) => string;

type Base<Key> = Key extends `${infer Name}_${'one' | 'many' | 'other'}` ? Name : Key;

/** The words this demo brings. `t` is left for the app's own, so that a key asked of it is one the app has. */
export function story(
  t: Say,
  key: Base<keyof (typeof STORY)['en']>,
  values?: Record<string, unknown>,
): string {
  return t(`adding.${key}`, values);
}

export interface Speech {
  language: Language;
  i18n: i18n;
  t: Say;
}

const made = new Map<Language, Speech>();

/** An instance of its own, so that the demo can be read in a language the device is not in. It holds English too: the sidebar beside the page asks it for its words in English. */
export function speechIn(language: Language): Speech {
  const known = made.get(language);
  if (known != null) return known;
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: {
      en: { translation: { ...en, adding: STORY.en } },
      [language]: { translation: { ...APP[language], adding: STORY[language] } },
    },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(i18n.services.pluralResolver);
  if (i18n.services.formatter != null) followNumberLocales(i18n.services.formatter);
  followValueStops(i18n.services.interpolator);
  const speech: Speech = {
    language,
    i18n,
    t: (key, values) => String(i18n.t(key, values ?? {})),
  };
  made.set(language, speech);

  return speech;
}

export function titleOf(t: Say, source: Source): string {
  return t(source === 'pasted' ? 'pastedGuests.title' : 'fromContacts.title');
}

/** At nobody to add the button still says Add guest, as the boards draw it. */
export function addLabel(t: Say, guests: number): string {
  return t('fromContacts.add', { count: Math.max(1, guests) });
}

export function introOf(t: Say, source: Source, rows: number, guests: number): string {
  const first = story(t, source === 'pasted' ? 'fromPaste' : 'fromContacts', {
    count: rows,
  });

  return guests === 0
    ? first
    : `${first} ${story(t, 'nothingUntil', { addLabel: addLabel(t, guests) })}`;
}

export function peopleLine(t: Say, summary: Summary): string | null {
  return summary.places === 0
    ? null
    : story(t, 'people', {
        people: story(t, 'peopleCount', { count: summary.people }),
        guests: story(t, 'guestCount', { count: summary.guests }),
        places: story(t, 'placeCount', { count: summary.places }),
      });
}

export function summaryLine(t: Say, summary: Summary): string | null {
  const parts = [
    summary.fix > 0 ? t('fromContacts.toFixCount', { count: summary.fix }) : null,
    summary.listed > 0 ? story(t, 'listedCount', { count: summary.listed }) : null,
    summary.same > 0 ? story(t, 'sameCount', { count: summary.same }) : null,
  ].filter((part) => part != null);

  return parts.length === 0 ? null : parts.join(' · ');
}

export function noticeOf(t: Say, match: Match, included: boolean): string {
  if (match.kind === 'list') return story(t, included ? 'listedIn' : 'listedOut');

  return story(t, included ? 'sameIn' : 'sameOut', { row: match.firstRow });
}

/** A guest's entry is one line; a companion's is their name over whose companion they are. */
export function entryOf(t: Say, entry: ListEntry): { name: string | null; line: string } {
  if (entry.kind === 'companion')
    return { name: entry.name, line: t('guestList.guestOf', { host: entry.host }) };
  const details = [entry.name, t(`guestList.reply.${entry.state}`), entry.group]
    .filter((part) => part != null)
    .join(' · ');

  return { name: null, line: story(t, 'onTheList', { details }) };
}

export function removeWords(t: Say, said: RemoveSaid): string {
  if (said.kind === 'name') return t('fromContacts.removeRow', { name: said.name });
  if (said.kind === 'row') return story(t, 'removeRow', { row: said.row });

  return story(t, 'removeNameAndRow', { name: said.name, row: said.row });
}

export function numberLabel(t: Say, source: Source, one: ContactNumber, at: number): string {
  return source === 'pasted'
    ? t('pastedGuests.numberInLine', { index: at + 1 })
    : contactNumberLabel(one, t);
}

export function numberLine(t: Say, source: Source, row: Row, at: number): string | null {
  const one = row.numbers[at];
  if (one == null || row.numbers.length < 2) return null;

  return t(source === 'pasted' ? 'pastedGuests.numberOf' : 'fromContacts.numberOf', {
    label: numberLabel(t, source, one, at),
    index: at + 1,
    count: row.numbers.length,
  });
}

export interface ProblemLines {
  name: string | null;
  number: string | null;
  email: string | null;
}

export function problemLines(
  t: Say,
  problems: Problems,
  countryName: (code: string) => string,
  country: string,
): ProblemLines {
  return {
    name:
      problems.name === 'blank'
        ? t('fromContacts.nameBlank')
        : problems.name === 'tooLong'
          ? t('guestList.nameTooLong', { most: GUEST_NAME_MAXIMUM })
          : null,
    number: problems.number
      ? t('fromContacts.unreadable', { country: countryName(country || ORG_COUNTRY) })
      : null,
    email: problems.email ? t('forms.emailShape') : null,
  };
}

export interface RowPlace {
  /** What follows a field's own label, kept on one line. */
  shown: string;
  /** The field's name for a screen reader, which starts with the words shown. */
  said: (label: string) => string;
}

/** In one column a row's name can be out of view when one of its fields takes focus, so each field says whose it is. */
export function placeOf(t: Say, name: string, index: number, count: number): RowPlace {
  const place = t('fromContacts.ofPicked', { index, count });

  return {
    shown: `\u00a0· ${place.replaceAll(' ', '\u00a0')}`,
    said: (label) => [label, place, name.trim()].filter((part) => part !== '').join(', '),
  };
}
