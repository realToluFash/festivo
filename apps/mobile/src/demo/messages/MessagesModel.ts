import { PRIVATE_REPLY } from '../events/GuestAnswersModel.ts';
import { listFormat } from '@soirely/domain';

import { instantOf } from '../events/EventsModel.ts';
import { READER_ZONE } from '../events/EventsSample.ts';
import {
  ADDED,
  ANSWERS,
  BALANCE,
  BODY,
  CANCELLED_AT,
  FINISHED_AT,
  SOIRELY,
  CANT_TELL,
  DAYS,
  EVENT,
  EVENT_ENDS,
  FIXED_ADDRESS,
  FOLLOW_UP,
  type GroupKey,
  type GuestKey,
  HOSTS,
  LONG_BODY,
  LONG_SUBJECT,
  LOW_BALANCE,
  MOBILES,
  type ManyKey,
  type MarkKey,
  type NotReached,
  NOTICE_CREDITS,
  NOW,
  OTHER_CHANNELS,
  PARKING_REACH,
  PARKING_TIME,
  PLACE,
  type PersonKey,
  type ReachGroup,
  READER,
  QUIET_NOW,
  READER_NOW,
  SCHEDULED,
  SCHEDULED_BODY,
  SCHEDULE_AT,
  SENT_AGAIN_AT,
  SMS,
  SMS_ONLY,
  SUBJECT,
  TELL,
  TO_FIGURES,
  TO_WORD,
  type ToGroup,
  WHATSAPP,
  whatsAppCreditsFor,
  formatCount,
} from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';
import { OFFLINE_PREVIEW, type Previewing, previewStart } from './PreviewModel.ts';
import { BRACED_BODY, DATED_BODY, PLAIN_BODY } from './PreviewSample.ts';
import { type Refusal, TYPED_EDIT, refusalOf, reloaded, sayNobody } from './ScheduledSave.ts';
import { EDGE } from './TokenText.ts';
import { ADMIN, WAITS_STARTS, type Waits, type WaitsCheck } from './CheckWaits.ts';
import {
  NO_STOPS,
  STOP_STATES,
  type Stopping,
  isStopState,
  stopStart,
  stoppingOf,
} from './StopWriting.ts';
import {
  RUN,
  TELL_KINDS,
  type TellFigures,
  type TellKind,
  type TellRun,
  GONE_PT,
  changeFollowOf,
  isTellKind,
  runOf,
  sheetOf,
} from './TellKinds.ts';
import {
  NOTICE_STATES,
  type NoticeCase,
  caseFor,
  guestOf,
  isNoticeState,
  languageOf,
  markOf,
  noticeCredits,
  noticeSmsOf,
  noticeStart,
  notSentWhy,
  quietLine,
  readsOnly,
  stampOf,
} from './NoticeStates.ts';
import { sayNotice } from './NoticeWords.ts';
import {
  type Audience,
  type Book,
  BOOK,
  type ToState,
  type ToView,
  type Unloaded,
  type Refusal as ToRefusal,
  TO_STATES,
  audienceWords,
  baseOf as toBaseOf,
  chipWords,
  chosenAudience,
  chosenOf,
  countOf as audienceCountOf,
  isChosen,
  type Reached,
  resolvedOf,
  isToState,
  refusalOf as toRefusalOf,
  toStartOf,
} from './ToAudience.ts';
import { idOf, pickedOf } from './ToSample.ts';
import {
  type CannotText,
  type CannotTextState,
  CANNOT_TEXT_STATES,
  cannotTextLine,
  cannotTextSeedOf,
  routesAfter,
  closedNow,
  isCannotTextState,
  namedOf,
  smsWhyOf,
  untoldOf,
} from './CannotText.ts';
import {
  type CannotTextReach,
  cannotTextReach,
  shutSince,
  textsCreditsOf,
  textsWaitLine,
} from './CannotTextReached.ts';
import { countKept } from './CountKept.ts';
import {
  FIRST_RESULTS,
  RECEIPT_STATES,
  type ReceiptState,
  followUpResults,
  isReceiptState,
} from './OwnReceipts.ts';
import {
  FOLLOW_AUDIENCES,
  FOLLOW_AUDIENCE_STATES,
  FOLLOW_NOBODY_STATES,
  type FollowAudienceState,
  type FollowNobodyState,
  isFollowAudienceState,
  isFollowNobodyState,
} from './FollowAudience.ts';
import { pageOnlyOf, pageOnlyPerson } from './PageOnlySample.ts';
import { reasonPerson } from './ReasonsSample.ts';
import {
  SOIRELY_STOP_STATES,
  STOP_AT,
  STOP_SEEN,
  STOP_UNSEEN,
  type SoirelyStop,
  type SoirelyStopState,
  isSoirelyStopState,
  onConfirmPress,
  onSendPress,
  refusedNow,
} from './SoirelyStop.ts';
import { SMS_STATES, quietLineOf, smsStart } from './Sms.ts';
import { BELL_STATES } from './BellStates.ts';
import {
  BEFORE_CASE,
  BEFORE_OFF_STATES,
  BEFORE_SENT_STATES,
  type BeforeCase,
  beforePerson,
  isBeforeSentState,
} from './BeforeSent.ts';
import {
  HELD_STATES,
  type HeldAfterSend,
  type HeldState,
  heldAfterSendOf,
  isHeldState,
} from './Held.ts';
import {
  EMAILS_ON_RECORD,
  HELD_SENT_STATES,
  type HeldReport,
  type HeldStep,
  heldReachedOf,
  heldReportOf,
  heldStepped,
  heldTicksOf,
  isHeldSentState,
} from './HeldSent.ts';
import { TAP_STATES, type TapCase, isTapState, tapStart } from './TapStates.ts';
import {
  CREDITS_BELL_STATES,
  CREDITS_STATES,
  type CreditsState,
  isCreditsState,
} from './CreditsWarning.ts';
import {
  REASON_STATES,
  type ReachSample,
  type Texted,
  balanceAfterText,
  textedOf,
} from './TrySms.ts';
import {
  AWAY,
  CANCELLED_AWAY_STATES,
  FOLLOW_UP_ON_REACHED,
  type CancelledAwayState,
  isCancelledAwayState,
  latestFirst,
} from './CancelledAway.ts';
import {
  UNCONFIRMED_STATES,
  type Unconfirmed,
  type UnconfirmedState,
  isUnconfirmedState,
  opensHeld,
  followUpRowIn,
  unconfirmedOf,
  unconfirmedRow,
  unconfirmedShown,
  unconfirmedTicked,
  waitRanOut,
  type Language,
} from './Unconfirmed.ts';
import {
  UNSURE_SEND_STATES,
  type SendFinds,
  type Unsure,
  type UnsureSendState,
  accessGone,
  afterReopen,
  answerLost,
  closedUnread,
  isUnsureSendState,
  lookTicked,
  lookedUp,
  looking,
  opensReopened,
  sendUnsure,
  unsureLine,
  unsureSendDraft,
} from './UnsureSend.ts';
import {
  SLOW_COUNTDOWN_STATES,
  type Slow,
  type SlowCountdownState,
  isSlowCountdownState,
  slowCountdownDraft,
  slowSettled,
} from './SlowCountdown.ts';
import {
  UNSURE_FOLLOW_STATES,
  type UnsureFollowState,
  besideSettled,
  followReopened,
  isUnsureFollowState,
  unsureFollowDraft,
} from './UnsureFollow.ts';
import { attemptChannels } from './attemptChannels.ts';
import {
  type ScheduleGoes,
  UNSURE_SCHEDULE_STATES,
  type UnsureScheduleState,
  isUnsureScheduleState,
  scheduleLookTicked,
  scheduleLost,
  schedulePressed,
  scheduleWaits,
  unsureScheduleOpens,
} from './UnsureSchedule.ts';

/** sc-107762: the title row in French on a tablet on its side, live, a draft and long finished; + Nouveau goes round where Messages, it and the bell do not all fit (sc-51444). */
export const TITLE_FR_STATES = ['titleFr', 'titleFrDraft', 'titleFrEnded'] as const;

/** sc-134174: a follow-up whose Cancel did not stop it, in the app's demo. */
export const NOT_CANCELLED_STATES = [
  'notCancelledOffline',
  'notCancelledRetry',
  'notCancelledWent',
] as const;

/** Every state of Messaging B, each a `?state=` in both demos (spec §7 and §7b), in the spec's order. */
export const MESSAGES_STATES = [
  'first',
  'loading',
  'inUse',
  'conversation',
  'replyArrived',
  'answered',
  'answeredWritesAgain',
  'channelReply',
  'noticeCost',
  'noticeWaits',
  'noticeNotSent',
  'to',
  'write',
  'preview',
  'check',
  'countdown',
  'cancelled',
  'sending',
  'sentListFirst',
  'sent',
  'failed',
  'reached',
  'fix',
  'resend',
  'tell',
  'untold',
  'invited',
  'scheduled',
  'bell',
  'invitedReached',
  'sentReached',
  'notMatched',
  'matchPicker',
  'matched',
  'later',
  'scheduledEdit',
  'sendNow',
  'cancelAsk',
  'scheduledCancelled',
  'fixed',
  'sentAgain',
  'checkAll',
  'checkNotReplied',
  'checkChannels',
  'noSubject',
  'followUp',
  'tellPlace',
  'added',
  'addedPhone',
  'notNow',
  'told',
  'filterMenu',
  'filtered',
  'resendInvited',
  'resendSent',
  'nobody',
  'longSubject',
  'longMessage',
  'closedDraft',
  'closedDraftAnswer',
  'closedEnded',
  'noManage',
  'noManageDraft',
  'noManageEnded',
  'forbidden',
  'insert',
  'previewAs',
  'previewGreetAs',
  'previewChose',
  'previewLoading',
  'previewFailed',
  'previewFailedNoBand',
  'previewGone',
  'previewGoneLast',
  'previewNobody',
  'previewMarkup',
  'typedBraces',
  'previewBraces',
  'noTokens',
  'editConflict',
  'editSent',
  'editCancelled',
  'editTooLate',
  'whatsAppLine',
  'checkWhatsApp',
  'whatsAppRead',
  'checkWaitsWa',
  'checkWaitsSms',
  'checkWaitsBoth',
  'checkWaitsNoEmail',
  'checkWaitsOnly',
  'askOwner',
  'askSent',
  'askSentOne',
  'askFailed',
  'askLimited',
  'sendWithout',
  ...NOTICE_STATES,
  ...TAP_STATES,
  ...STOP_STATES,
  ...SMS_STATES,
  ...CANNOT_TEXT_STATES,
  'scheduledPaused',
  'scheduledPausedLate',
  'scheduledPausedEdit',
  'scheduledFinished',
  'scheduledTooLate',
  'nobodyDue',
  ...REASON_STATES,
  'resendLeftOut',
  'resendShortAsk',
  ...TELL_KINDS,
  ...TO_STATES,
  'manyNeedsYou',
  'manyDone',
  'manyDoneReadOnly',
  'notLoaded',
  'automaticSent',
  'automaticSentOpen',
  'automaticSentLoading',
  'automaticSentBoth',
  'automaticSentWhatsApp',
  ...BEFORE_SENT_STATES,
  ...HELD_SENT_STATES,
  'numbersNotLoaded',
  'checkNoTicks',
  ...CANCELLED_AWAY_STATES,
  FOLLOW_UP_ON_REACHED,
  ...FOLLOW_AUDIENCE_STATES,
  ...FOLLOW_NOBODY_STATES,
  ...RECEIPT_STATES,
  ...UNSURE_SEND_STATES,
  ...UNSURE_FOLLOW_STATES,
  ...SLOW_COUNTDOWN_STATES,
  ...UNSURE_SCHEDULE_STATES,
  ...SOIRELY_STOP_STATES,
  'checkWaiting',
  'checkOffline',
  'checkRefused',
  'cancelHeld',
  'cancelThenSendFailed',
  'cancelThenScheduleFailed',
  'cancelThenSendFailedAgain',
  'cancelThenScheduleFailedAgain',
  'cancelThenNewFailed',
  ...TITLE_FR_STATES,
  'cancelBesideSendOffline',
  'cancelBesideSendRefused',
  'cancelBesideScheduleOffline',
  'cancelBesideScheduleRefused',
  'cancelBesideCleared',
  'cancelBesideNone',
  ...BELL_STATES,
  ...HELD_STATES,
  ...NOT_CANCELLED_STATES,
  'invitedNote',
  'invitedPlain',
  'invitedLoading',
  'invitedGone',
  'invitedGoneReached',
  ...CREDITS_STATES,
  'followFewer',
  'followGone',
  'reachedFewer',
  'pageOnlyGoneReached',
  'followLastSend',
  'followLastCheck',
  'followRefused',
  ...UNCONFIRMED_STATES,
] as const;

export type MessagesState = (typeof MESSAGES_STATES)[number];

export function messagesStateOf(value: string | undefined): MessagesState | null {
  return MESSAGES_STATES.find((state) => state === value) ?? null;
}

/** The latest message is `draft`, each one sent before it `draft+n` (sc-205047). */
export type OwnOf = 'draft' | `draft+${number}`;

export type ReachedOf = 'parking' | 'invite' | 'receipts' | 'before' | OwnOf;

export function isOwn(of: ReachedOf): of is OwnOf {
  return of === 'draft' || of.startsWith('draft+');
}

export function earlierOf(one: Pick<Draft, 'nth'>, index: number): OwnOf {
  return `draft+${one.nth ?? index}`;
}

type InThread = Pick<Messages, 'draft'> & { thread?: Thread | null };

export function ownDraftOf(m: InThread, of: ReachedOf): Draft | null {
  if (of === 'draft') return m.draft;

  return m.thread?.earlier.find((one, index) => earlierOf(one, index) === of) ?? null;
}

export type FixKind = 'fixEmail' | 'addEmail' | 'addPhone';

export type ReachFilter = 'everyone' | 'notReached' | 'told' | GroupKey;

/** A person's mark on one message: sent again, Not now taken or told in person belong to that message, not to the guest. */
export function personAt(of: ReachedOf, key: PersonKey): string {
  return `${of}.${key}`;
}

export type Open =
  | { kind: 'guest'; key: GuestKey }
  | { kind: 'many'; key: ManyKey }
  | { kind: 'draft' }
  | { kind: 'reached'; of: ReachedOf }
  | null;

export type Step =
  | 'write'
  | 'preview'
  | 'check'
  | 'countdown'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'scheduled'
  | 'cancelled';

export const COUNTDOWN_SECONDS = 10;
export const SUBJECT_MOST = 150;
export const MESSAGE_MOST = 10_000;

export type LongField = 'subject' | 'body';

/** Why an event can't send (sc-3942's 409): a Draft, or finished more than 30 days ago. */
export type Closed = 'draft' | 'ended';
export const SENDING_SECONDS = 3;
/** sc-134137: the demo's stand-in for Soirely's answer to Send to {count} people, and to a Cancel. */
export const ANSWER_SECONDS = 2;

export interface Moment {
  date: string;
  time: string;
}

export interface Draft {
  to: ToGroup;
  channels: Record<ChannelKey, boolean>;
  subject: string;
  body: string;
  step: Step;
  seconds: number;
  wait: number | null;
  cancelled: boolean;
  at: Moment | null;
  was: { subject: string; body: string } | null;
  asking: boolean;
  cancelledAt: string | null;
  time: string;
  seen: number;
  soFar: number | null;
  outcome?: 'sent' | 'tooLate' | 'nobody';
  cancelledBy?: string;
  /** sc-3963: its event is paused, so it waits whichever side of its time it is. */
  paused?: boolean;
  /** sc-3963: Soirely cancelled it because its event finished first. */
  finished?: boolean;
  /** sc-156159: Soirely cancelled it when the organisation's messages were stopped. */
  caught?: boolean;
  /** The To choices that match nobody in this sample. */
  zero: readonly ToGroup[];
  /** The fields over their limit at the last Send, kept until each is short enough. */
  over: readonly LongField[];
  /** sc-199878: how many Sends could not load the check's numbers since the host last typed, said above the composer. */
  numbersLost?: number | undefined;
  /** sc-134174: the Cancel did not stop it; said under the message until the next send. */
  notCancelled?: NotCancelled | undefined;
  /** sc-185392: a Cancel the app could not confirm either way; shown once its wait runs out, until it settles. */
  unconfirmed?: Unconfirmed | undefined;
  /** sc-134137: Send to {count} people pressed and Soirely not yet answered, or why it was not sent. */
  going?: 'waiting' | 'offline' | 'refused';
  /** sc-3963: the waiting channels a Send without left out; the check keeps its ticks until Soirely answers. */
  without?: readonly ChannelKey[] | undefined;
  /** sc-203546: Soirely's answer to the next Send is lost, and what a Check status then finds. */
  loses?: SendFinds | undefined;
  losesIn?: Language | undefined;
  /** sc-224837: how long the demo holds the next Send or Check status, and what it then comes to. */
  slow?: Slow | undefined;
  /** The language of a refusal Check status found; a refusal straight from Send is in English. */
  refusedIn?: Language | undefined;
  /** sc-203546: the app cannot tell whether Soirely accepted this Send; nothing sends it again until it can. */
  unsure?: Unsure | undefined;
  /** sc-219202: the time of a Schedule not yet answered, refused or never sent; Later… opens on it again. */
  chosen?: Moment | undefined;
  /** sc-219202: how the demo answers the next Schedule; absent, it goes at once. */
  scheduleGoes?: ScheduleGoes | undefined;
  /** sc-178356: on a follow-up's own draft, the first message's guests since removed or erased, whom it leaves out; `checkOf` subtracts them. On a sent message, see `followLeft`. */
  gone?: number;
  /** A change's follow-up: its locked chip, and the change's guests still on the list with those it could not tell, which `checkOf` counts since a change's audience is no To group (ux on qa's #198210, lead on #7940). */
  followChange?: FollowChange;
  /** sc-191106: on a sent message, its guests still on the guest list, which only the follow-up under it counts (`followChip`, `composerFollowOf`); its receipts do not. Not `gone`, which counts the removed on the follow-up's own draft. */
  followLeft?: number;
  /** sc-178072: the Send or Schedule that failed while an earlier Cancel was held, said under the cancelled line once that Cancel answers. */
  failedBeside?: NotSent;
  /** sc-134137: seconds until Soirely answers the press, or a Cancel on its way while the countdown holds. */
  answerIn?: number;
  /** sc-134137: a Send or Schedule that failed after a Cancel closed its check, said under its own bubble. */
  notSent?: NotSent | undefined;
  /** sc-31556: To as the web's Who gets it; absent, or All guests, Coming and Hasn't replied as picked, it sends by `to` as before. */
  audience?: Audience | undefined;
  /** sc-31556: Send or Done refused for its audience, said beside To or above Send's row. */
  toRefused?: ToRefusal | undefined;
  /** sc-31556: the event's saved audiences as this message last saw them, so its chip names the one picked. */
  book?: Book | undefined;
  cannotText?: CannotText | undefined;
  /** sc-203693: how each paid notice of this sent message stands, held for credits or gone. */
  heldReport?: HeldReport;
  /** Kept when one before it goes back to the box, so its marks stay with it. */
  nth?: number;
  results?: Results;
  gained?: number;
  resentOut?: number;
  fixedBefore?: readonly PersonKey[];
}

export interface Results {
  groups: readonly ReachGroup[];
  reachedRows: readonly NotReached[];
}

export type NotCancelled = 'offline' | 'retry' | 'went';

export interface NotSent {
  why: 'offline' | 'refused';
  at?: Moment;
  /** Try again pressed and Soirely not yet answered: no line, Try again greyed (#172703). */
  waiting?: boolean;
  /** The demo's next answer to Try again fails for this reason (#172702). */
  again?: 'offline' | 'refused';
}

