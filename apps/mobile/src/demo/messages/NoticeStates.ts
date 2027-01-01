import { writtenTime } from '../clock.ts';
import { LINK_CHARS, asSent, isGsm7, smsParts } from '../events/MakeLive.ts';
import { READER_ZONE } from '../events/EventsSample.ts';
import type { Messages } from './MessagesModel.ts';
import {
  ANSWERS,
  DAYS,
  ADA,
  GUESTS,
  MATCHES,
  type GuestKey,
  LOW_BALANCE,
  type MarkKey,
  PREVIEW,
  READER,
  type SampleGuest,
} from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';
import { NW, sayNotice } from './NoticeWords.ts';
import type { SmsCount } from './Sms.ts';
import { NO_STOPS } from './StopWriting.ts';

export const NOTICE_STATES = [
  'noticeNoConsent',
  'noticeNoTemplate',
  'noticeStoppedWhatsApp',
  'noticeStopped',
  'noticeBouncing',
  'noticeSpam',
  'noticeUnsubscribed',
  'noticeUnsubscribedSms',
  'noticeWindowClosed',
  'noticeWindowRefused',
  'noticeQuiet',
  'noticeAskOwner',
  'noticeAskSent',
  'noticeAskFailed',
  'noticeAskLimited',
  'textsBackOn',
  'attachmentsNotKept',
  'sharedNumber',
  'severalSenders',
  'severalSendersNoAddresses',
  'severalSendersAlike',
  'severalSendersTimed',
  'severalSendersAlikeUntimed',
  'readOnly',
  'noChannel',
  'noChannelNotSeen',
  'noChannelSeen',
  'unnamedGuest',
  'unnamedNoChannel',
  'unnamedRefused',
  'longName',
  'noChannelLongName',
  'noChannelMediumName',
  'noChannelLongNameCrowded',
] as const;

export type NoticeState = (typeof NOTICE_STATES)[number];

