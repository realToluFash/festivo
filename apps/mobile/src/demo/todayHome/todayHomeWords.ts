import { type RunFigure, daysBetween, wallDay } from '@soirely/domain';

import {
  type AgendaDay,
  type AgendaRow,
  type Bar,
  type Card,
  type Cue,
  type DayOf,
  type GuestLine,
  type Need,
  type Panel,
  type StripDay,
  daysOff,
  greetingNow,
  groupsOf,
  inSevenDays,
  isMoved,
  needsOf,
  nextToStart,
  todayAt,
} from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';
import {
  type Speech,
  datesOf,
  dayInTwo,
  farOff,
  hourAt,
  longDay,
  shortDay,
  shortWeekday,
  weekdayOf,
  whenAt,
} from './todayHomeSpeech.ts';

const TOMORROW = 1;
const PERCENT = 100;

export interface GreetingWords {
  day: string;
  hello: string;
  counts: string[];
  next: string | null;
}

export function helloWords(now: Date, name: string, first: boolean, { t }: Speech): string {
  return t(`todayScreen.helloName.${first ? 'welcome' : greetingNow(now)}`, { name });
}

function nextWords(events: readonly HomeEvent[], now: Date, speech: Speech): string | null {
  const next = nextToStart(events, now);
  if (next == null) return null;
  const { t } = speech;
  const { event, day, days } = next;
  const { name } = event;
  if (days <= 0)
    return t('todayScreen.startsTodayAt', { name, ...hourAt(event.startsAt, event.zone, speech) });
  if (inSevenDays(days))
    return t('todayScreen.startsOnWeekday', { name, weekday: weekdayOf(day, speech) });

  return t('todayScreen.startsOnDate', { name, date: shortDay(day, todayAt(now), speech) });
}

export function greetingWords(
  events: readonly HomeEvent[],
  now: Date,
  name: string,
  speech: Speech,
): GreetingWords {
  const counts = groupsOf(needsOf(events, now));

  return {
    day: longDay(todayAt(now), speech),
    hello: helloWords(now, name, false, speech),
    counts: counts.map(({ group, needs }) =>
      speech.story(`count.${group}`, { count: needs.length }),
    ),
    next: nextWords(events, now, speech),
  };
}

export interface NeedWords {
  title: string;
  event: string;
  due: string;
  look: 'overdue' | 'today' | 'plain';
  said: string;
}

export function needWords(need: Need, now: Date, speech: Speech): NeedWords {
  const { t, story } = speech;
  const { days, day } = need;
  const today = wallDay(now, need.event.zone);
  const words = {
    title: story(`kind.${need.kind}`),
    event: need.event.name,
    due:
      days < 0
        ? t('todayScreen.overdueDays', { count: -days })
        : days === 0
          ? t('todayScreen.dueToday')
          : days === TOMORROW
            ? t('todayScreen.dueTomorrow')
            : t('todayScreen.dueOn', { date: shortDay(day, today, speech) }),
  };

  return {
    ...words,
    look: days < 0 ? 'overdue' : days === 0 ? 'today' : 'plain',
    said: t('todayScreen.needRow', words),
  };
}

export const dayOfWords = ({ day, total }: DayOf, { t }: Speech) =>
  t('todayScreen.dayOf', { day, total });
const dayOfPill = ({ day, total }: DayOf, { t }: Speech) =>
  t('todayScreen.dayOfCapital', { day, total });

export function dayHeadWords({ day, days }: AgendaDay, now: Date, speech: Speech) {
  const date = shortDay(day, todayAt(now), speech);

  return days === 0
    ? { name: speech.t('todayScreen.today'), rest: date }
    : { name: date, rest: farOff(days, speech) };
}

export interface RowWords {
  /** The hour, or a day of its own over two lines. */
  when: readonly string[];
  title: string;
  automatic: string | null;
  passed: string | null;
  event: string;
  dayOf: string | null;
  said: string;
}

const EVENT_ROWS = ['starts', 'continues', 'ends'] as const;
const ofTheEvent = (kind: AgendaRow['kind']): kind is (typeof EVENT_ROWS)[number] =>
  EVENT_ROWS.some((one) => one === kind);