/** sc-134174: the seconds left when a refused Cancel's state opens, as the board draws it. */
export const LEFT_AT_OPEN = 7;

/** A conversation of the hosts' own messages: `base` is the sample message it follows up, `earlier` what it already sent. */
export interface Thread {
  id: string;
  base: ManyKey | null;
  earlier: readonly Draft[];
}

export interface Kept extends Thread {
  draft: Draft;
  /** Its people's marks while another message is open, back on it when it opens again (sc-3966). */
  marks?: DraftMarks;
  /** ux #172989: a New message whose Cancel was answered while the host was elsewhere; its row says Cancelled until it is opened. */
  away?: boolean;
}

/** ux #172989: a kept New message the late answer to its Cancel has just cancelled. */
function keptTicked(kept: Kept): Kept {
  const draft = tickDraft(kept.draft);
  const away =
    kept.away === true ||
    (kept.base == null &&
      kept.earlier.length === 0 &&
      holding(kept.draft) &&
      !holding(draft) &&
      draft.cancelled);

  return { ...kept, earlier: kept.earlier.map(tickEarlier), draft, ...(away ? { away } : {}) };
}

type DraftMarks = Pick<
  Messages,
  | 'again'
  | 'toldIn'
  | 'waiting'
  | 'texted'
  | 'resentOn'
  | 'resentOut'
  | 'whatsAppHeld'
  | 'fixedBefore'
  | 'landed'
>;

export interface TellPart {
  item: string;
  lines: readonly string[];
  who: string;
}

export interface TellChange {
  lines: readonly string[];
  what: readonly string[];
  address?: boolean;
  /** Who it goes to; null drops the line (Replace link, and several audiences under Message). */
  who?: string | null;
  /** Changes for different guests, each under its banner item with its own audience (pm, 13 Nov, #45229). */
  parts?: readonly TellPart[];
  tables?: boolean;
  /** The guest's email subject when the send is one kind other than a field (the API's change_notice.subject); absent, `Changed:`. */
  subject?: string;
  /** Exactly one guest: the title names them (l10n, 13 Nov, #45245). */
  name?: string;
  figures?: TellFigures;
  held?: number;
  quiet?: { count: number; time: string };
}

/** The row Send leaves in Messages (pm, 7 Nov, #32026): Needs you while anyone is unreached, Done once all are. */
export interface FollowChange {
  chip: string;
  count: number;
  cannot: number;
}

export interface ChangeRow {
  what: readonly string[];
  /** Who it went to, by kind (sc-4330, pm on #178572). */
  to: string;
  reached: number;
  of: number;
  /** The opened card's title, the guest's email subject (sc-4330, ux on #179093). */
  subject?: string;
  /** Its one guest has since been removed or erased (sc-4330, #179094). */
  gone?: boolean;
  /** The channels its Send recorded, when not the sample's Email and SMS (sc-4330, pm's Clarified, 17 Dec). */
  channels?: readonly ChannelKey[];
  /** Sent with no note: the opened card shows no hosts' bubble, as the web's (sc-4330, lead on #7198). */
  noNote?: boolean;
  /** The follow-up's To word, when the row's words are another locale's (sc-179346). */
  toWord?: string;
  /** The follow-up chip's audience, without the row's To (pm on #182573). */
  chip?: string;
}

/** How Soirely's notice of an answer went: told, held for credits (sc-3932), or held 48 hours and not sent (sc-3950). */
export type Notice = 'told' | 'held' | 'tooLate';

export interface Answer {
  text: string;
  time: string;
  seen: string | null;
  by: ChannelKey;
  notice: Notice;
  /** sc-3976: the notice refused on its channel with Who it reached's reason, or waiting for quiet hours to end. */
  refused?: { reason: string; mark: MarkKey };
  waits?: string;
  /** No channel can tell the guest: the answer is on their page with no notice line. */
  untold?: true;
}

export interface Messages {
  phase: 'loading' | 'first' | 'list';
  open: Open;
  thread: Thread | null;
  draft: Draft | null;
  kept: readonly Kept[];
  made: number;
  picking: boolean;
  arrived: boolean;
  done: readonly GuestKey[];
  doneAt: Partial<Record<GuestKey, string>>;
  /** A message to many marked done, and when (AC 23): it stays in Done, whatever bounces later. */
  manyDone: Partial<Record<ManyKey, string>>;
  answers: Partial<Record<GuestKey, Answer>>;
  /** sc-224230's sample guest in the first conversation's place. */
  ada?: boolean;
  /** sc-3976 (Decided, 17 Dec): guests whose latest message is answered; they sit in Done with neither Mark as done nor Mark as waiting until they write again. */
  answered?: readonly GuestKey[];
  /** Answered guests who wrote again: the answer they had, shown above what they wrote. */
  wroteAgain?: Partial<Record<GuestKey, Answer>>;
  typed: Partial<Record<GuestKey, string>>;
  balance: number;
  tellBy: Partial<Record<GuestKey, ChannelKey>>;
  heldTooLong: boolean;
  matched: string | null;
  matching: boolean;
  when: boolean;
  untold: boolean;
  /** Only this thread id is listed as sent, so a later New lists as written. */
  listSent?: string;
  /** The list did not load (sc-3974): only the Automatic messages row stays, above Try again. */
  notLoaded: boolean;
  telling: boolean;
  change: TellChange;
  tell: TellRun;
  changeRow: ChangeRow | null;
  fixing: boolean;
  fixed: Partial<Record<PersonKey, string>>;
  /** Every fix and add made for a person, the latest last, so a resend can tell them on each channel they were given. */
  hows: Partial<Record<PersonKey, readonly FixKind[]>>;
  fixedBefore?: readonly PersonKey[];
  again: Partial<Record<string, string>>;
  waiting: readonly string[];
  toldIn: Partial<Record<string, string>>;
  said: string | null;
  filter: ReachFilter | null;
  filtering: boolean;
  resending: boolean;
  resendingOf?: ReachedOf | undefined;
  landed?: Partial<Record<string, true>>;
  bell: boolean;
  /** Mark all read: the bell's items that are not the event's Guest replies, which reads its look (sc-4331). */
  allRead: boolean;
  told: string | null;
  preview?: Previewing;
  inserting?: boolean;
  refusedSave?: Refusal;
  waits?: Waits;
  stopping?: Stopping;
  /** The instant the check reads as now for quiet hours (sc-3946); without it, every number is inside hours. */
  clock?: string;
  smsFailed?: boolean;
  closed: Closed | null;
  /** A list holding only these guests' conversations: a Draft's, where a guest wrote first and nothing was ever sent (sc-3976, 14 Dec point 4). */
  only?: readonly GuestKey[];
  /** The language the title row speaks; the rest of the demo stays in English (sc-107762). */
  titleIn: 'en' | 'fr';
  /** WhatsApp's receipts (sc-3950): Parking told by email and WhatsApp stands in Parking's place. */
  receipts: boolean;
  /** Without messages.read: the area opens the refusal, with no list and no count. */
  forbidden: boolean;
  /** messages.read alone (sc-32077): no New, no To, no composer; sc-3957's line where the composer would be. */
  noManage: boolean;
  /** sc-3976: the open state's facts about one guest's notice and conversation, and who reads it when not the owner. */
  notice?: NoticeCase;
  reader?: string;
  tap?: TapCase;
  /** sc-3966: Parking told by Email only, or the just-sent message with a text waiting for the morning. */
  sample?: ReachSample;
  /** The resend check's ticks as the host chose them, set by a state; pressing Resend opens on the message's own. */
  resendTicks?: Readonly<Record<ChannelKey, boolean>> | undefined;
  /** The person whose Try SMS instead is open, and what Send by SMS did, by message. */
  trying?: string | null;
  texted?: Partial<Record<string, Texted>>;
  /** sc-201616: the one Send by SMS last refused, and why. */
  textRefused?: { at: string; country: string } | undefined;
  /** A resend of a message that went on no channel: the channels each person was told on, and how many of those not drawn it told (sc-3966, Decided 14 Dec). */
  resentOn?: Partial<Record<string, readonly ChannelKey[]>>;
  resentOut?: number;
  /** Those whose resend by WhatsApp waits for credits, as a held text does. */
  whatsAppHeld?: readonly string[];
  /** A day's Reminders to answer as its own row in Done (sc-3974, #108088). */
  autoSent?: boolean;
  /** Opened while its deliveries load: the head and line show, the receipt is quiet shapes (pm, 29 Nov, on #108146). */
  autoSentLoading?: boolean;
  /** sc-112821: the day's Reminders to answer went by email and by SMS, each guest on their invitation's channels; 'whatsApp' by WhatsApp too (sc-181859). */
  autoBoth?: boolean | 'whatsApp';
  /** sc-152467: the invitation sent from the web's composer with the hosts' note, with no words to fill it in, or while its words load. */
  inviteAs?: 'note' | 'plain' | 'loading';
  /** sc-174692: every guest the invitation went to has since been removed or erased, so it counts nobody. */
  inviteGone?: boolean;
  /** sc-178356: how many of the guests Parking went to have since been removed or erased; a follow-up goes to the rest. */
  parkingGone?: number;
  /** sc-184409: Parking's last guest is removed in another session as this press reaches Soirely: Send, or the check's Send. */
  parkingLast?: 'send' | 'check' | undefined;
  /** sc-184409: the follow-up Soirely refused because nobody was left, kept as typed under the refusal. */
  followRefused?: string | undefined;
  /** sc-174692: Parking sent with no channel ticked, so it went on the guests' pages alone. */
  parkingPageOnly?: boolean;
  /** sc-4329: the day's Before you come in its place, and how its SMS and WhatsApp went. */
  autoBefore?: BeforeCase;
  /** sc-172092: Before you come switched off after its send and before the start, so its Who it reached sends nothing. */
  beforeOff?: boolean;
  /** sc-3932: what waits for credits, and the WhatsApp messages the send just held. */
  held?: HeldState;
  /** sc-163882: the warnings of automatic sends the credits can't cover, at the top of Messages. */
  credits?: CreditsState;
  heldAfterSend?: HeldAfterSend | undefined;
  /** sc-31556: the event's saved audiences and groups, and how To opens. */
  book?: Book;
  toView?: ToView;
  toOffline?: boolean;
  toUnloaded?: readonly Unloaded[];
  toAddresses?: boolean;
  soirelyStop?: SoirelyStop;
  /** Where Soirely's stop last refused a Send: the composer, a guest's answer box, Tell guests, or Who it reached's Resend or one person's send. */
  stopRefusedIn?: StopRefusedIn;
}

export type StopRefusedIn = GuestKey | 'composer' | 'resend' | 'tell' | `person.${PersonKey}`;

/** Who it reached's sends (sc-156159): a stop refuses each where it was pressed, and nothing is sent or spent. */
function stopRefused(m: Messages, where: StopRefusedIn, press = onConfirmPress): Messages | null {
  if (m.soirelyStop == null || press(m.soirelyStop) !== 'refuse') return null;

  return refusedBy(m, m.soirelyStop, where);
}

/** A scheduled message is still waiting while it is open in Edit (`was`) or in Send now's check (`at`), as well as at rest. */
function stillWaiting(draft: Draft): boolean {
  return (
    draft.step === 'scheduled' || draft.was != null || (draft.step === 'check' && draft.at != null)
  );
}

/** A refusal tells the page of the stop, and the stop has already cancelled every message still waiting. */
function refusedBy(m: Messages, stop: SoirelyStop, where: StopRefusedIn): Messages {
  const caught = (draft: Draft): Draft =>
    stillWaiting(draft) ? { ...draft, ...CAUGHT, was: null } : draft;

  return {
    ...m,
    draft: m.draft == null ? m.draft : caught(m.draft),
    kept: m.kept.map((one) => ({ ...one, draft: caught(one.draft) })),
    soirelyStop: refusedNow(stop),
    stopRefusedIn: where,
  };
}

/** The refusal stays where Send was pressed, so it goes once another conversation or draft opens; the notice stays. */
function unrefused(m: Messages): Messages {
  if (m.stopRefusedIn == null && m.textRefused == null) return m;
  const { stopRefusedIn: _gone, textRefused: _went, ...rest } = m;

  return rest;
}

export function blankDraft(): Draft {
  return {
    to: 'all',
    channels: { email: true, sms: true, wa: false },
    subject: '',
    body: '',
    step: 'write',
    seconds: COUNTDOWN_SECONDS,
    wait: null,
    cancelled: false,
    at: null,
    was: null,
    asking: false,
    cancelledAt: null,
    time: NOW,
    seen: 3,
    soFar: null,
    zero: [],
    over: [],
  };
}

/** Counted as on the web: the characters left once spaces at the start and end are trimmed. */
export function lengthOf(text: string): number {
  return Array.from(text.trim()).length;
}

export function overOf(draft: Draft): LongField[] {
  return [
    ...(lengthOf(draft.subject) > SUBJECT_MOST ? (['subject'] as const) : []),
    ...(lengthOf(draft.body) > MESSAGE_MOST ? (['body'] as const) : []),
  ];
}

export function matchesNobody(draft: Draft): boolean {
  return !isRich(draft) && draft.zero.includes(draft.to);
}

/** Whether To itself holds Send back: nobody matches it, or no guest is chosen. */
export function refusedForTo(draft: Draft): boolean {
  return matchesNobody(draft) || draft.toRefused?.at === 'to';
}

export function isRich(draft: Pick<Draft, 'audience' | 'book'>): boolean {
  return draft.audience != null && toBaseOf(draft.audience, draft.book ?? BOOK) == null;
}

export function bookOf(m: Pick<Messages, 'book'>): Book {
  return m.book ?? BOOK;
}

/** To's chip for a draft: the web's words for a rich audience, else the app's as before. */
export function draftChip(draft: Draft): string {
  if (draft.heldReport != null) return followChip(draft);

  return draft.audience != null && isRich(draft)
    ? chipWords(draft.audience, draft.book ?? BOOK)
    : toChip(draft.to, draft.zero);
}

/** sc-188197: a follow-up's locked chip, the original audience in full and its count; To stays beside it, never in it. With nobody left, the audience alone (sc-191106). */
export function followChip(draft: Draft): string {
  if (draft.followChange != null) return draft.followChange.chip;
  if (draft.heldReport != null) return countKept(TO_WORD[draft.to], draft.heldReport.count);
  const audience = draft.audience;
  if (audience == null || !isRich(draft))
    return countKept(TO_WORD[draft.to], countOf(draft.to, draft.zero));
  const groups = (draft.book ?? BOOK).groups;
  const count =
    audience.kind === 'who' && audience.pick !== 'chosen'
      ? (draft.followLeft ?? resultOf(draft).count)
      : (audienceCountOf(audience, groups) ?? 0);
  const words = audienceWords(audience, groups);

  return count === 0 ? words : countKept(words, count);
}

/** sc-221370: a follow-up that matched nobody names the first message's audience with no count, since none is left. */
export function matchedNobody(draft: Draft): boolean {
  return draft.outcome === 'nobody';
}

export function followChipLeft(draft: Draft): string {
  return matchedNobody(draft) ? TO_WORD[draft.to] : followChip(draft);
}

/** A thread that follows up what it already sent: its To is locked. */
export function followsUp(thread: Thread): boolean {
  return thread.base != null || thread.earlier.length > 0;
}

/** Whether the To row stays under the bar; with the keys up only a follow-up's does, as in the product (sc-188197). */
export function headFixedOf({
  head,
  headPinned,
  keysUp,
  sideways,
}: {
  head: boolean;
  headPinned: boolean;
  keysUp: boolean;
  sideways: boolean;
}): boolean {
  return head && (!keysUp || (headPinned && !sideways));
}

/** Where a refused Send's line is: under the Subject at the composer's head, or under the Message at its end. */
export type RefusedAt = 'head' | 'end' | null;

/** The refusal the page settles at: none as the keys come up, so the field they come up for wins (sc-199878). */
export function refusalToSettleAt({
  refused,
  opening,
}: {
  refused: RefusedAt;
  opening: boolean;
}): RefusedAt {
  return opening ? null : refused;
}

/** Where the page opens for the Subject: the composer's own top, under a stop notice in the same foot (sc-199878, dev2 #200905). */
export function subjectTopAt({
  footAt,
  composerFoot,
  composer,
}: {
  footAt: number;
  composerFoot: number;
  /** The composer's height, or null while Send is in its own row. */
  composer: number | null;
}): number {
  return composer == null ? footAt : Math.max(footAt, composerFoot - composer);
}

/** To's words in a draft's row: the chip's words for a rich audience, else the group's. */
export function toWordsOf(draft: Draft): string {
  return draft.audience != null && isRich(draft)
    ? chipWords(draft.audience, draft.book ?? BOOK)
    : TO_WORD[draft.to];
}

export function sampleDraft(step: Step = 'write'): Draft {
  return { ...blankDraft(), to: 'coming', subject: SUBJECT, body: BODY, step };
}

const SCHED: Kept = {
  id: 'sched',
  base: null,
  earlier: [],
  draft: {
    ...blankDraft(),
    to: 'coming',
    subject: SCHEDULED,
    body: SCHEDULED_BODY,
    step: 'scheduled',
    at: SCHEDULE_AT,
    time: '',
  },
};

const NEW_THREAD: Thread = { id: 'new-1', base: null, earlier: [] };

const INES_ANSWERED: Answer = {
  text: ANSWERS.ines ?? '',
  time: '09:20',
  seen: '09:31',
  by: 'email',
  notice: 'told',
};

/** A guest whose latest message the hosts answered: in Done, offering neither Mark as done nor Mark as waiting (sc-3976, Decided, 17 Dec). */
/** sc-224230: the same conversation with the sample guest whose name is in the reply. */
export function asAda(m: Messages): Messages {
  const { ines } = m.answers;

  return {
    ...m,
    ada: true,
    ...(ines == null ? {} : { answers: { ...m.answers, ines: { ...ines, text: PRIVATE_REPLY } } }),
  };
}

export function answeredOf(m: Pick<Messages, 'answered'>, key: GuestKey): boolean {
  return (m.answered ?? []).includes(key);
}

const BASE: Messages = {
  phase: 'list',
  open: null,
  thread: null,
  draft: null,
  kept: [SCHED],
  made: 1,
  picking: false,
  arrived: false,
  done: [],
  doneAt: {},
  manyDone: {},
  answers: {},
  typed: {},
  balance: BALANCE,
  tellBy: {},
  heldTooLong: false,
  matched: null,
  matching: false,
  when: false,
  untold: false,
  notLoaded: false,
  telling: false,
  change: { lines: [say.startMoved(TELL.now, TELL.was)], what: [W.newStartTime] },
  tell: RUN,
  changeRow: null,
  fixing: false,
  fixed: {},
  hows: {},
  again: {},
  waiting: [],
  toldIn: {},
  said: null,
  filter: null,
  filtering: false,
  resending: false,
  bell: false,
  allRead: false,
  told: null,
  closed: null,
  titleIn: 'en',
  receipts: false,
  forbidden: false,
  noManage: false,
};

const ALL_CHANNELS = { email: true, sms: true, wa: true };
/** A follow-up goes by email, whatever its first message went by, as the app's and the web's do (sc-129290). */
const BY_EMAIL = { email: true, sms: false, wa: false };