export function isNoticeState(state: string | null): state is NoticeState {
  return NOTICE_STATES.some((one) => one === state);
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
  | { kind: 'today' }
  | { kind: 'stopped'; channel: 'sms' | 'wa'; time?: string }
  | { kind: 'started'; time: string }
  | { kind: 'shared'; count: number }
  | { kind: 'byHand'; address?: string; by: string }
  | { kind: 'later'; text: string; time: string; attachments: number };

export type Asking = 'ready' | 'sent' | 'failed' | 'limited';

export interface Turn {
  channel?: ChannelKey;
  name?: string;
  initials?: string;
  head?: string;
  asked?: Partial<SampleGuest['asked']>;
}

/** Without guests.manage the API leaves `address` out (AC 27), so the sender is named by its channel. */
export type Sender = {
  id: string;
  address?: string;
  channel: ChannelKey;
  /** The time of this sender's latest message in the conversation, which tells alike senders apart (dev5, #175588). */
  last?: string;
} & ({ why: 'byHand' } | { why: 'shared'; count: number });

export interface NoticeCase {
  key: GuestKey;
  turn?: Turn;
  others?: readonly ChannelKey[];
  blocks?: Partial<Record<ChannelKey, Block>>;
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
  noChannel?: boolean;
  /** The answer already on their page, with the page line it reads: null for Not seen yet. */
  answered?: { seen: string | null };
  /** The phone's conversation drawn this many points wide, a constrained layout that leaves Messages and the bar's actions no room together (sc-191337). */
  narrow?: number;
}

export const ANSWERED_AT = '09:20';
export const ANSWERED_SEEN = '09:31';
export const TEXTED_STOP_AT = '2026-11-02T21:40:00Z';
export const QUIET_UNTIL = '09:00';
/** sc-173030's guest, whose name the phone's bar cut on Android (#188080). */
export const LONG_NAME = 'Adébáyọ̀ Olúwaseun Ọlátúnjí-Fáṣọlá';
/** qa5's narrow-phone guest, whose name wrapped under the bar and left More actions on a row of its own (#191315). */
export const LONGER_NAME = 'Olúwadámiláre Adébáyọ̀ Olúwaseun Ọlátúnjí-Fáṣọlá Àjàyí-Bámidélé';
/** A name too wide to centre on a phone and narrow enough to fit between Messages and More actions, which put More actions on a row of its own (PR #7704). */
export const MEDIUM_NAME = 'Chidinma Okonkwo';
/** Narrower than Messages, a 16 pt gap and Mark as done with More actions need, as a larger text size or display zoom leaves a phone (sc-191337). */
export const CROWDED_WIDTH = 280;
export const SHARED_NUMBER = '+44 7700 900412';
export const KWAME_ADDRESS = 'kwame.mensah@gmail.com';
export const HAND_ADDRESS = 'kwame.mensah@outlook.com';
export const HAND_TEXT = 'Is there parking for two cars? My brother is driving too.';
export const ALIKE_TEXT = 'Sorry, writing from my work email. Can my brother bring his son too?';
export const SMS_TEXT = 'Running ten minutes late. Could you keep two seats near the back?';
export const LATER_TEXT =
  'Our train gets in at 16:10. The tickets are attached, in case the shuttle can meet it. Marc';

const LANGUAGES: Partial<Record<GuestKey, string>> = {
  ines: 'pt',
  lucia: 'es',
  kwame: 'en',
  valentina: 'es',
};

const KWAME_WHATSAPP: Turn = {
  channel: 'wa',
  asked: { where: 'wa', day: '2026-11-01' },
};
/** qa2's Wale (#192472): unsubscribed by email, with a number that never texted STOP. */
const KWAME_EMAIL: Turn = {
  channel: 'email',
  head: KWAME_ADDRESS,
  asked: { where: 'email' },
};
const LUCIA_YESTERDAY: Turn = {
  asked: { where: 'wa', day: DAYS.parking, time: '09:40' },
};
const STOPPED_TEXTS: Extra = { kind: 'stopped', channel: 'sms', time: '21:40' };

export function noticeCaseOf(state: string | null): NoticeCase | null {
  switch (state) {
    case 'noticeNoConsent':
      return {
        key: 'kwame',
        turn: KWAME_WHATSAPP,
        others: ['email', 'sms'],
        blocks: { wa: 'notAgreed' },
        askedFirst: true,
        typed: true,
      };
    case 'noticeNoTemplate':
      return { key: 'lucia', blocks: { wa: 'noTemplate' }, typed: true };
    case 'noticeStoppedWhatsApp':
      return {
        key: 'lucia',
        turn: { asked: { where: 'wa' } },
        blocks: { wa: 'stoppedWhatsApp' },
        extras: [{ kind: 'stopped', channel: 'wa', time: '08:15' }],
        typed: true,
      };
    case 'noticeStopped':
      return {
        key: 'kwame',
        others: ['email'],
        blocks: { sms: 'textedStop' },
        extras: [STOPPED_TEXTS],
        typed: true,
      };
    case 'noticeBouncing':
      return { key: 'ines', blocks: { email: 'bouncing' }, parking: 'bounced', typed: true };
    case 'noticeSpam':
      return { key: 'ines', blocks: { email: 'spam' }, parking: 'spam', typed: true };
    case 'noticeUnsubscribed':
      return { key: 'ines', blocks: { email: 'unsubscribed' }, typed: true };
    case 'noticeUnsubscribedSms':
      return {
        key: 'kwame',
        turn: KWAME_EMAIL,
        others: ['sms'],
        blocks: { email: 'unsubscribed' },
        typed: true,
      };
    case 'noticeWindowClosed':
      return { key: 'lucia', turn: LUCIA_YESTERDAY, windowClosed: true, typed: true };
    case 'noticeWindowRefused':
      return {
        key: 'lucia',
        turn: LUCIA_YESTERDAY,
        blocks: { wa: 'noTemplate' },
        windowClosed: true,
        typed: true,
      };
    case 'noticeQuiet':
      return { key: 'valentina', quiet: QUIET_UNTIL, typed: true };
    case 'noticeAskOwner':
      return { key: 'lucia', ask: 'ready', typed: true };
    case 'noticeAskSent':
      return { key: 'lucia', ask: 'sent', typed: true };
    case 'noticeAskFailed':
      return { key: 'lucia', ask: 'failed', typed: true };
    case 'noticeAskLimited':
      return { key: 'lucia', ask: 'limited', typed: true };
    case 'textsBackOn':
      return {
        key: 'kwame',
        extras: [STOPPED_TEXTS, { kind: 'today' }, { kind: 'started', time: '08:30' }],
      };
    case 'attachmentsNotKept':
      return {
        key: 'unknown',
        extras: [
          { kind: 'today' },
          { kind: 'later', text: LATER_TEXT, time: '08:47', attachments: 2 },
        ],
      };
    case 'sharedNumber':
      return {
        key: 'kwame',
        extras: [{ kind: 'shared', count: 2 }],
        shared: { number: SHARED_NUMBER, count: 2 },
      };
    case 'severalSenders':
      return {
        key: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'today' },
          { kind: 'byHand', address: HAND_ADDRESS, by: READER },
          { kind: 'later', text: HAND_TEXT, time: '08:52', attachments: 0 },
        ],
        shared: { number: SHARED_NUMBER, count: 2 },
        senders: [
          { id: 'sender-1', address: HAND_ADDRESS, channel: 'email', why: 'byHand' },
          { id: 'sender-2', address: SHARED_NUMBER, channel: 'sms', why: 'shared', count: 2 },
        ],
      };
    case 'severalSendersNoAddresses':
      return {
        key: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'today' },
          { kind: 'byHand', by: READER },
          { kind: 'later', text: HAND_TEXT, time: '08:52', attachments: 0 },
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
        key: 'kwame',
        extras: [
          { kind: 'today' },
          { kind: 'byHand', by: READER },
          { kind: 'later', text: HAND_TEXT, time: '08:52', attachments: 0 },
          { kind: 'byHand', by: READER },
          { kind: 'later', text: ALIKE_TEXT, time: '09:14', attachments: 0 },
        ],
        senders: [
          { id: 'sender-1', channel: 'email', why: 'byHand', last: '08:52' },
          { id: 'sender-2', channel: 'email', why: 'byHand', last: '09:14' },
        ],
        noAddresses: true,
      };
    case 'severalSendersTimed':
      return {
        key: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'today' },
          { kind: 'byHand', by: READER },
          { kind: 'later', text: HAND_TEXT, time: '08:52', attachments: 0 },
          { kind: 'later', text: SMS_TEXT, time: '09:14', attachments: 0 },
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
        key: 'kwame',
        extras: [
          { kind: 'shared', count: 2 },
          { kind: 'today' },
          { kind: 'later', text: SMS_TEXT, time: '09:14', attachments: 0 },
        ],
        shared: { count: 2 },
        senders: [
          { id: 'sender-1', channel: 'sms', why: 'shared', count: 2, last: '09:14' },
          { id: 'sender-2', channel: 'sms', why: 'shared', count: 2 },
        ],
        noAddresses: true,
      };
    case 'readOnly':
      return { key: 'ines', hidden: true };
    case 'noChannel':
      return { key: 'marta', turn: { head: '' }, others: [], noChannel: true, typed: true };
    case 'noChannelNotSeen':
      return {
        key: 'marta',
        turn: { head: '' },
        others: [],
        noChannel: true,
        answered: { seen: null },
      };
    case 'noChannelSeen':
      return {
        key: 'marta',
        turn: { head: '' },
        others: [],
        noChannel: true,
        answered: { seen: ANSWERED_SEEN },
      };
    case 'unnamedGuest':
      return { key: 'valentina', turn: { name: '', initials: '' } };
    case 'unnamedNoChannel':
      return {
        key: 'marta',
        turn: { name: '', initials: '', head: '' },
        others: [],
        noChannel: true,
        typed: true,
      };
    case 'unnamedRefused':
      return {
        key: 'valentina',
        turn: {
          name: '',
          initials: '',
          head: 'valentina.r@gmail.com',
        },
        others: ['email'],
        blocks: { wa: 'notAgreed' },
        typed: true,
      };
    case 'longName':
      return { key: 'kwame', turn: { name: LONG_NAME, initials: 'AO' } };
    case 'noChannelLongName':
      return {
        key: 'marta',
        turn: { name: LONGER_NAME, initials: 'OA', head: '' },
        others: [],
        noChannel: true,
        answered: { seen: ANSWERED_SEEN },
      };
    case 'noChannelMediumName':
      return {
        key: 'marta',
        turn: { name: MEDIUM_NAME, initials: 'CO', head: '' },
        others: [],
        noChannel: true,
        answered: { seen: ANSWERED_SEEN },
      };
    case 'noChannelLongNameCrowded':
      return {
        key: 'marta',
        turn: { name: LONGER_NAME, initials: 'OA', head: '' },
        others: [],
        noChannel: true,
        narrow: CROWDED_WIDTH,
      };
    default:
      return null;
  }
}

