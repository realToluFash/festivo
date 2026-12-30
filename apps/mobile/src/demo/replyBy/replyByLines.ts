import {
  type ReplyByAsk,
  eventFormat,
  formatEventDate,
  formatWallClock,
  haventLine,
  wallDay,
} from '@soirely/domain';

import { CLOSES_AT, replyByHint, todayIn } from '../../kit/replyBy.ts';
import { cityOf } from '../enquiries/TellClientModel.ts';
import { type Speech, story } from './replyByWords.ts';

export interface NoReply {
  guests: number;
  companions: number;
}

/** What Reply by has to know of an event. */
export interface ReplyByEvent {
  /** Its name and first day, as its other sheets head themselves. */
  named: string;
  startsAt: string;
  zone: string;
  saved: string | null;
  noReply: NoReply;
  now: string;
}

export const startDayOf = ({ startsAt, zone }: ReplyByEvent): string => wallDay(startsAt, zone);
/** Today where the event is, whatever the phone's own zone says. */
export const todayOf = ({ now, zone }: ReplyByEvent): string => todayIn(new Date(now), zone);
export const haventOf = ({ guests, companions }: NoReply): number => guests + companions;

const noon = (day: string): string => `${day}T12:00:00Z`;

/** "Wed, 4 Nov 2026", as the app's own date box shows it. */
export const fieldDay = ({ locale }: Speech, day: string): string =>
  formatEventDate(noon(day), 'UTC', locale);

/** "Wednesday 4 November", as every sentence says it. */
export const longDay = ({ locale }: Speech, day: string): string =>
  eventFormat(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(noon(day)));

const closing = (speech: Speech, day: string, zone: string) => ({
  date: longDay(speech, day),
  time: formatWallClock(CLOSES_AT, speech.locale),
  zone: cityOf(zone, speech.language),
});

export const hintLine = ({ t, locale, language }: Speech, zone: string): string =>
  replyByHint(cityOf(zone, language), locale, t);

export const quoteLine = (speech: Speech, day: string): string =>
  story(speech, 'quote', {
    sentence: speech.t('replyBy.pleaseAnswerBy', { date: longDay(speech, day) }),
  });

/** What the page says once a date is saved. A day gone by has closed replies already. */
export function savedLine(
  speech: Speech,
  day: string | null,
  event: Pick<ReplyByEvent, 'zone' | 'now'>,
): string {
  const { t } = speech;
  if (day == null) return t('replyBy.savedRemoved');
  if (day < todayIn(new Date(event.now), event.zone)) return t('replyBy.savedClosedNow');

  return t('replyBy.saved', closing(speech, day, event.zone));
}

/** The same words as a notice in the page: the first sentence is its title. */
export function savedNotice(words: string): { title: string; line: string } {
  const [first = '', ...rest] = words.split(/(?<=\.) /u);

  return { title: first.replace(/\.$/u, ''), line: rest.join(' ') };
}

export interface CloseQuestion {
  title: string;
  line: string;
  /** How somebody left out is let back in: the words before the action's name, the name, and the words after it. */
  reopen: readonly [before: string, action: string, after: string];
  keep: string;
  confirm: string;
}

const NAME = '|';

export function closeQuestion(
  speech: Speech,
  ask: ReplyByAsk,
  day: string,
  { saved, zone, noReply }: ReplyByEvent,
): CloseQuestion {
  const { t } = speech;
  const havent = haventLine(t, {
    havent: haventOf(noReply),
    haventGuests: noReply.guests,
    haventCompanions: noReply.companions,
  });
  const when =
    ask === 'now'
      ? story(speech, 'nowLine')
      : story(speech, 'soonerLine', closing(speech, day, zone));
  const [before = '', after = ''] = story(speech, 'reopen', { action: NAME }).split(NAME);

  return {
    title: story(speech, ask === 'now' ? 'nowTitle' : 'soonerTitle'),
    line: `${havent} ${when}`,
    reopen: [before, t('guestList.letThemChange'), after],
    keep:
      saved == null
        ? t('eventEdit.keepEditing')
        : t('replyBy.keepDate', { date: longDay(speech, saved) }),
    confirm: t(ask === 'now' ? 'replyBy.closeNow' : 'replyBy.closeSooner'),
  };
}