const DRAFTED: Partial<Record<MessagesState, Draft>> = {
  write: sampleDraft('write'),
  preview: sampleDraft('preview'),
  check: sampleDraft('check'),
  countdown: sampleDraft('countdown'),
  cancelled: { ...sampleDraft('write'), cancelled: true },
  checkWaiting: { ...sampleDraft('check'), going: 'waiting', answerIn: ANSWER_SECONDS },
  checkOffline: { ...sampleDraft('check'), going: 'offline' },
  checkRefused: { ...sampleDraft('check'), going: 'refused' },
  cancelHeld: { ...sampleDraft('countdown'), seconds: 1, answerIn: ANSWER_SECONDS },
  sending: sampleDraft('sending'),
  sent: sampleDraft('sent'),
  failed: sampleDraft('failed'),
  later: sampleDraft('check'),
  checkAll: { ...sampleDraft('check'), to: 'all' },
  checkNotReplied: { ...sampleDraft('check'), to: 'notReplied' },
  checkChannels: { ...sampleDraft('check'), channels: { email: true, sms: false, wa: false } },
  checkNoTicks: { ...sampleDraft('check'), channels: { email: false, sms: false, wa: false } },
  noSubject: { ...sampleDraft('sent'), subject: '', seen: 12 },
  insert: sampleDraft('write'),
  previewAs: { ...sampleDraft('preview'), body: DATED_BODY },
  previewGreetAs: { ...sampleDraft('preview'), body: DATED_BODY },
  previewChose: { ...sampleDraft('preview'), body: DATED_BODY },
  previewLoading: { ...sampleDraft('preview'), body: DATED_BODY },
  previewFailed: { ...sampleDraft('preview'), body: DATED_BODY },
  previewFailedNoBand: { ...sampleDraft('preview'), body: DATED_BODY },
  previewGone: { ...sampleDraft('preview'), body: DATED_BODY },
  previewGoneLast: { ...sampleDraft('write'), body: DATED_BODY },
  previewNobody: { ...sampleDraft('write'), body: DATED_BODY, zero: ['coming'] },
  previewMarkup: { ...sampleDraft('preview'), body: DATED_BODY },
  typedBraces: { ...sampleDraft('write'), body: BRACED_BODY },
  previewBraces: { ...sampleDraft('preview'), body: BRACED_BODY },
  noTokens: { ...sampleDraft('preview'), body: PLAIN_BODY },
  nobody: { ...sampleDraft('write'), zero: ['coming'] },
  longSubject: { ...sampleDraft('write'), subject: LONG_SUBJECT, over: ['subject'] },
  longMessage: { ...sampleDraft('write'), body: LONG_BODY, over: ['body'] },
  whatsAppLine: { ...sampleDraft('write'), to: 'all', channels: ALL_CHANNELS },
  checkWhatsApp: { ...sampleDraft('check'), to: 'all', channels: ALL_CHANNELS },
  smsLine: { ...sampleDraft('write'), to: 'all' },
  checkQuiet: sampleDraft('check'),
  checkQuietBoth: { ...sampleDraft('check'), channels: ALL_CHANNELS },
  checkNow: sampleDraft('check'),
  previewFirstText: sampleDraft('preview'),
};

const CLOSED: Partial<Record<MessagesState, Closed>> = {
  closedDraft: 'draft',
  closedDraftAnswer: 'draft',
  closedEnded: 'ended',
  titleFrDraft: 'draft',
  titleFrEnded: 'ended',
};

/** messages.read alone on a live, a Draft and a long-finished event: the event's reason is never shown beside the line. */
const NO_MANAGE: Partial<Record<MessagesState, Closed | 'live'>> = {
  noManage: 'live',
  noManageDraft: 'draft',
  noManageEnded: 'ended',
};

export const NO_MANAGE_READER = 'Kofi Mensah';

function closedStart(closed: Closed): Messages {
  return { ...BASE, closed, kept: [], ...(closed === 'draft' ? { phase: 'first' } : {}) };
}

const SCHEDULED_AS: Partial<Record<MessagesState, Partial<Draft>>> = {
  scheduled: {},
  scheduledEdit: { step: 'write', was: { subject: SCHEDULED, body: SCHEDULED_BODY } },
  sendNow: { step: 'check' },
  sendNowQuiet: { step: 'check' },
  cancelAsk: { asking: true },
  scheduledCancelled: { step: 'cancelled', cancelledAt: CANCELLED_AT, time: CANCELLED_AT },
  scheduledPaused: { paused: true },
  scheduledPausedLate: { paused: true, at: { date: DAYS.today, time: '08:00' } },
  scheduledPausedEdit: {
    paused: true,
    step: 'write',
    was: { subject: SCHEDULED, body: SCHEDULED_BODY },
  },
  scheduledFinished: {
    step: 'cancelled',
    cancelledAt: FINISHED_AT,
    time: FINISHED_AT,
    cancelledBy: SOIRELY,
    finished: true,
  },
  scheduledTooLate: { outcome: 'tooLate', at: { date: DAYS.tooLate, time: '09:00' } },
  nobodyDue: { outcome: 'nobody', at: { date: DAYS.nobodyDue, time: '09:00' } },
};

function scheduledStart(change: Partial<Draft>): Messages {
  const { draft, ...thread } = SCHED;

  return { ...BASE, kept: [], thread, draft: { ...draft, ...change }, open: { kind: 'draft' } };
}

const CAUGHT: Partial<Draft> = {
  step: 'cancelled',
  cancelledAt: STOP_AT.time,
  time: STOP_AT.time,
  cancelledBy: SOIRELY,
  caught: true,
};

function soirelyStopStart(state: SoirelyStopState, wide: boolean): Messages {
  const seen = { sample: 'stopCaught', soirelyStop: STOP_SEEN } as const;
  const kept = [{ ...SCHED, draft: { ...SCHED.draft, ...CAUGHT } }];

  switch (state) {
    case 'messagesStopped':
      return { ...startOf('write', wide), ...seen, kept };
    case 'messagesStoppedSent':
      return { ...BASE, ...seen, kept, open: { kind: 'many', key: 'parking' } };
    case 'messagesStoppedAtSend':
      return { ...startOf('write', wide), soirelyStop: STOP_UNSEEN };
    case 'messagesStoppedCaught':
      return { ...BASE, ...seen, kept, open: { kind: 'reached', of: 'parking' } };
    case 'messagesStoppedWhole':
      return { ...scheduledStart(CAUGHT), ...seen, open: wide ? { kind: 'draft' } : null };
  }
}

/** Where a `?state=` opens; `wide` is the iPad, where a conversation stays open beside the list. */
const START_ROW: ChangeRow = {
  what: [W.newStartTime],
  to: W.changeToInvited,
  chip: W.chipInvited,
  reached: TELL.count - TELL.cannot,
  of: TELL.count,
};

const SENT_KIND = {
  changeSentCallOff: 'tellCallOff',
  changeSentEndNow: 'tellEndNow',
} as const;

/** A sent change of one kind, opened: the card titled with the guest's subject (sc-4330, ux on #179093). */
function sentOf(change: TellChange): Messages {
  return { ...BASE, change, changeRow: rowOf(change), open: { kind: 'many', key: 'change' } };
}

/** sc-4330's states: the sheet open, the banner waiting, or what Send left; a field state's lines are the page's. */
function tellStart(state: TellKind, open: Open): Messages {
  switch (state) {
    case 'untoldEvent':
    case 'untoldPaused':
      return { ...BASE, untold: true };
    case 'untoldMerged':
      return { ...BASE, untold: true, open };
    case 'untoldDismissed':
      return { ...BASE, open, told: W.dismissed };
    case 'changeSending':
    case 'allTold':
      return { ...BASE, changeRow: START_ROW };
    case 'changeRow':
      return { ...BASE, changeRow: START_ROW, open };
    case 'changeSent':
      return { ...BASE, changeRow: START_ROW, open: { kind: 'many', key: 'change' } };
    case 'changeSentEmail':
      return {
        ...BASE,
        changeRow: { ...START_ROW, reached: 2, of: 2, channels: ['email'] },
        open: { kind: 'many', key: 'change' },
      };
    case 'changeSentSms':
      return {
        ...BASE,
        changeRow: { ...START_ROW, reached: 2, of: 2, channels: ['sms'] },
        open: { kind: 'many', key: 'change' },
      };
    case 'changeSentNoChannels':
      return {
        ...BASE,
        changeRow: { ...START_ROW, channels: [] },
        open: { kind: 'many', key: 'change' },
      };
    case 'changeSentCallOff':
    case 'changeSentEndNow':
      return sentOf(sheetOf(SENT_KIND[state], null));
    case 'changeSentLink':
    case 'changeSentGone':
    case 'changeSentGonePt': {
      const sent = sentOf(sheetOf('tellLink', null));
      const row = { ...(sent.changeRow ?? START_ROW), noNote: true };
      const gone = { ...row, to: W.changeToGone, chip: W.goneAudience, gone: true };

      return {
        ...sent,
        changeRow:
          state === 'changeSentLink'
            ? row
            : state === 'changeSentGonePt'
              ? { ...gone, ...GONE_PT }
              : gone,
      };
    }
    case 'changeMerged':
      return { ...BASE, changeRow: { ...START_ROW, what: [W.newStartTime, W.newVenue] }, open };
    case 'changeDone':
      return {
        ...BASE,
        changeRow: { what: [W.menuAgain], to: W.changeToMenu, chip: W.chipMenu, reached: 6, of: 6 },
        open,
      };
    default:
      return { ...BASE, telling: true, tell: runOf(state) };
  }
}

/** sc-134174: a follow-up whose Cancel was refused offline or for another reason, counting at 7, or gone before it reached Soirely. */
function notCancelledStart(
  state: 'notCancelledOffline' | 'notCancelledRetry' | 'notCancelledWent',
): Messages {
  const follow = { ...sampleDraft('sent'), subject: '', body: FOLLOW_UP, time: '10:05' };

  return {
    ...BASE,
    open: { kind: 'draft' },
    thread: { ...NEW_THREAD, earlier: [{ ...sampleDraft('sent'), seen: 41 }] },
    draft:
      state === 'notCancelledWent'
        ? { ...follow, notCancelled: 'went' }
        : {
            ...follow,
            step: 'countdown',
            seconds: LEFT_AT_OPEN,
            notCancelled: state === 'notCancelledOffline' ? 'offline' : 'retry',
          },
  };
}

/** sc-185392: the follow-up with its Cancel pressed at "Sending in 1…" and held, or already past the app's wait. */
function unconfirmedStart(state: UnconfirmedState): Messages {
  const follow: Draft = {
    ...sampleDraft('countdown'),
    subject: '',
    body: FOLLOW_UP,
    time: '10:05',
    seconds: opensHeld(state) ? 1 : 0,
    unconfirmed: unconfirmedOf(state),
    ...(opensHeld(state) ? { answerIn: ANSWER_SECONDS } : {}),
    results: followUpResults('10:05', '10:06'),
  };

  return {
    ...BASE,
    open: { kind: 'draft' },
    thread: { ...NEW_THREAD, earlier: [{ ...sampleDraft('sent'), seen: 41 }] },
    draft: follow,
  };
}

function receiptStart(state: ReceiptState): Messages {
  const first: Draft = { ...sampleDraft('sent'), time: '09:12', seen: 41, results: FIRST_RESULTS };
  const followUp: Draft = {
    ...sampleDraft('sent'),
    subject: '',
    body: FOLLOW_UP,
    time: '09:30',
    seen: 12,
    results: followUpResults('09:30', '09:31'),
  };

  return {
    ...BASE,
    thread: { ...NEW_THREAD, earlier: [first] },
    draft: followUp,
    open:
      state === 'twoReceipts'
        ? { kind: 'draft' }
        : { kind: 'reached', of: state === 'twoReceiptsFirst' ? earlierOf(first, 0) : 'draft' },
  };
}

/** sc-203546: a New message at its check: paid by credits, or at 0 credits with both paid channels waiting. */
function unsureSendStart(state: UnsureSendState): Messages {
  const noCredits = state === 'sendUnsureEmailOnly';
  const quiet = state === 'sendUnsureRefusedQuiet' || state === 'sendUnsureRefusedQuietEs';
  const check: Draft =
    noCredits || quiet ? { ...sampleDraft('check'), channels: ALL_CHANNELS } : sampleDraft('check');

  const atCheck: Messages = {
    ...BASE,
    open: { kind: 'draft' },
    thread: NEW_THREAD,
    ...(noCredits ? { balance: 0 } : {}),
    ...(noCredits || quiet ? { clock: QUIET_NOW } : {}),
    draft: unsureSendDraft(state, check, ANSWER_SECONDS),
  };

  return opensReopened(state) ? reopenedApp(atCheck) : atCheck;
}

/** sc-221370: a follow-up at its check under the message it follows up, its Send unanswered, unconfirmed or offline. */
function unsureFollowStart(state: UnsureFollowState): Messages {
  const check: Draft = {
    ...sampleDraft('check'),
    subject: '',
    body: FOLLOW_UP,
    channels: { email: true, sms: true, wa: false },
    time: '10:05',
    seen: 12,
    results: followUpResults('10:05', '10:06'),
  };
  const gates: Draft = {
    ...sampleDraft('countdown'),
    subject: '',
    body: GATES,
    time: '10:04',
    seconds: 4,
    answerIn: ANSWER_SECONDS + 1,
  };
  const first: Draft = { ...sampleDraft('sent'), seen: 41 };
  const atCheck: Messages = {
    ...BASE,
    open: { kind: 'draft' },
    thread: {
      ...NEW_THREAD,
      earlier: state === 'followUnsureBeside' ? [first, gates] : [first],
    },
    ...(state === 'followUnsureQuiet' ? { clock: QUIET_NOW } : {}),
    draft: unsureFollowDraft(state, check, ANSWER_SECONDS),
  };

  return followReopened(state) ? reopenedApp(atCheck) : atCheck;
}

/** sc-224837: a New message at its check, or unconfirmed, its countdown slow to be confirmed. */
function slowCountdownStart(state: SlowCountdownState): Messages {
  return {
    ...BASE,
    open: { kind: 'draft' },
    thread: NEW_THREAD,
    draft: slowCountdownDraft(state, sampleDraft('check')),
  };
}

/** sc-219202: a New message at its check, its Schedule's answer lost or its phone offline. */
function unsureScheduleStart(state: UnsureScheduleState): Messages {
  const { draft, when, reopened } = unsureScheduleOpens(
    state,
    sampleDraft('check'),
    ANSWER_SECONDS,
  );
  const atCheck: Messages = {
    ...BASE,
    open: { kind: 'draft' },
    thread: NEW_THREAD,
    when,
    draft,
  };

  return reopened ? reopenedApp(atCheck) : atCheck;
}

/** sc-203546: the app closed and opened again on Messages: the list, with the message it was open on kept as a row. */
export function reopenedApp(m: Messages): Messages {
  const parked = park(m);

  return {
    ...parked,
    open: null,
    when: false,
    kept: parked.kept.map((kept) => ({
      ...kept,
      earlier: kept.earlier.map(afterReopen),
      draft: afterReopen(kept.draft),
    })),
  };
}

export const GATES = 'The gates open at 17:30, not 17:00. Come to the side gate on Wrenfield Mews.';

export const NOT_SCHEDULED_AT: Moment = { date: '2026-11-05', time: '17:00' };

/** sc-134137, #172304 and #172351: Gates cancelled back into the box while the next follow-up's Send or Schedule was on its way, which then failed. */
function cancelThenFailedStart(scheduled: boolean, failsAgain = false): Messages {
  const notSent: NotSent = scheduled
    ? { why: 'refused', at: NOT_SCHEDULED_AT }
    : { why: 'offline' };

  return {
    ...BASE,
    open: { kind: 'draft' },
    thread: {
      ...NEW_THREAD,
      earlier: [
        { ...sampleDraft('sent'), seen: 41 },
        {
          ...sampleDraft('failed'),
          subject: '',
          body: FOLLOW_UP,
          time: '10:05',
          notSent: failsAgain ? { ...notSent, again: scheduled ? 'offline' : 'refused' } : notSent,
        },
      ],
    },
    draft: { ...sampleDraft('write'), subject: '', body: GATES, cancelled: true },
  };
}

/** sc-178072: the follow-up cancelled at "Sending in 1…", and Gates' Send or Schedule failing while that Cancel was held. */
function cancelBesideStart(
  state:
    | 'cancelBesideSendOffline'
    | 'cancelBesideSendRefused'
    | 'cancelBesideScheduleOffline'
    | 'cancelBesideScheduleRefused'
    | 'cancelBesideCleared'
    | 'cancelBesideNone',
): Messages {
  const why = state.endsWith('Refused') ? 'refused' : 'offline';
  const failedBeside: NotSent | undefined =
    state === 'cancelBesideCleared' || state === 'cancelBesideNone'
      ? undefined
      : state.startsWith('cancelBesideSchedule')
        ? { why, at: NOT_SCHEDULED_AT }
        : { why };
  const draft: Draft = {
    ...sampleDraft('write'),
    subject: '',
    body: `${FOLLOW_UP}\n\n${GATES}`,
    cancelled: true,
    ...(failedBeside == null ? {} : { failedBeside }),
  };

  return {
    ...BASE,
    open: { kind: 'draft' },
    thread: { ...NEW_THREAD, earlier: [{ ...sampleDraft('sent'), seen: 41 }] },
    draft,
  };
}

/** sc-178072: a Send that failed in the box while an earlier Cancel was held, kept for the cancelled line's side. */
function failedBefore(draft: Draft): NotSent | undefined {
  return draft.going === 'offline' || draft.going === 'refused'
    ? { why: draft.going }
    : draft.failedBeside;
}

/** sc-178072: the Not sent line goes once the host presses Send or Schedule again. */
function unbeside(m: Messages): Messages {
  if (m.draft?.failedBeside == null) return m;
  const { failedBeside: _gone, ...draft } = m.draft;

  return { ...m, draft };
}

export const SHUTTLE = 'Shuttle from the station';

/** #172706: a New whose Send was on its way when the host opened another conversation and cancelled a follow-up there; the New failed in its own check, kept as its own row. */
function cancelThenNewFailedStart(): Messages {
  const kept: Kept = {
    id: 'new-2',
    base: null,
    earlier: [],
    draft: {
      ...sampleDraft('check'),
      subject: SHUTTLE,
      body: 'A shuttle leaves Baker Street station at 16:30 and 17:00 for the gates.',
      going: 'offline',
    },
  };

  return {
    ...BASE,
    open: { kind: 'draft' },
    kept: [kept, ...BASE.kept],
    thread: { ...NEW_THREAD, earlier: [{ ...sampleDraft('sent'), seen: 41 }] },
    draft: { ...sampleDraft('write'), subject: '', body: GATES, cancelled: true },
  };
}

/** sc-31556: writing to many with To open on its state, as the web's Who gets it seeds it. */
function toMessagesStart(state: ToState): Messages {
  const start = toStartOf(state);

  return {
    ...BASE,
    open: { kind: 'draft' },
    picking: start.open,
    thread: NEW_THREAD,
    draft: {
      ...sampleDraft('write'),
      to: toBaseOf(start.audience, start.book) ?? 'coming',
      audience: start.audience,
      toRefused: start.refused ?? undefined,
      book: start.book,
    },
    book: start.book,
    toView: start.view,
    toOffline: start.offline,
    toUnloaded: start.unloaded,
    toAddresses: start.addresses,
  };
}