/** Who reads the state when it isn't the owner: Ask an owner's member without billing.manage, and the built-in Read-only role. */
export function readerOf(state: string | null): string | null {
  switch (state) {
    case 'noticeAskOwner':
    case 'noticeAskSent':
    case 'noticeAskFailed':
    case 'noticeAskLimited':
      return 'Bisi Okafor';
    case 'readOnly':
      return 'Kofi Mensah';
    case 'severalSendersNoAddresses':
    case 'severalSendersAlike':
    case 'severalSendersTimed':
    case 'severalSendersAlikeUntimed':
      return 'Tunde Bakare';
    default:
      return null;
  }
}

export function noticeStart(state: string | null): Partial<Messages> {
  const notice = noticeCaseOf(state);

  if (notice == null) return {};
  const typed = notice.typed === true ? (ANSWERS[notice.key] ?? '') : '';
  const reader = readerOf(state);

  return {
    notice,
    open: { kind: 'guest', key: notice.key },
    typed: typed === '' ? {} : { [notice.key]: typed },
    ...(notice.ask == null ? {} : { balance: LOW_BALANCE }),
    ...(notice.key === 'unknown' ? { matched: 'Camille Dubois' } : {}),
    ...(notice.hidden === true ? { stopping: { ...NO_STOPS, manage: false } } : {}),
    ...(reader == null ? {} : { reader }),
    ...(notice.answered == null
      ? {}
      : {
          answered: [notice.key],
          answers: {
            [notice.key]: {
              text: ANSWERS[notice.key] ?? '',
              time: ANSWERED_AT,
              seen: notice.answered.seen,
              by: 'email',
              notice: 'told',
              untold: true,
            },
          },
        }),
  };
}

