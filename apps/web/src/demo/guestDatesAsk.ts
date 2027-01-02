/** sc-219127 on the guest page: a Coming guest told of new dates is asked if they can still come. */
import { type DaySpan, oneDay } from './daySpan.ts';
import type { Answer, Lang, Visit } from './guest.ts';
import type { EventDates } from './guestDates.ts';
import { DATE_WORDS } from './guestDatesWords.ts';
import { closedKitchen } from './guestKitchen.ts';
import type { DemoLink } from './settings.ts';

export type DateAnswer = 'still' | 'cant';

export interface DateAsk {
  agreed: DaySpan;
  current: DaySpan;
  busy: DateAnswer | null;
  /** The answer the page could not confirm as saved, which Try again sends once more. */
  unconfirmed: DateAnswer | null;
  /** The 409: the dates changed under the answer, and this is the question about the dates now. */
  movedAgain: boolean;
}

export type DatesSaid = 'thanks' | 'movedAgain' | 'started' | null;

/** What the next press meets, once: `&answer=` in the address. */
export const ANSWER_FAILS = ['net', 'moved', 'movedUntold', 'started'] as const;
export type AnswerFail = (typeof ANSWER_FAILS)[number];

export function isAnswerFail(value: string | null): value is AnswerFail {
  return value != null && (ANSWER_FAILS as readonly string[]).includes(value);
}

export const AGREED: DaySpan = { first: '2026-11-05', last: '2026-11-07' };
export const MOVED: DaySpan = { first: '2026-11-13', last: '2026-11-15' };
export const MOVED_AGAIN: DaySpan = { first: '2026-11-20', last: '2026-11-22' };
/** The event on those days, evening to evening, for the cover and the details (sc-219529). */
function eventOn({ first, last }: DaySpan): EventDates {
  return { startsAt: `${first}T18:00:00Z`, endsAt: `${last}T23:00:00Z`, timeZone: 'Europe/London' };
}

export function asks(agreed: DaySpan, current: DaySpan, more: Partial<DateAsk> = {}): DateAsk {
  return { agreed, current, busy: null, unconfirmed: null, movedAgain: false, ...more };
}

export function dateAsked(visit: Visit): DateAsk | null {
  const { datesAsk, view, recorded, phase, started } = visit;

  return datesAsk != null &&
    recorded?.answer === 'coming' &&
    phase === 'live' &&
    !started &&
    (view.kind === 'recorded' || view.kind === 'closed')
    ? datesAsk
    : null;
}

/** Any answer the guest sends is for the dates as they are now, so it settles the question (AC). */
export function afterDates(was: Visit, answer: Answer): Partial<Visit> {
  if (was.datesAsk == null) return { datesSaid: null };

  return {
    datesAsk: null,
    datesSaid: answer === 'coming' ? 'thanks' : null,
    datesNow: was.datesAsk.current,
  };
}

export function pressed(was: Visit, answer: DateAnswer): Partial<Visit> {
  return was.datesAsk == null || was.datesAsk.busy != null
    ? {}
    : { datesAsk: { ...was.datesAsk, busy: answer, unconfirmed: null, movedAgain: false } };
}

const dayOfNow = (visit: Visit): string => visit.now.slice(0, 10);

/** A saved answer: a kept yes leaves the first reply as it was; Can't come is the ordinary Not coming, dated today. */
export function answered(was: Visit, answer: DateAnswer): Partial<Visit> {
  if (was.datesAsk == null) return {};
  if (answer === 'still')
    return { datesAsk: null, datesNow: was.datesAsk.current, datesSaid: 'thanks' };

  return {
    datesAsk: null,
    datesNow: was.datesAsk.current,
    datesSaid: null,
    recorded: { answer: 'notComing', on: dayOfNow(was) },
    view: was.view.kind === 'closed' ? was.view : { kind: 'recorded', same: false },
  };
}