/** ux #172989's five states: "Dinner starts at seven" sent, then "Band call at five" cancelled while the host wrote elsewhere. */
function cancelledAwayStart(state: CancelledAwayState, wide: boolean): Messages {
  const dinner: Draft = {
    ...blankDraft(),
    subject: AWAY.dinner.subject,
    body: AWAY.dinner.body,
    step: 'sent',
    time: AWAY.dinner.time,
    seen: 41,
  };
  const cancelledNew = (
    id: string,
    to: ToGroup,
    one: { subject: string; body: string; time: string },
  ): Kept => ({
    id,
    base: null,
    earlier: [],
    draft: {
      ...blankDraft(),
      to,
      subject: one.subject,
      body: one.body,
      cancelled: true,
      time: one.time,
    },
    away: true,
  });
  const band = cancelledNew('new-2', 'coming', AWAY.band);
  const reply = cancelledNew('new-3', 'notReplied', AWAY.reply);
  const inFollowUp: Messages = {
    ...BASE,
    made: 3,
    open: { kind: 'draft' },
    thread: { ...NEW_THREAD, earlier: [dinner] },
    draft: { ...blankDraft(), body: AWAY.followUp },
    kept: [band, SCHED],
  };
  const inNew: Messages = {
    ...BASE,
    made: 3,
    open: { kind: 'draft' },
    thread: { id: reply.id, base: null, earlier: [] },
    draft: { ...reply.draft, cancelled: false },
    kept: [band, { ...NEW_THREAD, draft: dinner }, SCHED],
  };
  const opened = (m: Messages): Messages => ({
    ...reduce(m, { type: 'openThread', id: band.id }),
    told: wide ? null : W.cancelled,
  });

  switch (state) {
    case 'newCancelledInFollowUp':
      return inFollowUp;
    case 'newCancelledInNew':
      return inNew;
    case 'newCancelledOpened':
      return opened(inFollowUp);
    case 'newCancelledAside':
      return opened(inNew);
    case 'newCancelledTwo':
      return {
        ...BASE,
        made: 3,
        open: { kind: 'draft' },
        thread: NEW_THREAD,
        draft: dinner,
        kept: [band, reply, SCHED],
      };
  }
}

/** sc-188197: a sent message to guests matching conditions or a group, and its follow-up being written. */
function followAudienceStart(state: FollowAudienceState): Messages {
  const { audience, book } = FOLLOW_AUDIENCES[state];

  return {
    ...BASE,
    book,
    open: { kind: 'draft' },
    thread: {
      ...NEW_THREAD,
      earlier: [{ ...sampleDraft('sent'), to: 'all', audience, book, seen: 41 }],
    },
    draft: { ...blankDraft(), channels: BY_EMAIL, audience, book, body: FOLLOW_UP },
  };
}

/** sc-191106: a message sent to a group, every guest in it since removed; refused, the follow-up typed before the removal is kept. */
function followNobodyStart(state: FollowNobodyState): Messages {
  const { audience, book } = FOLLOW_AUDIENCES.followUpGroup;
  const sent: Draft = {
    ...sampleDraft('sent'),
    to: 'all',
    audience,
    book,
    seen: 41,
    followLeft: 0,
  };

  return {
    ...BASE,
    book,
    open: { kind: 'draft' },
    thread: NEW_THREAD,
    draft: sent,
    ...(state === 'followGroupRefused' ? { followRefused: LAST_FOLLOW_UP } : {}),
  };
}

function cannotTextStart(state: CannotTextState): Messages {
  const { chosen, step, channels, countries, clock, trying } = cannotTextSeedOf(state);

  return {
    ...BASE,
    open: step === 'sent' ? { kind: 'reached', of: 'draft' } : { kind: 'draft' },
    thread: NEW_THREAD,
    draft: {
      ...sampleDraft(step),
      to: 'all',
      audience: chosenAudience(chosen),
      channels,
      seen: 1,
      cannotText: countries,
    },
    ...(clock == null ? {} : { clock }),
    ...(trying == null ? {} : { trying: personAt('draft', trying) }),
  };
}

export function startOf(state: MessagesState | null, wide: boolean): Messages {
  if (isCannotTextState(state)) return cannotTextStart(state);
  if (isToState(state)) return toMessagesStart(state);
  if (isFollowAudienceState(state)) return followAudienceStart(state);
  if (isFollowNobodyState(state)) return followNobodyStart(state);
  if (isCancelledAwayState(state)) return cancelledAwayStart(state, wide);
  if (isSoirelyStopState(state)) return soirelyStopStart(state, wide);
  if (isUnconfirmedState(state)) return unconfirmedStart(state);
  if (isReceiptState(state)) return receiptStart(state);
  if (isUnsureSendState(state)) return unsureSendStart(state);
  if (isUnsureFollowState(state)) return unsureFollowStart(state);
  if (isUnsureScheduleState(state)) return unsureScheduleStart(state);
  if (isSlowCountdownState(state)) return slowCountdownStart(state);
  if (state === 'numbersNotLoaded')
    return reduce(
      { ...startOf('write', wide), changeRow: START_ROW, preview: OFFLINE_PREVIEW },
      { type: 'send' },
    );
  const drafted = state == null ? undefined : DRAFTED[state];
  if (drafted != null)
    return {
      ...BASE,
      open: { kind: 'draft' },
      picking: false,
      when: state === 'later',
      thread: NEW_THREAD,
      draft: drafted,
      told: state === 'cancelled' && !wide ? W.cancelled : null,
      ...previewStart(state),
      ...smsStart(state),
    };
  const waited = state == null ? undefined : WAITS_STARTS[state];
  if (waited != null)
    return {
      ...BASE,
      open: { kind: 'draft' },
      thread: NEW_THREAD,
      balance: 0,
      draft: { ...sampleDraft(waited.step), channels: waited.channels },
      waits: waited.waits,
    };
  const refused = refusalOf(state);
  if (refused != null)
    return {
      ...scheduledStart({ ...SCHEDULED_AS.scheduledEdit, body: TYPED_EDIT }),
      refusedSave: refused,
    };
  if (isBeforeSentState(state))
    return {
      ...BASE,
      autoSent: true,
      autoBefore: BEFORE_CASE[state],
      open: { kind: 'reached', of: 'before' },
      ...(BEFORE_OFF_STATES.includes(state) ? { beforeOff: true } : {}),
      ...(state === 'beforeSentOffStale'
        ? { resending: true, resendTicks: { email: true, sms: true, wa: false } }
        : {}),
    };
  if (isCreditsState(state))
    return CREDITS_BELL_STATES.includes(state)
      ? { ...BASE, credits: state, bell: true, open: wide ? { kind: 'guest', key: 'ines' } : null }
      : { ...BASE, credits: state };
  if (isHeldState(state))
    return {
      ...(heldAfterSendOf(state) == null ? BASE : startOf('sent', wide)),
      held: state,
      heldAfterSend: heldAfterSendOf(state),
    };
  if (isHeldSentState(state)) {
    const heldReport = heldReportOf(state);

    return {
      ...BASE,
      balance: 0,
      thread: NEW_THREAD,
      draft: { ...sampleDraft('sent'), channels: heldTicksOf(heldReport), seen: 0, heldReport },
      open: { kind: 'draft' },
    };
  }
  const titleIn = TITLE_FR_STATES.some((one) => one === state) ? 'fr' : 'en';
  const closed = state == null ? undefined : CLOSED[state];
  if (state === 'closedDraftAnswer')
    return { ...BASE, closed: 'draft', kept: [], only: ['valentina'], titleIn };
  if (closed != null) return { ...closedStart(closed), titleIn };
  if (titleIn === 'fr') return { ...BASE, titleIn };
  const reading = state == null ? undefined : NO_MANAGE[state];
  if (reading != null)
    return {
      ...(reading === 'live' ? BASE : closedStart(reading)),
      noManage: true,
      reader: NO_MANAGE_READER,
      stopping: { ...NO_STOPS, manage: false },
    };
  const scheduled = state == null ? undefined : SCHEDULED_AS[state];
  if (scheduled != null) return { ...scheduledStart(scheduled), ...smsStart(state) };
  if (isStopState(state))
    return { ...BASE, open: { kind: 'guest', key: 'ines' }, ...stopStart(state) };
  if (isNoticeState(state)) return { ...BASE, ...noticeStart(state) };
  if (isTapState(state)) return { ...BASE, ...tapStart(state) };
  if (state === 'whatsAppRead')
    return { ...BASE, receipts: true, open: { kind: 'reached', of: 'receipts' } };
  const ines: Open = { kind: 'guest', key: 'ines' };
  if (isTellKind(state)) return tellStart(state, wide ? ines : null);
  const unknown: Open = { kind: 'guest', key: 'unknown' };
  const lucia: Open = { kind: 'guest', key: 'lucia' };
  const parking: Open = { kind: 'reached', of: 'parking' };

  switch (state) {
    case 'first':
      return { ...BASE, phase: 'first', kept: [] };
    case 'loading':
      return { ...BASE, phase: 'loading' };
    case 'notLoaded':
      return { ...BASE, notLoaded: true };
    case 'automaticSent':
      return { ...BASE, autoSent: true };
    case 'automaticSentOpen':
      return { ...BASE, autoSent: true, open: { kind: 'many', key: 'auto' } };
    case 'automaticSentLoading':
      return {
        ...BASE,
        autoSent: true,
        autoSentLoading: true,
        open: { kind: 'many', key: 'auto' },
      };
    case 'automaticSentBoth':
      return { ...BASE, autoSent: true, autoBoth: true, open: { kind: 'many', key: 'auto' } };
    case 'automaticSentWhatsApp':
      return {
        ...BASE,
        autoSent: true,
        autoBoth: 'whatsApp',
        open: { kind: 'many', key: 'auto' },
      };
    case 'conversation':
      return { ...BASE, open: ines };
    case 'replyArrived':
      return {
        ...BASE,
        arrived: true,
        open: wide ? ines : null,
        told: say.arrived('Lucía Ortega'),
      };
    case 'manyNeedsYou':
      return { ...BASE, open: { kind: 'many', key: 'parking' } };
    case 'manyDone':
      return {
        ...BASE,
        open: { kind: 'many', key: 'parking' },
        manyDone: { parking: '10:05' },
      };
    case 'manyDoneReadOnly':
      return {
        ...BASE,
        open: { kind: 'many', key: 'parking' },
        manyDone: { parking: '10:05' },
        noManage: true,
        reader: NO_MANAGE_READER,
        stopping: { ...NO_STOPS, manage: false },
      };
    case 'answered':
      return { ...BASE, open: ines, answered: ['ines'], answers: { ines: INES_ANSWERED } };
    case 'answeredWritesAgain':
      return {
        ...BASE,
        open: ines,
        wroteAgain: { ines: INES_ANSWERED },
        told: say.arrived('Inês Duarte'),
      };
    case 'channelReply':
      return {
        ...BASE,
        open: { kind: 'guest', key: 'kwame' },
        typed: { kwame: ANSWERS.kwame ?? '' },
      };
    case 'noticeCost':
      return { ...BASE, open: lucia, typed: { lucia: ANSWERS.lucia ?? '' } };
    case 'noticeWaits':
      return { ...BASE, open: lucia, typed: { lucia: ANSWERS.lucia ?? '' }, balance: LOW_BALANCE };
    case 'noticeNotSent':
      return { ...BASE, open: lucia, balance: LOW_BALANCE, heldTooLong: true };
    case 'reached':
      return { ...BASE, open: parking };
    case 'fix':
      return { ...BASE, open: parking, fixing: true };
    case 'fixed':
      return {
        ...BASE,
        open: parking,
        fixed: { tomas: FIXED_ADDRESS },
        hows: { tomas: ['fixEmail'] },
      };
    case 'sentAgain':
      return {
        ...BASE,
        open: parking,
        fixed: { tomas: FIXED_ADDRESS },
        hows: { tomas: ['fixEmail'] },
        again: { 'parking.tomas': SENT_AGAIN_AT },
        said: 'parking.tomas',
      };
    case 'added':
      return {
        ...BASE,
        open: parking,
        fixed: { joaquin: ADDED.email },
        hows: { joaquin: ['addEmail'] },
        filter: 'none',
      };
    case 'addedPhone':
      return {
        ...BASE,
        open: parking,
        fixed: { lars: ADDED.phone },
        hows: { lars: ['addPhone'] },
        filter: 'optedOut',
      };
    case 'notNow':
      return {
        ...BASE,
        open: parking,
        fixed: { tomas: FIXED_ADDRESS },
        hows: { tomas: ['fixEmail'] },
        waiting: ['parking.tomas'],
      };
    case 'told':
      return { ...BASE, open: parking, toldIn: { 'parking.amaka': SENT_AGAIN_AT }, filter: 'told' };
    case 'filterMenu':
      return { ...BASE, open: parking, filtering: true };
    case 'filtered':
      return { ...BASE, open: parking, filter: 'bounced' };
    case 'resendInvited':
      return { ...BASE, open: { kind: 'many', key: 'invite' }, resending: true };
    case 'sentListFirst':
      return {
        ...BASE,
        thread: NEW_THREAD,
        draft: { ...sampleDraft('sending'), wait: SENDING_SECONDS },
        open: { kind: 'draft' },
        listSent: NEW_THREAD.id,
      };
    case 'resendSent':
      return {
        ...BASE,
        thread: NEW_THREAD,
        draft: sampleDraft('sending'),
        open: { kind: 'draft' },
        resending: true,
      };
    case 'invitedReached':
      return { ...BASE, open: { kind: 'reached', of: 'invite' } };
    case 'sentReached':
    case 'reachedSmsFailed':
      return {
        ...BASE,
        thread: NEW_THREAD,
        draft: sampleDraft('sending'),
        open: { kind: 'reached', of: 'draft' },
        ...smsStart(state),
      };
    case 'resend':
      return { ...BASE, open: { kind: 'many', key: 'parking' }, resending: true };
    case 'notMatched':
      return { ...BASE, open: unknown };
    case 'matchPicker':
      return { ...BASE, open: unknown, matching: true };
    case 'matched':
      return { ...BASE, open: unknown, matched: 'Camille Dubois' };
    case 'followUp':
      return {
        ...BASE,
        open: { kind: 'draft' },
        thread: { ...NEW_THREAD, earlier: [{ ...sampleDraft('sent'), seen: 41 }] },
        draft: {
          ...sampleDraft('sending'),
          subject: '',
          body: FOLLOW_UP,
          soFar: 20,
          time: '10:05',
        },
      };
    case 'notCancelledOffline':
    case 'notCancelledRetry':
    case 'notCancelledWent':
      return notCancelledStart(state);
    case 'cancelThenSendFailed':
    case 'cancelThenScheduleFailed':
      return cancelThenFailedStart(state === 'cancelThenScheduleFailed');
    case 'cancelThenSendFailedAgain':
    case 'cancelThenScheduleFailedAgain':
      return cancelThenFailedStart(state === 'cancelThenScheduleFailedAgain', true);
    case 'cancelThenNewFailed':
      return cancelThenNewFailedStart();
    case 'cancelBesideSendOffline':
    case 'cancelBesideSendRefused':
    case 'cancelBesideScheduleOffline':
    case 'cancelBesideScheduleRefused':
    case 'cancelBesideCleared':
    case 'cancelBesideNone':
      return cancelBesideStart(state);
    case FOLLOW_UP_ON_REACHED:
      return {
        ...BASE,
        open: { kind: 'reached', of: 'draft' },
        thread: { ...NEW_THREAD, earlier: [{ ...sampleDraft('sent'), seen: 41 }] },
        draft: {
          ...sampleDraft('countdown'),
          subject: '',
          body: GATES,
          time: '10:05',
          seconds: 1,
          answerIn: ANSWER_SECONDS,
        },
      };
    case 'tell':
      return { ...BASE, telling: true };
    case 'tellPlace':
      return {
        ...BASE,
        telling: true,
        change: {
          lines: [say.venueMoved(PLACE.name, 'The Ashcombe Rooms')],
          what: [W.newVenue],
          address: true,
        },
      };
    case 'untold':
      return { ...BASE, untold: true, open: wide ? ines : null };
    case 'invited':
      return { ...BASE, open: { kind: 'many', key: 'invite' } };
    case 'invitedNote':
      return { ...BASE, open: { kind: 'many', key: 'invite' }, inviteAs: 'note' };
    case 'invitedPlain':
      return { ...BASE, open: { kind: 'many', key: 'invite' }, inviteAs: 'plain' };
    case 'invitedLoading':
      return { ...BASE, open: { kind: 'many', key: 'invite' }, inviteAs: 'loading' };
    case 'invitedGone':
      return { ...BASE, open: { kind: 'many', key: 'invite' }, inviteGone: true };
    case 'invitedGoneReached':
      return { ...BASE, open: { kind: 'reached', of: 'invite' }, inviteGone: true };
    case 'followFewer':
      return { ...BASE, open: { kind: 'many', key: 'parking' }, parkingGone: 2 };
    case 'followGone':
      return { ...BASE, open: { kind: 'many', key: 'parking' }, parkingGone: PARKING_REACH.of };
    case 'followLastSend':
    case 'followLastCheck':
    case 'followRefused':
      return lastFollowUpStart(state);
    case 'reachedFewer':
      return { ...BASE, open: { kind: 'reached', of: 'parking' }, parkingGone: 2 };
    case 'pageOnlyGoneReached':
      return {
        ...BASE,
        open: { kind: 'reached', of: 'parking' },
        parkingGone: PARKING_REACH.of,
        parkingPageOnly: true,
      };
    case 'bell':
    case 'bellPush':
    case 'bellLoading':
    case 'bellFailed':
    case 'bellEmpty':
    case 'bellMore':
    case 'bellMoreFailed':
    case 'bellMute':
    case 'bellMuted':
    case 'bellGone':
    case 'bellOffline':
    case 'bellRefreshing':
    case 'bellUnknown':
      return { ...BASE, bell: true, open: wide ? ines : null };
    case 'forbidden':
      return { ...BASE, forbidden: true };
    case 'reasons':
      return { ...BASE, open: parking, sample: 'reasons', filter: 'everyone' };
    case 'trySms':
      return {
        ...BASE,
        open: parking,
        sample: 'reasons',
        filter: 'bounced',
        trying: 'parking.olumide',
      };
    case 'trySmsQuiet':
      return {
        ...BASE,
        open: parking,
        sample: 'reasons',
        filter: 'failed',
        trying: 'parking.rafael',
      };
    case 'trySmsShort':
      return {
        ...BASE,
        open: parking,
        sample: 'reasons',
        filter: 'skipped',
        balance: 0,
        trying: 'parking.yuki',
      };
    case 'trySmsSent':
      return reduce(startOf('trySms', wide), { type: 'sendBySms', key: 'olumide' });
    case 'resendLeftOut': {
      const chidi = reduce(startOf('trySms', wide), { type: 'sendBySms', key: 'chidi' });
      const held = reduce({ ...chidi, balance: 0 }, { type: 'sendBySms', key: 'olumide' });

      return {
        ...held,
        open: { kind: 'many', key: 'parking' },
        said: null,
        filter: null,
        resending: true,
        resendTicks: { email: true, sms: true, wa: false },
      };
    }
    case 'resendShortAsk':
      return { ...startOf('resendLeftOut', wide), waits: ADMIN };
    case 'closedReached':
      return {
        ...BASE,
        open: parking,
        sample: 'reasons',
        closed: 'ended',
        kept: [],
        filter: 'bounced',
        fixed: { tomas: FIXED_ADDRESS },
        hows: { tomas: ['fixEmail'] },
      };
    case 'reachedQuiet':
      return { ...startOf('sentReached', wide), sample: 'nightText' };
    case 'sentPageOnly':
      return {
        ...BASE,
        thread: NEW_THREAD,
        draft: { ...sampleDraft('sent'), channels: { email: false, sms: false, wa: false } },
        open: { kind: 'reached', of: 'draft' },
      };
    case 'sentPageOnlyResent':
      return {
        ...startOf('sentPageOnly', wide),
        resentOn: { 'draft.kwame': ['email'], 'draft.marta': ['email'] },
        resentOut: pageOnlyOf(resultOf(sampleDraft('sent')).count).drawnOut,
      };
    default:
      return BASE;
  }
}