export function caseFor(m: Pick<Messages, 'notice'>, key: GuestKey): NoticeCase | null {
  return m.notice?.key === key ? m.notice : null;
}

/** A guest as the open state has them: sc-3976's states change one fact of the sample, such as the channel they wrote by. */
export function guestOf(m: Pick<Messages, 'notice' | 'ada'>, key: GuestKey): SampleGuest {
  const turn = caseFor(m, key)?.turn;
  const guest = key === 'ines' && m.ada === true ? ADA : GUESTS[key];

  if (turn == null) return guest;

  return {
    ...guest,
    name: turn.name ?? guest.name,
    initials: turn.initials ?? guest.initials,
    head: turn.head ?? guest.head,
    channel: turn.channel ?? guest.channel,
    asked: { ...guest.asked, ...turn.asked },
  };
}

/** A guest with no name reads as one wherever their name would be (AC 36). */
export function nameOf(guest: Pick<SampleGuest, 'name'>): string {
  return guest.name === '' ? NW.unnamedGuest : guest.name;
}

/** messages.read alone: the Read-only member in a conversation (sc-3960), or reading the list (sc-32077's noManage). */
export function readsOnly(m: Pick<Messages, 'notice' | 'noManage'>): boolean {
  return m.noManage || m.notice?.hidden === true;
}

/** Whether the reader sees no address or number: messages.read alone, or messages.manage without guests.manage (AC 27). */
export function addressesHidden(m: Pick<Messages, 'notice' | 'noManage'>): boolean {
  return readsOnly(m) || m.notice?.noAddresses === true;
}

/** Without guests.manage no conversation's head shows an address, only the guest's language (AC 36). */
export function headLineOf(
  m: Pick<Messages, 'notice' | 'noManage'>,
  key: GuestKey,
  locale = 'en',
): string {
  const kase = caseFor(m, key);
  const shared = kase?.shared;

  if ((kase?.senders?.length ?? 0) > 1) return sayNotice.sendersToMove(kase?.senders?.length ?? 0);
  if (shared?.number != null) return sayNotice.sharedBy(shared.number, shared.count);

  return addressesHidden(m) ? languageOf(key, locale) : guestOf(m, key).head;
}

/** The guest's language named in the reader's own (l10n #45417). */
export function languageOf(key: GuestKey, locale = 'en'): string {
  const code = LANGUAGES[key] ?? 'en';

  return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
}

function stopWhen(locale: string): { date: string; time: string } {
  const at = new Date(TEXTED_STOP_AT);

  return {
    date: new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: READER_ZONE,
    }).format(at),
    time: writtenTime(at, locale, READER_ZONE),
  };
}