export function failed(was: Visit, answer: DateAnswer, fail: AnswerFail): Partial<Visit> {
  if (was.datesAsk == null) return {};
  switch (fail) {
    case 'net':
      return { datesAsk: { ...was.datesAsk, busy: null, unconfirmed: answer } };
    case 'moved':
      return {
        datesAsk: asks(was.datesAsk.agreed, MOVED_AGAIN, { movedAgain: true }),
        dates: eventOn(MOVED_AGAIN),
      };
    case 'movedUntold':
      return {
        datesAsk: null,
        datesNow: MOVED_AGAIN,
        datesSaid: 'movedAgain',
        dates: eventOn(MOVED_AGAIN),
      };
    case 'started':
      return { datesAsk: null, datesSaid: 'started', started: true, view: { kind: 'closed' } };
  }
}

export function focusAfter(answer: DateAnswer, fail: AnswerFail | null): string {
  if (fail === 'net') return 'datesRetry';
  if (fail === 'moved') return 'datesHead';
  if (fail != null) return 'datesSaid';

  return answer === 'still' ? 'datesSaid' : 'greeting';
}

type Slots = Readonly<Record<string, string | number>>;

export function filledDates(words: string, slots: Slots): string {
  return words.replaceAll(/\{\{(\w+)\}\}/gu, (whole, slot: string) => String(slots[slot] ?? whole));
}

export function dateWords(lang: Lang, ask: DateAsk) {
  const words = DATE_WORDS[lang];
  const now = oneDay(ask.current) ? 'one' : 'many';
  const was = oneDay(ask.agreed) ? 'one' : 'many';

  return {
    question: words.question[now],
    current: words.current[now],
    previous: words.previous[was],
    movedAgain: words.movedAgain[now],
  };
}

/** Nothing for a guest coming alone; one companion is said without a number (l10n, #219515). */
export function companionWords(lang: Lang, companions: number): string | null {
  const words = DATE_WORDS[lang];

  if (companions <= 0) return null;
  if (companions === 1) return words.companionOne;

  return filledDates(words.companions, {
    count: new Intl.NumberFormat(lang).format(companions),
  });
}

const COMING = { answer: 'coming', on: '2026-10-20' } as const;
const RECORDED = { view: { kind: 'recorded', same: false } } as const;
const CLOSED = { now: '2026-11-02T10:00:00Z', view: { kind: 'closed' } } as const;
const ASKED = {
  recorded: COMING,
  ...RECORDED,
  datesAsk: asks(AGREED, MOVED),
  dates: eventOn(MOVED),
} as const;
const ONE_WAS: DaySpan = { first: '2026-11-05', last: '2026-11-05' };
const ONE_NOW: DaySpan = { first: '2026-11-13', last: '2026-11-13' };
const ONE_MORE_DAY: DaySpan = { first: AGREED.first, last: '2026-11-08' };