export type Action =
  | { type: 'open'; open: Open }
  | { type: 'back' }
  | { type: 'loadAgain' }
  | { type: 'newMessage'; leaveOnItsWay?: boolean; latestWaiting?: boolean }
  | { type: 'remind'; name: string }
  | { type: 'followUp'; base: ManyKey | null }
  | { type: 'openThread'; id: string }
  | { type: 'picking'; open: boolean }
  | { type: 'chooseTo'; to: ToGroup }
  | { type: 'audience'; audience: Audience }
  | { type: 'book'; book: Book }
  | { type: 'refuseTo'; refusal: ToRefusal }
  | { type: 'channel'; key: ChannelKey }
  | { type: 'subject'; text: string }
  | { type: 'body'; text: string }
  | { type: 'preview' }
  | { type: 'edit' }
  | { type: 'send' }
  | { type: 'changeIt' }
  | { type: 'confirm'; without?: readonly ChannelKey[] }
  | { type: 'checkStatus' }
  | { type: 'tick' }
  | { type: 'cancelCountdown' }
  | { type: 'retry' }
  | { type: 'retryEarlier'; index: number }
  | { type: 'answeredEarlier'; index: number }
  | { type: 'cancelEarlier'; index: number }
  | { type: 'checkEarlier'; index: number }
  | { type: 'when'; open: boolean }
  | { type: 'schedule'; at: Moment }
  | { type: 'editScheduled' }
  | { type: 'saveScheduled' }
  | { type: 'sendNow' }
  | { type: 'keepScheduled' }
  | { type: 'askCancel'; open: boolean }
  | { type: 'cancelScheduled' }
  | { type: 'matching'; open: boolean }
  | { type: 'match'; name: string }
  | { type: 'answer'; key: GuestKey; text: string }
  | { type: 'tellBy'; key: GuestKey; channel: ChannelKey }
  | { type: 'markDone'; key: GuestKey }
  | { type: 'markWaiting'; key: GuestKey }
  | { type: 'markManyDone'; key: ManyKey }
  | { type: 'markManyWaiting'; key: ManyKey }
  | { type: 'telling'; open: boolean }
  | { type: 'offerTell'; change: TellChange }
  | { type: 'notNow' }
  | { type: 'tellSent' }
  | { type: 'tellRun'; run: TellRun }
  | { type: 'tellAllTold' }
  | { type: 'dismissUntold' }
  | { type: 'fixing'; open: boolean }
  | { type: 'fixed'; key: PersonKey; address: string; how?: FixKind }
  | { type: 'notNowFor'; key: PersonKey }
  | { type: 'markTold'; key: PersonKey }
  | { type: 'undoTold'; key: PersonKey }
  | { type: 'filter'; filter: ReachFilter }
  | { type: 'filtering'; open: boolean }
  | { type: 'sendAgain'; key: PersonKey }
  | { type: 'trySms'; key: PersonKey }
  | { type: 'cancelTrySms' }
  | { type: 'sendBySms'; key: PersonKey }
  | { type: 'resending'; open: boolean; of?: ReachedOf }
  | { type: 'landed'; ats: readonly string[] }
  | { type: 'resent'; ticks?: Readonly<Record<ChannelKey, boolean>> }
  | { type: 'bell'; open: boolean }
  | { type: 'allRead' }
  | { type: 'told'; words: string | null }
  | { type: 'heldStep'; step: HeldStep }
  | { type: 'previewing'; previewing: Previewing }
  | { type: 'inserting'; open: boolean }
  | { type: 'stopping'; change: (now: Stopping) => Stopping }
  | { type: 'reload' };

function withDraft(m: Messages, change: (draft: Draft) => Draft): Messages {
  return m.draft == null ? m : { ...m, draft: change(m.draft) };
}

function stepped(m: Messages, from: readonly Step[], step: Step): Messages {
  return withDraft(m, (draft) => (from.includes(draft.step) ? { ...draft, step } : draft));
}

/** sc-199878: a change to the message, or a Send that opens the check, takes the line about its numbers down, as in the product. */
function rewritten(draft: Draft): Draft {
  if (draft.numbersLost == null) return draft;
  const { numbersLost: _gone, ...rest } = draft;

  return rest;
}

export function canSend(draft: Draft): boolean {
  return draft.body.trim() !== '';
}

function stillOver(draft: Draft): Draft {
  const now = overOf(draft);

  return { ...draft, over: draft.over.filter((field) => now.includes(field)) };
}

export function writing(draft: Draft): boolean {
  return ['write', 'preview', 'check'].includes(draft.step);
}

export function isScheduled(draft: Draft): boolean {
  return draft.at != null && !ended(draft);
}

/** Cancelled, or (sc-3963) found sent or too late when a refused save is reloaded. */
export function ended(draft: Draft): boolean {
  return draft.step === 'cancelled' || draft.outcome != null;
}

export function onItsWay(draft: Draft): boolean {
  return (
    draft.step === 'countdown' ||
    (draft.step === 'sending' && draft.wait != null) ||
    answering(draft) ||
    looking(draft)
  );
}

/** sc-134137: the check greyed while Soirely answers Send to {count} people. */
export function answering(draft: Draft): boolean {
  return draft.step === 'check' && draft.going === 'waiting';
}

/** sc-224837: an immediate Send on its way, which Soirely has neither confirmed nor refused. */
export function sendWaits(draft: Draft): boolean {
  return answering(draft) && draft.chosen == null;
}

/** The message under the check is not to be changed or sent: its Send is unanswered, or unconfirmed (sc-203546). */
export function heldAtCheck(draft: Draft): boolean {
  return answering(draft) || sendUnsure(draft);
}

/** sc-134137: a Cancel on its way; the countdown holds at its number until Soirely answers. */
export function holding(draft: Draft): boolean {
  return draft.step === 'countdown' && draft.answerIn != null;
}

function answered(draft: Draft): Draft {
  const { going: _going, answerIn: _answerIn, ...rest } = draft;

  return rest;
}

export function tickDraft(draft: Draft): Draft {
  if (looking(draft))
    return draft.unsure?.at != null
      ? scheduleLookTicked(draft, draft.unsure)
      : lookTicked(draft, DAYS.today, SENDING_SECONDS);
  if (draft.unconfirmed != null) {
    if (!holding(draft)) return unconfirmedTicked(draft);
    const left = (draft.answerIn ?? 1) - 1;

    return left > 0 ? { ...draft, answerIn: left } : waitRanOut(draft);
  }
  if (answering(draft) || holding(draft)) {
    const left = (draft.answerIn ?? 1) - 1;
    if (left > 0) return { ...draft, answerIn: left };
    if (scheduleWaits(draft)) return scheduleLost(draft);
    if (answering(draft) && draft.loses != null) return answerLost(answered(draft), draft.loses);
    if (answering(draft) && draft.slow?.finds === 'unread') return closedUnread(answered(draft));
    const { without: _without, ...going } = answered(draft);

    return answering(draft)
      ? slowSettled(
          {
            ...going,
            channels: attemptChannels(draft),
            cancelled: false,
            at: null,
            time: NOW,
            ...(draft.cannotText == null ? {} : { cannotText: closedNow(draft.cannotText) }),
          },
          { seconds: COUNTDOWN_SECONDS, sendingSeconds: SENDING_SECONDS },
        )
      : { ...answered(draft), step: 'write', cancelled: true };
  }
  if (draft.step === 'countdown') {
    const seconds = Math.max(draft.seconds - 1, 0);

    return seconds === 0
      ? {
          ...draft,
          seconds,
          step: 'sending',
          wait: SENDING_SECONDS,
          notCancelled: draft.notCancelled == null ? undefined : 'went',
        }
      : { ...draft, seconds };
  }
  if (draft.step === 'sending' && draft.wait != null)
    return draft.wait <= 1
      ? { ...draft, step: 'sent', wait: null }
      : { ...draft, wait: draft.wait - 1 };

  return draft;
}

function tickEarlier(draft: Draft): Draft {
  return besideSettled(draft, tickDraft(draft));
}

/** sc-219202: When it goes stays open while its Schedule waits, and closes once the answer is given up on. */
function sheetClosed(m: Messages, next: Messages): Messages {
  const waited = m.draft != null && scheduleWaits(m.draft);

  return waited && next.draft != null && !scheduleWaits(next.draft)
    ? { ...next, when: false }
    : next;
}

/** Whoever was fixed by the time it goes is told by it. */
function sendingWith(m: Messages, next: Messages): Messages {
  return m.draft?.step === 'countdown' && next.draft?.step === 'sending'
    ? { ...next, fixedBefore: Object.keys(m.fixed) as PersonKey[] }
    : next;
}

function earlierAt(m: Messages, index: number, change: (draft: Draft) => Draft): Messages {
  if (m.thread == null) return m;

  return {
    ...m,
    thread: {
      ...m.thread,
      earlier: m.thread.earlier.map((one, at) => (at === index ? change(one) : one)),
    },
  };
}

export function withOwn(m: Messages, of: ReachedOf, change: (draft: Draft) => Draft): Messages {
  if (of === 'draft') return withDraft(m, change);
  const index = m.thread?.earlier.findIndex((one, at) => earlierOf(one, at) === of) ?? -1;

  return earlierAt(m, index, change);
}

/** Try again on a Send or Schedule that failed after a Cancel: its line goes and Try again greys until Soirely answers (#172703). The box is left as it is. */
function retriedEarlier(m: Messages, index: number): Messages {
  return earlierAt(m, index, (draft) =>
    draft.notSent == null || draft.notSent.waiting === true
      ? draft
      : { ...draft, notSent: { ...draft.notSent, waiting: true } },
  );
}

/** Soirely's answer to that Try again: a failure brings the line back for its reason (#172702); a Send counts from 10, a Schedule goes for its time. */
function answeredEarlier(m: Messages, index: number): Messages {
  const one = m.thread?.earlier[index];
  if (m.thread == null || one?.notSent?.waiting !== true) return m;
  const { again, waiting: _waiting, ...notSent } = one.notSent;
  if (again != null)
    return earlierAt(m, index, (draft) => ({ ...draft, notSent: { ...notSent, why: again } }));
  if (notSent.at != null) {
    const made = m.made + 1;
    const scheduled: Kept = {
      id: `new-${made}`,
      base: null,
      earlier: [],
      draft: { ...answered(one), notSent: undefined, step: 'scheduled', at: notSent.at, time: '' },
    };

    return {
      ...m,
      made,
      thread: { ...m.thread, earlier: m.thread.earlier.filter((_, at) => at !== index) },
      kept: [scheduled, ...m.kept],
    };
  }

  return earlierAt(m, index, (draft) => ({
    ...answered(draft),
    notSent: undefined,
    step: 'countdown',
    seconds: COUNTDOWN_SECONDS,
    cancelled: false,
    at: null,
    time: NOW,
  }));
}

/** An earlier message's Cancel, once answered, goes back first in the box, then a blank line, then what the box held (Decided, 14 Dec, on lead's #172096). A box no longer being written is no box: the words go back in a new follow-up, and the box goes into the stream if it is on its way, sent or failed, or to its own Scheduled or ended row if it is neither (#172889). */
function backFromEarlier(m: Messages): Messages {
  const back = m.thread?.earlier.find((one) => one.step === 'write' && one.cancelled);
  if (m.thread == null || m.draft == null || back == null) return m;
  const unsureSend = sendUnsure(m.draft) && m.draft.unsure?.at == null;
  if (heldAtCheck(m.draft) && !unsureSend) return m;
  const earlier = m.thread.earlier.filter((one) => one !== back);
  if (writing(m.draft) && !unsureSend) {
    const held = m.draft.body.trim() === '' ? '' : `\n\n${m.draft.body}`;
    const failed = failedBefore(m.draft);

    return {
      ...m,
      thread: { ...m.thread, earlier },
      draft: {
        ...answered(m.draft),
        step: 'write',
        body: `${back.body}${held}`,
        cancelled: true,
        ...(failed == null ? {} : { failedBeside: failed }),
      },
    };
  }
  const followUp: Draft = {
    ...blankDraft(),
    to: back.to,
    channels: back.channels,
    body: back.body,
    cancelled: true,
  };
  if (isScheduled(m.draft) || ended(m.draft)) {
    const made = m.made + 1;
    const own: Kept = {
      id: `new-${made}`,
      base: null,
      earlier: [],
      draft: m.draft,
      marks: marksOf(m, OPEN_AT),
    };

    return {
      ...restarted(marksMoved(m, (at) => (at.startsWith(OPEN_AT) ? null : at))),
      made,
      thread: { ...m.thread, earlier },
      draft: followUp,
      kept: [own, ...m.kept],
    };
  }

  return { ...setBefore(m, earlier), draft: followUp };
}

/** sc-173263: New opens the latest New set aside with words, never a Cancelled one. */
export function latestWaitingNew(m: Pick<Messages, 'kept'>): Kept | null {
  return (
    m.kept.find(
      (kept) =>
        kept.base == null &&
        kept.earlier.length === 0 &&
        kept.away !== true &&
        kept.draft.at == null &&
        writing(kept.draft) &&
        !sendUnsure(kept.draft) &&
        hasWords(kept.draft),
    ) ?? null
  );
}

function hasWords(draft: Draft): boolean {
  return draft.subject.trim() !== '' || draft.body.trim() !== '';
}

function park(m: Messages): Messages {
  if (m.thread == null || m.draft == null) return { ...anotherDraft(m), thread: null, draft: null };
  if (m.thread.base == null && m.thread.earlier.length === 0 && !hasWords(m.draft)) {
    return { ...anotherDraft(m), thread: null, draft: null };
  }
  const kept = { ...m.thread, draft: m.draft, marks: marksOf(m) };

  return { ...anotherDraft(m), thread: null, draft: null, kept: [kept, ...m.kept] };
}

function activate(m: Messages, find: (kept: Kept) => boolean): Messages {
  const target = m.kept.find(find);
  if (target == null) return m;
  const parked = park({ ...m, kept: m.kept.filter((kept) => kept !== target) });
  const { draft, marks, away: _away, ...thread } = target;

  return backFromEarlier({ ...withMarks(parked, marks), thread, draft });
}

function baseOf(open: Open): ManyKey | null {
  if (open?.kind === 'many') return open.key;
  if (open?.kind === 'reached' && !isOwn(open.of) && open.of !== 'before') return open.of;

  return null;
}

/** Before you come's Who it reached while it is switched off: the API refuses every send from it with a 409 (sc-172092). */
export function sendsOff(m: Pick<Messages, 'beforeOff'>, of: ReachedOf): boolean {
  return of === 'before' && m.beforeOff === true;
}

/** A resend the API refuses with a 409 sends nothing, so nothing may be announced as queued (sc-172092). */
export function resendRefusedOff(m: Pick<Messages, 'beforeOff' | 'open' | 'resendingOf'>): boolean {
  return sendsOff(m, reachedOf(m));
}

/** The message whose Who it reached is open, whose resend is being checked, or whose conversation is: the draft's for a new message. */
export function reachedOf(m: Pick<Messages, 'open' | 'resendingOf'>): ReachedOf {
  const open = m.open;
  if (open?.kind === 'reached') return open.of;
  if (m.resendingOf != null) return m.resendingOf;
  if (open?.kind === 'draft') return 'draft';
  if (
    open?.kind === 'many' &&
    open.key !== 'parking' &&
    open.key !== 'change' &&
    open.key !== 'auto'
  )
    return open.key;

  return 'parking';
}

/** A day's Before you come opens on its Who it reached, as sc-3966 lists any send (sc-159881). */
function beforeOpen(m: Pick<Messages, 'autoBefore'>, open: Open): Open {
  return open?.kind === 'many' && open.key === 'auto' && m.autoBefore != null
    ? { kind: 'reached', of: 'before' }
    : open;
}

function opened(m: Messages, to: Open): Messages {
  const open = beforeOpen(m, to);
  const base = baseOf(open);
  const was = reachedOf(m);
  const another = open?.kind === 'reached' ? was !== open.of : isOwn(was) && was !== 'draft';
  const elsewhere = JSON.stringify(open) !== JSON.stringify(m.open);
  const next = {
    ...m,
    open,
    picking: false,
    ...(another ? { filter: null, filtering: false } : {}),
    ...(elsewhere ? { resending: false, resendingOf: undefined, resendTicks: undefined } : {}),
  };

  return base != null && m.thread?.base !== base
    ? activate(next, (kept) => kept.base === base)
    : next;
}

const OWN_AT = 'draft';
const OPEN_AT = 'draft.';

type MoveAt = (at: string) => string | null;

function moved<T>(marks: Partial<Record<string, T>> | undefined, to: MoveAt) {
  return Object.fromEntries(
    Object.entries(marks ?? {}).flatMap(([at, mark]) => {
      const now = to(at);

      return now == null ? [] : [[now, mark]];
    }),
  ) as Partial<Record<string, T>>;
}

function movedAts(ats: readonly string[] | undefined, to: MoveAt): readonly string[] {
  return (ats ?? []).flatMap((at) => to(at) ?? []);
}

function marksMoved(m: Messages, to: MoveAt): Messages {
  return {
    ...m,
    again: moved(m.again, to),
    toldIn: moved(m.toldIn, to),
    waiting: movedAts(m.waiting, to),
    texted: moved(m.texted, to),
    resentOn: moved(m.resentOn, to),
    whatsAppHeld: movedAts(m.whatsAppHeld, to),
    landed: moved(m.landed, to),
    said: m.said == null ? null : to(m.said),
    trying: m.trying == null ? null : to(m.trying),
  };
}

function marksOf(m: Messages, prefix = OWN_AT): DraftMarks {
  const { again, toldIn, waiting, texted, resentOn, whatsAppHeld, landed } = marksMoved(m, (at) =>
    at.startsWith(prefix) ? at : null,
  );

  return {
    again,
    toldIn,
    waiting,
    ...(texted == null ? {} : { texted }),
    ...(resentOn == null ? {} : { resentOn }),
    ...(whatsAppHeld == null ? {} : { whatsAppHeld }),
    ...(landed == null ? {} : { landed }),
    resentOut: m.resentOut ?? 0,
    fixedBefore: m.fixedBefore ?? [],
  };
}

/** `m` holds no draft marks once parked, so the kept message's own go back on as they were. */
function withMarks(m: Messages, marks: DraftMarks | undefined): Messages {
  if (marks == null) return m;

  return {
    ...m,
    again: { ...m.again, ...marks.again },
    toldIn: { ...m.toldIn, ...marks.toldIn },
    waiting: [...m.waiting, ...marks.waiting],
    texted: { ...m.texted, ...marks.texted },
    resentOn: { ...m.resentOn, ...marks.resentOn },
    resentOut: marks.resentOut ?? 0,
    whatsAppHeld: [...(m.whatsAppHeld ?? []), ...(marks.whatsAppHeld ?? [])],
    fixedBefore: marks.fixedBefore ?? [],
    landed: { ...m.landed, ...marks.landed },
  };
}

function restarted(m: Messages): Messages {
  return {
    ...m,
    resentOut: 0,
    fixedBefore: Object.keys(m.fixed) as PersonKey[],
    textRefused: undefined,
  };
}

/** Another conversation starts with nobody texted, resent, marked, sent again or open in Try SMS instead: those belonged to the last one (sc-3966). */
function anotherDraft(m: Messages): Messages {
  return restarted(marksMoved(m, (at) => (at.startsWith(OWN_AT) ? null : at)));
}

/** The open message joins those sent before it, with its own marks (sc-205047); the next one starts with none. */
function setBefore(m: Messages, earlier: readonly Draft[]): Messages {
  if (m.thread == null || m.draft == null) return m;
  const nth = 1 + Math.max(-1, ...earlier.map((one, index) => one.nth ?? index));
  const sent: Draft = {
    ...m.draft,
    nth,
    resentOut: m.resentOut ?? 0,
    fixedBefore: m.fixedBefore ?? [],
  };
  const own = (at: string) =>
    at.startsWith(OPEN_AT) ? personAt(`draft+${nth}`, at.slice(OPEN_AT.length) as PersonKey) : at;

  return {
    ...restarted(marksMoved(m, own)),
    thread: { ...m.thread, earlier: [...earlier, sent] },
  };
}

