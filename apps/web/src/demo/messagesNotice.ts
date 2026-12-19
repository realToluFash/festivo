import { writtenTime } from './clock.ts';
import { demoWords } from './demoWords.ts';
import type { GuestLanguage } from './guests.ts';
import { type InviteSms, THEIR_LINK, asSent } from './inviteSms.ts';
import type { Channel, Delivery, GuestId, SampleGuest } from './messages.ts';
import { NW } from './messagesNoticeWords.ts';
import { warnStartOf } from './creditsWarning.ts';
import { MW } from './messagesWords.ts';

export { NW };

const mw = demoWords(MW);
const nw = demoWords(NW);

export const NOTICE_STATES = [
  { key: 'noticeNoConsent', name: 'Refused: has not agreed to WhatsApp' },
  { key: 'noticeNoTemplate', name: 'Refused: the WhatsApp message can’t be used' },
  { key: 'noticeStoppedWhatsApp', name: 'Refused: stopped WhatsApp' },
  { key: 'noticeStopped', name: 'Refused: texted STOP' },
  { key: 'noticeBouncing', name: 'Refused: address bouncing, none left' },
  { key: 'noticeSpam', name: 'Refused: reported as spam' },
  { key: 'noticeUnsubscribed', name: 'Refused: unsubscribed' },
  { key: 'noticeUnsubscribedSms', name: 'Refused: unsubscribed, SMS can tell them' },
  { key: 'noticeWindowClosed', name: 'The 24 hours ran out while writing' },
  { key: 'noticeWindowRefused', name: 'The 24 hours ran out, then refused' },
  { key: 'noticeQuiet', name: 'Quiet hours: the notice waits' },
  { key: 'noticeAskOwner', name: 'Too few credits: Ask an owner' },
  { key: 'noticeAskSent', name: 'Too few credits: owners asked' },
  { key: 'noticeAskFailed', name: 'Too few credits: asking failed' },
  { key: 'noticeAskLimited', name: 'Too few credits: asking past the hourly limit' },
  { key: 'textsBackOn', name: 'Texts back on after START' },
  { key: 'attachmentsNotKept', name: 'Attachments not kept' },
  { key: 'sharedNumber', name: 'A number two guests share' },
  { key: 'severalSenders', name: 'Two senders Change guest can move' },
  { key: 'severalSendersNoAddresses', name: 'Two senders, without guests.manage' },
  { key: 'severalSendersAlike', name: 'Two alike senders, without guests.manage' },
  {
    key: 'severalSendersTimed',
    name: 'Email and SMS senders, neither timed, without guests.manage',
  },
  {
    key: 'severalSendersAlikeUntimed',
    name: 'Two alike SMS senders, one with no time, without guests.manage',
  },
  { key: 'longNames', name: 'A long name and address, with French actions' },
  { key: 'readOnly', name: 'Read-only member' },
  { key: 'noChannel', name: 'A guest no channel can tell' },
  { key: 'noChannelNotSeen', name: 'A guest no channel can tell, answered: Not seen yet' },
  { key: 'noChannelSeen', name: 'A guest no channel can tell, answered: Seen' },
  { key: 'unnamedGuest', name: 'A guest with no name' },
  { key: 'unnamedNoChannel', name: 'A guest with no name no channel can tell' },
  { key: 'unnamedRefused', name: 'Refused: a guest with no name' },
  { key: 'noticeChecking', name: 'Unsubscribed, before the check answers' },
] as const;

export type NoticeState = (typeof NOTICE_STATES)[number]['key'];

export function isNoticeState(state: string | null): state is NoticeState {
  return NOTICE_STATES.some((one) => one.key === state);
}

export type Block =
  | 'notAgreed'
  | 'noTemplate'
  | 'stoppedWhatsApp'
  | 'textedStop'
  | 'bouncing'
  | 'spam'
  | 'unsubscribed';

export type Extra =
  | { kind: 'day'; day: string }
  | { kind: 'stopped'; channel: 'sms' | 'whatsApp'; at?: string }
  | { kind: 'started'; at: string }
  | { kind: 'shared'; count: number }
  | { kind: 'byHand'; address?: string; by: string }
  | { kind: 'later'; text: string; at: string; attachments: number };

export type Asking = 'ready' | 'sent' | 'failed' | 'limited';