export const GUEST_DATES_ASK_STATES = {
  datesAsked: { name: 'The dates have changed, before Reply by', starts: ASKED },
  datesAlone: { name: 'A guest with no companion', starts: { ...ASKED, companionsComing: 0 } },
  datesOneCompanion: {
    name: 'A guest with one companion',
    starts: { ...ASKED, companionsComing: 1 },
  },
  datesOneDay: {
    name: 'An event of one day, moved to another',
    starts: { ...ASKED, dates: eventOn(ONE_NOW), datesAsk: asks(ONE_WAS, ONE_NOW) },
  },
  datesDayToRange: {
    name: 'One day that became three: each date has its own label',
    starts: { ...ASKED, datesAsk: asks(ONE_WAS, MOVED) },
  },
  datesLastDay: {
    name: 'Only the last day moved',
    starts: {
      ...ASKED,
      dates: eventOn(ONE_MORE_DAY),
      datesAsk: asks(AGREED, ONE_MORE_DAY),
    },
  },
  datesAfterReplyBy: { name: 'After Reply by', starts: { ...ASKED, ...CLOSED } },
  datesRepliesClosed: {
    name: 'After Close replies now',
    starts: { ...ASKED, ...CLOSED, replyBy: null },
  },
  datesKitchenSaved: {
    name: 'After Reply by, the kitchen needs saved',
    starts: { ...ASKED, ...CLOSED, kitchen: closedKitchen(2, '2026-10-20', { saved: true }) },
  },
  datesOnTheDay: {
    name: 'On the event’s day, before the start: after the door code',
    starts: { ...ASKED, ...CLOSED, now: '2026-11-13T09:00:00Z', day: 'onTheDay' },
  },
  datesSending: {
    name: 'Sending Still coming',
    starts: { ...ASKED, datesAsk: asks(AGREED, MOVED, { busy: 'still' }), want: 'datesStill' },
  },
  datesConfirmed: {
    name: 'Still coming, saved: the thank-you, once',
    starts: {
      ...ASKED,
      datesAsk: null,
      datesNow: MOVED,
      datesSaid: 'thanks',
      want: 'datesSaid',
    },
  },
  datesDeclined: {
    name: 'Can’t come, saved: the ordinary Not coming',
    starts: {
      ...ASKED,
      datesAsk: null,
      recorded: { answer: 'notComing', on: '2026-10-27' },
      want: 'greeting',
    },
  },
  datesDeclinedClosed: {
    name: 'Can’t come, saved after Reply by',
    starts: {
      ...ASKED,
      ...CLOSED,
      datesAsk: null,
      recorded: { answer: 'notComing', on: '2026-11-02' },
      want: 'greeting',
    },
  },
  datesUnconfirmed: {
    name: 'Still coming, not confirmed as saved: Try again',
    starts: {
      ...ASKED,
      datesAsk: asks(AGREED, MOVED, { unconfirmed: 'still' }),
      want: 'datesRetry',
    },
  },
  datesUnconfirmedCant: {
    name: 'Can’t come, not confirmed as saved: Try again',
    starts: {
      ...ASKED,
      datesAsk: asks(AGREED, MOVED, { unconfirmed: 'cant' }),
      want: 'datesRetry',
    },
  },
  datesMovedAgain: {
    name: 'The dates changed again (409), and the host has told them',
    starts: {
      ...ASKED,
      dates: eventOn(MOVED_AGAIN),
      datesAsk: asks(AGREED, MOVED_AGAIN, { movedAgain: true }),
      want: 'datesHead',
    },
  },
  datesMovedUntold: {
    name: 'The dates changed again (409), and the host has not told them yet',
    starts: {
      ...ASKED,
      dates: eventOn(MOVED_AGAIN),
      datesAsk: null,
      datesNow: MOVED_AGAIN,
      datesSaid: 'movedAgain',
      want: 'datesSaid',
    },
  },
  datesStarted: {
    name: 'The event started before the answer arrived (409)',
    starts: {
      ...ASKED,
      ...CLOSED,
      now: '2026-11-13T18:05:00Z',
      datesAsk: null,
      datesSaid: 'started',
      started: true,
      want: 'datesSaid',
    },
  },
  datesSpanish: { name: 'In Spanish, after Reply by', starts: { ...ASKED, ...CLOSED, lang: 'es' } },
  datesFrench: { name: 'In French, after Reply by', starts: { ...ASKED, ...CLOSED, lang: 'fr' } },
  datesPortuguese: {
    name: 'In Portuguese, after Reply by',
    starts: { ...ASKED, ...CLOSED, lang: 'pt' },
  },
} satisfies Record<string, { name: string; starts: Partial<Visit> }>;

export type GuestDatesAskState = keyof typeof GUEST_DATES_ASK_STATES;

export function isGuestDatesAskState(value: string | null): value is GuestDatesAskState {
  return value != null && Object.hasOwn(GUEST_DATES_ASK_STATES, value);
}

export function guestDatesAskStarts(state: GuestDatesAskState): Partial<Visit> {
  return GUEST_DATES_ASK_STATES[state].starts as Partial<Visit>;
}

const FAIL_NAMES: Record<AnswerFail, string> = {
  net: 'The first press is not confirmed, Try again goes through',
  moved: 'The first press meets new dates the host has told them of',
  movedUntold: 'The first press meets new dates the host has not told them of',
  started: 'The first press arrives after the event started',
};

export const GUEST_DATES_ASK_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The question, and what comes back',
    states: (Object.keys(GUEST_DATES_ASK_STATES) as GuestDatesAskState[]).map((state) => ({
      to: `/demo/guest?state=${state}`,
      name: GUEST_DATES_ASK_STATES[state].name,
    })),
  },
  {
    name: 'Press an answer and it fails the first time',
    states: ANSWER_FAILS.map((fail) => ({
      to: `/demo/guest?state=datesAsked&answer=${fail}`,
      name: FAIL_NAMES[fail],
    })),
  },
];