export function rowWords(row: AgendaRow, now: Date, speech: Speech): RowWords {
  const { t, story } = speech;
  const { event, kind, at, day, automatic, passed } = row;
  const { name } = event;
  const title = ofTheEvent(kind) ? t(`todayScreen.${kind}`, { name }) : story(`kind.${kind}`);
  const owner = t('timeline.owner_automatic');
  const dayOf = row.dayOf == null ? null : dayOfWords(row.dayOf, speech);
  const whose = [name, dayOf].filter((part) => part != null).join(', ');
  const when =
    at != null
      ? [hourAt(at, event.zone, speech).time]
      : kind === 'continues'
        ? [t('todayScreen.allDay')]
        : dayInTwo(day, speech);
  const time =
    at == null && kind !== 'continues' ? shortDay(day, todayAt(now), speech) : when.join(' ');
  const heard = { time, title, event: whose, owner };

  return {
    when,
    title,
    automatic: automatic ? owner : null,
    passed: passed ? story('passed') : null,
    event: name,
    dayOf,
    said: passed
      ? story(automatic ? 'passedAutomaticSaid' : 'passedSaid', heard)
      : [time, title, ...(automatic ? [owner] : []), whose].join('. '),
  };
}

export function stripDayWords(
  { day, dots }: StripDay,
  index: number,
  bars: readonly Bar[],
  speech: Speech,
) {
  const label = index === 0 ? speech.t('todayScreen.todayShort') : shortWeekday(day, speech);
  const number = String(Number(day.slice(-2)));
  const over = bars
    .filter(({ start, span }) => index >= start && index < start + span)
    .map(({ event, start, dayOf, total }) =>
      [event.name, dayOfWords({ day: (dayOf?.day ?? 1) + index - start, total }, speech)].join(
        ', ',
      ),
    );

  return {
    label,
    number,
    said: [`${label} ${number}`, ...over, ...dots.map(({ name }) => name)].join(', '),
  };
}

/** Where a bar holds two days its count stands alone, so it opens with a capital. */
export function barWords({ event, span, dayOf, total }: Bar, speech: Speech) {
  if (span === 1) return { name: null, count: null };
  const alone = span === 2;
  const count =
    dayOf == null
      ? speech.t('todayScreen.days', { count: total })
      : (alone ? dayOfPill : dayOfWords)(dayOf, speech);

  return { name: alone ? null : event.name, count };
}

export function nextUpWords(
  { event, day, days }: { event: HomeEvent; day: string; days: number },
  now: Date,
  speech: Speech,
) {
  const { t } = speech;
  const when = t('todayScreen.dateAndHowFar', {
    date: shortDay(day, todayAt(now), speech),
    far: farOff(days, speech),
  });

  return { name: event.name, when, said: t('todayScreen.nextUpLabel', { name: event.name, when }) };
}

function countWords(card: Card, speech: Speech): string {
  const { t, story } = speech;
  const { count } = card;
  if (count.kind === 'draft') return t('todayScreen.draft');
  if (count.kind === 'live')
    return count.dayOf == null
      ? story('live')
      : t('todayScreen.liveCount', { words: dayOfWords(count.dayOf, speech) });
  if (count.days === 0) return t('todayScreen.today');
  if (count.days === TOMORROW) return t('todayScreen.tomorrowCapital');

  return t('todayScreen.inDaysCapital', { count: count.days });
}

export function guestWords(line: GuestLine, { t }: Speech): string {
  switch (line.kind) {
    case 'arrivedOf':
      return t('todayScreen.arrivedOf', { count: line.arrived, expected: line.coming });
    case 'arrived':
      return t('todayScreen.arrivedAlone', { count: line.arrived });
    case 'notSent':
      return t('todayScreen.invitationsNotSent');
    case 'replies': {
      const share = Math.round(line.replied * PERCENT);

      return t('todayScreen.replies', {
        coming: t('todayScreen.repliesComing', { count: line.coming }),
        replied: t('todayScreen.repliesShare', { count: share, share: share / PERCENT }),
      });
    }
  }
}