/** Without guests.manage the API leaves `address` out (AC 27), so the sender is named by its channel. */
export type Sender = {
  id: string;
  address?: string;
  channel: Channel;
  /** The time of this sender's latest message in the conversation, which tells alike senders apart (dev5, #175588). */
  last?: string;
} & ({ why: 'byHand' } | { why: 'shared'; count: number });

/** The picker starts on the sender that last wrote, which is the one that prompted the move; senders stay listed in the conversation's order. */
export function latestSenderOf(senders: readonly Sender[]): number {
  return senders.reduce(
    (latest, one, index) => ((one.last ?? '') > (senders[latest]?.last ?? '') ? index : latest),
    0,
  );
}

export interface NoticeCase {
  id: GuestId | 'unknown';
  turn?: Partial<SampleGuest>;
  blocks?: Partial<Record<Channel, Block>>;
  askedFirst?: boolean;
  parking?: 'bounced' | 'spam';
  extras?: readonly Extra[];
  typed?: boolean;
  windowClosed?: boolean;
  quiet?: string;
  ask?: Asking;
  shared?: { number?: string; count: number };
  /** More than one sender Change guest can move: the picker asks which first (dev5, #174746). */
  senders?: readonly Sender[];
  hidden?: boolean;
  /** messages.manage without guests.manage: the API leaves addresses and numbers out (AC 27). */
  noAddresses?: boolean;
  /** No address or number on record: the answer goes on their page and no notice line shows. */
  noChannel?: boolean;
  /** The answer already on their page, with its page line: no time for Not seen yet. */
  answered?: { seen?: string };
  /** The send check has not answered yet: no channel is named until it does (QA #194570). */
  checking?: boolean;
  /** The header's actions in French, the longest of the four locales (QA #184371). */
  frenchActions?: boolean;
}

/** Change guest moves this conversation's senders: a number guests share, or more than one sender. */
export function movesSenders(kase: NoticeCase | null | undefined): kase is NoticeCase {
  return kase?.shared != null || (kase?.senders?.length ?? 0) > 1;
}

/** The number Change guest moves, under Who is this?; none without guests.manage (#193541). */
export function movedNumberOf(kase: NoticeCase | null | undefined): string | undefined {
  return addressesHidden(kase) ? undefined : kase?.shared?.number;
}

export const TEXTED_STOP_AT = '2026-11-02T21:40:00Z';
export const ZONE = 'Europe/London';
export const QUIET_UNTIL = '09:00';
export const SHARED_NUMBER = '+44 7700 900412';
export const KWAME_ADDRESS = 'kwame.mensah@gmail.com';
export const HAND_ADDRESS = 'kwame.mensah@outlook.com';
export const LONG_NAME = 'Marie-Christine Delacroix-Beaumont de Saint-Exupéry';
export const LONG_ADDRESS = 'marie-christine.delacroix-beaumont@cabinet-saintexupery-avocats.fr';
export const HAND_TEXT = 'Is there parking for two cars? My brother is driving too.';
export const ALIKE_TEXT = 'Sorry, writing from my work email. Can my brother bring his son too?';
export const SMS_TEXT = 'Running ten minutes late. Could you keep two seats near the back?';
const HAND_BY = 'Folake Adeyemi';

const LANGUAGES: Partial<Record<GuestId, string>> = {
  ines: 'pt',
  lucia: 'es',
  kwame: 'en',
  valentina: 'es',
};

const KWAME_WHATSAPP: Partial<SampleGuest> = {
  where: 'whatsApp',
  day: 'Sun, Nov 1',
  row: 'Sun',
  toldBy: 'whatsApp',
  canAlso: ['email', 'sms'],
};

/** qa2's Wale (#192472): unsubscribed by email, with a number that never texted STOP. */
const KWAME_EMAIL: Partial<SampleGuest> = {
  where: 'email',
  contact: KWAME_ADDRESS,
  toldBy: 'email',
  canAlso: ['sms'],
};

const LUCIA_YESTERDAY: Partial<SampleGuest> = {
  where: 'whatsApp',
  day: 'Mon, Nov 2',
  at: '09:40',
  row: 'Mon',
};

const STOPPED_TEXTS: Extra = { kind: 'stopped', channel: 'sms', at: '21:40' };

