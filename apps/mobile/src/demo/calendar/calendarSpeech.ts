import {
  type CalendarMonth,
  eventFormat,
  followNumberLocales,
  followPluralLocales,
  followValueStops,
  formatWallDay,
} from '@soirely/domain';
import { type TFunction, type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { firstOf } from '../../kit/calendar.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { LOCALE as DATES } from '../overviewStages/eventNamed.ts';
import type { Counts, Hidden, Phase, Row, Show } from './dayRules.ts';

export { LOCALE as DATES } from '../overviewStages/eventNamed.ts';
export { type Language, languageOf } from '../addingGuests/addingGuestsWords.ts';

/** The words the Calendar's boards add. What has no translation yet is said in English in every language. */
const STORY = {
  en: {
    subscribe: 'Subscribe',
    published: 'Published',
    noEvents: 'No events',
    noEventsOnDay: 'No events on this day.',
    milestones_one: '{{count, number}} milestone',
    milestones_other: '{{count, number}} milestones',
    consultations_one: '{{count, number}} consultation',
    consultations_other: '{{count, number}} consultations',
    needsYou_one: '{{count, number}} needs you',
    needsYou_other: '{{count, number}} need you',
    late: '{{count, number}} overdue',
    others_one: '{{count, number}} other milestone',
    others_other: '{{count, number}} other milestones',
    milestonesHidden: 'Milestones are hidden.',
    othersHidden: 'Events and other milestones are hidden.',
    meetingsHidden: 'Consultations are also hidden.',
    eventsLeftOut_one: '{{count, number}} event is hidden.',
    eventsLeftOut_other: '{{count, number}} events are hidden.',
    milestonesLeftOut_one: '{{count, number}} milestone is hidden.',
    milestonesLeftOut_other: '{{count, number}} milestones are hidden.',
    meetingsLeftOut_one: '{{count, number}} consultation is hidden.',
    meetingsLeftOut_other: '{{count, number}} consultations are hidden.',
    nextOn: 'Next: {{date}}',
    failed: 'The calendar did not load. Check your connection and try again.',
    yesterday: 'yesterday',
    fromTo: '{{from}} to {{to}}',
    seeItHere: 'See it here on its days, with its milestones.',
    memberTitle: 'No events yet',
    memberLine:
      'An owner can create an event or give you access to one in {{organisation}}. Events you can access will appear here.',
    showNote: 'Show changes this page only. The link always carries the same things.',
    moreBelow: 'More below',
  },
  es: {
    subscribe: es.calendarFeed.open,
    published: 'Publicado',
    failed: es.calendar.failed,
    yesterday: 'hace 1 día',
    fromTo: 'de {{from}} a {{to}}',
    moreBelow: 'Bajar',
  },
  fr: {
    subscribe: fr.calendarFeed.open,
    published: 'Publié',
    failed: fr.calendar.failed,
    yesterday: 'il y a 1 jour',
    fromTo: 'de {{from}} à {{to}}',
    moreBelow: 'Défiler vers le bas',
  },
  pt: {
    subscribe: pt.calendarFeed.open,
    published: 'Publicado',
    failed: pt.calendar.failed,
    yesterday: 'há 1 dia',
    moreBelow: 'Descer',
  },
} as const;

type Base<Key> = Key extends `${infer Name}_${'one' | 'other'}` ? Name : Key;
export type StoryKey = Base<keyof typeof STORY.en>;

const APP = { en, es, fr, pt } as const;

const wordsOf = (language: Language) => ({ ...APP[language], calendarDemo: STORY[language] });

export interface Speech {
  language: Language;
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
    i18n: own,
    t: own.t,
    story: (key, values) => String(own.t(`calendarDemo.${key}`, values ?? {})),
  };
  made.set(language, speech);

  return speech;
}

function dated(day: string, language: Language, options: Intl.DateTimeFormatOptions): string {
  return eventFormat(DATES[language], { ...options, timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

export const monthSaid = (month: CalendarMonth, language: Language) =>
  dated(firstOf(month), language, { month: 'long', year: 'numeric' });

export const monthOverFirst = (day: string, language: Language) =>
  dated(day, language, {
    month: 'short',
    ...(day.slice(5, 7) === '01' && { year: 'numeric' }),
  }).replace(/\.$/u, '');

export const dayAloud = (day: string, language: Language) =>
  dated(day, language, { weekday: 'long', day: 'numeric', month: 'long' });

export const numberSaid = (day: string) => String(Number(day.slice(8)));

export function dayTitle(day: string, today: string, { t, language }: Speech): string {
  const name = dated(day, language, { weekday: 'long', day: 'numeric', month: 'short' });

  return day === today ? t('calendar.todayDay', { day: name }) : name;
}

/** "Sat 24 Oct", with its year where that is not the reader's. */
export const shortDay = (day: string, today: string, language: Language) =>
  formatWallDay(day, DATES[language], day.slice(0, 4) !== today.slice(0, 4));

/** A date-only deadline's day at the head of its row: the weekday over the day and month. */
export const dayInTwo = (day: string, language: Language): readonly [string, string] => [
  dated(day, language, { weekday: 'short' }),
  dated(day, language, { day: 'numeric', month: 'short' }),
];

export function weekdays(firstDay: number, language: Language) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = `2023-01-0${1 + ((firstDay + index) % 7)}`;

    return {
      long: dated(day, language, { weekday: 'long' }),
      short: dated(day, language, { weekday: 'short' }).slice(0, 3),
      letter: dated(day, language, { weekday: 'narrow' }).toLocaleUpperCase(),
    };
  });
}