export function reasonOf(block: Block, language: string, locale = 'en-US'): string {
  switch (block) {
    case 'notAgreed':
      return W.hasNotAgreedWhatsApp;
    case 'noTemplate':
      return sayNotice.noTemplate(language);
    case 'stoppedWhatsApp':
      return W.stoppedWhatsApp;
    case 'textedStop': {
      const when = stopWhen(locale);

      return sayNotice.textedStopOn(when.date, when.time);
    }
    case 'bouncing':
      return W.addressBouncing;
    case 'spam':
      return NW.reportedSpam;
    default:
      return W.unsubscribed;
  }
}

/** The same reason in Who it reached's short form, after Not sent under the answer (pm, #45485). */
export function notSentWhy(block: Block, language: string): string {
  switch (block) {
    case 'noTemplate':
      return sayNotice.unavailableIn(language);
    case 'textedStop':
      return sayNotice.textedStop;
    default:
      return reasonOf(block, language);
  }
}

export function markOf(block: Block): MarkKey {
  return block === 'textedStop' || block === 'stoppedWhatsApp' || block === 'unsubscribed'
    ? 'optout'
    : 'notsent';
}

export interface Refusal {
  block: Block;
  reason: string;
  mark: MarkKey;
  others: readonly ChannelKey[];
}

export function refusalOf(
  by: ChannelKey,
  blocks: Partial<Record<ChannelKey, Block>>,
  others: readonly ChannelKey[],
  language: string,
  affordable: (channel: ChannelKey) => boolean = () => true,
): Refusal | null {
  const block = blocks[by];

  if (block == null) return null;

  return {
    block,
    reason: reasonOf(block, language),
    mark: markOf(block),
    others: others.filter((one) => one !== by && blocks[one] == null && affordable(one)),
  };
}

export function quietLine(by: ChannelKey, time: string): string | null {
  return by === 'email' ? null : sayNotice.waitsUntil(by === 'wa', time);
}

export type NoticeWords = (hosts: string, event: string, link: string) => string;

/** Soirely's text that the hosts have written (l10n #45754), as sent: typographic punctuation plain, counted with the guest's link as built; a first text to a number ends on the STOP line. */
export function noticeSmsOf(
  hosts: string,
  event: string,
  first = false,
  words: NoticeWords = say.noticeSms,
): SmsCount & { text: string } {
  const text = asSent(words(hosts, event, PREVIEW.link), first);
  const built = text.replace(PREVIEW.link, 'x'.repeat(LINK_CHARS));

  return {
    text,
    chars: [...built].length,
    parts: smsParts(built),
    encoding: isGsm7(built) ? 'gsm7' : 'unicode',
  };
}

export function noticeCredits(by: ChannelKey, perPart: number, parts: number): number {
  if (by === 'email') return 0;

  return by === 'sms' ? perPart * parts : perPart;
}

const ORDER = ['2026-10-31', '2026-11-01', DAYS.parking, DAYS.today];

/** When a conversation's latest question came, comparable: Needs you is newest first. */
export function stampOf(day: string, time: string): string {
  return `${String(ORDER.indexOf(day)).padStart(2, '0')} ${time}`;
}

export function noticeLineOf(
  name: string,
  kase: Pick<NoticeCase, 'noChannel' | 'turn'>,
  channel: string,
): string | undefined {
  const unnamed = kase.turn?.name === '';
  if (kase.noChannel === true)
    return `${unnamed ? sayNotice.goesOnTheirPage : sayNotice.goesOnPage(name)}\n${NW.noChannel}`;
  if (unnamed) return sayNotice.answerLineNoName(channel);

  return undefined;
}

export function tellsOfAnswer(answer: { untold?: true }): boolean {
  return answer.untold !== true;
}

const SHARERS = [
  { name: 'Kwame Mensah', line: SHARED_NUMBER },
  { name: 'Abena Mensah', line: SHARED_NUMBER },
] as const;

type Choice = { name: string; line: string };

/** What Who is this? is fed for the open conversation; without guests.manage no address reaches it (AC 37). */
export interface MatchFeed {
  address?: string;
  picks: readonly Choice[];
  first: { search: string; picked: string };
  hinted: boolean;
  senders: readonly Sender[];
  /** Change guest on a shared number moves senders; Choose the guest matches the unknown sender. */
  moves: boolean;
  /** One movable sender's number, under the title; absent without guests.manage (#193541). */
  number?: string;
}

const namesOnly = (picks: readonly Choice[]) => picks.map(({ name }) => ({ name, line: '' }));

