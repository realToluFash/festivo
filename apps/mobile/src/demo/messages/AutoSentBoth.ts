import {
  AUTO_REACHED_NAMES,
  AUTO_SENT,
  type AutoGroup,
  type ReachLine,
  type ReachPart,
  byName,
  initialsOf,
} from './MessagesSample.ts';
import { channelsWords } from './MessagesModel.ts';
import { CHANNEL_WORD, W, say } from './MessagesWords.ts';
import { QUIET_UNTIL } from './NoticeStates.ts';
import { sayNotice } from './NoticeWords.ts';
import { failedReason } from './Sms.ts';

const emailAt = (at: string): ReachLine => ({
  mark: 'delivered',
  word: say.where(CHANNEL_WORD.email, W.delivered),
  reason: at,
});
const smsAt = (at: string): ReachLine => ({
  mark: 'delivered',
  word: say.where(CHANNEL_WORD.sms, W.delivered),
  reason: at,
});
const smsFailed = (code: string): ReachLine => ({
  mark: 'bounced',
  word: say.where(CHANNEL_WORD.sms, W.failedReceipt),
  reason: failedReason(code),
});
const SMS_WAITING: ReachLine = {
  mark: 'sending',
  waits: true,
  word: CHANNEL_WORD.sms,
  reason: sayNotice.waitingUntil(QUIET_UNTIL),
};
const SMS_HELD: ReachLine = {
  mark: 'sending',
  held: true,
  word: say.where(CHANNEL_WORD.sms, W.heldForCredits),
};
const SMS_TOO_LATE: ReachLine = { mark: 'notsent', word: say.where(CHANNEL_WORD.sms, W.tooLate) };
const SMS_STOPPED_AFTER_A_DAY: ReachLine = {
  mark: 'notsent',
  word: say.where(CHANNEL_WORD.sms, W.stoppedAfterADay),
};
const SMS_STOPPED: ReachLine = {
  mark: 'optout',
  word: say.where(CHANNEL_WORD.sms, W.notSent),
  reason: W.stoppedTexts,
};
const EMAIL_UNSUBSCRIBED: ReachLine = {
  mark: 'optout',
  word: say.where(CHANNEL_WORD.email, W.notSent),
  reason: W.unsubscribed,
};

/** The reached guests whose channels are not email alone, the same as the web's `BOTH_LINES`. */
const BOTH_LINES: Readonly<Record<string, readonly ReachLine[]>> = {
  'Bruno Alves': [emailAt('10:00'), SMS_STOPPED],
  'Camille Dubois': [emailAt('10:00'), SMS_STOPPED_AFTER_A_DAY],
  'Chidi Okeke': [emailAt('10:00'), smsFailed('30005')],
  'Gabriel Mendes': [smsAt('10:01')],
  'Hana Sato': [emailAt('10:00'), SMS_WAITING],
  'Inês Duarte': [SMS_STOPPED, emailAt('10:01')],
  'Kwame Mensah': [emailAt('10:00'), smsAt('10:01')],
  'Lars Johansson': [EMAIL_UNSUBSCRIBED, smsAt('10:01')],
  'Lucía Ortega': [emailAt('10:00'), SMS_HELD],
  'Pedro Santos': [emailAt('10:00'), SMS_TOO_LATE],
};

const one = (name: string, lines: readonly ReachLine[]) => ({
  initials: initialsOf(name),
  name,
  lines,
});

const REACHED = [...AUTO_REACHED_NAMES, 'Lars Johansson'].sort(byName);

/** sc-112821: one day's Reminders to answer by email and by SMS, as each guest's invitation went, the web's `AUTO_SENT_BOTH`; reached when either channel delivered. */
export const AUTO_SENT_BOTH = {
  ...AUTO_SENT,
  of: 64,
  reached: REACHED.length,
  parts: [
    { mark: 'delivered', word: W.reachedWord, count: REACHED.length },
    { mark: 'sending', word: W.inProgress, count: 1 },
    { mark: 'sending', word: W.held, count: 1, held: true },
    { mark: 'bounced', word: W.failedReceipt, count: 1 },
    { mark: 'notsent', word: W.notSent, count: 1 },
    { mark: 'none', word: W.cantBeTold, count: 1 },
  ] as readonly ReachPart[],
  groups: [
    { word: W.inProgress, people: [one('Valentina Restrepo', [SMS_WAITING])] },
    { word: W.held, people: [one('Ana Pereira', [SMS_HELD])] },
    { word: W.failedReceipt, people: [one('Rafael Costa', [smsFailed('30003')])] },
    { word: W.notSent, people: [one('Mei Lin Chen', [SMS_TOO_LATE])] },
    {
      word: W.cantBeTold,
      people: [
        one('Joaquín Ruiz', [{ mark: 'none', word: CHANNEL_WORD.email, reason: W.noEmail }]),
      ],
    },
    {
      word: W.reachedWord,
      people: REACHED.map((name, index) =>
        one(name, BOTH_LINES[name] ?? [emailAt(`10:0${index % 3}`)]),
      ),
    },
  ] as readonly AutoGroup[],
} as const;

