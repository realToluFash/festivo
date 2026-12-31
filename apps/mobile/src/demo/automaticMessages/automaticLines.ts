import { formatWallClock, formatWallDay, listFormat } from '@soirely/domain';

import { savedLine } from '../replyBy/replyByLines.ts';
import { speechIn } from '../replyBy/replyByWords.ts';
import type { Channel } from '../writeToGuests/writeRules.ts';
import { TEXT_CLOSES, TEXT_OPENS } from './automaticPreview.ts';
import {
  type Counted,
  type Estimate,
  type Next,
  type Reach,
  type Trouble,
  type Warning,
  messageOf,
} from './automaticPaid.ts';
import {
  type Message,
  type Paid,
  SEND_AT,
  type SavedAsk,
  type Setup,
  type Switch,
  type Timing,
} from './automaticRules.ts';
import { type Language, type Say, type Speech, type StoryKey, story } from './automaticWords.ts';

const NAME: Readonly<Record<Switch, string>> = {
  reminders: 'eventMessages.automatic.reminders',
  before: 'eventMessages.automatic.before',
  remindersSms: 'eventMessages.automatic.remindersTexts',
  remindersWhatsApp: 'eventMessages.automatic.remindersWhatsApp',
  beforeTexts: 'eventMessages.automatic.beforeTexts',
};

export const nameOf = (t: Say, key: Switch): string => t(NAME[key]);

export const dayWords = ({ locale }: Speech, day: string): string => formatWallDay(day, locale);

export const sendTime = ({ locale }: Speech): string => formatWallClock(SEND_AT, locale);

export const guestsWords = (t: Say, count: number): string => t('eventMessages.guests', { count });

export function timingWords(speech: Speech, timing: Timing): { line: string; under?: string } {
  const { t } = speech;
  if (timing === 'dayBefore') return { line: story(t, 'dayBefore', { time: sendTime(speech) }) };
  const line = story(t, timing);

  return timing === 'follow3' || timing === 'follow14'
    ? { line, under: story(t, 'onlyNotSure') }
    : { line };
}

export const waitingWords = (t: Say, count: number): string =>
  count === 0 ? story(t, 'noneWaiting') : story(t, 'waiting', { count });

export function summaryWords(speech: Speech, line: Next): string {
  const { t } = speech;
  const date = dayWords(speech, line.day);
  if (line.kind === 'short') return story(t, 'creditsRow', { date });
  if (line.kind === 'next') return story(t, 'nextOn', { date });

  return line.kind === 'requested'
    ? story(t, 'requestedNext', { count: line.count, date })
    : story(t, 'sentOn', { date });
}

const dated =
  (key: string) =>
  (speech: Speech, { day, count }: SavedAsk) =>
    speech.t(key, { count, date: dayWords(speech, day) });

export const closedWords = (speech: Speech, day: string): string =>
  speech.t('guestList.repliesClosedOn', { date: dayWords(speech, day) });

export const nextWords = dated('eventMessages.automatic.next');
export const savedWords = dated('eventMessages.automatic.savedAsk');

export const sentWords = (speech: Speech, { day }: Reach): string =>
  story(speech.t, 'sentOn', { date: dayWords(speech, day) });

const CHANNEL = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

export const channelWords = (t: Say, channel: Channel): string =>
  t(`eventMessages.${CHANNEL[channel]}`);

export const channelsWords = ({ t, locale }: Speech, by: readonly Channel[]): string =>
  listFormat(locale, { style: 'long', type: 'conjunction' }).format(
    by.map((channel) => channelWords(t, channel)),
  );

export const reachWords = (t: Say, { reached, total }: Counted | Reach): string =>
  t('eventMessages.reached', { count: reached, total });

export function warningWords(speech: Speech, warning: Warning) {
  const { t } = speech;

  return {
    title: t('eventMessages.creditsWarning.title', { message: nameOf(t, warning.message) }),
    text: t('eventMessages.creditsWarning.text', {
      count: warning.credits,
      date: dayWords(speech, warning.day),
    }),
  };
}

