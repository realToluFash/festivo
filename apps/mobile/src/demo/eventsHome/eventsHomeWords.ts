import {
  type EventsFilters,
  type EventsWhen,
  eventDayWords,
  formatEventWeekday,
  notThisYear,
  wallDay,
} from '@soirely/domain';

import { READER_ZONE, dayNow } from '../todayHome/todayHomeRules.ts';
import type { Language, Speech } from '../todayHome/todayHomeSpeech.ts';
import { datesOf, hourAt, shortDay, whenAt } from '../todayHome/todayHomeSpeech.ts';
import {
  type Cue,
  type Figures,
  type Home,
  type Listed,
  type Results,
  type Step,
  type Tab,
  type Tile,
  type Totals,
  daysAway,
} from './eventsHomeRules.ts';
import type { ListEvent } from './eventsHomeSample.ts';

const SETTLED = {
  en: {
    scope: 'Guest totals across active events',
    invited: 'People invited',
    invitedSaid: 'People invited, {figure}. {line}. Shows events with invited guests.',
    paused: 'Guests cannot reply or change anything until the event resumes.',
    stillUsing: 'Still using {when}.',
    noDates: 'No date filter applied.',
    arrivalsAsOf: 'Arrivals as of {time}',
    arrivalsAsOfDay: 'Arrivals as of {day} at {time}',
  },
  es: {
    scope: 'Totales de invitados en eventos activos',
    invited: 'Personas invitadas',
    invitedSaid: 'Personas invitadas, {figure}. {line}. Muestra los eventos con invitaciones.',
    paused: 'Los invitados no pueden responder ni cambiar nada hasta que se reanude el evento.',
    stillUsing: 'Se mantiene el filtro: {when}.',
    noDates: 'Sin filtro de fechas.',
    arrivalsAsOf: 'Llegadas hasta {time}',
    arrivalsAsOfDay: 'Llegadas hasta el {day}, {time}',
  },
  fr: {
    scope: 'Totaux d’invités pour les événements actifs',
    invited: 'Personnes invitées',
    invitedSaid: 'Personnes invitées, {figure}. {line}. Affiche les événements avec invitations.',
    paused: 'Les invités ne peuvent ni répondre ni rien modifier jusqu’à la reprise.',
    stillUsing: 'Filtre conservé\u00a0: {when}.',
    noDates: 'Aucun filtre de date.',
    arrivalsAsOf: 'Arrivées jusqu’à {time}',
    arrivalsAsOfDay: 'Arrivées jusqu’au {day} à {time}',
  },
  pt: {
    scope: 'Totais de convidados em eventos ativos',
    invited: 'Pessoas convidadas',
    invitedSaid: 'Pessoas convidadas, {figure}. {line}. Mostra os eventos com convites.',
    paused: 'Os convidados não podem responder nem alterar nada até o evento ser retomado.',
    stillUsing: 'Mantém-se o filtro: {when}.',
    noDates: 'Sem filtro de datas.',
    arrivalsAsOf: 'Chegadas até {time}',
    arrivalsAsOfDay: 'Chegadas até {day}, {time}',
  },
} as const satisfies Record<Language, Record<string, string>>;

/** The linguist has not written these in the other three languages, so every language reads the English. */
const ENGLISH = {
  searchOff: 'Search and filters need a connection.',
  backwards: 'To must be on or after From.',
  matches: (count: number) => `${count} ${count === 1 ? 'match' : 'matches'} across all events`,
  types: (count: number) => `${count} ${count === 1 ? 'type' : 'types'}`,
  hosts: (count: number) => `${count} ${count === 1 ? 'host' : 'hosts'}`,
  viewDrafts: (count: number) => `View ${count} ${count === 1 ? 'draft' : 'drafts'}`,
  opensIn: (step: string, event: string) => `${step}. Opens it in ${event}`,
  showMore: (count: number) => `Show ${count} more`,
  showing: (shown: number, total: number) =>
    `Showing ${shown}\u00a0of\u00a0${total} · Sorted by date`,
  calledOff: (planned: string, on: string) => `Planned for ${planned} · Called off on ${on}`,
};

type Settled = keyof (typeof SETTLED)['en'];

export const settled = (
  key: Settled,
  { language }: Speech,
  values: Readonly<Record<string, string>> = {},
): string =>
  SETTLED[language][key].replace(/\{(\w+)\}/g, (_all, name: string) => values[name] ?? '');