export function cardWords(card: Card, now: Date, speech: Speech) {
  const { event, finalWeek, line } = card;
  const words = {
    name: event.name,
    dates: datesOf(event, todayAt(now), speech),
    count: countWords(card, speech),
    finalWeek: finalWeek ? speech.t('todayScreen.finalWeek') : null,
    line: line == null ? null : guestWords(line, speech),
  };

  return {
    ...words,
    said: [words.name, words.dates, words.count, words.finalWeek, words.line]
      .filter((part) => part != null)
      .join(', '),
  };
}

/** What is live beside the one that leads Now: by its name, or counted where there are more. */
export function alsoLiveWords(others: readonly HomeEvent[], { story }: Speech) {
  const [event] = others;
  const count = others.length;
  if (event != null && count === 1)
    return {
      event,
      over: story('alsoLive.over'),
      words: event.name,
      said: story('alsoLive.said', { event: event.name }),
    };

  return {
    event: null,
    over: null,
    words: story('alsoLive.count', { count }),
    said: story('alsoLive.countSaid', { count }),
  };
}

export interface ArrivedWords {
  count: string;
  of: string | null;
  word: string;
  said: string;
}

/** The count apart from what it is of, as it is drawn: "of 118" stands in the app's own sentence, between the two figures. */
export function arrivedWords(
  line: Extract<GuestLine, { kind: 'arrivedOf' | 'arrived' }>,
  speech: Speech,
): ArrivedWords {
  const figure = new Intl.NumberFormat(speech.locale);
  const count = figure.format(line.arrived);
  const said = guestWords(line, speech);
  const word = speech.t('todayScreen.arrivedCount', { count: line.arrived });
  if (line.kind === 'arrived') return { count, of: null, word, said };
  const from = said.indexOf(count) + count.length;
  const all = figure.format(line.coming);

  return { count, of: said.slice(from, said.indexOf(all, from) + all.length).trim(), word, said };
}

interface Status {
  words: string;
  said: string;
}

function statusOf(figure: RunFigure | null, { t }: Speech): Status | null {
  switch (figure?.kind) {
    case 'onTime':
      return { words: t('runView.onTime'), said: t('runView.onTime') };
    case 'last':
      return { words: t('runView.last'), said: t('runView.last') };
    case 'behind':
      return {
        words: t('runView.behind', { count: figure.minutes }),
        said: t('todayScreen.runBehindSaid', { count: figure.minutes }),
      };
    default:
      return null;
  }
}

export interface CueWords {
  title: string;
  /** Its one hour, or the hour planned and the hour expected where they differ. */
  when: string;
  planned: string | null;
  about: string | null;
}

function aboutWords(
  at: string,
  days: number,
  { zone }: HomeEvent,
  now: Date,
  speech: Speech,
): string {
  const hour = hourAt(at, zone, speech);
  if (days <= 0) return speech.story('about', hour);
  if (days === TOMORROW) return speech.story('aboutTomorrow', hour);
  const date = shortDay(wallDay(at, zone), wallDay(now, zone), speech);

  return speech.story('aboutOn', { date, ...hour });
}

function cueWords(cue: Cue, event: HomeEvent, now: Date, speech: Speech): CueWords {
  const { story, locale } = speech;
  const placed = (at: string) => ({ zone: event.zone, days: daysOff(at, event, now), now });
  const said = (at: string) => whenAt(at, placed(at), speech);
  if (!isMoved(cue))
    return { title: cue.title, when: said(cue.expected), planned: null, about: null };
  const plannedIn = daysOff(cue.planned, event, now);
  const expectedIn = daysOff(cue.expected, event, now);
  const first = said(cue.planned);
  const planned =
    plannedIn === TOMORROW
      ? `${first.charAt(0).toLocaleLowerCase(locale)}${first.slice(1)}`
      : first;

  return {
    title: cue.title,
    when: said(cue.expected),
    planned: story(plannedIn > 0 ? 'plannedOn' : 'plannedAt', { time: planned }),
    about: aboutWords(cue.expected, expectedIn, event, now, speech),
  };
}

function endsWords(event: HomeEvent, now: Date, speech: Speech): string {
  const hour = hourAt(event.endsAt, event.zone, speech);
  const today = wallDay(now, event.zone);
  const day = wallDay(event.endsAt, event.zone);
  const days = daysBetween(today, day);
  const date = shortDay(day, today, speech);
  if (days === 0) return speech.t('todayScreen.endsToday', { ...hour });

  return speech.t(days === TOMORROW ? 'todayScreen.endsTomorrow' : 'todayScreen.endsOn', {
    date,
    ...hour,
  });
}