export function noticeCaseOf(state: string | null): NoticeCase | null {
  switch (state) {
    case 'noticeNoConsent':
      return {
        id: 'kwame',
        turn: KWAME_WHATSAPP,
        blocks: { whatsApp: 'notAgreed' },
        askedFirst: true,
        typed: true,
      };
    case 'noticeNoTemplate':
      return { id: 'lucia', blocks: { whatsApp: 'noTemplate' }, typed: true };
    case 'noticeStoppedWhatsApp':
      return {
        id: 'lucia',
        turn: { where: 'whatsApp' },
        blocks: { whatsApp: 'stoppedWhatsApp' },
        extras: [{ kind: 'stopped', channel: 'whatsApp', at: '08:15' }],
        typed: true,
      };
    case 'noticeStopped':
      return { id: 'kwame', blocks: { sms: 'textedStop' }, extras: [STOPPED_TEXTS], typed: true };
    case 'noticeBouncing':
      return { id: 'ines', blocks: { email: 'bouncing' }, parking: 'bounced', typed: true };
    case 'noticeSpam':
      return { id: 'ines', blocks: { email: 'spam' }, parking: 'spam', typed: true };
    case 'noticeUnsubscribed':
      return { id: 'ines', blocks: { email: 'unsubscribed' }, typed: true };
    case 'noticeUnsubscribedSms':
      return {
        id: 'kwame',
        turn: KWAME_EMAIL,
        blocks: { email: 'unsubscribed' },
        typed: true,
      };
    case 'noticeWindowClosed':
      return { id: 'lucia', turn: LUCIA_YESTERDAY, windowClosed: true, typed: true };
    case 'noticeWindowRefused':
      return {
        id: 'lucia',
        turn: LUCIA_YESTERDAY,
        blocks: { whatsApp: 'noTemplate' },
        windowClosed: true,
        typed: true,
      };
    case 'noticeQuiet':
      return { id: 'valentina', quiet: QUIET_UNTIL, typed: true };
    case 'noticeAskOwner':
      return { id: 'lucia', ask: 'ready', typed: true };
    case 'noticeAskSent':
      return { id: 'lucia', ask: 'sent', typed: true };
    case 'noticeAskFailed':
      return { id: 'lucia', ask: 'failed', typed: true };
    case 'noticeAskLimited':
      return { id: 'lucia', ask: 'limited', typed: true };
    case 'textsBackOn':
      return {
        id: 'kwame',
        extras: [STOPPED_TEXTS, { kind: 'day', day: NW.today }, { kind: 'started', at: '08:30' }],
      };
    case 'attachmentsNotKept':
      return {
        id: 'unknown',
        extras: [
          { kind: 'day', day: NW.today },
          {
            kind: 'later',
            text: 'Our train gets in at 16:10. The tickets are attached, in case the shuttle can meet it. Marc',
            at: '08:47',
            attachments: 2,
          },
        ],
      };
    case 'sharedNumber':
      return {
        id: 'kwame',
        extras: [{ kind: 'shared', count: 2 }],
        shared: { number: SHARED_NUMBER, count: 2 },
      };
    case 'severalSenders':
      return {
        id: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'day', day: NW.today },
          { kind: 'byHand', address: HAND_ADDRESS, by: HAND_BY },
          { kind: 'later', text: HAND_TEXT, at: '08:52', attachments: 0 },
        ],
        shared: { number: SHARED_NUMBER, count: 2 },
        senders: [
          { id: 'sender-1', address: HAND_ADDRESS, channel: 'email', why: 'byHand' },
          { id: 'sender-2', address: SHARED_NUMBER, channel: 'sms', why: 'shared', count: 2 },
        ],
      };
    case 'severalSendersNoAddresses':
      return {
        id: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'day', day: NW.today },
          { kind: 'byHand', by: HAND_BY },
          { kind: 'later', text: HAND_TEXT, at: '08:52', attachments: 0 },
        ],
        shared: { count: 2 },
        senders: [
          { id: 'sender-1', channel: 'email', why: 'byHand' },
          { id: 'sender-2', channel: 'sms', why: 'shared', count: 2 },
        ],
        noAddresses: true,
      };
    case 'severalSendersAlike':
      return {
        id: 'kwame',
        extras: [
          { kind: 'day', day: NW.today },
          { kind: 'byHand', by: HAND_BY },
          { kind: 'later', text: HAND_TEXT, at: '08:52', attachments: 0 },
          { kind: 'byHand', by: HAND_BY },
          { kind: 'later', text: ALIKE_TEXT, at: '09:14', attachments: 0 },
        ],
        senders: [
          { id: 'sender-1', channel: 'email', why: 'byHand', last: '08:52' },
          { id: 'sender-2', channel: 'email', why: 'byHand', last: '09:14' },
        ],
        noAddresses: true,
      };
    case 'severalSendersTimed':
      return {
        id: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'day', day: NW.today },
          { kind: 'byHand', by: HAND_BY },
          { kind: 'later', text: HAND_TEXT, at: '08:52', attachments: 0 },
          { kind: 'later', text: SMS_TEXT, at: '09:14', attachments: 0 },
        ],
        shared: { count: 2 },
        senders: [
          { id: 'sender-1', channel: 'email', why: 'byHand', last: '08:52' },
          { id: 'sender-2', channel: 'sms', why: 'shared', count: 2, last: '09:14' },
        ],
        noAddresses: true,
      };
    case 'severalSendersAlikeUntimed':
      return {
        id: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'day', day: NW.today },
          { kind: 'later', text: SMS_TEXT, at: '09:14', attachments: 0 },
        ],
        shared: { count: 2 },
        senders: [
          { id: 'sender-1', channel: 'sms', why: 'shared', count: 2, last: '09:14' },
          { id: 'sender-2', channel: 'sms', why: 'shared', count: 2 },
        ],
        noAddresses: true,
      };
    case 'longNames':
      return {
        id: 'kwame',
        turn: { name: LONG_NAME, initials: 'MD', contact: LONG_ADDRESS },
        shared: { count: 2 },
        senders: [
          { id: 'sender-1', address: LONG_ADDRESS, channel: 'email', why: 'shared', count: 2 },
        ],
        frenchActions: true,
        typed: true,
      };
    case 'readOnly':
      return { id: 'ines', hidden: true };
    case 'noChannel':
      return { id: 'marta', turn: { contact: '' }, noChannel: true, typed: true };
    case 'noChannelNotSeen':
      return { id: 'marta', turn: { contact: '' }, noChannel: true, answered: {} };
    case 'noChannelSeen':
      return { id: 'marta', turn: { contact: '' }, noChannel: true, answered: { seen: '09:31' } };
    case 'unnamedGuest':
      return { id: 'valentina', turn: { name: NW.unnamedGuest, initials: '' } };
    case 'unnamedNoChannel':
      return {
        id: 'marta',
        turn: { name: NW.unnamedGuest, initials: '', contact: '' },
        noChannel: true,
        typed: true,
      };
    case 'unnamedRefused':
      return {
        id: 'valentina',
        turn: {
          name: NW.unnamedGuest,
          initials: '',
          contact: 'valentina.r@gmail.com',
          canAlso: ['email'],
        },
        blocks: { whatsApp: 'notAgreed' },
        typed: true,
      };
    case 'noticeChecking':
      return {
        id: 'kwame',
        turn: KWAME_EMAIL,
        blocks: { email: 'unsubscribed' },
        typed: true,
        checking: true,
      };
    default:
      return null;
  }
}