export const searchOffWords = () => ENGLISH.searchOff;
export const backwardsWords = () => ENGLISH.backwards;
export const matchesWords = ({ count }: Results) => ENGLISH.matches(count);
export const viewDraftsWords = (count: number) => ENGLISH.viewDrafts(count);
export const opensInWords = (step: string, { name }: ListEvent) => ENGLISH.opensIn(step, name);
export const showMoreWords = (count: number) => ENGLISH.showMore(count);

export function footWords(shown: number, total: number, { t }: Speech): string {
  return shown < total ? ENGLISH.showing(shown, total) : t('eventsScreen.footer', { count: total });
}

const spelled = (at: string, zone: string, { language, locale }: Speech, withYear: boolean) => {
  const words = formatEventWeekday(at, zone, locale, withYear);

  return language === 'en' ? words.replaceAll(',', '') : words;
};

export function daysWords(event: ListEvent, now: Date, speech: Speech): string {
  const { concludedAt, startsAt, endsAt, zone } = event;
  const today = wallDay(now, zone);
  if (concludedAt != null)
    return ENGLISH.calledOff(
      datesOf(event, today, speech),
      shortDay(wallDay(concludedAt, zone), today, speech),
    );
  const days = eventDayWords(
    { status: event.status, startsAt, endsAt, timeZone: zone, concludedAt },
    now,
    speech.locale,
    { day: (at, timeZone, _locale, withYear) => spelled(at, timeZone, speech, withYear) },
  );
  if (days.kind === 'calledOffOn') return days.date;

  return days.kind === 'oneDay' ? days.day : speech.t('eventsScreen.days', { ...days });
}

export const placeWords = ({ venue, city }: ListEvent, { t }: Speech): string =>
  venue == null ? t('eventPage.venueToBeConfirmed') : city == null ? venue : `${venue}, ${city}`;

const farWords = (days: number, { t }: Speech): string =>
  days === 0
    ? t('timeline.today')
    : days > 0
      ? t('timeline.inDays', { count: days })
      : t('timeline.daysAgo', { count: -days });

/** How far off its start is, on a card and at the end of an iPad's row; nothing once it has started. */
export function awayWords(event: Listed, now: Date, speech: Speech): string | null {
  return Date.parse(event.startsAt) <= now.getTime()
    ? null
    : farWords(daysAway(event, now), speech);
}

export interface Tag {
  kind: 'plain' | 'live' | 'stage';
  words: string;
}

function phaseWords({ phase, concludedAt }: Listed, speech: Speech): string {
  const { t, language } = speech;
  switch (phase) {
    case 'draft':
      return t('eventsScreen.draft');
    case 'live':
      return language === 'en' ? 'Published' : t('eventsScreen.live');
    case 'happening_now':
      return t('eventsScreen.happeningNow');
    case 'paused':
      return t('eventsScreen.paused');
    case 'finished':
      return t(concludedAt == null ? 'eventsScreen.finished' : 'eventsScreen.calledOff');
  }
}

/** A card always says where its event stands; a row says only what its tab does not, and says it always among results. */
export function tagOf(event: Listed, among: 'tab' | 'results', speech: Speech): Tag | null {
  const words = phaseWords(event, speech);
  if (event.phase === 'happening_now') return { kind: 'live', words };
  if (event.phase === 'paused') return { kind: 'stage', words };

  return among === 'results' || event.concludedAt != null ? { kind: 'plain', words } : null;
}

export function cardTags(event: Listed, now: Date, speech: Speech): Tag[] {
  const on = event.phase === 'happening_now';
  const day = on ? dayNow(event, now) : null;
  const beside = on
    ? day == null
      ? null
      : speech.t('todayScreen.dayOfCapital', { ...day })
    : awayWords(event, now, speech);

  return [
    { kind: on ? 'live' : 'plain', words: phaseWords(event, speech) },
    ...(beside == null ? [] : [{ kind: 'plain', words: beside } as const]),
  ];
}

export interface StepWords {
  title: string;
  when: string;
  row: string;
}

type NextStep = Extract<Step, { kind: 'next' }>;