export function farOff(days: number, { t, story }: Speech): string {
  if (days === 1) return t('todayScreen.tomorrow');
  if (days === -1) return story('yesterday');

  return days > 0
    ? t('timeline.inDays', { count: days })
    : t('timeline.daysAgo', { count: Math.abs(days) });
}

const PHASE = {
  happening: 'eventsScreen.happeningNow',
  finished: 'eventsScreen.finished',
  paused: 'eventsScreen.paused',
  draft: 'eventsScreen.draft',
  calledOff: 'eventsScreen.calledOff',
} as const;

export function phaseSaid(phase: Phase, { t, story }: Speech): string {
  return phase === 'published' ? story('published') : t(PHASE[phase]);
}

export function rowTitle(row: Row, t: TFunction): string {
  if (row.kind === 'milestone') return row.milestone.title;
  if (row.kind === 'meeting') return t('calendar.consultationLine', { client: row.meeting.client });
  const { name } = row.event;

  switch (row.part) {
    case 'only':
      return name;
    case 'starts':
      return t('todayScreen.starts', { name });
    case 'ends':
      return t('todayScreen.ends', { name });
    case 'continues':
      return t('todayScreen.continues', { name });
  }
}

/** What an open day holds, count by count, of what the choice in Show lets it show. */
export function countsSaid(
  { events, meetings, milestones, needs }: Counts,
  show: Show,
  { t, story }: Speech,
): string[] {
  const held = events === 0 ? story('noEvents') : t('eventsSearch.count', { count: events });
  if (show === 'events') return [held];
  if (show === 'needs') return [story('needsYou', { count: needs })];

  return [
    held,
    ...(meetings > 0 ? [story('consultations', { count: meetings })] : []),
    ...(milestones > 0 ? [story('milestones', { count: milestones })] : []),
    ...(needs > 0 ? [story('needsYou', { count: needs })] : []),
  ];
}

/** Under the toolbar: the kinds a choice in Show leaves out of the page, consultations where the organisation has any. */
export function hiddenHere(show: Show, meetings: boolean, { story }: Speech): string | null {
  if (show === 'all') return null;
  const kinds = story(show === 'events' ? 'milestonesHidden' : 'othersHidden');

  return meetings ? `${kinds} ${story('meetingsHidden')}` : kinds;
}

export function hiddenSaid({ events, milestones, meetings }: Hidden, { story }: Speech): string {
  return [
    ...(events > 0 ? [story('eventsLeftOut', { count: events })] : []),
    ...(milestones > 0 ? [story('milestonesLeftOut', { count: milestones })] : []),
    ...(meetings > 0 ? [story('meetingsLeftOut', { count: meetings })] : []),
  ].join(' ');
}

export function emptyDaySaid(show: Show, { t, story }: Speech): string {
  if (show === 'events') return story('noEventsOnDay');

  return t(show === 'needs' ? 'calendar.emptyNeedsDay' : 'calendar.emptyDay');
}

export function emptyMonthSaid(month: CalendarMonth, show: Show, speech: Speech): string {
  return speech.t(show === 'needs' ? 'calendar.emptyNeedsMonth' : 'calendar.emptyMonth', {
    month: monthSaid(month, speech.language),
  });
}

/** A day of the month aloud: its date, whether it is today, then what it holds. */
export function cellAloud(
  day: string,
  today: string,
  { events, meetings, milestones, needs, late }: Counts,
  { t, story, language }: Speech,
): string {
  const others = milestones - needs;

  return [
    dayAloud(day, language),
    ...(day === today ? [t('calendar.today').toLocaleLowerCase(DATES[language])] : []),
    ...(events > 0 ? [t('eventsSearch.count', { count: events })] : []),
    ...(meetings > 0 ? [story('consultations', { count: meetings })] : []),
    ...(late > 0 ? [story('late', { count: late })] : []),
    ...(needs > late ? [story('needsYou', { count: needs - late })] : []),
    ...(others > 0 ? [story(needs > 0 ? 'others' : 'milestones', { count: others })] : []),
  ].join(', ');
}

/** Portuguese has one o'clock in the singular, "da 01:30 às 03:00", and each end agrees by itself. */
export const ptFrom = (at: string) => `${at.startsWith('01') ? 'da' : 'das'} ${at}`;
export const ptTo = (at: string) => `${at.startsWith('01') ? 'à' : 'às'} ${at}`;

const hoursSaid = (from: string, to: string, { story, language }: Speech) =>
  language === 'pt' ? `${ptFrom(from)} ${ptTo(to)}` : story('fromTo', { from, to });

/** The hour as a row names it: a clock, a one-day booking's two, All day, or the date itself. */
export function rowHours(row: Row, speech: Speech): string {
  if (row.clock == null)
    return row.kind === 'event'
      ? speech.t('todayScreen.allDay')
      : dayAloud(row.day, speech.language);

  return row.kind === 'event' && row.until != null
    ? hoursSaid(row.clock, row.until, speech)
    : row.clock;
}