/** The demo's send check answers the composer's channel first, then the channels it could offer instead (dev3, #194600). */
export const CHECK_ANSWERS_MS = 2500;
export const OTHERS_ANSWER_MS = 5000;

export interface Reader {
  name: string;
  initials: string;
  role: string;
}

/** Who reads the state, when it isn't the owner: Ask an owner's member without billing.manage, and the built-in Read-only role. */
export function readerOf(state: string | null): Reader | undefined {
  if (warnStartOf(state)?.way === 'ask')
    return { name: 'Bisi Okafor', initials: 'BO', role: 'Admin' };

  switch (state) {
    case 'noticeAskOwner':
    case 'noticeAskSent':
    case 'noticeAskFailed':
    case 'noticeAskLimited':
    case 'heldAsk':
    case 'heldAskSending':
    case 'heldAskSent':
    case 'heldAskSentOne':
    case 'heldAskFailed':
    case 'heldAskLimited':
      return { name: 'Bisi Okafor', initials: 'BO', role: 'Admin' };
    case 'readOnly':
    case 'manyDoneReadOnly':
      return { name: 'Kofi Mensah', initials: 'KM', role: 'Read-only' };
    case 'severalSendersNoAddresses':
    case 'severalSendersAlike':
    case 'severalSendersTimed':
    case 'severalSendersAlikeUntimed':
      return { name: 'Tunde Bakare', initials: 'TB', role: 'Messages' };
    default:
      return undefined;
  }
}