export interface PanelWords {
  live: string;
  dayOf: string | null;
  place: string | null;
  name: string | null;
  kicker: string | null;
  title: string;
  /** Beside the status: until when, or how far over. */
  until: Status | null;
  lead: CueWords | null;
  ends: string | null;
  status: Status | null;
  next: CueWords | null;
  stops: { key: string; time: string; title: string; state: Panel['stops'][number]['state'] }[];
  stopsSaid: string;
  opens: string;
}

const RAIL = { done: 'railDone', now: 'railNow', next: 'railNext', later: 'railLater' } as const;

export function panelWords(panel: Panel, now: Date, speech: Speech): PanelWords {
  const { t } = speech;
  const { event, leads } = panel;
  const status = statusOf(panel.figure, speech);
  const lead = leads.kind === 'next' ? cueWords(leads.cue, event, now, speech) : null;
  const stops = panel.stops.map(({ key, title, at, state }) => ({
    key,
    title,
    state,
    time: hourAt(at, event.zone, speech).time,
  }));

  return {
    live: t('todayScreen.liveNow'),
    dayOf: panel.dayOf == null ? null : dayOfPill(panel.dayOf, speech),
    place: event.place,
    name: leads.kind === 'event' ? null : event.name,
    kicker: lead == null ? null : t('runView.next'),
    title:
      leads.kind === 'now'
        ? leads.title
        : leads.kind === 'done'
          ? t('night.everything')
          : (lead?.title ?? event.name),
    until:
      leads.kind !== 'now' || (leads.over > 0 && panel.figure?.kind === 'behind')
        ? null
        : untilWords(leads, event, speech),
    lead,
    ends: leads.kind === 'event' ? endsWords(event, now, speech) : null,
    status,
    next: panel.next == null ? null : cueWords(panel.next, event, now, speech),
    stops,
    stopsSaid: stops
      .map(({ time, title, state }) =>
        t('todayScreen.railStop', { time, title, state: t(`todayScreen.${RAIL[state]}`) }),
      )
      .join('; '),
    opens: t(leads.kind === 'event' ? 'todayScreen.openEvent' : 'todayScreen.openRunOfShow'),
  };
}

function untilWords(
  { until, over }: { until: string | null; over: number },
  event: HomeEvent,
  speech: Speech,
): Status | null {
  if (over > 0)
    return {
      words: speech.t('todayScreen.runOver', { count: over }),
      said: speech.t('todayScreen.runOverSaid', { count: over }),
    };
  if (until == null) return null;
  const words = speech.t('todayScreen.runUntil', hourAt(until, event.zone, speech));

  return { words, said: words };
}

export interface FoldedWords {
  name: string | null;
  cue: string;
  end: string | null;
  said: string;
}

export function foldedWords(panel: Panel, now: Date, speech: Speech): FoldedWords {
  const { t, story } = speech;
  const { event, leads } = panel;
  const { name } = event;
  if (leads.kind === 'now') {
    const until = untilWords(leads, event, speech);
    const heard = { event: name, title: leads.title };

    return {
      name,
      cue: t('todayScreen.nowTitle', { title: leads.title }),
      end: until?.words ?? null,
      said:
        until == null
          ? story('nowSaid', heard)
          : leads.over > 0
            ? story('nowOverSaid', { ...heard, over: until.said })
            : story('nowUntilSaid', { ...heard, until: until.said }),
    };
  }
  if (leads.kind === 'next') {
    const { title, when } = cueWords(leads.cue, event, now, speech);
    const status = statusOf(panel.figure, speech);

    return {
      name,
      cue: story('nextUnder', { title }),
      end: status == null ? when : story('whenAndHow', { when, status: status.words }),
      said: story('nextSaid', { event: name, title, when, status: status?.said ?? '' }),
    };
  }
  const live = t('todayScreen.liveName', { name });

  return { name: null, cue: live, end: null, said: live };
}

export const asOfWords = (at: string, event: HomeEvent | null, speech: Speech) =>
  speech.t('offline.asOf', hourAt(at, event?.zone ?? 'Europe/London', speech));