const whatsAppAt = (at: string): ReachLine => ({
  mark: 'delivered',
  word: say.where(CHANNEL_WORD.wa, W.delivered),
  reason: at,
});
const WHATSAPP_HELD: ReachLine = {
  mark: 'sending',
  held: true,
  word: say.where(CHANNEL_WORD.wa, W.heldForCredits),
};
const WHATSAPP_TOO_LATE: ReachLine = {
  mark: 'notsent',
  word: say.where(CHANNEL_WORD.wa, W.tooLate),
};

/** sc-181859: the reached guests invited by WhatsApp, the same as the web's `WHATSAPP_LINES`. */
const WHATSAPP_LINES: Readonly<Record<string, readonly ReachLine[]>> = {
  ...BOTH_LINES,
  'Gabriel Mendes': [whatsAppAt('10:01')],
  'Kwame Mensah': [emailAt('10:00'), whatsAppAt('10:01')],
  'Lucía Ortega': [emailAt('10:00'), WHATSAPP_HELD],
  'Pedro Santos': [emailAt('10:00'), WHATSAPP_TOO_LATE],
};

/** sc-181859: the same day with Reminders to answer's WhatsApp setting on, the web's `AUTO_SENT_WHATSAPP`: waiting for credits is Held: waiting for credits, a task closed first is Not sent: too late (pm, #188603). */
export const AUTO_SENT_WHATSAPP = {
  ...AUTO_SENT_BOTH,
  day: new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date('2026-10-29T00:00:00Z')),
  groups: [
    { word: W.inProgress, people: [one('Valentina Restrepo', [SMS_WAITING])] },
    { word: W.held, people: [one('Ana Pereira', [WHATSAPP_HELD])] },
    { word: W.failedReceipt, people: [one('Rafael Costa', [smsFailed('30003')])] },
    { word: W.notSent, people: [one('Mei Lin Chen', [WHATSAPP_TOO_LATE])] },
    {
      word: W.cantBeTold,
      people: [
        one('Joaquín Ruiz', [{ mark: 'none', word: CHANNEL_WORD.email, reason: W.noEmail }]),
      ],
    },
    {
      word: W.reachedWord,
      people: REACHED.map((name, index) =>
        one(name, WHATSAPP_LINES[name] ?? [emailAt(`10:0${index % 3}`)]),
      ),
    },
  ] as readonly AutoGroup[],
} as const;

/** By email alone (false), by email and by SMS (true, sc-112821), or by WhatsApp too ('whatsApp', sc-181859). */
export type AutoBoth = boolean | 'whatsApp';

/** The send as opened: by email alone (sc-3974), by email and by SMS (sc-112821), or by WhatsApp too (sc-181859). */
export const autoSentOf = (both: AutoBoth) =>
  both === 'whatsApp' ? AUTO_SENT_WHATSAPP : both ? AUTO_SENT_BOTH : AUTO_SENT;

/** The channels the send went by, as a manual send's head names them (sc-112821). */
export const autoSentChannels = (both: AutoBoth): string =>
  channelsWords(both === 'whatsApp' ? ['email', 'sms', 'wa'] : both ? ['email', 'sms'] : ['email']);

export function autoSentHead(both: AutoBoth = false): string {
  const sent = autoSentOf(both);

  return `${autoSentChannels(both)} · ${sent.day}, ${sent.at}`;
}

/** A day's Reminders to answer as its row reads it (sc-3974, #108088): no tag, so it never waits in Needs you. */
export function autoSentLine(both: AutoBoth = false): string {
  const sent = autoSentOf(both);

  return `${autoSentChannels(both)} · ${say.reached(sent.reached, sent.of)}`;
}