export function asOpened(m: Messages, id: string): Messages {
  const kept = m.kept.find((one) => one.id === id);
  if (m.thread?.id === id || kept == null) return m;
  const { draft, marks, away: _away, ...thread } = kept;

  return { ...withMarks(anotherDraft(m), marks), thread, draft };
}

export function ownOpen(m: Pick<Messages, 'thread'>): Exclude<Open, null | { kind: 'reached' }> {
  const base = m.thread?.base;

  return base == null ? { kind: 'draft' } : { kind: 'many', key: base };
}

function fresh(
  m: Messages,
  base: ManyKey | null,
  to: ToGroup,
  channels?: Draft['channels'],
): Messages {
  const parked = park(m);
  const made = m.made + 1;

  return {
    ...parked,
    made,
    thread: { id: base ?? `new-${made}`, base, earlier: [] },
    draft: { ...blankDraft(), to, ...(channels == null ? {} : { channels }) },
  };
}

/** Write a follow-up: the sent message stays, and the next one is written after it, to the same people. */
function followedUp(m: Messages, base: ManyKey | null): Messages {
  const next = writtenAfter(m, base);
  const gone = base === 'parking' ? m.parkingGone : undefined;
  const change = base === 'change' ? followChangeOf(m) : null;
  if (change != null && next.draft != null && next !== m)
    return { ...next, draft: { ...next.draft, followChange: change } };

  return gone == null || next.draft == null || next === m
    ? next
    : { ...next, draft: { ...next.draft, gone } };
}

/** The opened change's guests for its follow-up: the chip's count, and those the change could not tell among them. */
function followChangeOf(m: Pick<Messages, 'changeRow'>): FollowChange | null {
  const row = m.changeRow;
  const follow = changeFollowOf(m);
  if (row == null || follow == null) return null;
  const count = follow.follow ?? 0;

  return { chip: follow.to, count, cannot: Math.min(count, row.of - row.reached) };
}

function writtenAfter(m: Messages, base: ManyKey | null): Messages {
  const here = m.thread?.base === base ? m : activate(m, (kept) => kept.base === base);
  if (here.thread?.base !== base || here.draft == null)
    return base == null ? m : fresh(here, base, 'all');
  if (here.draft.step !== 'sent' && here.draft.step !== 'sending') return here;

  return {
    ...setBefore(here, here.thread.earlier),
    draft: {
      ...blankDraft(),
      to: here.draft.to,
      channels: BY_EMAIL,
      ...(here.draft.audience == null ? {} : { audience: here.draft.audience }),
      ...(here.draft.book == null ? {} : { book: here.draft.book }),
      ...(here.draft.cannotText == null ? {} : { cannotText: routesAfter(here.draft.cannotText) }),
      ...(here.draft.heldReport == null
        ? {}
        : {
            followChange: {
              chip: followChip(here.draft),
              count: here.draft.heldReport.count,
              cannot: here.draft.heldReport.count - EMAILS_ON_RECORD,
            },
          }),
    },
  };
}

function unsaid(draft: Draft): Draft {
  return draft.notCancelled == null ? draft : { ...draft, notCancelled: undefined };
}

/** sc-134174: the next send takes every Not cancelled line away, as the web's `go` does. */
function unsaidAll(m: Messages): Messages {
  return {
    ...m,
    ...(m.thread == null ? {} : { thread: { ...m.thread, earlier: m.thread.earlier.map(unsaid) } }),
    kept: m.kept.map((kept) => ({
      ...kept,
      earlier: kept.earlier.map(unsaid),
      draft: unsaid(kept.draft),
    })),
  };
}

function back(m: Messages): Open {
  const { open } = m;
  if (open?.kind !== 'reached' || open.of === 'before') return null;
  if (isOwn(open.of)) return ownOpen(m);

  return { kind: 'many', key: open.of };
}

/** sc-170623: Send takes the phone's Cancelled banner down, refused or not, as it takes the tablet's line down. */
function uncancelled(m: Messages): Messages {
  return m.told === W.cancelled ? { ...m, told: null } : m;
}

/** sc-184409: the follow-up typed to Parking's one guest left. */
export const LAST_FOLLOW_UP = 'The car park opens at 17:30. Use the north gate.';

function lastFollowUpStart(
  state: 'followLastSend' | 'followLastCheck' | 'followRefused',
): Messages {
  const one: Messages = {
    ...BASE,
    open: { kind: 'many', key: 'parking' },
    parkingGone: PARKING_REACH.of - 1,
    parkingLast: state === 'followLastCheck' ? 'check' : 'send',
  };
  const typed = reduce(reduce(one, { type: 'followUp', base: 'parking' }), {
    type: 'body',
    text: LAST_FOLLOW_UP,
  });

  if (state === 'followRefused') return refusedFollowUp(typed);

  return state === 'followLastCheck' ? reduce(typed, { type: 'send' }) : typed;
}

/** sc-184409: Soirely's 409 for a follow-up with nobody left: the refusal said in the conversation, the draft kept, the composer off. */
export function refusedFollowUp(m: Messages): Messages {
  if (m.draft == null) return m;

  return {
    ...m,
    parkingGone: PARKING_REACH.of,
    parkingLast: undefined,
    followRefused: m.draft.body,
    draft: null,
  };
}

/** Whether Soirely answers this press to Parking with sc-184409's 409. */
export function lastGoesAt(m: Messages, at: 'send' | 'check'): boolean {
  return m.parkingLast === at && m.thread?.base === 'parking' && m.draft != null;
}

function sendPressed(m: Messages, draft: Draft): Messages {
  if (m.soirelyStop != null && onSendPress(m.soirelyStop) === 'refuse')
    return refusedBy(
      { ...stepped(m, ['preview'], 'write'), picking: false },
      m.soirelyStop,
      'composer',
    );
  if (matchesNobody(draft)) return m;
  const toRefused = toRefusalOf(draft.audience, bookOf(m).groups);
  if (toRefused != null) return { ...m, picking: false, draft: { ...draft, toRefused } };
  const over = overOf(draft);
  if (over.length > 0) return { ...m, draft: { ...rewritten(draft), step: 'write', over } };
  if (m.preview?.offline?.back === false)
    return {
      ...m,
      picking: false,
      draft: {
        ...draft,
        step: 'write',
        cancelled: false,
        numbersLost: (draft.numbersLost ?? 0) + 1,
      },
    };

  return stepped(withDraft(m, rewritten), ['write', 'preview'], 'check');
}

export function reduce(m: Messages, action: Action): Messages {
  switch (action.type) {
    case 'open':
      return m.forbidden ? m : unrefused(opened(m, action.open));
    case 'back':
      if (m.resending && m.open?.kind === 'reached' && m.open.of === 'before')
        return { ...m, resending: false, resendTicks: undefined };
      return unrefused(opened(m, back(m)));
    case 'newMessage': {
      if (readsOnly(m)) return m;
      const draft = m.draft;
      const keep =
        m.thread?.base == null &&
        draft != null &&
        draft.at == null &&
        (writing(draft) || onItsWay(draft)) &&
        !sendUnsure(draft) &&
        !(action.leaveOnItsWay === true && onItsWay(draft));
      const waiting = keep || action.latestWaiting !== true ? null : latestWaitingNew(m);
      const next = keep
        ? m
        : waiting == null
          ? fresh(m, null, 'all')
          : activate(m, (kept) => kept === waiting);

      return unrefused({ ...next, open: { kind: 'draft' }, picking: false });
    }
    case 'remind': {
      if (readsOnly(m)) return m;
      const opened: Messages = unrefused({
        ...fresh(m, null, 'all'),
        open: { kind: 'draft' },
        picking: false,
      });
      const id = idOf(action.name);

      return reduce(opened, {
        type: 'audience',
        audience: chosenAudience(id === '' ? [] : [id]),
      });
    }
    case 'followUp':
      return readsOnly(m) ? m : unrefused(followedUp(m, action.base));
    case 'openThread': {
      const next = m.thread?.id === action.id ? m : activate(m, (kept) => kept.id === action.id);

      return unrefused({ ...next, open: { kind: 'draft' }, picking: false });
    }
    case 'picking':
      return { ...m, picking: action.open && !(m.draft != null && heldAtCheck(m.draft)) };
    case 'audience':
      return withDraft(m, (draft) => {
        if (heldAtCheck(draft)) return draft;
        const base = toBaseOf(action.audience, bookOf(m));

        return {
          ...rewritten(draft),
          audience: action.audience,
          to: base ?? draft.to,
          toRefused: undefined,
        };
      });
    case 'book':
      return { ...withDraft(m, (draft) => ({ ...draft, book: action.book })), book: action.book };
    case 'refuseTo':
      return {
        ...withDraft(m, (draft) => ({ ...draft, toRefused: action.refusal })),
        picking: false,
      };
    case 'chooseTo': {
      if (m.draft != null && heldAtCheck(m.draft)) return { ...m, picking: false };
      const next = {
        ...withDraft(m, (draft) => ({
          ...rewritten(draft),
          to: action.to,
          audience: undefined,
          toRefused: undefined,
        })),
        picking: false,
      };
      if (m.preview?.nobodyLeft == null) return next;
      const { preview: _gone, ...rest } = next;

      return rest;
    }
    case 'channel':
      return withDraft(m, (draft) =>
        heldAtCheck(draft)
          ? draft
          : {
              ...rewritten(draft),
              channels: { ...draft.channels, [action.key]: !draft.channels[action.key] },
            },
      );
    case 'subject':
      return m.draft != null && heldAtCheck(m.draft)
        ? m
        : withDraft(m, (draft) => stillOver({ ...rewritten(draft), subject: action.text }));
    case 'body':
      return m.draft != null && heldAtCheck(m.draft)
        ? m
        : withDraft(m, (draft) => {
            const next = stillOver({ ...rewritten(draft), body: action.text, cancelled: false });
            if (action.text.trim() !== '' || next.failedBeside == null) return next;
            const { failedBeside: _emptied, ...kept } = next;

            return kept;
          });
    case 'preview':
      return m.preview?.nobodyLeft == null && m.draft != null && !matchesNobody(m.draft)
        ? stepped(m, ['write'], 'preview')
        : m;
    case 'edit': {
      const back = stepped(m, ['preview'], 'write');
      if (back.preview?.goneSaid == null) return back;
      const { goneSaid: _said, ...kept } = back.preview;

      return { ...back, preview: kept };
    }
    case 'send': {
      const draft = m.draft;
      if (m.closed != null || readsOnly(m) || draft == null || !canSend(draft)) return m;
      if (lastGoesAt(m, 'send')) return refusedFollowUp(m);
      return sendPressed(unbeside(uncancelled(m)), draft);
    }
    case 'changeIt':
      return withDraft(m, (draft) =>
        draft.step === 'check' && !heldAtCheck(draft)
          ? { ...answered(draft), step: 'write' }
          : draft,
      );
    case 'confirm': {
      if (m.draft?.step !== 'check' || heldAtCheck(m.draft)) return m;
      if (m.soirelyStop != null && onConfirmPress(m.soirelyStop) === 'refuse')
        return refusedBy(
          withDraft(m, (draft) =>
            draft.at != null
              ? { ...answered(draft), ...CAUGHT }
              : { ...answered(draft), step: 'write' },
          ),
          m.soirelyStop,
          'composer',
        );

      return withDraft(unsaidAll(m), (draft) =>
        draft.step === 'check' && !answering(draft)
          ? {
              ...draft,
              going: 'waiting',
              answerIn: draft.slow?.seconds ?? ANSWER_SECONDS,
              chosen: undefined,
              without: action.without,
              notCancelled: undefined,
              ...(draft.cannotText == null
                ? {}
                : { cannotText: { ...draft.cannotText, sentAt: m.clock } }),
            }
          : draft,
      );
    }
    case 'checkStatus':
      return withDraft(m, lookedUp);
    case 'tick':
      if (everyDraft(m).some((one) => one != null && accessGone(one)))
        return { ...m, forbidden: true, open: null, thread: null, draft: null, kept: [] };
      if (
        lastGoesAt(m, 'check') &&
        m.draft != null &&
        answering(m.draft) &&
        (m.draft.answerIn ?? 1) <= 1
      )
        return refusedFollowUp(m);
      return backFromEarlier({
        ...sendingWith(m, sheetClosed(m, withDraft(m, tickDraft))),
        ...(m.thread == null
          ? {}
          : { thread: { ...m.thread, earlier: m.thread.earlier.map(tickEarlier) } }),
        kept: m.kept.map(keptTicked),
      });
    case 'retryEarlier':
      return retriedEarlier(m, action.index);
    case 'answeredEarlier':
      return answeredEarlier(m, action.index);
    case 'cancelEarlier':
      return earlierAt(m, action.index, (one) =>
        one.step === 'countdown' && !holding(one) ? { ...one, answerIn: ANSWER_SECONDS } : one,
      );
    case 'checkEarlier':
      return earlierAt(m, action.index, lookedUp);
    case 'cancelCountdown':
      return withDraft(m, (draft) =>
        draft.step === 'countdown' && !holding(draft) && draft.unconfirmed == null
          ? { ...draft, answerIn: ANSWER_SECONDS, notCancelled: undefined }
          : draft,
      );
    case 'retry':
      return withDraft(m, (draft) =>
        draft.step === 'failed' ? { ...draft, step: 'sending', wait: SENDING_SECONDS } : draft,
      );
    case 'when':
      return action.open && m.draft != null && heldAtCheck(m.draft)
        ? m
        : { ...m, when: action.open };
    case 'schedule': {
      if (m.draft != null && heldAtCheck(m.draft)) return m;
      const was = unbeside(m);
      if (
        was.draft?.step === 'check' &&
        was.soirelyStop != null &&
        onConfirmPress(was.soirelyStop) === 'refuse'
      )
        return refusedBy(
          { ...withDraft(was, (draft) => ({ ...answered(draft), step: 'write' })), when: false },
          was.soirelyStop,
          'composer',
        );
      if (was.draft?.step === 'check' && was.draft.scheduleGoes != null) {
        const draft = schedulePressed(was.draft, action.at, ANSWER_SECONDS);

        return { ...was, draft, when: scheduleWaits(draft) };
      }
      return {
        ...withDraft(was, ({ chosen: _chosen, ...draft }) => ({
          ...(draft.step === 'check' ? answered(draft) : draft),
          at: action.at,
          step: draft.step === 'check' ? 'scheduled' : draft.step,
        })),
        when: false,
      };
    }
    case 'editScheduled':
      if (readsOnly(m)) return m;
      return withDraft(m, (draft) =>
        draft.step === 'scheduled'
          ? { ...draft, step: 'write', was: { subject: draft.subject, body: draft.body } }
          : draft,
      );
    case 'saveScheduled':
      if (m.refusedSave != null || readsOnly(m)) return m;
      return withDraft(m, (draft) =>
        draft.was != null && canSend(draft) ? { ...draft, step: 'scheduled', was: null } : draft,
      );
    case 'sendNow':
      if (readsOnly(m)) return m;
      return stepped(m, ['scheduled'], 'check');
    case 'keepScheduled':
      return withDraft(m, (draft) =>
        draft.step === 'check' && draft.at != null ? { ...draft, step: 'scheduled' } : draft,
      );
    case 'askCancel':
      if (readsOnly(m)) return m;
      return withDraft(m, (draft) => ({ ...draft, asking: action.open }));
    case 'cancelScheduled':
      if (readsOnly(m)) return m;
      return withDraft(m, (draft) => ({
        ...draft,
        step: 'cancelled',
        asking: false,
        cancelledAt: CANCELLED_AT,
        time: CANCELLED_AT,
      }));
    case 'matching':
      return { ...m, matching: action.open };
    case 'match':
      return { ...m, matched: action.name, matching: false };
    case 'answer': {
      if (m.closed != null || readsOnly(m)) return m;
      if (m.soirelyStop != null && onConfirmPress(m.soirelyStop) === 'refuse')
        return refusedBy(m, m.soirelyStop, action.key);
      const by = tellingBy(m, action.key);
      const kase = caseFor(m, action.key);
      const block = kase?.blocks?.[by];
      const cost = block == null && kase?.noChannel !== true ? noticeCostOf(m, action.key) : null;
      const quiet = kase?.quiet == null ? null : quietLine(by, kase.quiet);
      const language = languageOf(action.key);

      return {
        ...m,
        answers: {
          ...m.answers,
          [action.key]: {
            text: action.text,
            time: NOW,
            seen: null,
            by,
            notice: cost?.waits === true ? 'held' : 'told',
            ...(kase?.noChannel === true ? { untold: true } : {}),
            ...(block == null
              ? {}
              : { refused: { reason: notSentWhy(block, language), mark: markOf(block) } }),
            ...(block != null || quiet == null || kase?.quiet == null
              ? {}
              : { waits: sayNotice.waitingUntil(kase.quiet) }),
          },
        },
        ...(action.key !== 'unknown' && !answeredOf(m, action.key)
          ? { answered: [...(m.answered ?? []), action.key] }
          : {}),
        typed: { ...m.typed, [action.key]: '' },
        balance: cost == null || cost.waits ? m.balance : cost.after,
        ...(kase?.windowClosed === true ? { notice: { ...kase, windowClosed: false } } : {}),
      };
    }
    case 'tellBy':
      return { ...m, tellBy: { ...m.tellBy, [action.key]: action.channel } };
    case 'markDone':
      return {
        ...m,
        done: [action.key, ...m.done.filter((key) => key !== action.key)],
        doneAt: { ...m.doneAt, [action.key]: m.answers[action.key]?.time ?? NOW },
      };
    case 'markWaiting':
      return answeredOf(m, action.key)
        ? m
        : { ...m, done: m.done.filter((key) => key !== action.key) };
    case 'markManyDone':
      return readsOnly(m) ? m : { ...m, manyDone: { ...m.manyDone, [action.key]: NOW } };
    case 'markManyWaiting':
      if (readsOnly(m)) return m;

      return {
        ...m,
        manyDone: Object.fromEntries(
          Object.entries(m.manyDone).filter(([key]) => key !== action.key),
        ),
      };
    case 'telling':
      return { ...unrefused(m), telling: action.open };
    case 'offerTell':
      return { ...unrefused(m), telling: true, change: action.change };
    case 'notNow':
      return { ...unrefused(m), telling: false, untold: true, tell: RUN };
    case 'tellSent':
    case 'tellAllTold':
      return (
        stopRefused(m, 'tell') ?? {
          ...m,
          telling: false,
          untold: false,
          tell: RUN,
          changeRow: rowOf(m.change),
        }
      );
    case 'tellRun':
      return { ...m, tell: action.run };
    case 'dismissUntold':
      return { ...m, untold: false };
    case 'loadAgain':
      return { ...m, notLoaded: false };
    case 'fixing':
      return { ...m, fixing: action.open };
    case 'fixed':
      return {
        ...m,
        fixing: false,
        fixed: { ...m.fixed, [action.key]: action.address },
        hows: {
          ...m.hows,
          [action.key]: [...(m.hows[action.key] ?? []), action.how ?? 'fixEmail'],
        },
        waiting: m.waiting.filter((at) => at !== personAt(reachedOf(m), action.key)),
        told: W.saved,
      };
    case 'sendAgain': {
      if (m.closed != null || readsOnly(m) || sendsOff(m, reachedOf(m))) return m;
      const refused = stopRefused(m, `person.${action.key}`);
      if (refused != null) return refused;
      const at = personAt(reachedOf(m), action.key);

      return {
        ...m,
        again: { ...m.again, [at]: SENT_AGAIN_AT },
        waiting: m.waiting.filter((one) => one !== at),
        said: at,
      };
    }
    case 'trySms':
      return m.closed == null && !sendsOff(m, reachedOf(m))
        ? { ...m, trying: personAt(reachedOf(m), action.key), textRefused: undefined }
        : m;
    case 'cancelTrySms':
      return { ...m, trying: null };
    case 'sendBySms': {
      const mobile = (
        reasonPerson(action.key) ??
        pageOnlyPerson(action.key) ??
        beforePerson(m.autoBefore, action.key) ??
        cannotTextPerson(m, action.key)
      )?.mobile;
      if (m.closed != null || mobile == null || sendsOff(m, reachedOf(m))) return m;
      const refused = stopRefused(m, `person.${action.key}`);
      if (refused != null) return refused;
      const at = personAt(reachedOf(m), action.key);
      const shut = textShut(m, action.key, at);
      if (shut != null) return shut;

      return {
        ...m,
        texted: { ...m.texted, [at]: textedOf(mobile, m.balance) },
        balance: balanceAfterText(mobile, m.balance),
        trying: null,
        said: at,
      };
    }
    case 'notNowFor': {
      const at = personAt(reachedOf(m), action.key);

      return { ...m, waiting: [...m.waiting.filter((one) => one !== at), at] };
    }
    case 'markTold':
      return {
        ...m,
        toldIn: { ...m.toldIn, [personAt(reachedOf(m), action.key)]: SENT_AGAIN_AT },
      };
    case 'undoTold': {
      const { [personAt(reachedOf(m), action.key)]: _undone, ...rest } = m.toldIn;

      return { ...m, toldIn: rest };
    }
    case 'filter':
      return { ...m, filter: action.filter, filtering: false };
    case 'filtering':
      return { ...m, filtering: action.open };
    case 'resending': {
      const refused = action.open ? stopRefused(m, 'resend', onSendPress) : null;
      if (refused != null) return refused;
      return {
        ...m,
        resending: action.open && m.closed == null && !readsOnly(m) && !sendsOff(m, reachedOf(m)),
        resendingOf: action.open ? action.of : undefined,
        resendTicks: undefined,
      };
    }
    case 'resent': {
      if (resendRefusedOff(m))
        return {
          ...m,
          resending: false,
          resendingOf: undefined,
          resendTicks: undefined,
          open: { kind: 'reached', of: 'before' },
        };
      const refused = stopRefused(m, 'resend');
      if (refused != null)
        return {
          ...refused,
          resending: false,
          resendingOf: undefined,
          resendTicks: undefined,
          open: { kind: 'reached', of: reachedOf(m) },
        };
      return { ...m, resending: false, resendingOf: undefined, resendTicks: undefined };
    }
    case 'landed':
      return {
        ...m,
        landed: { ...m.landed, ...Object.fromEntries(action.ats.map((at) => [at, true as const])) },
      };
    case 'bell':
      return { ...m, bell: action.open };
    case 'allRead':
      return { ...m, allRead: true };
    case 'told':
      return { ...m, told: action.words };
    case 'heldStep':
      return withDraft(m, (draft) =>
        draft.heldReport == null
          ? draft
          : { ...draft, heldReport: heldStepped(draft.heldReport, action.step) },
      );
    case 'previewing':
      return { ...m, preview: action.previewing };
    case 'inserting':
      return { ...m, inserting: action.open };
    case 'stopping':
      return { ...m, stopping: action.change(stoppingOf(m)) };
    case 'reload': {
      const { refusedSave, ...rest } = m;
      if (refusedSave == null) return m;
      const now = reloaded(refusedSave);

      return withDraft(rest, (draft) => ({
        ...draft,
        ...now,
        subject: draft.was?.subject ?? draft.subject,
        was: null,
      }));
    }
  }
}