export function nextWords(event: Listed, step: NextStep, now: Date, speech: Speech): StepWords {
  const { t, story } = speech;
  const { next, at, days, timed } = step;
  const today = wallDay(now, event.zone);
  const title = t('eventsScreen.nextUp', {
    title:
      next.of === 'due'
        ? story(`kind.${next.kind}`)
        : next.of === 'item'
          ? next.title
          : t(next.of === 'start' ? 'todayScreen.starts' : 'todayScreen.ends', {
              name: event.name,
            }),
  });
  const date = shortDay(wallDay(at, event.zone), today, speech);
  const { time } = hourAt(at, event.zone, speech);
  const far = farWords(days, speech);

  return {
    title,
    when: t('todayScreen.dateAndHowFar', {
      date: timed ? story('dayAt', { date, time }) : date,
      far,
    }),
    row: `${title} · ${days === 0 ? far : date}`,
  };
}

export function guideWords(step: Exclude<Step, NextStep>, speech: Speech) {
  const { t } = speech;
  if (step.kind === 'paused')
    return { line: settled('paused', speech), action: step.acts ? t('eventPause.resume') : null };
  if (!step.ended)
    return {
      line: t('eventLive.guestsBlocked'),
      action: step.acts ? t('eventLive.makeLive') : null,
    };

  return {
    line: t(step.acts ? 'eventLive.endPassed' : 'eventLive.endPassedReader'),
    action: step.acts ? t('eventLive.changeDates') : null,
  };
}

export function cueLines(cue: Cue, event: Listed, now: Date, speech: Speech): string[] {
  const { t, story } = speech;
  const { zone } = event;
  const lines: string[] = [];
  if (cue.now != null) {
    const { title, until, over } = cue.now;
    const end =
      over > 0
        ? t('todayScreen.runOver', { count: over })
        : until == null
          ? null
          : t('todayScreen.runUntil', hourAt(until, zone, speech));
    const line = t('todayScreen.nowTitle', { title });
    lines.push(end == null ? line : `${line} · ${end}`);
  }
  if (cue.next != null) {
    const { title, at, days } = cue.next;
    lines.push(`${story('nextUnder', { title })} · ${whenAt(at, { zone, days, now }, speech)}`);
  }

  return lines;
}

const kept = (at: number, zone: string, now: Date, speech: Speech) => {
  const moment = new Date(at).toISOString();
  const earlier = wallDay(moment, zone) !== wallDay(now, zone);

  return {
    hour: hourAt(moment, zone, speech),
    day: earlier ? spelled(moment, zone, speech, notThisYear(zone, now, moment)) : null,
  };
};

/** Said by the list's band in the reader's own zone, and beside a cue in its event's. */
export function offlineWords(at: number, now: Date, speech: Speech, zone = READER_ZONE): string {
  const { day, hour } = kept(at, zone, now, speech);

  return day == null
    ? speech.t('offline.asOf', hour)
    : speech.t('offline.asOfDay', { ...hour, day });
}

export function countAsOfWords(at: number, event: Listed, now: Date, speech: Speech): string {
  const {
    day,
    hour: { time },
  } = kept(at, event.zone, now, speech);

  return day == null
    ? settled('arrivalsAsOf', speech, { time })
    : settled('arrivalsAsOfDay', speech, { day, time });
}

export function arrivedWords(
  figures: Exclude<Figures, { kind: 'replies' }>,
  { t }: Speech,
): string {
  return figures.kind === 'arrived'
    ? t('todayScreen.arrivedAlone', { count: figures.arrived })
    : t('todayScreen.arrivedOf', { count: figures.arrived, expected: figures.coming });
}

export const comingWords = (count: number, { t }: Speech) =>
  t('todayScreen.repliesComing', { count });
export const waitingWords = (count: number, { t }: Speech) => t('guestList.havent', { count });

export interface TileWords {
  name: string;
  figure: string;
  line: string;
  said: string;
}

export function tileWords(tile: Tile, totals: Totals, speech: Speech): TileWords {
  const { t, locale } = speech;
  const count = tile === 'invited' ? totals.invited : totals.replied;
  const figure = new Intl.NumberFormat(locale).format(count);
  const line =
    tile === 'invited' ? comingWords(totals.coming, speech) : waitingWords(totals.waiting, speech);

  return {
    name: tile === 'invited' ? settled('invited', speech) : t('eventsScreen.tileReplied'),
    figure,
    line,
    said:
      tile === 'invited'
        ? settled('invitedSaid', speech, { figure, line })
        : t('eventsScreen.tileRepliedReads', { figure, line }),
  };
}

