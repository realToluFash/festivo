import {
  type Groups,
  cityWords,
  creditsUseKey,
  formatDay,
  formatEventClock,
  formatEventDate,
  hostsLine,
  listFormat,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { conditionWords } from '../../kit/whoWords.ts';
import { hourOf, onEarlierDay } from '../guestList/guestListRules.ts';
import type { Message, Written } from './writeFlow.ts';
import {
  type Channel,
  type Check,
  type Condition,
  type Excluded,
  type PageOnly,
  type Plan,
  type Reason,
  type Saved,
  type Standing,
  type To,
  type Totals,
  CHANNELS,
  isBlank,
  hasNoConditionYet,
} from './writeRules.ts';
import { GROUPS } from './writeSample.ts';
import { type Language, type Say, type Speech, noticeWord, story } from './writeWords.ts';

export const DOT = ' · ';

/** Words as they are read, and as a screen reader says them: a pause where the eye has a dot. */
export interface Line {
  shown: string;
  said: string;
}

const paused = (shown: string): Line => ({ shown, said: shown.replaceAll(DOT, '. ') });
const joined = (parts: readonly string[]): Line => ({
  shown: parts.join(DOT),
  said: parts.join('. '),
});

const IN_GROUPS: Groups = new Map(
  Object.entries(GROUPS).map(([id, name]) => [id, { name, deleted: false }]),
);

const STANDING_KEY: Readonly<Record<Standing, string>> = {
  coming: 'eventMessages.coming',
  maybe: 'eventMessages.notSureYet',
  notComing: 'guestList.reply.notComing',
  noReply: 'eventMessages.hasntReplied',
  notYetInvited: 'eventMessages.notYetInvited',
};

const CHANNEL_KEY: Readonly<Record<Channel, string>> = {
  email: 'eventMessages.email',
  sms: 'eventMessages.sms',
  whatsapp: 'eventMessages.whatsApp',
};

const REASON_KEY: Readonly<Record<Reason, string>> = {
  noEmail: 'eventMessages.noEmail',
  emailStopped: 'eventMessages.unsubscribed',
  noMobile: 'briefing.noMobile',
  notAgreed: 'eventMessages.hasNotAgreedWhatsApp',
  noEmailOrPhone: 'eventMessages.who.noEmailOrPhone',
};

export function reachedSaid(
  t: Say,
  { reached, people, onItsWay }: Pick<Message, 'reached' | 'people' | 'onItsWay'>,
): string {
  return t(onItsWay ? 'eventMessages.reachedSoFar' : 'eventMessages.reached', {
    count: reached,
    total: people,
  });
}

export function presetWord(t: Say, preset: 'all' | Standing): string {
  return t(preset === 'all' ? 'eventMessages.allGuests' : STANDING_KEY[preset]);
}

export function channelWord(t: Say, channel: Channel): string {
  return t(CHANNEL_KEY[channel]);
}

export function guestCount(t: Say, count: number): string {
  return t('eventMessages.guests', { count });
}

type Read = Pick<Speech, 't' | 'locale'>;

/** Keeps the day's number with its month, and the hour with its "at" or "à". */
const heldTogether = (words: string): string =>
  words.replace(/(\d) (?=\p{L})/gu, '$1\u00a0').replace(/ (at|à) (?=\d)/gu, ' $1\u00a0');

/** How many an audience is, with when it was last counted while it cannot be counted again: the day too, unless it was today. */
export function countLine(
  { t, locale }: Read,
  count: number,
  asOf: string | null,
): { shown: readonly string[]; said: string } {
  const guests = guestCount(t, count);
  if (asOf == null) return { shown: [guests], said: guests };
  const values = { guestCount: guests, time: hourOf(asOf) };
  if (!onEarlierDay(asOf))
    return {
      shown: story(t, 'countedAt', values).split(DOT),
      said: story(t, 'countedAtSaid', values),
    };
  const [counted = '', ...on] = story(t, 'countedOn', {
    ...values,
    day: formatDay(asOf, locale),
  }).split(DOT);
  const day = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  return {
    shown: [counted, ...on.map(heldTogether)],
    said: story(t, 'countedOnSaid', { ...values, day: day.format(new Date(asOf)) }),
  };
}

/** What the band says, as the name of the way to it. */
export function offlineName({ t, locale }: Read, asOf: string): string {
  const time = hourOf(asOf);

  return onEarlierDay(asOf)
    ? story(t, 'offlineOn', { day: formatDay(asOf, locale), time })
    : story(t, 'offlineAt', { time });
}

/** Facts that end in a day are too long to go to a line each, so they run on as one, the last dot held to what follows it. */
export function runOn(facts: readonly string[], asOf: string | null): readonly string[] {
  if (asOf == null || !onEarlierDay(asOf) || facts.length < 2) return facts;

  return [`${facts.slice(0, -1).join(DOT)} ·\u00a0${facts.at(-1) ?? ''}`];
}

export function totalsLine(t: Say, totals: Totals): string {
  return `${guestCount(t, totals.guests)}, ${story(t, 'people', { count: totals.people })}`;
}

export function conditionLine(t: Say, condition: Condition): string {
  if (condition.type === 'mealPending') return story(t, 'mealPending');

  return conditionWords(condition, IN_GROUPS, t as unknown as TFunction);
}

export function conditionsOfSaved(saved: Saved): readonly Condition[] {
  return saved.conditions.map((one) =>
    one.type === 'inGroup' ? { type: one.type, groupId: one.groupId } : one,
  );
}

export function chipWord(t: Say, to: To, saved: readonly Saved[]): string {
  if (to.kind === 'preset') return presetWord(t, to.preset);
  if (to.kind === 'chosen') return t('eventMessages.chooseGuests');

  return (
    (to.kind === 'saved' ? saved.find((one) => one.id === to.id)?.name : null) ?? story(t, 'filter')
  );
}

export function toOne(t: Say, name: string): string {
  return t('tellGuests.toName', { name });
}

/** Who a message is to, in full: one ticked guest by name, several by how many, and a filter by its conditions. */
export function toLine(t: Say, to: To, saved: readonly Saved[], one: string | null = null): Line {
  if (one != null) return { shown: toOne(t, one), said: toOne(t, one) };
  if (to.kind === 'chosen') return paused(story(t, 'toSelected', { count: new Set(to.ids).size }));
  if (to.kind === 'filter' && !hasNoConditionYet(to)) {
    const { shown, said } = joined(to.conditions.map((one) => conditionLine(t, one)));

    return {
      shown: story(t, 'toMatching', { conditions: shown }),
      said: story(t, 'toMatching', { conditions: said }),
    };
  }

  return paused(t('eventMessages.toAudience', { audience: chipWord(t, to, saved) }));
}

/** Under the box's title while To is out of sight: short enough for a phone's bar. The count and its time are parts of their own, as it may take two lines. */
export function barLine(
  { t, locale }: Read,
  to: To,
  saved: readonly Saved[],
  /** Null where its host may not know it. */
  count: number | null,
  one: string | null = null,
  asOf: string | null = null,
): readonly string[] {
  if (one != null) return [toOne(t, one)];
  if (count == null)
    return [to.kind === 'filter' ? story(t, 'toFilter') : toLine(t, to, saved).shown];
  const [guests = '', ...time] = countLine({ t, locale }, count, asOf).shown;
  if (to.kind === 'chosen') return [story(t, 'toTicked', { count })];
  if (to.kind === 'filter')
    return hasNoConditionYet(to)
      ? [story(t, 'toFilter')]
      : [story(t, 'toFiltered', { count }), ...time];
  const words =
    to.kind === 'preset' && to.preset === 'all'
      ? story(t, 'toAll', { guestCount: guests })
      : story(t, 'toNamed', { audience: chipWord(t, to, saved), guestCount: guests });

  const at = words.lastIndexOf(DOT);

  return [words.slice(0, at), words.slice(at + DOT.length), ...time];
}

/** Over the check's heading. A title of spaces is no title. */
export function contextLine(
  t: Say,
  written: Written,
  saved: readonly Saved[],
  one: string | null = null,
): Line {
  const to = toLine(t, written.to, saved, one);
  if (isBlank(written.title)) return to;

  return { shown: `${written.title}${DOT}${to.shown}`, said: `${written.title}. ${to.said}` };
}

export function channelsInOrder(channels: readonly Channel[]): readonly Channel[] {
  return CHANNELS.filter((one) => channels.includes(one));
}

function list(locale: string, words: readonly string[]): string {
  return listFormat(locale, { type: 'conjunction' }).format(words);
}

export function channelNames({ t, locale }: Speech, channels: readonly Channel[]): string {
  return channels.length === 0
    ? story(t, 'pageOnlyAlone')
    : list(
        locale,
        channelsInOrder(channels).map((one) => channelWord(t, one)),
      );
}

export function deliveryLine(
  { t, locale }: Speech,
  channels: readonly Channel[],
  alone = false,
): string {
  if (channels.length === 0) return story(t, alone ? 'onTheirPage' : 'onPage');
  const named = { email: 'Email', sms: 'Sms', whatsapp: 'WhatsApp' } as const;

  return story(t, alone ? 'onTheirPageWith' : 'onPageWith', {
    channels: list(
      locale,
      channelsInOrder(channels).map((one) => t(`eventMessages.answerChannel${named[one]}`)),
    ),
  });
}

export function excludedLine({ t, locale }: Speech, excluded: Excluded): string | null {
  const parts = [
    excluded.noMobile > 0 ? t('eventMessages.noMobile', { count: excluded.noMobile }) : null,
    excluded.notAgreed > 0
      ? t('eventMessages.notAgreedWhatsApp', { count: excluded.notAgreed })
      : null,
  ].filter((part) => part != null);

  return parts.length === 0 ? null : list(locale, parts);
}

export function plannedLines(
  speech: Speech,
  plan: Plan,
  channels: readonly Channel[],
  excluded: Excluded,
): readonly Line[] {
  const { t } = speech;
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');
  if (!sms && !whatsApp) return [];
  const why = excludedLine(speech, excluded);
  if (sms && whatsApp)
    return [
      paused(
        story(t, 'byBoth', {
          smsCount: plan.sms.length,
          whatsAppCount: plan.whatsapp.length,
        }),
      ),
      ...(why == null ? [] : [paused(why)]),
    ];
  const planned = story(t, sms ? 'bySms' : 'byWhatsApp', {
    count: sms ? plan.sms.length : plan.whatsapp.length,
    total: plan.people,
  });

  return [joined(why == null ? [planned] : [planned, why])];
}

export function explanation(
  speech: Speech,
  channels: readonly Channel[],
  check: Check,
  alone = false,
): string {
  const { t, locale } = speech;
  if (check.nobodyYet) return deliveryLine(speech, [], alone);
  const by = { email: 'byEmail', sms: 'bySms', whatsapp: 'byWhatsApp' } as const;
  const named = (ways: readonly Channel[]) => ({
    channels: list(
      locale,
      channelsInOrder(ways).map((one) => t(`eventMessages.${by[one]}`)),
    ),
  });
  if (alone) {
    const reached = channels.filter((one) => check.plan[one].length > 0);
    const told =
      reached.length === 0
        ? story(t, 'notToldOnTheirPage')
        : story(t, 'toldOnTheirPage', named(reached));

    return `${story(t, 'goesOnTheirPage')} ${told}`;
  }
  const told =
    channels.length === 0
      ? t('eventMessages.nobodyTold')
      : t('eventMessages.toldThere', named(channels));

  return `${t('eventMessages.goesOnPage')} ${told}`;
}

export interface CheckRow {
  mark: 'email' | 'sms' | 'whatsapp' | 'page';
  words: string;
  count: string;
  said: string;
  under: string | null;
}

/** A word with a hyphen goes whole to the next line, as e-mail does. */
export function unbroken(words: string): string {
  return words.replaceAll('-', '-\u2060');
}

function counted(mark: CheckRow['mark'], words: string, under: string | null): CheckRow {
  const at = words.lastIndexOf(DOT);

  return {
    mark,
    words: unbroken(words.slice(0, at)),
    count: words.slice(at + DOT.length),
    said: words.replace(DOT, '. '),
    under,
  };
}

export function checkRows(
  speech: Speech,
  { plan }: Check,
  channels: readonly Channel[],
  excluded: Excluded,
  alone = false,
): readonly CheckRow[] {
  const { t, locale } = speech;
  if (channels.length === 0) return [];
  const pageOnly =
    plan.pageOnly.length > 0
      ? [
          counted(
            'page',
            story(t, alone ? 'theirPageOnly' : 'pageOnly', { count: plan.pageOnly.length }),
            null,
          ),
        ]
      : [];
  if (!channels.includes('sms') && !channels.includes('whatsapp'))
    return [
      counted(
        'email',
        story(t, alone ? 'theirPageAndEmail' : 'pageAndEmail', { count: plan.email.length }),
        null,
      ),
      ...pageOnly,
    ];
  const figure = new Intl.NumberFormat(locale);
  const why = channels.includes('email') ? excludedLine(speech, excluded) : null;
  const both = channels.includes('sms') && channels.includes('whatsapp');
  const under = (channel: Channel) => {
    if (channel === 'email') return null;
    if (!both) return why;

    return channel === 'sms' && plan.insteadOfSms > 0
      ? t('eventMessages.insteadOfSms', { count: plan.insteadOfSms })
      : null;
  };

  return [
    ...channelsInOrder(channels).map((channel) =>
      counted(
        channel,
        `${channelWord(t, channel)}${DOT}${figure.format(plan[channel].length)}`,
        under(channel),
      ),
    ),
    ...pageOnly,
  ];
}

export function reasonLine(t: Say, { person, reasons }: PageOnly): Line {
  return joined([person.name, ...reasons.map((reason) => t(REASON_KEY[reason]))]);
}

export function reasonWord(t: Say, reason: Reason): string {
  return t(REASON_KEY[reason]);
}

export interface CreditWords {
  credits: string | null;
  email: string | null;
  waits: string | null;
}

/** What the credits stretch to where some notices wait: how many by each paid way. */
function coversWords({ t, locale }: Speech, credits: number, sms: number, whatsApp: number) {
  const covered = [
    sms > 0 ? story(t, 'coveredSms', { count: sms }) : null,
    whatsApp > 0 ? story(t, 'coveredWhatsApp', { count: whatsApp }) : null,
  ].filter((part) => part != null);

  return story(t, 'covers', {
    count: credits,
    coveredNotices: listFormat(locale, { style: 'long', type: 'conjunction' }).format(covered),
  });
}

export function creditWords(
  speech: Speech,
  check: Check,
  channels: readonly Channel[],
): CreditWords {
  const { t } = speech;
  if (channels.length === 0) return { credits: null, email: null, waits: null };
  if (!channels.includes('sms') && !channels.includes('whatsapp'))
    return { credits: t('eventMessages.emailNoCredits'), email: null, waits: null };
  const { coverage, after, smsWaits, whatsAppWaits } = check;
  const waiting = coverage.waits.length > 0;
  const told = (channel: Channel) =>
    coverage.goes.filter((notice) => notice.channel === channel).length;
  const uses =
    coverage.used === 0
      ? null
      : waiting
        ? coversWords(speech, coverage.used, told('sms'), told('whatsapp'))
        : t(
            `eventMessages.${creditsUseKey(
              {
                toldByTexts: told('sms'),
                textsHeld: smsWaits,
                toldByWhatsApp: told('whatsapp'),
                whatsAppHeld: whatsAppWaits,
              },
              channels,
            )}`,
            { count: coverage.used },
          );
  const waits = [
    whatsAppWaits > 0 ? t('eventMessages.whatsAppHeld', { count: whatsAppWaits }) : null,
    smsWaits > 0 ? t('eventMessages.smsHeld', { count: smsWaits }) : null,
    check.nobodyYet ? story(t, 'nobodyYet') : null,
  ].filter((part) => part != null);

  return {
    credits:
      uses == null || waiting
        ? uses
        : `${uses} ${t('eventMessages.creditsAfter', { count: after })}`,
    email: check.emailGoes ? t('eventMessages.emailEitherWay') : null,
    waits: waits.length === 0 ? null : waits.join(' '),
  };
}

export function laterDate({ locale, event }: Speech, at: string): string {
  return formatEventDate(at, event.zone, locale, false);
}

/** The event a sheet or a question is about: its name and first day, the day never split and the dot never first on a line. */
export function eventLine(speech: Speech): string {
  const { name, startsAt } = speech.event;

  return `${name}\u00a0· ${laterDate(speech, startsAt).replaceAll(' ', '\u00a0')}`;
}

export function laterTime({ locale, event }: Speech, at: string): string {
  return formatEventClock(at, event.zone, locale);
}

const CITY: Readonly<Record<Language, string>> = {
  en: 'London',
  es: 'Londres',
  fr: 'Londres',
  pt: 'Londres',
};

export function cityTimeLine({ t, language, event }: Speech): string {
  return t('eventMessages.cityTime', cityWords(CITY[language], language, event.zone));
}

export function goesWhen(speech: Speech, at: string): string {
  return `${laterDate(speech, at)}, ${laterTime(speech, at)} ${cityTimeLine(speech)}`;
}

/** A scheduled message's own line: when, then what is worked out again, which speaks of credits only for a paid channel. */
export function goesLines(speech: Speech, at: string, channels: readonly Channel[]) {
  const { t } = speech;

  return {
    when: story(t, 'goes', { when: goesWhen(speech, at) }),
    then: againLine(t, channels),
  };
}

export function againLine(t: Say, channels: readonly Channel[]): string {
  return channels.includes('sms') || channels.includes('whatsapp')
    ? t('eventMessages.laterWorkedOut')
    : story(t, 'checksAgain');
}

/** Who a message in the list is to. How many were ticked is said in the check alone, as the count stands beside it here. */
export function rowTo(t: Say, to: To, saved: readonly Saved[]): Line {
  return to.kind === 'chosen' ? paused(t('eventMessages.toChosen')) : toLine(t, to, saved);
}

export function headLine({ t, locale }: Speech, message: Message, saved: readonly Saved[]): Line {
  const { written, people, state, told } = message;
  const to = rowTo(t, written.to, saved);
  if (state === 'scheduled') return joinedTo(to, [t('eventMessages.scheduled')]);
  if (state === 'counting') {
    const lead = t('eventMessages.toAudience', { audience: '' }).trim();
    const values = { audience: '', guestCount: guestCount(t, people) };
    const rest = (key: 'counting' | 'countingSaid') =>
      story(t, key, values).slice(lead.length).trimStart();

    return {
      shown: `${to.shown} ${rest('counting')}`,
      said: `${to.said}${rest('countingSaid')}`,
    };
  }
  const page =
    told.length === 0
      ? t('eventMessages.headOnTheirPage', { count: people })
      : t('eventMessages.headToldBy', {
          count: people,
          channels: list(
            locale,
            told.map((one) => channelWord(t, one)),
          ),
        });

  return joinedTo(to, [new Intl.NumberFormat(locale).format(people), ...page.split(DOT)]);
}

function joinedTo(to: Line, parts: readonly string[]): Line {
  return { shown: [to.shown, ...parts].join(DOT), said: [to.said, ...parts].join('. ') };
}

export function draftLine(
  { t, locale }: Read,
  written: Written,
  people: number | null,
  saved: readonly Saved[],
  alone: string | null = null,
): Line {
  const unsent = t('eventMessages.notSentYet');
  const to = alone == null ? rowTo(t, written.to, saved) : paused(toOne(t, alone));
  const count =
    alone == null && people != null && !hasNoConditionYet(written.to)
      ? [guestCount(t, people)]
      : [];

  return {
    shown: [to.shown, ...count, unsent].join(DOT),
    said: `${[to.said, ...count].join(', ')}. ${unsent.charAt(0).toLocaleUpperCase(locale)}${unsent.slice(1)}.`,
  };
}

export function titleOr(t: Say, title: string): string {
  return isBlank(title) ? t('eventMessages.newMessage') : title;
}

export interface Asked {
  title: string;
  line: string;
}

/** By the title and the time that are saved: neither answer changes the time. */
export function leaveQuestion(speech: Speech, { written, goesAt }: Message): Asked {
  const { t } = speech;
  const at = goesAt ?? '';

  return {
    title: isBlank(written.title)
      ? story(t, 'saveChanges')
      : story(t, 'saveChangesTo', { subject: written.title }),
    line: story(t, 'goesEitherWay', { date: laterDate(speech, at), time: laterTime(speech, at) }),
  };
}

export function cancelQuestion(t: Say, { written }: Message): Asked {
  return {
    title: t('eventMessages.cancelSubject', { subject: titleOr(t, written.title) }),
    line: t('eventMessages.cancelLine'),
  };
}

/** The email notice, in the guest's language whoever is reading. */
export function noticeWords({ t, locale, event }: Speech, greeting: string, organisation: string) {
  const values = {
    event: event.name,
    hosts: hostsLine(event.hosts, locale),
    greeting,
    organisation,
  };

  return {
    subject: noticeWord(t, 'subject', values),
    dear: noticeWord(t, 'dear', values),
    body: noticeWord(t, 'body', values),
    button: noticeWord(t, 'button'),
  };
}