export type RowKey = { kind: 'guest'; key: GuestKey } | { kind: 'many'; key: ManyKey };
export type RowId = RowKey | { kind: 'draft'; id: string };

export interface Own {
  id: string;
  thread: Thread;
  draft: Draft;
}

/** ux #172989: whether a row is a New message cancelled while the host was elsewhere, not yet opened. */
export function isAway(m: Pick<Messages, 'kept'>, id: string): boolean {
  return m.kept.some((one) => one.id === id && one.away === true);
}

/** ux #172989: the cancelled rows a state opens with count as said, unless the host opens writing as the Cancel is answered, as on the web. */
export function awaySaidAtOpen(m: Pick<Messages, 'kept' | 'draft'>): number {
  return m.draft?.step === 'write' ? 0 : m.kept.filter((one) => one.away === true).length;
}

function listedSent(draft: Draft): Draft {
  return { ...draft, step: 'sent', wait: null, outcome: 'sent' };
}

export function ownThreads(m: Messages): Own[] {
  const active =
    m.thread != null && m.thread.base == null && m.draft != null
      ? [{ id: m.thread.id, thread: m.thread, draft: m.draft }]
      : [];
  const kept = m.kept
    .filter((one) => one.base == null)
    .map(({ draft, ...thread }) => ({ id: thread.id, thread, draft }));

  return [...active, ...kept].map((own) =>
    own.id === m.listSent ? { ...own, draft: listedSent(own.draft) } : own,
  );
}

export function sameOpen(m: Messages, id: RowId): boolean {
  const open = m.open;
  if (open == null) return false;
  if (open.kind === 'reached')
    return isOwn(open.of)
      ? sameOpen({ ...m, open: ownOpen(m) }, id)
      : id.kind === 'many' && id.key === (open.of === 'before' ? 'auto' : open.of);
  if (open.kind === 'draft' || id.kind === 'draft')
    return open.kind === id.kind && id.kind === 'draft' && m.thread?.id === id.id;

  return open.kind === id.kind && open.key === id.key;
}

export interface Sections {
  top: readonly RowId[];
  needs: readonly RowId[];
  scheduled: readonly RowId[];
  done: readonly RowId[];
}

const guest = (key: GuestKey): RowId => ({ kind: 'guest', key });
const many = (key: ManyKey): RowId => ({ kind: 'many', key });
const own = (one: Own): RowId => ({ kind: 'draft', id: one.id });

/** Own messages at the top, then Needs you, Scheduled and Done; a guest marked done moves to the top of Done. */
function askedAt(m: Messages, id: RowId): string {
  if (id.kind !== 'guest') return stampOf(DAYS.parking, PARKING_TIME);
  const later = caseFor(m, id.key)?.extras?.find((one) => one.kind === 'later');
  const asked = guestOf(m, id.key).asked;

  return later?.kind === 'later' ? stampOf(DAYS.today, later.time) : stampOf(asked.day, asked.time);
}

/** The guests whose questions wait in the open state: the sample's three, and sc-3976's Valentina in hers. */
export function waitingGuests(m: Pick<Messages, 'notice' | 'only'>): GuestKey[] {
  if (m.only != null) return [...m.only];
  return m.notice?.key === 'valentina'
    ? ['ines', 'lucia', 'kwame', 'valentina']
    : ['ines', 'lucia', 'kwame'];
}

export function sectionsOf(m: Messages): Sections {
  if (m.only != null)
    return {
      top: [],
      needs: waitingGuests(m)
        .filter((key) => !m.done.includes(key) && !answeredOf(m, key))
        .map(guest),
      scheduled: [],
      done: m.only.filter((key) => m.done.includes(key)).map(guest),
    };
  const sent: ManyKey = m.receipts ? 'receipts' : 'parking';
  const first =
    m.arrived && !m.done.includes('lucia') && !answeredOf(m, 'lucia') ? [guest('lucia')] : [];
  const rest: RowId[] = [
    ...waitingGuests(m)
      .filter(
        (key) => !m.done.includes(key) && !answeredOf(m, key) && !(m.arrived && key === 'lucia'),
      )
      .map(guest),
    ...(m.done.includes('unknown') ? [] : [guest('unknown')]),
    ...(m.manyDone[sent] == null ? [many(sent)] : []),
  ];
  const mine = ownThreads(m);
  const change = m.changeRow;
  const changeMissed = change != null && change.reached < change.of && m.manyDone.change == null;
  const changeNeeds = changeMissed ? [many('change')] : [];
  const changeDone = change != null && !changeMissed ? [many('change')] : [];
  const markedDone = m.manyDone[sent] == null ? [] : [many(sent)];

  // A delivered follow-up's conversation settles under Done with its reach (sc-182578).
  const settled = (one: Own) =>
    ended(one.draft) || (one.thread.earlier.length > 0 && one.draft.step === 'sent');
  const waiting = mine.filter((one) => !isScheduled(one.draft) && !settled(one));
  const away = (one: Own) => isAway(m, one.id);
  const isNew = (one: Own) => one.thread.earlier.length === 0;
  const unsent = (one: Own) => isNew(one) && one.draft.step === 'write';
  const open = waiting.filter((one) => one.draft === m.draft && isNew(one));
  const others = waiting.filter((one) => !open.includes(one));
  const setAside = (one: Own) => !away(one) && unsent(one);
  const sending = (one: Own) => !away(one) && !unsent(one);

  return {
    top: [
      ...open,
      ...latestFirst(others.filter(away)),
      ...others.filter(setAside),
      ...others.filter(sending),
    ].map(own),
    needs: [
      ...changeNeeds,
      ...first,
      ...rest.sort((one, two) => askedAt(m, two).localeCompare(askedAt(m, one))),
    ],
    scheduled: mine.filter((one) => isScheduled(one.draft)).map(own),
    done: [
      ...markedDone,
      ...changeDone,
      ...mine.filter(settled).map(own),
      ...[...new Set([...(m.answered ?? []), ...m.done])]
        .filter((key) => key !== 'marta')
        .map(guest),
      guest('marta'),
      ...(m.autoSent === true ? [many('auto')] : []),
      many('invite'),
    ],
  };
}

export function badgeOf(
  m: Messages,
): { waiting: number; notMatched: number; total: number } | null {
  if (m.phase !== 'list' || m.forbidden) return null;
  const guests: GuestKey[] =
    m.matched == null ? waitingGuests(m) : [...waitingGuests(m), 'unknown'];
  const waiting =
    guests.filter((key) => !m.done.includes(key) && !answeredOf(m, key)).length +
    (m.arrived && !answeredOf(m, 'lucia') ? 1 : 0);
  const notMatched = m.only == null && m.matched == null && !m.done.includes('unknown') ? 1 : 0;

  return { waiting, notMatched, total: waiting + notMatched };
}

/** The tab's badge: no badge, and no words, when nothing waits (pm, call 6). */
export function badgeShown(m: Messages): { count: number; name: string; words: string } | null {
  const badge = badgeOf(m);

  return badge == null || badge.total === 0
    ? null
    : {
        count: badge.total,
        name: say.badgeName(badge.waiting, badge.notMatched),
        words: say.counts(badge.waiting, badge.notMatched),
      };
}

export interface Check {
  count: number;
  told: readonly { key: ChannelKey; count: number }[];
  cantTell: number;
  smsOff: number;
  names: readonly string[];
  seeAll: boolean;
  credits: number;
  after: string;
  whatsApp: boolean;
  /** WhatsApp's reach line, only while it is ticked. */
  reach?: string;
  smsReach?: string;
  smsNames?: readonly string[];
  nobody?: boolean;
  instead?: string;
}

export interface WhatsAppReach {
  reaches: number;
  of: number;
  noMobile: number;
  stopped: number;
  notAgreed: number;
  credits: number;
}

/** Who WhatsApp reaches in a To, and its credits: each reachable number's country rate, summed. */
export function whatsAppOf(to: ToGroup): WhatsAppReach {
  const { reaches, noMobile, stopped, notAgreed } = WHATSAPP[to];

  return {
    reaches: reaches.length,
    of: reaches.length + noMobile + stopped + notAgreed,
    noMobile,
    stopped,
    notAgreed,
    credits: whatsAppCreditsFor(reaches),
  };
}

/** WhatsApp's reach line, shown whenever it is ticked; a part that is 0 is left out. */
export function whatsAppLine(to: ToGroup): string {
  const reach = whatsAppOf(to);

  const cant = [
    ...(reach.noMobile > 0 ? [say.noMobile(reach.noMobile)] : []),
    ...(reach.stopped > 0 ? [say.stoppedWhatsApp(reach.stopped)] : []),
    ...(reach.notAgreed > 0 ? [say.notAgreedWhatsApp(reach.notAgreed)] : []),
  ];

  return [
    say.whatsAppReaches(reach.reaches, reach.of),
    ...(cant.length > 0
      ? [listFormat('en-US', { style: 'long', type: 'conjunction' }).format(cant)]
      : []),
  ].join(' · ');
}

export function smsLine(to: ToGroup): string {
  const { reaches, noMobile, stopped } = SMS[to];
  const cant = [
    ...(noMobile > 0 ? [say.noMobile(noMobile)] : []),
    ...(stopped > 0 ? [say.stoppedTexts(stopped)] : []),
  ];

  return [
    say.smsReaches(reaches, reaches + noMobile + stopped),
    ...(cant.length > 0
      ? [listFormat('en-US', { style: 'long', type: 'conjunction' }).format(cant)]
      : []),
  ].join(' · ');
}

/** With SMS and WhatsApp both ticked, whoever WhatsApp reaches gets it there and not by SMS (sc-3954). */
export function insteadOf(draft: Pick<Draft, 'to' | 'channels'>): string | null {
  const reaches = whatsAppOf(draft.to).reaches;

  return draft.channels.sms && draft.channels.wa && reaches > 0 ? say.insteadOfSms(reaches) : null;
}

export function countOf(to: ToGroup, zero: readonly ToGroup[] = []): number {
  return zero.includes(to) ? 0 : TO_FIGURES[to].count;
}

/** sc-178356: a follow-up counts only the first message's guests still on the list, its emails first. */
function lessGone<T extends { count: number; email: number }>(figures: T, gone: number): T {
  const left = Math.max(0, figures.count - gone);

  return { ...figures, count: left, email: Math.min(figures.email, left) };
}

/** Each phone is told once: with WhatsApp ticked, those who agreed to it leave SMS (sc-3954, pm #36950). */
export function checkOf(draft: Draft): Check {
  if (draft.audience != null && isRich(draft)) {
    const check = richCheckOf(draft, draft.audience);

    return draft.cannotText == null ? check : cannotTextCheckOf(draft, draft.cannotText, check);
  }
  if (draft.followChange != null) return changeCheckOf(draft, draft.followChange);
  const figures = matchesNobody(draft)
    ? { count: 0, email: 0, sms: 0, wa: 0, cantTell: 0 }
    : lessGone(TO_FIGURES[draft.to], draft.gone ?? 0);
  const ticked = (['email', 'sms', 'wa'] as const).filter((key) => draft.channels[key]);
  const nobody = matchesNobody(draft);
  const counts = { ...figures, sms: draft.channels.wa ? figures.sms - figures.wa : figures.sms };
  const credits =
    (draft.channels.sms ? counts.sms : 0) +
    (draft.channels.wa && !nobody ? whatsAppOf(draft.to).credits : 0);
  const smsOff = draft.channels.sms || ticked.length === 0 ? 0 : SMS_ONLY[draft.to].length;
  const names =
    ticked.length === 0 ? [] : (smsOff > 0 ? SMS_ONLY[draft.to] : CANT_TELL[draft.to]).slice(0, 2);
  const cantTell = ticked.length === 0 ? 0 : figures.cantTell + smsOff;
  const instead = nobody ? null : insteadOf(draft);

  return {
    count: figures.count,
    told: ticked.map((key) => ({ key, count: counts[key] })),
    cantTell,
    smsOff,
    names,
    seeAll: cantTell > names.length,
    credits,
    after: formatCount(BALANCE - credits),
    whatsApp: draft.channels.wa,
    ...(draft.channels.sms && !nobody ? { smsReach: smsLine(draft.to) } : {}),
    ...(draft.channels.wa ? { reach: whatsAppLine(draft.to) } : {}),
    ...(instead == null ? {} : { instead }),
  };
}

/** A change's follow-up counts the change's guests, not its To group's: those the change could not tell stay untold, each ticked channel tells at most the rest, and WhatsApp's credits shrink with its share. The To group's reach lines are left out, since they count other guests. */
function changeCheckOf(draft: Draft, change: FollowChange): Check {
  const { followChange: _change, ...rest } = draft;
  const group = checkOf(rest);
  const reach = change.count - change.cannot;
  const told = group.told.map((one) => ({ ...one, count: Math.min(one.count, reach) }));
  const countOn = (key: ChannelKey, of: readonly { key: ChannelKey; count: number }[]) =>
    of.find((one) => one.key === key)?.count ?? 0;
  const wa = countOn('wa', told);
  const groupWa = countOn('wa', group.told);
  const credits =
    countOn('sms', told) +
    (wa === 0 ? 0 : Math.ceil((whatsAppOf(draft.to).credits * wa) / Math.max(1, groupWa)));
  const cantTell = told.length === 0 ? 0 : change.cannot;
  const names = CANT_TELL[draft.to].slice(0, Math.min(2, cantTell));

  return {
    count: change.count,
    told,
    cantTell,
    smsOff: 0,
    names,
    seeAll: cantTell > names.length,
    credits,
    after: formatCount(BALANCE - credits),
    whatsApp: draft.channels.wa,
  };
}

/** At 0 credits the check keeps its reach lines under the chips, as the web's does (sc-126757). */
/** WhatsApp's agreed numbers among the sample's guests, by name, so a rich audience counts them where they fall (sc-31556). */
const AGREED_WHATSAPP: Partial<Record<PersonKey, string>> = {
  lucia: 'Lucía Ortega',
  kwame: 'Kwame Mensah',
};

function richWhatsApp(people: readonly Reached[]): WhatsAppReach {
  const names = new Set(people.map((one) => one.name));
  const keys = (Object.keys(AGREED_WHATSAPP) as PersonKey[]).filter((key) =>
    names.has(AGREED_WHATSAPP[key] ?? ''),
  );
  const mobiles = people.filter((one) => one.mobile).length;

  return {
    reaches: keys.length,
    of: people.length,
    noMobile: people.length - mobiles,
    stopped: 0,
    notAgreed: mobiles - keys.length,
    credits: whatsAppCreditsFor(keys),
  };
}

const agreedToWhatsApp = (name: string): boolean => Object.values(AGREED_WHATSAPP).includes(name);

function peopleOf(draft: Draft): readonly Reached[] {
  return draft.audience == null ? [] : resolvedOf(draft.audience, draft.book ?? BOOK);
}

/** Those a text goes to: with WhatsApp ticked, whoever agreed to it leaves SMS. */
function textableOf(draft: Draft, { closed }: CannotText): readonly Reached[] {
  return peopleOf(draft).filter(
    (one) => smsWhyOf(one, closed) == null && !(draft.channels.wa && agreedToWhatsApp(one.name)),
  );
}

function cannotTextCheckOf(draft: Draft, countries: CannotText, check: Check): Check {
  const { closed } = countries;
  const people = peopleOf(draft);
  const texted = textableOf(draft, countries);
  const ticked = check.told.length > 0;
  const untold = ticked ? untoldOf(people, draft.channels, closed, agreedToWhatsApp) : [];
  const names = untold.slice(0, 2).map((one) => one.words);
  const credits =
    (draft.channels.sms ? textsCreditsOf(texted.map((one) => one.country)) : 0) +
    (draft.channels.wa ? richWhatsApp(people).credits : 0);

  return {
    ...check,
    told: check.told.map((one) => (one.key === 'sms' ? { ...one, count: texted.length } : one)),
    cantTell: untold.length,
    smsOff:
      draft.channels.sms || !ticked
        ? 0
        : untold.filter(({ guest }) => smsWhyOf(guest, closed) == null).length,
    names,
    seeAll: untold.length > names.length,
    credits,
    after: formatCount(BALANCE - credits),
    nobody: ticked && untold.length >= people.length,
    smsNames: smsNamesOf(draft).filter((words) => !untold.some((one) => one.words === words)),
  };
}