/** Whether the reader sees no address or number: Read-only, or messages.manage without guests.manage (AC 27). */
export function addressesHidden(
  kase: Pick<NoticeCase, 'hidden' | 'noAddresses'> | null | undefined,
): boolean {
  return kase?.hidden === true || kase?.noAddresses === true;
}

/** The guest's language named in the reader's own (l10n #45417). */
export function languageOf(id: GuestId | 'unknown', locale = 'en'): string {
  const code = id === 'unknown' ? 'en' : (LANGUAGES[id] ?? 'en');

  return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
}

function stopWhen(locale: string): { date: string; time: string } {
  return {
    date: new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: ZONE,
    }).format(new Date(TEXTED_STOP_AT)),
    time: writtenTime(TEXTED_STOP_AT, locale, ZONE),
  };
}

export function reasonOf(block: Block, language: string, locale = 'en-US'): string {
  switch (block) {
    case 'notAgreed':
      return MW.hasNotAgreedWhatsApp;
    case 'noTemplate':
      return nw.filled(NW.noTemplate, { language });
    case 'stoppedWhatsApp':
      return MW.stoppedWhatsApp;
    case 'textedStop':
      return nw.filled(NW.textedStopOn, stopWhen(locale));
    case 'bouncing':
      return MW.addressBouncing;
    case 'spam':
      return NW.reportedSpam;
    default:
      return MW.unsubscribed;
  }
}

/** The same reason in Who it reached's short form, after Not sent under the answer (pm, #45485). */
export function notSentWhy(block: Block, language: string): string {
  switch (block) {
    case 'noTemplate':
      return nw.filled(NW.unavailableIn, { language });
    case 'textedStop':
      return NW.textedStop;
    default:
      return reasonOf(block, language);
  }
}

export function markOf(block: Block): Delivery {
  return block === 'textedStop' || block === 'stoppedWhatsApp' || block === 'unsubscribed'
    ? 'optout'
    : 'notsent';
}

export interface Refusal {
  block: Block;
  reason: string;
  mark: Delivery;
  others: readonly Channel[];
}

export function refusalOf(
  by: Channel,
  blocks: Partial<Record<Channel, Block>>,
  canAlso: readonly Channel[],
  language: string,
  affordable: (channel: Channel) => boolean = () => true,
): Refusal | null {
  const block = blocks[by];

  if (block == null) return null;

  return {
    block,
    reason: reasonOf(block, language),
    mark: markOf(block),
    others: canAlso.filter((one) => one !== by && blocks[one] == null && affordable(one)),
  };
}

export function attachmentsWords(count: number): string {
  return nw.many('attachmentsNotKept', count);
}

export function quietLine(by: Channel, time: string): string | null {
  if (by === 'email') return null;

  return nw.filled(by === 'sms' ? NW.textWaitsUntil : NW.whatsAppWaitsUntil, { time });
}

/** Soirely's text that the hosts have written (sc-3976, l10n #45754), as sent. */
export function noticeSmsOf(hosts: string, event: string, first = false): InviteSms {
  return asSent(mw.filled(MW.noticeSms, { hosts, event, link: THEIR_LINK }), first);
}

/** The notice in the language sc-3790's rule picks for the guest: length stand-ins in brackets until l10n writes them (STATES.md, 8 Nov). */
const NOTICE_IN: Record<Exclude<GuestLanguage, 'en'>, string> = {
  es: '[{{hosts}}: un mensaje nuevo sobre {{event}}. Léelo aquí: {{link}}]',
  fr: '[{{hosts}} : un nouveau message à propos de {{event}}. Lisez-le ici : {{link}}]',
  pt: '[{{hosts}}: uma nova mensagem sobre {{event}}. Leia aqui: {{link}}]',
};

export function noticeIn(language: GuestLanguage, hosts: string, event: string): string {
  const words = language === 'en' ? MW.noticeSms : NOTICE_IN[language];

  return mw.filled(words, { hosts, event, link: THEIR_LINK });
}

/** A paid notice's credits: an SMS costs its parts × the credits a part for the number's country. */
export function noticeCredits(by: Channel, perPart: number, parts: number): number {
  if (by === 'email') return 0;

  return by === 'sms' ? perPart * parts : perPart;
}

const DAYS = ['Sat, Oct 31', 'Sun, Nov 1', 'Mon, Nov 2', 'Today'];

export function stampOf(day: string, at: string): string {
  return `${String(DAYS.indexOf(day)).padStart(2, '0')} ${at}`;
}
