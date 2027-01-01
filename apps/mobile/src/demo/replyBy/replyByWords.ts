import { followNumberLocales, followPluralLocales, followValueStops } from '@soirely/domain';
import { type i18n, type TFunction, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import type { Language } from '../writeToGuests/writeWords.ts';

export type { Language } from '../writeToGuests/writeWords.ts';

/** sc-190515's copy of 23 Dec. Every other word is read from the app's catalogue. */
const STORY = {
  en: {
    onGuestsPage: 'On the guests’ page',
    quote: '“{{sentence}}”',
    soonerTitle: 'Close replies sooner?',
    soonerLine: 'Replies close on {{date}} at {{time}} ({{zone}}).',
    nowTitle: 'Close replies now?',
    nowLine: 'Replies close as soon as you confirm.',
    reopen:
      'If you can manage guests, choose {{action}} in a guest’s details to reopen replies for them, even if they have never replied.',
  },
  es: {
    onGuestsPage: 'En la página de los invitados',
    quote: '«{{sentence}}»',
    soonerTitle: '¿Adelantar el plazo?',
    soonerLine: 'El plazo termina el {{date}} a las {{time}} ({{zone}}).',
    nowTitle: '¿Terminar el plazo ahora?',
    nowLine: 'El plazo termina en cuanto confirme.',
    reopen:
      'Si tiene permiso para gestionar invitados, elija {{action}} en la ficha del invitado para que pueda responder, aunque todavía no lo haya hecho.',
  },
  fr: {
    onGuestsPage: 'Sur la page des invités',
    quote: '«\u00a0{{sentence}}\u00a0»',
    soonerTitle: 'Avancer la clôture des réponses\u00a0?',
    soonerLine: 'Les réponses seront closes le {{date}} à {{time}} ({{zone}}).',
    nowTitle: 'Clore les réponses maintenant\u00a0?',
    nowLine: 'Les réponses seront closes dès que vous confirmerez.',
    reopen:
      'Si vous pouvez gérer les invités, choisissez {{action}} dans la fiche de l’invité pour lui permettre de répondre, même s’il n’a jamais répondu.',
  },
  pt: {
    onGuestsPage: 'Na página dos convidados',
    quote: '«{{sentence}}»',
    soonerTitle: 'Antecipar o prazo?',
    soonerLine: 'O prazo termina às {{time}} de {{date}} ({{zone}}).',
    nowTitle: 'Terminar o prazo agora?',
    nowLine: 'O prazo termina assim que confirmar.',
    reopen:
      'Se tiver permissão para gerir convidados, selecione {{action}} na ficha do convidado para que possa responder, mesmo que ainda não tenha respondido.',
  },
} as const;

export const STORY_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = STORY;

const APP = { en, es, fr, pt } as const;

export interface Speech {
  language: Language;
  locale: string;
  i18n: i18n;
  t: TFunction;
}

/** The story's words have a lookup of their own: `t` is for words the app already has. */
export function story(
  { i18n }: Speech,
  key: keyof typeof STORY.en,
  values: Record<string, unknown> = {},
): string {
  return String(i18n.t(`replying.${key}`, values));
}

const made = new Map<Language, Speech>();

export function speechIn(language: Language): Speech {
  const known = made.get(language);
  if (known != null) return known;
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: { [language]: { translation: { ...APP[language], replying: STORY[language] } } },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(i18n.services.pluralResolver);
  if (i18n.services.formatter != null) followNumberLocales(i18n.services.formatter);
  followValueStops(i18n.services.interpolator);
  const speech = { language, locale: LOCALE[language], i18n, t: i18n.t };
  made.set(language, speech);

  return speech;
}
