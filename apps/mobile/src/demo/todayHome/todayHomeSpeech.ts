import {
  addDays,
  eventFormat,
  followNumberLocales,
  followPluralLocales,
  followValueStops,
  formatEventClock,
  hourContext,
  wallDay,
} from '@soirely/domain';
import { type TFunction, type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { EVENTS_STORY } from '../eventsHome/eventsHomeStory.ts';
import { LOCALE } from '../overviewStages/eventNamed.ts';

export { type Language, languageOf } from '../addingGuests/addingGuestsWords.ts';

/** The words the story adds (sc-203834), and the names the API gives its deadlines. */
const STORY = {
  en: {
    overdue: 'Overdue',
    soon: 'Next 7 days',
    later: 'Later',
    count: {
      overdue_one: '{{count, number}} overdue',
      overdue_other: '{{count, number}} overdue',
      soon_one: '{{count, number}} due in the next 7 days',
      soon_other: '{{count, number}} due in the next 7 days',
      later_one: '{{count, number}} later',
      later_other: '{{count, number}} later',
    },
    emptyWeek: 'Nothing on in the next 7 days',
    noMore: 'No more agenda items today',
    passed: 'Scheduled time has passed',
    passedSaid: '{{time}}. {{title}}. {{event}}. The scheduled time has passed.',
    passedAutomaticSaid:
      '{{time}}. {{title}}. {{event}}. {{owner}}. The scheduled time has passed.',
    live: 'Live',
    ended: '{{event}} has ended.',
    alsoLive: {
      over: 'Also live',
      said: 'Also live: {{event}}. Go to Your events.',
      count_one: '{{count, number}} more live event',
      count_other: '{{count, number}} more live events',
      countSaid_one: '{{count, number}} other event is live. Go to Your events.',
      countSaid_other: '{{count, number}} other events are live. Go to Your events.',
    },
    planned: 'Planned',
    plannedAt: 'Planned {{time}},',
    plannedOn: 'Planned {{time}},',
    about: 'about {{time}}',
    aboutTomorrow: 'tomorrow at about {{time}}',
    aboutOn: '{{date}} at about {{time}}',
    tomorrowAt: 'Tomorrow, {{time}}',
    dayAt: '{{date}}, {{time}}',
    nextUnder: 'Next · {{title}}',
    whenAndHow: '{{when}} · {{status}}',
    nowUntilSaid: '{{event}}. Now: {{title}}, {{until}}.',
    nowOverSaid: '{{event}}. Now: {{title}}. {{over}}.',
    nowSaid: '{{event}}. Now: {{title}}.',
    nextSaid: '{{event}}. Next: {{title}}. {{when}}. {{status}}.',
    noEvents: 'No events yet',
    noEventsLine:
      'An owner can create an event or give you access to one in {{organisation}}. Events you can access will appear here.',
    kind: {
      repliesClose: 'Replies close',
      picksClose: 'Picks close',
      shareTables: 'Share tables',
      tablesShared: 'Tables shared',
      finalNumbers: 'Give final numbers to the kitchen',
      kitchenChanges: 'Give the changes to the kitchen',
    },
  },
  es: {
    overdue: 'Atrasadas',
    soon: 'Próximos 7 días',
    later: 'Más adelante',
    count: {
      overdue_one: '{{count, number}} atrasada',
      overdue_other: '{{count, number}} atrasadas',
      overdue_many: '{{count, number}} atrasadas',
      soon_one: '{{count, number}} para los próximos 7 días',
      soon_other: '{{count, number}} para los próximos 7 días',
      soon_many: '{{count, number}} para los próximos 7 días',
      later_one: '{{count, number}} para más adelante',
      later_other: '{{count, number}} para más adelante',
      later_many: '{{count, number}} para más adelante',
    },
    emptyWeek: 'Nada previsto para los próximos 7 días',
    noMore: 'No queda nada en la agenda de hoy',
    passed: 'La hora prevista ya ha pasado',
    passedSaid: '{{time}}. {{title}}. {{event}}. La hora prevista ya ha pasado.',
    passedAutomaticSaid:
      '{{time}}. {{title}}. {{event}}. {{owner}}. La hora prevista ya ha pasado.',
    live: es.todayScreen.liveNow,
    ended: '{{event}} ha terminado.',
    alsoLive: {
      over: 'También en curso',
      said: 'También en curso: {{event}}. Ir a Sus eventos.',
      count_one: '{{count, number}} evento más en curso',
      count_other: '{{count, number}} eventos más en curso',
      count_many: '{{count, number}} de eventos más en curso',
      countSaid_one: 'Hay {{count, number}} evento más en curso. Ir a Sus eventos.',
      countSaid_other: 'Hay {{count, number}} eventos más en curso. Ir a Sus eventos.',
      countSaid_many: 'Hay {{count, number}} de eventos más en curso. Ir a Sus eventos.',
    },
    planned: 'Previsto',
    plannedAt: 'Hora prevista: {{time}};',
    plannedOn: 'Hora prevista: {{time}};',
    about: 'hacia las {{time}}',
    about_hour1: 'hacia la {{time}}',
    aboutTomorrow: 'mañana hacia las {{time}}',
    aboutTomorrow_hour1: 'mañana hacia la {{time}}',
    aboutOn: '{{date}}, hacia las {{time}}',
    aboutOn_hour1: '{{date}}, hacia la {{time}}',
    tomorrowAt: 'Mañana, {{time}}',
    dayAt: '{{date}}, {{time}}',
    nextUnder: 'Siguiente · {{title}}',
    whenAndHow: '{{when}} · {{status}}',
    nowUntilSaid: '{{event}}. Ahora: «{{title}}», {{until}}.',
    nowOverSaid: '{{event}}. Ahora: «{{title}}». {{over}}.',
    nowSaid: '{{event}}. Ahora: «{{title}}».',
    nextSaid: '{{event}}. A continuación: «{{title}}». {{when}}. {{status}}.',
    noEvents: 'Aún no hay eventos',
    noEventsLine:
      'En la organización {{organisation}}, una persona con el rol Propietario puede crear un evento o darle acceso a uno. Aquí verá los eventos a los que tenga acceso.',
    kind: {
      repliesClose: 'Fin del plazo de respuesta',
      picksClose: 'Fin del plazo de elección',
      shareTables: 'Compartir las mesas',
      tablesShared: 'Mesas compartidas',
      finalNumbers: 'Entregar las cifras definitivas a cocina',
      kitchenChanges: 'Entregar los cambios a cocina',
    },
  },
  fr: {
    overdue: 'En retard',
    soon: '7 prochains jours',
    later: 'Plus tard',
    count: {
      overdue_one: '{{count, number}} en retard',
      overdue_other: '{{count, number}} en retard',
      overdue_many: '{{count, number}} en retard',
      soon_one: '{{count, number}} dans les 7 prochains jours',
      soon_other: '{{count, number}} dans les 7 prochains jours',
      soon_many: '{{count, number}} dans les 7 prochains jours',
      later_one: '{{count, number}} pour plus tard',
      later_other: '{{count, number}} pour plus tard',
      later_many: '{{count, number}} pour plus tard',
    },
    emptyWeek: 'Rien de prévu dans les 7 prochains jours',
    noMore: 'Plus rien à l’agenda aujourd’hui',
    passed: 'L’heure prévue est passée',
    passedSaid: '{{time}}. {{title}}. {{event}}. L’heure prévue est passée.',
    passedAutomaticSaid: '{{time}}. {{title}}. {{event}}. {{owner}}. L’heure prévue est passée.',
    live: fr.todayScreen.liveNow,
    ended: 'L’événement {{event}} est terminé.',
    alsoLive: {
      over: 'Aussi en cours',
      said: 'Aussi en cours\u00a0: {{event}}. Aller à Vos événements.',
      count_one: '{{count, number}} autre événement en cours',
      count_other: '{{count, number}} autres événements en cours',
      count_many: '{{count, number}} d’autres événements en cours',
      countSaid_one: '{{count, number}} autre événement en cours. Aller à Vos événements.',
      countSaid_other: '{{count, number}} autres événements sont en cours. Aller à Vos événements.',
      countSaid_many:
        '{{count, number}} d’autres événements sont en cours. Aller à Vos événements.',
    },
    planned: 'Prévu',
    plannedAt: 'Prévu à {{time}},',
    plannedOn: 'Prévu {{time}},',
    about: 'vers {{time}}',
    aboutTomorrow: 'demain vers {{time}}',
    aboutOn: '{{date}} vers {{time}}',
    tomorrowAt: 'Demain, {{time}}',
    dayAt: '{{date}}, {{time}}',
    nextUnder: 'Ensuite · {{title}}',
    whenAndHow: '{{when}} · {{status}}',
    nowUntilSaid: '{{event}}. Maintenant\u00a0: «\u00a0{{title}}\u00a0», {{until}}.',
    nowOverSaid: '{{event}}. Maintenant\u00a0: «\u00a0{{title}}\u00a0». {{over}}.',
    nowSaid: '{{event}}. Maintenant\u00a0: «\u00a0{{title}}\u00a0».',
    nextSaid: '{{event}}. Ensuite\u00a0: «\u00a0{{title}}\u00a0». {{when}}. {{status}}.',
    noEvents: 'Aucun événement pour le moment',
    noEventsLine:
      'Dans l’organisation {{organisation}}, une personne ayant le rôle Propriétaire peut créer un événement ou vous donner accès à un événement existant. Les événements auxquels vous avez accès s’affichent ici.',
    kind: {
      repliesClose: 'Clôture des réponses',
      picksClose: 'Clôture des choix',
      shareTables: 'Partage des tables',
      tablesShared: 'Tables partagées',
      finalNumbers: 'Donner les chiffres définitifs à la cuisine',
      kitchenChanges: 'Donner les modifications à la cuisine',
    },
  },
  pt: {
    overdue: 'Em atraso',
    soon: 'Próximos 7 dias',
    later: 'Mais tarde',
    count: {
      overdue_one: '{{count, number}} em atraso',
      overdue_other: '{{count, number}} em atraso',
      overdue_many: '{{count, number}} em atraso',
      soon_one: '{{count, number}} nos próximos 7 dias',
      soon_other: '{{count, number}} nos próximos 7 dias',
      soon_many: '{{count, number}} nos próximos 7 dias',
      later_one: '{{count, number}} para mais tarde',
      later_other: '{{count, number}} para mais tarde',
      later_many: '{{count, number}} para mais tarde',
    },
    emptyWeek: 'Nada previsto para os próximos 7 dias',
    noMore: 'Não há mais nada na agenda de hoje',
    passed: 'A hora prevista já passou',
    passedSaid: '{{time}}. {{title}}. {{event}}. A hora prevista já passou.',
    passedAutomaticSaid: '{{time}}. {{title}}. {{event}}. {{owner}}. A hora prevista já passou.',
    live: pt.todayScreen.liveNow,
    ended: '{{event}} terminou.',
    alsoLive: {
      over: 'Também a decorrer',
      said: 'Também a decorrer: {{event}}. Ir para Os seus eventos.',
      count_one: 'Mais {{count, number}} evento a decorrer',
      count_other: 'Mais {{count, number}} eventos a decorrer',
      count_many: 'Mais {{count, number}} de eventos a decorrer',
      countSaid_one: 'Há mais {{count, number}} evento a decorrer. Ir para Os seus eventos.',
      countSaid_other: 'Há mais {{count, number}} eventos a decorrer. Ir para Os seus eventos.',
      countSaid_many: 'Há mais {{count, number}} de eventos a decorrer. Ir para Os seus eventos.',
    },
    planned: 'Previsto',
    plannedAt: 'Hora prevista: {{time}};',
    plannedOn: 'Hora prevista: {{time}};',
    about: 'por volta das {{time}}',
    about_hour1: 'por volta da {{time}}',
    aboutTomorrow: 'amanhã por volta das {{time}}',
    aboutTomorrow_hour1: 'amanhã por volta da {{time}}',
    aboutOn: '{{date}}, por volta das {{time}}',
    aboutOn_hour1: '{{date}}, por volta da {{time}}',
    tomorrowAt: 'Amanhã, {{time}}',
    dayAt: '{{date}}, {{time}}',
    nextUnder: 'A seguir · {{title}}',
    whenAndHow: '{{when}} · {{status}}',
    nowUntilSaid: '{{event}}. Agora: «{{title}}», {{until}}.',
    nowOverSaid: '{{event}}. Agora: «{{title}}». {{over}}.',
    nowSaid: '{{event}}. Agora: «{{title}}».',
    nextSaid: '{{event}}. A seguir: «{{title}}». {{when}}. {{status}}.',
    noEvents: 'Ainda não há eventos',
    noEventsLine:
      'Na organização {{organisation}}, alguém com a função Proprietário pode criar um evento ou dar-lhe acesso a um evento existente. Os eventos a que tem acesso aparecem aqui.',
    kind: {
      repliesClose: 'Fim do prazo de resposta',
      picksClose: 'Fim do prazo de escolha',
      shareTables: 'Partilhar as mesas',
      tablesShared: 'Mesas partilhadas',
      finalNumbers: 'Entregar os números finais à cozinha',
      kitchenChanges: 'Entregar as alterações à cozinha',
    },
  },
} as const;

export type Leaves<T, Before extends string = ''> = {
  [Key in keyof T & string]: T[Key] extends string
    ? `${Before}${Key extends `${infer Name}_${'one' | 'other'}` ? Name : Key}`
    : Leaves<T[Key], `${Before}${Key}.`>;
}[keyof T & string];

export type StoryKey = Leaves<(typeof STORY)['en']>;

const APP = { en, es, fr, pt } as const;

const wordsOf = (language: Language) => ({
  ...APP[language],
  todayDemo: STORY[language],
  eventsDemo: EVENTS_STORY[language],
});

export interface Speech {
  language: Language;
  locale: string;
  i18n: i18n;
  t: TFunction;
  story: (key: StoryKey, values?: Record<string, unknown>) => string;
}

const made = new Map<Language, Speech>();

/** An instance of its own, so that the demo can be read in a language the device is not in. */
export function speechIn(language: Language): Speech {
  const known = made.get(language);
  if (known != null) return known;
  const own = createInstance();
  void own.init({
    lng: language,
    fallbackLng: 'en',
    resources: {
      en: { translation: wordsOf('en') },
      [language]: { translation: wordsOf(language) },
    },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(own.services.pluralResolver);
  if (own.services.formatter != null) followNumberLocales(own.services.formatter);
  followValueStops(own.services.interpolator);
  const speech: Speech = {
    language,
    locale: LOCALE[language],
    i18n: own,
    t: own.t,
    story: (key, values) => String(own.t(`todayDemo.${key}`, values ?? {})),
  };
  made.set(language, speech);

  return speech;
}

function dated(day: string, { language, locale }: Speech, options: Intl.DateTimeFormatOptions) {
  const words = eventFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

  return language === 'en' ? words.replaceAll(',', '') : words;
}

/** Portuguese writes its short weekday in full, which a column has no room for. */
const ABBREVIATED = 4;

const SHORT: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };

export const longDay = (day: string, speech: Speech) =>
  dated(day, speech, { weekday: 'long', day: 'numeric', month: 'long' });

export const weekdayOf = (day: string, speech: Speech) => dated(day, speech, { weekday: 'long' });

export const shortWeekday = (day: string, speech: Speech) =>
  dated(day, speech, { weekday: 'short' }).slice(0, 3);

export const shortDay = (day: string, today: string, speech: Speech) =>
  dated(day, speech, {
    ...SHORT,
    ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  });

export function dayInTwo(day: string, speech: Speech): readonly [string, string] {
  const weekday = dated(day, speech, { weekday: 'short' });

  return [
    weekday.length > ABBREVIATED ? shortWeekday(day, speech) : weekday,
    dated(day, speech, { day: 'numeric', month: 'short' }),
  ];
}

export function datesOf(
  event: { startsAt: string; endsAt: string; zone: string },
  today: string,
  speech: Speech,
): string {
  const [first, last] = [wallDay(event.startsAt, event.zone), wallDay(event.endsAt, event.zone)];
  if (first === last) return shortDay(first, today, speech);
  const within = first.slice(0, 7) === last.slice(0, 7);

  return speech.t('eventsScreen.days', {
    first: within
      ? dated(first, speech, { weekday: 'short', day: 'numeric' })
      : shortDay(first, today, speech),
    last: shortDay(last, today, speech),
  });
}

/** Its first letter as the middle of a sentence has it. English weekdays keep their capital there. */
export const midSentence = (words: string, { language, locale }: Speech): string =>
  language === 'en' ? words : `${words.charAt(0).toLocaleLowerCase(locale)}${words.slice(1)}`;

export function farOff(days: number, { t }: Speech): string {
  return days === 1 ? t('todayScreen.tomorrow') : t('todayScreen.inDays', { count: days });
}

export type Hour = { time: string; context?: 'hour1' };

/** An hour where the event is, with what Spanish and Portuguese need to put an article before it. */
export function hourAt(at: string, zone: string, { locale }: Speech): Hour {
  const time = formatEventClock(at, zone, locale);

  return { time, ...hourContext(time) };
}

/** A cue's hour, with its day where that is not today at the event. */
export function whenAt(
  at: string,
  { zone, days, now }: { zone: string; days: number; now: Date },
  speech: Speech,
): string {
  const { time } = hourAt(at, zone, speech);
  if (days <= 0) return time;
  if (days === 1) return speech.story('tomorrowAt', { time });
  const today = wallDay(now, zone);

  return speech.story('dayAt', { date: shortDay(addDays(today, days), today, speech), time });
}