export const shownWords = (tile: Tile, shown: number, total: number, { t }: Speech): string =>
  t(tile === 'invited' ? 'eventsScreen.tileInvitedShown' : 'eventsScreen.tileRepliedShown', {
    shown,
    total,
  }).replace(/ (?=[^·]*$)/gu, (space, at: number, words: string) =>
    words.slice(0, at).endsWith('·') ? space : '\u00a0',
  );

export const TAB_WORDS: Record<Tab, string> = {
  upcoming: 'eventsScreen.tabUpcoming',
  drafts: 'eventsScreen.tabDrafts',
  past: 'eventsScreen.tabPast',
};

const phases = (on: number, ahead: number, drafts: number, { t }: Speech) =>
  [
    on > 0 ? t('eventsScreen.summaryHappeningNow', { count: on }) : null,
    ahead > 0 ? t('eventsScreen.summaryUpcoming', { count: ahead }) : null,
    drafts > 0 ? t('eventsScreen.summaryDrafts', { count: drafts }) : null,
  ].filter((part) => part != null);

export function summaryWords({ on, upcoming, drafts }: Home, speech: Speech): string | null {
  const parts = phases(on, upcoming.length - on, drafts.length, speech);

  return parts.length === 0 ? null : parts.join(' · ');
}

export function groupsWords({ groups }: Results, { t, locale }: Speech): string | null {
  if (groups.length < 2) return null;
  const figure = new Intl.NumberFormat(locale);

  return groups
    .map(({ tab, events: { length } }) =>
      tab === 'past'
        ? `${figure.format(length)} ${t('eventsScreen.tabPast').toLocaleLowerCase(locale)}`
        : t(tab === 'upcoming' ? 'eventsScreen.summaryUpcoming' : 'eventsScreen.summaryDrafts', {
            count: length,
          }),
    )
    .join(' · ');
}

const PRESET = {
  any: 'eventsSearch.anyTime',
  week: 'eventsSearch.thisWeek',
  month: 'eventsSearch.thisMonth',
  next3: 'eventsSearch.next3Months',
} as const;

function whenWords(when: EventsWhen, now: Date, speech: Speech): string {
  if (when.kind !== 'between') return speech.t(PRESET[when.kind]);
  const today = wallDay(now, READER_ZONE);

  return speech.t('eventsScreen.days', {
    first: shortDay(when.from, today, speech),
    last: shortDay(when.to, today, speech),
  });
}

export interface FilterWords {
  button: string;
  said: string;
  types: string;
  when: string;
  hosts: string;
}

export function filterWords(filters: EventsFilters, now: Date, speech: Speech): FilterWords {
  const { t } = speech;
  const { types, when, hosts } = filters;
  const names = types.map((type) => t(`eventTypes.${type}`));
  const dates = whenWords(when, now, speech);
  const chosen = when.kind === 'any' ? [] : [dates];
  const button = [
    ...(types.length > 0 ? [ENGLISH.types(types.length)] : []),
    ...chosen,
    ...(hosts.length > 0 ? [ENGLISH.hosts(hosts.length)] : []),
  ];
  const all = [...names, ...chosen, ...hosts];

  return {
    button: button.length === 0 ? t('eventsSearch.all') : button.join(' · '),
    said: t('eventsSearch.filterLabel', {
      what: all.length === 0 ? t('eventsSearch.all') : all.join(', '),
    }),
    types: names.length === 0 ? t('eventsSearch.anyType') : names.join(', '),
    when: dates,
    hosts: hosts.length === 0 ? t('eventsSearch.anyone') : hosts.join(', '),
  };
}

export function noMatchWords(
  query: string | null,
  filters: EventsFilters,
  now: Date,
  speech: Speech,
): string {
  const { t } = speech;
  const { types, when, hosts } = filters;
  const chosen = [
    ...types.map((type) => t(`eventTypes.${type}`)),
    ...(when.kind === 'any' ? [] : [whenWords(when, now, speech)]),
    ...hosts,
  ].join(', ');
  if (query == null) return t('eventsSearch.filtered', { filters: chosen });
  const q = query.trim();

  return chosen === ''
    ? t('eventsSearch.searched', { q })
    : t('eventsSearch.searchedAndFiltered', { q, filters: chosen });
}

export const stillWords = (applied: EventsWhen, now: Date, speech: Speech): string =>
  applied.kind === 'any'
    ? settled('noDates', speech)
    : settled('stillUsing', speech, { when: whenWords(applied, now, speech) });