export function estimateWords(t: Say, estimate: Estimate): string | null {
  if (estimate.state === 'loading') return t('briefing.working');
  if (estimate.state === 'unavailable') return t('eventMessages.automatic.creditsUnavailable');

  return estimate.credits === 0
    ? null
    : t('eventMessages.automatic.credits', { count: estimate.credits });
}

export const troubleWords = (t: Say, trouble: Trouble): string =>
  trouble === 'notSaved' ? t('eventMute.notSaved') : story(t, trouble);

export function questionTitle(t: Say, message: Message): string {
  return message === 'reminders'
    ? story(t, 'offReminders')
    : t('eventMessages.automatic.beforeTitle');
}

export const staysWords = (t: Say, message: Message): string =>
  story(t, message === 'before' ? 'beforeStays' : 'remindersStay');

/** The paragraphs under When it goes, before its Delivery rules row. */
export function whenItGoes(speech: Speech, setup: Setup, message: Message): string[] {
  const { t, locale } = speech;
  const time = sendTime(speech);
  if (message === 'before')
    return [
      story(t, 'whenBefore', {
        time,
        windowStart: formatWallClock(`0${TEXT_OPENS}:00`, locale),
        windowEnd: formatWallClock(`${TEXT_CLOSES}:00`, locale),
      }),
    ];

  return [
    setup.replyBy == null
      ? t('eventMessages.automatic.remindersWhenNoDate')
      : t('eventMessages.automatic.remindersWhen'),
    t('eventMessages.automatic.limit'),
    t('eventMessages.automatic.time', { time }),
  ];
}

export function rulesWords(t: Say, message: Message): string {
  const key: StoryKey = message === 'reminders' ? 'rulesReminders' : 'rulesBefore';

  return story(t, key);
}

export const previewSaid = (t: Say, message: Message): string =>
  story(t, 'previewSaid', { message: nameOf(t, message) });

export const channelsSaid = (t: Say, message: Message, waiting: number): string =>
  story(t, 'channelsSaid', {
    message: nameOf(t, message),
    waiting: waitingWords(t, waiting),
  });

const NOT_ALLOWED: Readonly<Partial<Record<Paid, StoryKey>>> = {
  remindersSms: 'smsNotAllowed',
  remindersWhatsApp: 'whatsAppNotAllowed',
};

/** Under its message's Channels: which paid option did not save, and what it is still set to. A role that may not change it is not told to try again. */
export function unsavedWords(t: Say, paid: Paid, on: boolean, trouble: Trouble): string {
  const refused = trouble === 'notAllowed' && !on ? NOT_ALLOWED[paid] : undefined;

  return refused != null
    ? story(t, refused)
    : story(t, on ? 'stillOn' : 'stillOff', { option: nameOf(t, paid) });
}

/** The same, away from its card. */
export const noticeWords = (t: Say, paid: Paid, on: boolean): string =>
  story(t, on ? 'noticeOn' : 'noticeOff', {
    message: nameOf(t, messageOf(paid)),
    option: nameOf(t, paid),
  });

export const switchSaid = (t: Say, key: Switch, trouble?: Trouble): string =>
  trouble == null ? nameOf(t, key) : `${nameOf(t, key)}, ${troubleWords(t, trouble)}`;

/** What a save came to, with the state the switch is left in where it failed. */
export function landedSaid(t: Say, key: Switch, on: boolean, trouble: Trouble | null): string {
  const now = t(`eventMessages.automatic.${on ? 'isOn' : 'isOff'}`, { name: nameOf(t, key) });

  return trouble == null ? now : `${troubleWords(t, trouble)} ${now}`;
}

/** What the page says once Reply by is saved from here. */
export const dateSavedWords = (language: Language, { event, replyBy, now }: Setup): string =>
  savedLine(speechIn(language), replyBy, { zone: event.zone, now });