/** Change guest moves this conversation's senders: a number guests share, or more than one sender. */
export function movesSenders(kase: NoticeCase | null | undefined): kase is NoticeCase {
  return kase?.shared != null || (kase?.senders?.length ?? 0) > 1;
}

export function matchFeedOf(m: Pick<Messages, 'notice' | 'noManage' | 'open'>): MatchFeed {
  const kase = m.open?.kind === 'guest' ? caseFor(m, m.open.key) : null;
  const hidden = addressesHidden(m);
  const address = hidden ? {} : { address: GUESTS.unknown.head };

  if (!movesSenders(kase))
    return {
      ...address,
      picks: hidden ? namesOnly(MATCHES) : MATCHES,
      first: { search: 'Dubois', picked: MATCHES[0]?.name ?? '' },
      hinted: true,
      senders: [],
      moves: false,
    };

  return {
    ...address,
    picks: hidden ? namesOnly(SHARERS) : SHARERS,
    first: { search: 'Mensah', picked: GUESTS[kase.key].name },
    hinted: false,
    senders: kase.senders ?? [],
    moves: true,
    ...(hidden || kase.shared?.number == null ? {} : { number: kase.shared.number }),
  };
}

/** The picker starts on the sender that last wrote, which is the one that prompted the move; senders stay listed in the conversation's order. */
export function latestSenderOf(senders: readonly Sender[]): number {
  return senders.reduce(
    (latest, one, index) => ((one.last ?? '') > (senders[latest]?.last ?? '') ? index : latest),
    0,
  );
}

function alikeOf(sender: Sender, senders: readonly Sender[]): readonly Sender[] {
  return senders.filter(
    (one) => one.address == null && one.channel === sender.channel && one.why === sender.why,
  );
}

/** Only a numbered sender shows its last message time: the others already differ by channel or match reason (pm, sc-192410, 18 Dec). */
function senderLine(sender: Sender, senders: readonly Sender[]): string {
  const channel = CHANNEL_WORD[sender.channel];
  const line =
    sender.why === 'byHand'
      ? sayNotice.senderByHand(channel)
      : sayNotice.senderShared(channel, sender.count);
  const numbered = sender.address == null && alikeOf(sender, senders).length > 1;

  return numbered && sender.last != null ? sayNotice.senderLast(line, sender.last) : line;
}

/** Without guests.manage the sender has no address to show (AC 27), so its channel names it, numbered in the conversation's order when another sender would read the same (#175588). */
function senderTitle(sender: Sender, senders: readonly Sender[]): string {
  if (sender.address != null) return sender.address;

  const email = sender.channel === 'email';
  const alike = alikeOf(sender, senders);
  if (alike.length < 2) return email ? sayNotice.senderEmail : sayNotice.senderNumber;
  const n = alike.indexOf(sender) + 1;

  return email ? sayNotice.senderEmailNth(n) : sayNotice.senderNumberNth(n);
}

function moveHintOf(sender: Sender, guest: string): string {
  if (sender.address != null) return sayNotice.moveHint(sender.address, guest);

  return sender.channel === 'email'
    ? sayNotice.moveHintEmail(guest)
    : sayNotice.moveHintNumber(guest);
}

/** A tap opens Who is this? with an empty search, as the product does; only a board state opened straight into the picker shows its drawn search. */
export function openingSearch(feed: MatchFeed, seeded: boolean): string {
  return seeded ? feed.first.search : '';
}

/** A board's drawn search lasts until the picker first closes; every open after that is a tap. */
export function stillSeeded(seeded: boolean, matching: boolean): boolean {
  return seeded && matching;
}

/** Every word Who is this? shows for a feed, the sender and guest picked: the picker renders these and nothing else. */
export function matchWords(feed: MatchFeed, sender: number, picked: string) {
  const several = feed.senders.length > 1;
  const moving = feed.senders[sender];
  const hint = several
    ? moving == null
      ? null
      : moveHintOf(moving, picked)
    : !feed.hinted
      ? null
      : feed.address == null
        ? sayNotice.matchHintNoAddress(picked)
        : say.matchHint(feed.address, picked);

  return {
    senders: several
      ? feed.senders.map((one) => ({
          id: one.id,
          channel: one.channel,
          title: senderTitle(one, feed.senders),
          line: senderLine(one, feed.senders),
        }))
      : [],
    number: several ? null : (feed.number ?? null),
    hint,
  };
}