/** What a channel ticked or unticked in the check reads out; SMS ticked again says who it can't reach, as the composer does (sc-201616). */
export function checkSaid(draft: Draft, key: ChannelKey, check: Check): string {
  const told = check.told.map((one) => `${CHANNEL_WORD[one.key]} · ${one.count}`);
  const reach =
    draft.cannotText != null && key === 'sms' && draft.channels.sms
      ? [...(check.smsReach == null ? [] : [check.smsReach]), ...(check.smsNames ?? [])]
      : [];

  return [...told, ...reach, say.cantTell(check.cantTell)].join('. ');
}

export function smsNamesOf(draft: Draft): readonly string[] {
  return draft.cannotText == null || !draft.channels.sms
    ? []
    : namedOf(peopleOf(draft), draft.cannotText.closed);
}

export function headNamesOf(draft: Draft): readonly string[] {
  return draft.step === 'write' ? smsNamesOf(draft) : [];
}

/** An unconfirmed send may not have been accepted, or may go without texts, so nothing is said to wait (sc-203546). */
export function quietOf(draft: Draft, clock: string | undefined): string | null {
  if (draft.unsure != null) return null;
  if (draft.cannotText == null) return quietLineOf(MOBILES[draft.to], draft.channels, clock);

  return draft.channels.sms
    ? textsWaitLine(
        textableOf(draft, draft.cannotText).map((one) => one.country),
        clock,
      )
    : null;
}

/** Who a message to guests we cannot all text reached; null for any other. */
export function cannotTextReachOf(draft: Draft | null): CannotTextReach | null {
  return draft?.cannotText == null || !isChosen(draft.audience)
    ? null
    : cannotTextReach({
        guests: pickedOf(chosenOf(draft.audience)),
        channels: draft.channels,
        countries: draft.cannotText,
        sent: draft.step === 'sent',
      });
}

function cannotTextPerson(m: Messages, key: PersonKey): NotReached | undefined {
  return isOwn(reachedOf(m))
    ? cannotTextReachOf(ownDraftOf(m, reachedOf(m)))
        ?.groups.flatMap((group) => group.people)
        .find((one) => one.key === key)
    : undefined;
}

/** Send by SMS once their country has closed (sc-201616): nothing goes or is spent, and it is closed from here on. */
function textShut(m: Messages, key: PersonKey, at: string): Messages | null {
  const of = reachedOf(m);
  const draft = ownDraftOf(m, of);
  if (draft?.cannotText == null || !isChosen(draft.audience)) return null;
  const { cannotText } = draft;
  const guest = pickedOf(chosenOf(draft.audience)).find((one) => `guest:${one.id}` === key);
  const country = shutSince(guest, cannotText);
  if (country == null) return null;
  const closed = cannotText.since?.closes ?? cannotText.closed;

  return {
    ...withOwn(m, of, (one) => ({ ...one, cannotText: { ...cannotText, since: { closed } } })),
    trying: null,
    textRefused: { at, country },
  };
}

export function refusesText(m: Messages, key: PersonKey): boolean {
  return textShut(m, key, personAt(reachedOf(m), key)) != null;
}

function reachLine(reaches: string, cant: readonly string[]): string {
  return [
    reaches,
    ...(cant.length > 0
      ? [listFormat('en-US', { style: 'long', type: 'conjunction' }).format(cant)]
      : []),
  ].join(' · ');
}

export function reachLines(draft: Draft): { sms: string; wa: string; instead: string | null } {
  if (draft.audience == null || !isRich(draft))
    return { sms: smsLine(draft.to), wa: whatsAppLine(draft.to), instead: insteadOf(draft) };
  const people = resolvedOf(draft.audience, draft.book ?? BOOK);
  const wa = richWhatsApp(people);
  const mobiles = people.length - wa.noMobile;

  return {
    sms:
      draft.cannotText != null
        ? cannotTextLine(people, draft.cannotText.closed)
        : reachLine(
            say.smsReaches(mobiles, people.length),
            wa.noMobile > 0 ? [say.noMobile(wa.noMobile)] : [],
          ),
    wa: reachLine(say.whatsAppReaches(wa.reaches, people.length), [
      ...(wa.noMobile > 0 ? [say.noMobile(wa.noMobile)] : []),
      ...(wa.notAgreed > 0 ? [say.notAgreedWhatsApp(wa.notAgreed)] : []),
    ]),
    instead:
      draft.channels.sms && draft.channels.wa && wa.reaches > 0
        ? say.insteadOfSms(wa.reaches)
        : null,
  };
}

function richCheckOf(draft: Draft, audience: Audience): Check {
  const people = resolvedOf(audience, draft.book ?? BOOK);
  const wa = richWhatsApp(people);
  const ticked = (['email', 'sms', 'wa'] as const).filter((key) => draft.channels[key]);
  const mobiles = people.filter((one) => one.mobile).length;
  const counts = {
    email: people.filter((one) => one.email).length,
    sms: draft.channels.wa ? mobiles - wa.reaches : mobiles,
    wa: wa.reaches,
  };
  const neither = people.filter((one) => !one.email && !one.mobile);
  const textOnly = draft.channels.sms ? [] : people.filter((one) => one.mobile && !one.email);
  const untold = ticked.length === 0 ? [] : [...textOnly, ...neither];
  const credits = (draft.channels.sms ? counts.sms : 0) + (draft.channels.wa ? wa.credits : 0);
  const lines = reachLines(draft);

  return {
    count: people.length,
    told: ticked.map((key) => ({ key, count: counts[key] })),
    cantTell: untold.length,
    smsOff: ticked.length === 0 ? 0 : textOnly.length,
    names: untold
      .slice(0, 2)
      .map((one) => `${one.name} · ${W.noEmail}${one.mobile ? '' : ` · ${W.noPhone}`}`),
    seeAll: untold.length > 2,
    credits,
    after: formatCount(BALANCE - credits),
    whatsApp: draft.channels.wa,
    ...(draft.channels.sms ? { smsReach: lines.sms } : {}),
    ...(draft.channels.wa ? { reach: lines.wa } : {}),
    ...(lines.instead == null ? {} : { instead: lines.instead }),
  };
}

export function shownCheckOf(draft: Draft, waiting: WaitsCheck | null): Check {
  return { ...checkOf(draft), ...waiting?.check };
}

export function toChip(to: ToGroup, zero: readonly ToGroup[] = []): string {
  return say.chip(TO_WORD[to], countOf(to, zero));
}

export function resultOf(draft: Draft): {
  count: number;
  reached: number;
  soFar: number;
  seen: number;
} {
  const gained = draft.gained ?? 0;
  if (draft.heldReport != null)
    return {
      count: draft.heldReport.count,
      reached: heldReachedOf(draft.heldReport) + gained,
      soFar: 0,
      seen: draft.seen,
    };
  const check = checkOf(draft);
  const pageOnly = !draft.channels.email && !draft.channels.sms && !draft.channels.wa;
  const reach = pageOnly
    ? null
    : cannotTextReachOf(draft.cannotText == null ? null : { ...draft, step: 'sent' });

  if (reach != null)
    return {
      count: check.count,
      reached: reach.reachedRows.length + gained,
      soFar: draft.soFar ?? 0,
      seen: draft.seen,
    };

  const missed = draft.results?.groups.reduce((sum, group) => sum + group.people.length, 0);

  return {
    count: check.count,
    reached: (pageOnly ? 0 : check.count - (missed ?? check.cantTell)) + gained,
    soFar: draft.soFar ?? (pageOnly ? 0 : Math.round(check.count * 0.4)),
    seen: draft.seen,
  };
}

/** Under the last message while Soirely sends it, a follow-up's as much as a new one's (sc-161763); never once it reads as sent. */
export function queuedLine(draft: Draft, last: boolean): string | null {
  return last && draft.step === 'sending' ? say.queued(resultOf(draft).count) : null;
}

export type UnderLine =
  | { kind: 'sending' }
  | { kind: 'queued'; text: string }
  | { kind: 'notCancelled'; line: NotCancelled }
  | { kind: 'unconfirmed'; status: Unconfirmed };

/** The lines under a sent message's bubble, in the order drawn: sending, then queued, then not cancelled (sc-161763's Design section). */
export function linesUnder(draft: Draft, last: boolean, held = false): UnderLine[] {
  const queued = held ? null : queuedLine(draft, last);
  const lines: UnderLine[] = [];
  if (draft.step === 'sending') lines.push({ kind: 'sending' });
  if (queued != null) lines.push({ kind: 'queued', text: queued });
  if (draft.notCancelled != null && ['countdown', 'sending', 'sent'].includes(draft.step))
    lines.push({ kind: 'notCancelled', line: draft.notCancelled });
  if (draft.unconfirmed != null && unconfirmedShown(draft))
    lines.push({ kind: 'unconfirmed', status: draft.unconfirmed });

  return lines;
}

/** The countdown is said only at 10, 5 and 0, never every second (WCAG 2.2 SC 4.1.3); at 0 it says the message is queued. */
export function spokenAt(seconds: number, count: number): string | null {
  if (seconds === COUNTDOWN_SECONDS || seconds === 5) return say.sendingIn(seconds);
  if (seconds === 0) return say.queued(count);

  return null;
}

/** A message's name: its Subject, or with none its first line, tokens by their names; the screen shortens it to fit (pm). */
export function messageName(draft: Draft): string {
  const first = (draft.body.trim().split(/\r?\n/u)[0] ?? '').trim();

  return draft.subject.trim() || first.replaceAll(EDGE, '');
}

export function draftTitle(draft: Draft, thread: Thread | null = null): string {
  const first = thread?.earlier[0];
  if (first != null) return messageName(first);

  return writing(draft) && draft.at == null ? W.newMessage : messageName(draft);
}

function wallDate(date: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

export function dayWords(date: string, locale = 'en-US'): string {
  return wallDate(date, locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** A row's when: the time today, the weekday within the week, else the month and day, in the reader's locale. */
export function rowDay(date: string, time: string, locale = 'en-US'): string {
  if (date === DAYS.today && time !== '') return time;
  const days =
    (Date.parse(`${DAYS.today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000;

  return days < 7
    ? wallDate(date, locale, { weekday: 'short' })
    : wallDate(date, locale, { month: 'short', day: 'numeric' });
}

/** sc-160355: a New message's row has no time while it is still being written; the countdown is the first step with one. */
export function draftRowTime(
  draft: Draft | undefined,
  locale = 'en-US',
  thread: Thread | null = null,
): string {
  if (draft?.outcome === 'nobody' && draft.at != null) return rowDay(draft.at.date, '', locale);
  if (draft?.caught === true) return rowDay(STOP_AT.date, '', locale);
  if (draft != null && thread != null && showsLatestSent(draft, thread))
    return latestSentTime(thread, locale);
  if (draft == null || isScheduled(draft) || draft.outcome === 'tooLate' || writing(draft))
    return '';
  return draft.time || NOW;
}

/** ux #172989: a New message cancelled while the host was elsewhere keeps the time it was sent, though its box is back to writing. */
export function ownRowTime(
  m: Pick<Messages, 'kept'>,
  id: string,
  draft: Draft | undefined,
  locale = 'en-US',
  thread: Thread | null = null,
): string {
  return draft != null && isAway(m, id) ? draft.time || NOW : draftRowTime(draft, locale, thread);
}

export function justNow(locale = 'en-US'): string {
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'second');
}

export function channelsWords(keys: readonly ChannelKey[], locale = 'en-US'): string {
  return listFormat(locale, { style: 'long', type: 'conjunction' }).format(
    keys.map((key) => CHANNEL_WORD[key]),
  );
}

export function checkLine(
  to: string,
  channels: Record<ChannelKey, boolean>,
  locale = 'en-US',
): string {
  const on = (['email', 'sms', 'wa'] as const).filter((key) => channels[key]);

  return on.length === 0 ? to : `${to} · ${channelsWords(on, locale)}`;
}

export function draftLine(draft: Draft, thread: Thread | null = null, locale = 'en-US'): string {
  const result = resultOf(draft);
  if (draft.step === 'cancelled')
    return say.cancelledRow(draft.cancelledBy ?? READER, draft.cancelledAt ?? CANCELLED_AT);
  const followUp = (thread?.earlier.length ?? 0) > 0;
  if (draft.outcome === 'nobody') {
    const line = sayNobody.row(draft.at?.time ?? '');

    return followUp ? say.followUpRow(line) : line;
  }
  if (draft.at != null)
    return `${say.toGroup(toWordsOf(draft))} · ${say.dayTime(dayWords(draft.at.date, locale), draft.at.time)}`;
  if (draft.unconfirmed != null && unconfirmedShown(draft))
    return unconfirmedRow(draft.unconfirmed, followUp);
  if (draft.unsure != null && sendUnsure(draft)) {
    const words = unsureLine(draft.unsure);

    return followUp ? followUpRowIn(draft.unsure.language, words) : words;
  }
  const line = (() => {
    switch (draft.step) {
      case 'countdown':
        return say.sendingIn(draft.seconds);
      case 'sending':
        return `${say.toGroup(toWordsOf(draft))} · ${say.soFar(result.soFar, result.count)}`;
      case 'sent':
        return `${say.toGroup(toWordsOf(draft))} · ${say.reached(result.reached, result.count)}`;
      case 'failed':
        return W.nothingWasSent;
      default:
        return thread != null && showsLatestSent(draft, thread)
          ? latestSentLine(thread, locale)
          : sendWaits(draft)
            ? W.sendWaiting
            : say.notSentYet(toWordsOf(draft));
    }
  })();

  const busy = draft.step === 'countdown' || draft.step === 'sending';

  return busy && followUp ? say.followUpRow(line) : line;
}

/** sc-186623: until a follow-up's countdown, its conversation's row still says what the latest sent message reached, and when. */
function showsLatestSent(draft: Draft, thread: Thread): boolean {
  return (
    thread.earlier.length > 0 &&
    writing(draft) &&
    draft.at == null &&
    draft.outcome == null &&
    !(draft.unconfirmed != null && unconfirmedShown(draft)) &&
    !sendUnsure(draft)
  );
}

function latestSentOf(thread: Thread): { latest: Draft | undefined; before: Thread } {
  return {
    latest: thread.earlier[thread.earlier.length - 1],
    before: { ...thread, earlier: thread.earlier.slice(0, -1) },
  };
}

function latestSentLine(thread: Thread, locale: string): string {
  const { latest, before } = latestSentOf(thread);

  return latest == null ? '' : draftLine(latest, before, locale);
}

function latestSentTime(thread: Thread, locale: string): string {
  const { latest, before } = latestSentOf(thread);

  return latest == null ? '' : draftRowTime(latest, locale, before);
}

/** The open New's bubble keeps only its time while the list already has it in Done and its read has not landed (#184006). */
export function bubbleHeld(m: Messages, draft: Draft): boolean {
  return draft === m.draft && draft.step === 'sending' && m.listSent === m.thread?.id;
}

/** What Sending… under the open New counts as reached, none while its bubble is held (#186714). */
export function sendingReach(m: Messages, draft: Draft): { soFar: number; of: number } | undefined {
  if (bubbleHeld(m, draft)) return undefined;
  const result = resultOf(draft);

  return { soFar: result.soFar, of: result.count };
}

/** How many the composer's follow-up goes to, once the message under it is on its way (#184006). */
export function composerFollowOf(draft: Draft): number | undefined {
  return draft.step === 'sent' || draft.step === 'sending'
    ? (draft.followLeft ?? resultOf(draft).count)
    : undefined;
}

function everyDraft(m: Messages): readonly (Draft | null)[] {
  return [
    m.draft,
    ...(m.thread?.earlier ?? []),
    ...m.kept.flatMap((kept) => [...kept.earlier, kept.draft]),
  ];
}

export function anyOnItsWay(m: Messages): boolean {
  return everyDraft(m).some((draft) => draft != null && onItsWay(draft));
}

/** sc-203693: the sent message whose notices wait in the event's queue, wherever the host is now. */
export function heldReportIn(m: Messages): HeldReport | undefined {
  return everyDraft(m).find((draft) => draft?.heldReport != null)?.heldReport;
}

const FIVE_MINUTES = 5 * 60 * 1000;

export function laterRefused(at: Moment): boolean {
  const when = Date.parse(instantOf(at.date, at.time, READER_ZONE));

  return when < Date.parse(READER_NOW) + FIVE_MINUTES || when >= Date.parse(EVENT_ENDS.at);
}

export interface NoticeCost {
  channel: 'sms' | 'wa';
  credits: number;
  after: number;
  waits: boolean;
}

/** Before Send (sc-3976, sc-3931): what the notice costs and the credits after it; email costs nothing and shows nothing. */
export function noticeCost(
  channel: ChannelKey,
  credits: number,
  balance: number,
): NoticeCost | null {
  if (channel === 'email' || credits <= 0) return null;

  return { channel, credits, after: balance - credits, waits: credits > balance };
}

/** The channel Soirely tells this guest by: their latest message's, unless the host picked another. */
export function tellingBy(m: Messages, key: GuestKey): ChannelKey {
  return m.tellBy[key] ?? guestOf(m, key).channel;
}

/** A notice's credits: an SMS costs its parts, counted with the link as built, × the credits a part for the number's country. */
export function noticeCreditsOf(key: GuestKey, channel: ChannelKey): number {
  return noticeCredits(
    channel,
    NOTICE_CREDITS[key]?.[channel] ?? 0,
    noticeSmsOf(HOSTS, EVENT).parts,
  );
}

export function noticeCostOf(m: Messages, key: GuestKey): NoticeCost | null {
  if (m.closed != null) return null;
  const channel = tellingBy(m, key);

  return noticeCost(channel, noticeCreditsOf(key, channel), m.balance);
}

/** When the notice would wait: the guest's other channels that can tell them now, email first, a paid one only if covered. */
export function tellNowBy(m: Messages, key: GuestKey): readonly ChannelKey[] {
  const by = tellingBy(m, key);

  return (caseFor(m, key)?.others ?? OTHER_CHANNELS[key] ?? []).filter(
    (channel) =>
      channel !== by &&
      noticeCost(channel, noticeCreditsOf(key, channel), m.balance)?.waits !== true,
  );
}

function rowOf(change: TellChange): ChangeRow {
  const figures = change.figures ?? { count: TELL.count, cannot: TELL.cannot };

  return {
    what: change.what,
    ...changeAudienceOf(change),
    reached: figures.count - figures.cannot,
    of: figures.count,
    ...(change.subject == null ? {} : { subject: change.subject }),
  };
}

/** A change's audience by kind: the row's To line, and the follow-up's chip, the same guests without the To (sc-4330, pm on #178572 and #182573, ux on qa's #198210). */
const CHANGE_AUDIENCES: Readonly<Record<string, { to: string; chip: string }>> = {
  [W.everyoneInvited]: { to: W.toAllGuests, chip: W.allGuests },
  [W.toldItPaused]: { to: W.changeToPaused, chip: W.chipPaused },
  [W.comingWithTable]: { to: W.changeToTables, chip: W.chipTables },
  [W.chooseAgain]: { to: W.changeToMenu, chip: W.chipMenu },
};

const INVITED_AUDIENCE = { to: W.changeToInvited, chip: W.chipInvited };

/** One guest by name, each kind its own, a send for different guests says so. */
export function changeAudienceOf(change: TellChange): { to: string; chip: string } {
  if ((change.parts?.length ?? 0) > 1) return { to: W.changeToEach, chip: W.chipEach };
  if (change.name != null) return { to: say.changeToName(change.name), chip: change.name };

  return (change.who == null ? undefined : CHANGE_AUDIENCES[change.who]) ?? INVITED_AUDIENCE;
}
