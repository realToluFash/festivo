import { upToVisible } from '@soirely/domain';

import { crowdName } from './sampleNames.ts';
import {
  CHOOSE_GROUP,
  CHOOSE_STATES,
  choseAudience,
  chooseSeedOf,
  idOf,
  chosenIds,
  flagWord,
  isChooseState,
  pickedOf,
} from './messagesChoose.ts';
import { writtenTime } from './clock.ts';
import { FAILED_STATES } from './messagesFailedStates.ts';
import type { SampleEvent } from './events.ts';
import { demoWords } from './demoWords.ts';
import {
  type Halt,
  HW,
  STOPPED_GROUP,
  STOPPED_STATES,
  haltOf,
  isStoppedState,
} from './sendingStopped.ts';
import { MESSAGES_WORD, MW } from './messagesWords.ts';
import { textCredits } from './smsCredits.ts';
import {
  AUTO_STATE_WHAT,
  type AutoState,
  type AutoStateName,
  AW,
  type Phone as BeforePhone,
  SENT_WORDS,
  beforeCredits,
  publish,
  seed as autoSeed,
} from './automaticMessages.ts';
import {
  type Audience,
  type Group,
  type SampleGuest as Matched,
  type SentToId,
  COMING,
  GROUPS,
  NOT_REPLIED,
  SENT_TO,
  SENT_TO_MESSAGES,
  countOf,
  READER,
  isSentTo,
  resolvedCount,
  sentLine,
  sentToRow,
  toLine,
  toSeedOf,
  whoMatches,
} from './messagesTo.ts';
import { MEAL_GROUP, MEAL_STATES, asksMeals, isMealState } from './messagesMeal.ts';
import { SEAT_GROUP, SEAT_STATES, holdsSeats, isSeatState } from './messagesSeats.ts';
import { COUNT_GROUP, COUNT_STATES, isCountState } from './messagesCount.ts';
import {
  EDIT_COUNT_GROUP,
  EDIT_COUNT_STATES,
  INVITE_COUNT_GROUP,
  INVITE_COUNT_STATES,
  isEditCountState,
  isInviteCountState,
} from './messagesPreviewCount.ts';
import {
  PREVIEW_HELD_GROUP,
  PREVIEW_HELD_STATES,
  isPreviewHeldState,
} from './messagesPreviewHeld.ts';
import { type PersonId, previewDraftOf } from './messagesPreviewSample.ts';
import {
  CHOSE_NOBODY,
  LONG_SUBJECT,
  LONG_TAIL,
  REFUSAL_GROUP,
  REFUSAL_STATES,
  isRefusalState,
  refusalSeedOf,
} from './messagesRefusals.ts';
import { EMAIL_ONLY, WAITS_STATES, waitsTicksOf } from './messagesWaits.ts';
import { HELD_STATES, type HeldAfterSend, heldAfterSendOf, isHeldState } from './messagesHeld.ts';
import {
  OTHER_MEMBER,
  type Stop,
  STOPPED_AT,
  STOP_GROUP,
  STOP_STATES,
  isStopState,
} from './messagesStop.ts';
import { WA_ANSWER_STATES, WA_INVITE_GROUP, WA_INVITE_STATES } from './messagesInviteWords.ts';
import {
  type TapCase,
  DONE_AT,
  TAP_GROUP,
  TAP_STATES,
  isTapState,
  tapCaseOf,
  tapRow,
} from './messagesTap.ts';
import {
  type InviteDraft,
  type InviteOut,
  INVITE_GROUP,
  INVITE_STATES,
  INVITE_TICKS,
  firstOf,
  greetingOf,
  inviteCheckOf,
  NOTE,
  inviteSeedOf,
  isInviteState,
} from './messagesInvite.ts';
import {
  type Hour,
  type SmsReach,
  type SmsSample,
  OPENS_AT,
  SMS_GROUP,
  SMS_STATES,
  failedWhy,
  isSmsState,
  smsReachLine,
  waitLine,
  waitWords,
} from './messagesSms.ts';
import {
  type Extra,
  type NoticeCase,
  NOTICE_STATES,
  QUIET_UNTIL,
  addressesHidden,
  noticeCaseOf,
  noticeCredits,
  noticeIn,
  noticeSmsOf,
  stampOf,
} from './messagesNotice.ts';
import { NW } from './messagesNoticeWords.ts';
import { smsEncoding } from './inviteSms.ts';
import { type GuestLanguage, ORGANISATION_LANGUAGE } from './guests.ts';
import type { DemoLink } from './settings.ts';
import type { LeftOut } from './guestsRemind.ts';
import type { Field, TellKind } from './messagesTell.ts';
import { TELL_GROUP, TELL_STATES, isTellState } from './messagesTellStates.ts';
import {
  CREDITS_WARNING_GROUP,
  CREDITS_WARNING_STATES,
  isCreditsWarningState,
} from './creditsWarning.ts';
import { BELL_GROUP, BELL_STATES, isBellState } from './bellFeed.ts';
import {
  type CannotTextState,
  type Closed,
  type Since,
  CANNOT_TEXT_GROUP,
  CANNOT_TEXT_STATES,
  cannotTextSeedOf,
  goingOf,
  isCannotTextState,
  namedIn,
  reachOfPicked,
  smsWhyOfPicked,
} from './cannotText.ts';
import { cannotTextReached, cannotTextWho, recoveryOf } from './cannotTextReached.ts';
import {
  LEFT_AT_OPEN,
  NOT_CANCELLED_GROUP,
  NOT_CANCELLED_STATES,
  type NotCancelled,
  atZero,
  isNotCancelledState,
  notCancelledOf,
} from './messagesNotCancelled.ts';
import {
  type SendCheckSeed,
  FOLLOW_CHECK_STATES,
  INVITE_ALL_CHECK_STATES,
  INVITE_CHECK_STATES,
  MESSAGE_CHECK_STATES,
  SEND_CHECK_GROUPS,
  sendCheckSeedOf,
} from './messagesSendCheck.ts';
import {
  RECEIPT_STATES,
  RECEIPTS_GROUP,
  type ReceiptState,
  isReceiptState,
} from './messagesReceipts.ts';
import {
  SHORT_WINDOW_GROUP,
  SHORT_WINDOW_STATES,
  type ShortWindowEdge,
  type ShortWindowState,
  isShortWindowState,
} from './messagesShortWindow.ts';
import { USE_ANSWER_GROUP, USE_ANSWER_STATES, isUseAnswerState } from './messagesUseAnswer.ts';
import {
  type Settles,
  UNCONFIRMED_GROUP,
  UNCONFIRMED_STATES,
  UNCONFIRMED_WORDS,
  type UnconfirmedState,
  WAIT_SECONDS,
  isUnconfirmedState,
  unconfirmedOf,
  unconfirmedRow,
} from './messagesUnconfirmed.ts';
import {
  AWAY,
  CANCELLED_AWAY_GROUP,
  CANCELLED_AWAY_STATES,
  type CancelledAwayState,
  hasWords,
  isCancelledAwayState,
} from './messagesAway.ts';

/** Messaging B · Conversations (page e36, board/messaging-b-spec.md): the sample and the inbox's rules; the words are in messagesWords.ts. */
export { MW };

export const { filled, many, listed } = demoWords(MW);

/** sc-3974, #108088: a day's Reminders to answer, as its row in Done and opened. */
export const AUTO_SENT_STATES = [
  { key: 'automaticSent', name: 'An automatic send, its row in Done' },
  { key: 'automaticSentOpen', name: 'An automatic send, opened: who it reached' },
  { key: 'automaticSentLoading', name: 'An automatic send, opened while its deliveries load' },
  { key: 'automaticSentBoth', name: 'An automatic send by email and SMS, opened: who it reached' },
  {
    key: 'automaticSentWhatsApp',
    name: 'Reminders to answer by email, SMS and WhatsApp: held for credits, too late (sc-181859)',
  },
] as const;

/** sc-4329: the day's Before you come, opened from Done, at each way its SMS and WhatsApp can end. */
export const BEFORE_SENT_STATES = [
  { key: 'beforeSentHeld', name: 'Before you come, no credits at 10:00: 3 held, Add credits' },
  { key: 'beforeSentTooLate', name: 'Before you come, the event started with none: 3 not sent' },
  { key: 'beforeSentEmailOnly', name: 'Before you come by email only: 3 with no email address' },
  {
    key: 'beforeSentPartial',
    name: 'Before you come, 34 credits at 10:00: all 12 reached, 2 held',
  },
] as const;

export type BeforeSentKey = (typeof BEFORE_SENT_STATES)[number]['key'];

/** sc-172092: the email-only send with Before you come switched off after it and before the event starts, which then sends nothing, whoever starts the send. */
export const BEFORE_OFF_STATES = [
  {
    key: 'beforeSentOff',
    name: 'Before you come by email only, switched off before the event: no resend, no Try SMS instead',
  },
  {
    key: 'beforeSentOffStale',
    name: 'Switched off while its resend check was open: Send is refused, nothing sent or charged',
  },
] as const;

const isBeforeSent = (state: string | null): state is BeforeSentKey =>
  BEFORE_SENT_STATES.some((one) => one.key === state);

/** sc-134137: the check while Soirely answers or when it refuses, and the countdown held while a Cancel is on its way. */
export const SLOW_ANSWER_STATES = [
  { key: 'checkWaiting', name: 'The check, waiting for Soirely' },
  { key: 'checkOffline', name: 'The check, not sent: no connection' },
  { key: 'checkRefused', name: 'The check, not sent: refused' },
  { key: 'cancelHeld', name: 'Cancel on its way: the countdown holds' },
  { key: 'cancelThenSendFailed', name: 'Cancelled, then the next follow-up’s Send fails' },
  {
    key: 'cancelThenScheduleFailed',
    name: 'Cancelled, then the next follow-up’s Schedule fails',
  },
  {
    key: 'cancelThenSendFailedAgain',
    name: 'Cancelled, then the follow-up’s Send fails, and its first Try again too',
  },
  {
    key: 'cancelThenScheduleFailedAgain',
    name: 'Cancelled, then the follow-up’s Schedule fails, and its first Try again too',
  },
  {
    key: 'cancelThenNewFailed',
    name: 'Cancelled here, while a New left waiting fails in its own row',
  },
] as const;

const PAGE_ONLY_STATES = [
  { key: 'sentPageOnly', name: 'Who it reached, sent on their page only' },
  {
    key: 'sentPageOnlyResent',
    name: 'Who it reached, sent on their page only, then resent by email',
  },
] as const;

const TO_ROW_STATES = [
  { key: 'toRowAll', name: 'The To row: All guests, Assistant and the bell (sc-162660)' },
  { key: 'toRowSaved', name: 'The To row: a saved audience named in 60 characters (sc-162660)' },
] as const;

/** sc-174692: the invitation after everyone it went to was removed from the guest list or erased. */
const NOBODY_LEFT_STATES = [
  { key: 'invitedGone', name: 'Invitations sent, nobody left' },
  { key: 'invitedGoneReached', name: 'Who it reached, nobody left' },
] as const;

/** sc-178356: Parking's follow-up composer once guests it went to were removed from the guest list or erased. */
const FOLLOW_GONE_STATES = [
  { key: 'followFewer', name: 'A follow-up, two of its guests since gone' },
  { key: 'followGone', name: 'A follow-up, nobody left' },
] as const;

/** sc-184409: Parking's last guest removed or erased in another session just as a follow-up's Send, or its check's Send, reaches Soirely. */
export const FOLLOW_REFUSED_STATES = [
  { key: 'followLastSend', name: 'One guest left, removed as Send is pressed' },
  { key: 'followLastCheck', name: 'One guest left, removed while the check is open' },
  { key: 'followRefused', name: 'The follow-up refused, nobody left' },
  {
    key: 'followRestored',
    name: 'The follow-up refused, then Undo in another session brings its guest back',
  },
] as const;

/** sc-182975: Write it once when the guest list did not load, and what its Try again finds. */
const LIST_FAILED_STATES = [
  { key: 'composeListFailed', name: 'The guest list did not load, Try again loads it' },
  { key: 'composeListFailedAgain', name: 'The guest list did not load, Try again fails once more' },
  { key: 'composeListFailedNobody', name: 'The guest list did not load, Try again finds nobody' },
] as const;

/** sc-178072: a follow-up that failed while an earlier Cancel was held keeps its Not sent line beside the cancelled one. */
export const CANCEL_BESIDE_STATES = [
  {
    key: 'cancelBesideSendOffline',
    name: 'Cancel answered after the next Send failed offline: both lines',
  },
  {
    key: 'cancelBesideSendRefused',
    name: 'Cancel answered after the next Send was refused: both lines',
  },
  {
    key: 'cancelBesideScheduleOffline',
    name: 'Cancel answered after the next Later… failed offline: both lines',
  },
  {
    key: 'cancelBesideScheduleRefused',
    name: 'Cancel answered after the next Later… was refused: both lines',
  },
  {
    key: 'cancelBesideCleared',
    name: 'Both lines, then Send and Change it: the cancelled line alone',
  },
  { key: 'cancelBesideNone', name: 'Cancel answered with no failure: the cancelled line alone' },
] as const;

/** sc-3976: a message to many marked done, and back to waiting. */
const MANY_DONE_STATES = [
  { key: 'manyNeedsYou', name: 'A message to many in Needs you, Mark as done' },
  { key: 'manyDone', name: 'A message to many marked done, Mark as waiting' },
  { key: 'manyDoneReadOnly', name: 'A message to many marked done, read-only member' },
] as const;

export const MESSAGE_STATES = [
  { key: 'first', name: 'Messages, first time' },
  { key: 'loading', name: 'Loading' },
  { key: 'inUse', name: 'Messages in use' },
  { key: 'conversation', name: 'A conversation' },
  { key: 'replyArrived', name: 'A reply arriving' },
  { key: 'answered', name: 'A reply answered' },
  { key: 'answeredWritesAgain', name: 'An answered guest writes again' },
  { key: 'channelReply', name: 'A reply that came by a channel' },
  { key: 'noticeCost', name: 'The notice’s cost before Send' },
  { key: 'noticeWaits', name: 'Too few credits: the notice waits' },
  { key: 'noticeNotSent', name: 'A notice that waited and could not go' },
  { key: 'to', name: 'Writing to many: To' },
  { key: 'write', name: 'Writing to many' },
  { key: 'preview', name: 'The preview' },
  { key: 'check', name: 'The check' },
  { key: 'countdown', name: 'Ten seconds' },
  { key: 'cancelled', name: 'Cancelled' },
  { key: 'sending', name: 'Sending' },
  { key: 'sent', name: 'Sent' },
  { key: 'failed', name: 'A failed send' },
  { key: 'reached', name: 'Who it reached' },
  { key: 'fix', name: 'A fix' },
  { key: 'resend', name: 'A resend' },
  { key: 'tell', name: 'Tell guests' },
  { key: 'untold', name: 'Not told yet' },
  { key: 'invited', name: 'Invitations sent' },
  { key: 'scheduled', name: 'Scheduled' },
  { key: 'invitedReached', name: 'Who it reached, an invitation' },
  { key: 'sentReached', name: 'Who it reached, just sent' },
  { key: 'notMatched', name: 'A sender not matched' },
  { key: 'matchPicker', name: 'Who is this?' },
  { key: 'matched', name: 'Matched' },
  { key: 'later', name: 'Later…: when it goes' },
  { key: 'scheduledEdit', name: 'Editing a scheduled message' },
  { key: 'sendNow', name: 'Send now' },
  { key: 'cancelAsk', name: 'Cancel…, asked' },
  { key: 'scheduledCancelled', name: 'Cancelled, scheduled' },
  { key: 'scheduledPaused', name: 'Scheduled, the event paused' },
  { key: 'scheduledPausedLate', name: 'Scheduled, paused past its time' },
  { key: 'scheduledPausedEdit', name: 'Editing while the event is paused' },
  { key: 'scheduledFinished', name: 'Cancelled by Soirely, the event finished' },
  { key: 'scheduledTooLate', name: 'Not sent: too late' },
  { key: 'fixed', name: 'After a fix' },
  { key: 'sentAgain', name: 'Sent again' },
  { key: 'added', name: 'After Add an email address' },
  { key: 'addedPhone', name: 'After Add a phone number' },
  { key: 'notNow', name: 'After Not now' },
  { key: 'told', name: 'Marked as told' },
  { key: 'filterMenu', name: 'The filter, open' },
  { key: 'filtered', name: 'Filtered: Bounced' },
  { key: 'resendInvited', name: 'A resend, an invitation' },
  { key: 'resendSent', name: 'A resend, just sent' },
  { key: 'checkAll', name: 'The check, All guests' },
  { key: 'checkNotReplied', name: 'The check, Not replied' },
  { key: 'checkChannels', name: 'The check, SMS off' },
  { key: 'noSubject', name: 'No subject' },
  { key: 'followUp', name: 'A follow-up' },
  { key: 'tellPlace', name: 'Tell guests, a new place' },
  { key: 'closedDraft', name: 'New unavailable, a draft' },
  { key: 'closedDraftAnswer', name: 'A draft, a guest wrote first' },
  { key: 'closedEnded', name: 'New unavailable, finished over 30 days ago' },
  { key: 'whoAdded', name: 'A quick pick, then a condition' },
  { key: 'whoNone', name: 'Guests who…, no condition' },
  { key: 'whoNoneSend', name: 'Send with no condition' },
  { key: 'whoMany', name: 'Several conditions' },
  { key: 'whoGroup', name: 'Is in group: which group?' },
  { key: 'whoCounting', name: 'The count refreshing' },
  { key: 'seeWho', name: 'See who' },
  { key: 'whoNobody', name: 'Nobody matches' },
  { key: 'whoRenamed', name: 'A renamed group' },
  { key: 'whoDeleted', name: 'A deleted group' },
  { key: 'saveName', name: 'Save this audience' },
  { key: 'saveBlank', name: 'A blank name' },
  { key: 'saveLong', name: 'A name over 60' },
  { key: 'saveTaken', name: 'A used name' },
  { key: 'saveFull', name: 'The 21st' },
  { key: 'saved', name: 'Saved' },
  { key: 'savedChanged', name: 'A saved audience, changed' },
  { key: 'audienceMenu', name: 'More actions' },
  { key: 'rename', name: 'Rename' },
  { key: 'renamed', name: 'Renamed, accents only' },
  { key: 'deleteAsk', name: 'Delete…, asked' },
  { key: 'deletedPicked', name: 'Deleted, the picked one' },
  { key: 'noManage', name: 'Without messages.manage' },
  { key: 'resolvedRow', name: 'Sent to conditions' },
  { key: 'nobodyDue', name: 'Nobody matched when it was due' },
  { key: 'insert', name: 'Insert' },
  { key: 'previewAs', name: 'Preview as' },
  { key: 'previewGreetAs', name: 'Previewed as Bisi Adewale' },
  { key: 'previewChose', name: 'Previewed as Camille Dubois' },
  { key: 'previewLoading', name: 'Filling it in' },
  { key: 'previewFailed', name: 'Could not fill it in' },
  { key: 'previewGone', name: 'No longer a guest' },
  { key: 'previewGoneLast', name: 'No longer a guest, nobody left' },
  { key: 'previewMarkup', name: 'A Greet as with markup' },
  { key: 'typedBraces', name: 'A typed {Greeting}' },
  { key: 'previewBraces', name: 'Typed braces, previewed' },
  { key: 'noTokens', name: 'Nothing to fill in' },
  { key: 'previewNobody', name: 'Nobody to preview' },
  { key: 'editConflict', name: 'Not saved: Bisi Okafor changed it' },
  { key: 'editSent', name: 'Not saved: already sent' },
  { key: 'editCancelled', name: 'Not saved: cancelled' },
  { key: 'editTooLate', name: 'Not saved: too late to send' },
  { key: 'whatsAppLine', name: 'WhatsApp ticked: who it reaches' },
  { key: 'checkWhatsApp', name: 'The check, with WhatsApp' },
  { key: 'whatsAppRead', name: 'WhatsApp’s receipts' },
  { key: 'channelsWrite', name: 'SMS and WhatsApp ticked' },
  { key: 'channelsCheck', name: 'The check, SMS and WhatsApp' },
  { key: 'channelsCant', name: 'Can’t be told, two shown' },
  { key: 'channelsSeeAll', name: 'See all, open' },
  { key: 'channelsMany', name: 'See all, 93 names' },
  { key: 'channelsNone', name: 'Nothing ticked' },
  { key: 'reasons', name: 'Who it reached, every reason' },
  { key: 'trySms', name: 'Try SMS instead' },
  { key: 'trySmsQuiet', name: 'Try SMS instead, at night for them' },
  { key: 'trySmsShort', name: 'Try SMS instead, too few credits' },
  { key: 'trySmsSent', name: 'Then Send by SMS' },
  { key: 'closedReached', name: 'Who it reached, the sends off' },
  { key: 'tellWhatsApp', name: 'Tell on WhatsApp, offered' },
  { key: 'tellQuestion', name: 'Tell on WhatsApp, the question' },
  { key: 'tellNotSaved', name: 'Tell on WhatsApp, the mark not saved' },
  { key: 'reachedQuiet', name: 'A text waiting for the morning' },
  { key: 'unbrokenSubject', name: 'A subject of 150 with no spaces' },
  { key: 'tallMessage', name: 'A message taller than the pane' },
  { key: 'tallFollowUp', name: 'A follow-up under a tall message' },
  ...WAITS_STATES,
  ...NOTICE_STATES,
  ...INVITE_STATES,
  ...SMS_STATES,
  ...WA_INVITE_STATES,
  ...STOP_STATES,
  ...TELL_STATES,
  ...WA_ANSWER_STATES,
  ...TAP_STATES,
  ...REFUSAL_STATES,
  ...CHOOSE_STATES,
  { key: 'notLoaded', name: 'The list did not load, the row kept' },
  ...AUTO_SENT_STATES,
  { key: 'bell', name: 'The bell' },
  ...BELL_STATES,
  ...HELD_STATES,
  ...SLOW_ANSWER_STATES,
  ...NOT_CANCELLED_STATES,
  ...BEFORE_SENT_STATES,
  ...STOPPED_STATES,
  ...TO_ROW_STATES,
  ...CREDITS_WARNING_STATES,
  { key: 'resendLeftOut', name: 'A resend, one in progress and one held' },
  { key: 'resendShortAsk', name: 'A resend short of credits, Ask an owner' },
  ...PAGE_ONLY_STATES,
  ...CANCELLED_AWAY_STATES,
  ...BEFORE_OFF_STATES,
  ...NOBODY_LEFT_STATES,
  ...MANY_DONE_STATES,
  ...CANCEL_BESIDE_STATES,
  ...FOLLOW_GONE_STATES,
  ...FAILED_STATES,
  ...LIST_FAILED_STATES,
  ...FOLLOW_REFUSED_STATES,
  ...CANNOT_TEXT_STATES,
  ...COUNT_STATES,
  ...UNCONFIRMED_STATES,
  ...FOLLOW_CHECK_STATES,
  ...MESSAGE_CHECK_STATES,
  ...INVITE_CHECK_STATES,
  ...INVITE_ALL_CHECK_STATES,
  ...INVITE_COUNT_STATES,
  ...EDIT_COUNT_STATES,
  ...RECEIPT_STATES,
  ...PREVIEW_HELD_STATES,
  ...SHORT_WINDOW_STATES,
  ...MEAL_STATES,
  ...SEAT_STATES,
  ...USE_ANSWER_STATES,
] as const;

export type MessagesState = (typeof MESSAGE_STATES)[number]['key'];

/** Why nothing can be sent on an event that can't send (sc-3942, Decided 8 Nov), one sentence per reason, the app's too. */
export function closedOf(state: MessagesState | null): string | null {
  switch (state) {
    case 'closedDraft':
    case 'closedDraftAnswer':
      return MW.closedDraft;
    case 'closedEnded':
    case 'closedReached':
      return MW.closedEnded;
    default:
      return null;
  }
}

export function messagesStateOf(raw: string | null): MessagesState | null {
  return MESSAGE_STATES.find((one) => one.key === raw)?.key ?? null;
}

export const SAMPLE_EVENT = 'evt-wed-4';
export const MESSAGES_AT = `/demo/events/${SAMPLE_EVENT}/messages`;

const BYC_CARD_STATES: readonly AutoStateName[] = [
  'bycEmailOnly',
  'bycPaidOn',
  'alreadyGone',
  'alreadyGonePaid',
  'alreadyGoneRecovery',
  'beforeNobody',
];

export const MESSAGES_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Messages',
    states: MESSAGE_STATES.filter(
      (one) =>
        !isStopState(one.key) &&
        !isInviteState(one.key) &&
        !isSmsState(one.key) &&
        !isCannotTextState(one.key) &&
        !isTellState(one.key) &&
        !isTapState(one.key) &&
        !isRefusalState(one.key) &&
        !isChooseState(one.key) &&
        one.key !== 'notLoaded' &&
        !AUTO_SENT_STATES.some((auto) => auto.key === one.key) &&
        !isBeforeSent(one.key) &&
        !isBellState(one.key) &&
        !isHeldState(one.key) &&
        !SLOW_ANSWER_STATES.some((slow) => slow.key === one.key) &&
        !isNotCancelledState(one.key) &&
        !isUnconfirmedState(one.key) &&
        !isReceiptState(one.key) &&
        !isShortWindowState(one.key) &&
        !isUseAnswerState(one.key) &&
        sendCheckSeedOf(one.key) == null &&
        !isCancelledAwayState(one.key) &&
        !isStoppedState(one.key) &&
        !isCreditsWarningState(one.key) &&
        one.key !== 'resendLeftOut' &&
        one.key !== 'resendShortAsk' &&
        !PAGE_ONLY_STATES.some((page) => page.key === one.key) &&
        !TO_ROW_STATES.some((row) => row.key === one.key) &&
        !BEFORE_OFF_STATES.some((off) => off.key === one.key) &&
        !NOBODY_LEFT_STATES.some((gone) => gone.key === one.key) &&
        !MANY_DONE_STATES.some((many) => many.key === one.key) &&
        !CANCEL_BESIDE_STATES.some((beside) => beside.key === one.key) &&
        !FOLLOW_GONE_STATES.some((gone) => gone.key === one.key) &&
        !FAILED_STATES.some((failed) => failed.key === one.key) &&
        !LIST_FAILED_STATES.some((failed) => failed.key === one.key) &&
        !FOLLOW_REFUSED_STATES.some((refused) => refused.key === one.key) &&
        !isCountState(one.key) &&
        !isMealState(one.key) &&
        !isInviteCountState(one.key) &&
        !isEditCountState(one.key) &&
        !isPreviewHeldState(one.key) &&
        !isSeatState(one.key),
    ).map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: INVITE_GROUP,
    states: INVITE_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: SMS_GROUP,
    states: SMS_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: WA_INVITE_GROUP,
    states: WA_INVITE_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: STOP_GROUP,
    states: STOP_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: TELL_GROUP,
    states: TELL_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: TAP_GROUP,
    states: [...WA_ANSWER_STATES, ...TAP_STATES].map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: REFUSAL_GROUP,
    states: REFUSAL_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: CHOOSE_GROUP,
    states: CHOOSE_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: 'Messages with the Automatic messages row (sc-3974)',
    states: [
      { to: `${MESSAGES_AT}?state=notLoaded`, name: 'The list did not load, the row kept' },
      { to: `${MESSAGES_AT}/automatic?state=live`, name: 'The card open in the pane, the row lit' },
      {
        to: `${MESSAGES_AT}/automatic?state=viewOnly`,
        name: 'The card without messages.manage: On or Off, not pressable',
      },
      ...BYC_CARD_STATES.map((state) => ({
        to: `${MESSAGES_AT}/automatic?state=${state}`,
        name: AUTO_STATE_WHAT[state],
      })),
      ...AUTO_SENT_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
    ],
  },
  {
    name: BELL_GROUP,
    states: [{ key: 'bell', name: 'The bell' }, ...BELL_STATES].map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'Waiting for credits (sc-3932)',
    states: HELD_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: 'A slow answer from Soirely (sc-134137)',
    states: SLOW_ANSWER_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: NOT_CANCELLED_GROUP,
    states: NOT_CANCELLED_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'Before you come, sent: who it reached (sc-4329)',
    states: BEFORE_SENT_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: STOPPED_GROUP,
    states: STOPPED_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'The To row at 1024 px (sc-162660)',
    states: TO_ROW_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: CREDITS_WARNING_GROUP,
    states: [
      ...CREDITS_WARNING_STATES.map((one) => ({
        to: `${MESSAGES_AT}?state=${one.key}`,
        name: one.name,
      })),
      {
        to: `${MESSAGES_AT}/automatic?state=creditsWarningTwo`,
        name: 'Automatic messages open: the row mark on each warned row',
      },
    ],
  },
  {
    name: 'Resend: who it left out (sc-3966)',
    states: [
      { to: `${MESSAGES_AT}?state=resendLeftOut`, name: 'A resend, one in progress and one held' },
      {
        to: `${MESSAGES_AT}?state=resendShortAsk`,
        name: 'A resend short of credits, Ask an owner',
      },
    ],
  },
  {
    name: 'Sent on their page only: who it reached (sc-3966)',
    states: PAGE_ONLY_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: CANCELLED_AWAY_GROUP,
    states: CANCELLED_AWAY_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'Before you come, switched off after its send (sc-172092)',
    states: BEFORE_OFF_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'An invitation with nobody left on the list (sc-174692)',
    states: NOBODY_LEFT_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'A message to many marked done (sc-3976)',
    states: MANY_DONE_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'A follow-up that failed while a Cancel was held (sc-178072)',
    states: CANCEL_BESIDE_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'A follow-up counting only guests still on the list (sc-178356)',
    states: FOLLOW_GONE_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'A request that did not go: an answer or a sort (sc-3976)',
    states: FAILED_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'Write it once with a guest list that did not load (sc-182975)',
    states: LIST_FAILED_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: 'A follow-up refused because its last guest was removed (sc-184409)',
    states: FOLLOW_REFUSED_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: CANNOT_TEXT_GROUP,
    states: CANNOT_TEXT_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: COUNT_GROUP,
    states: COUNT_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: UNCONFIRMED_GROUP,
    states: UNCONFIRMED_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  ...SEND_CHECK_GROUPS.map((group) => ({
    name: group.name,
    states: group.states.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  })),
  {
    name: INVITE_COUNT_GROUP,
    states: INVITE_COUNT_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: EDIT_COUNT_GROUP,
    states: EDIT_COUNT_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: RECEIPTS_GROUP,
    states: RECEIPT_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: PREVIEW_HELD_GROUP,
    states: PREVIEW_HELD_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: SHORT_WINDOW_GROUP,
    states: SHORT_WINDOW_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
  {
    name: MEAL_GROUP,
    states: MEAL_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: SEAT_GROUP,
    states: SEAT_STATES.map((one) => ({ to: `${MESSAGES_AT}?state=${one.key}`, name: one.name })),
  },
  {
    name: USE_ANSWER_GROUP,
    states: USE_ANSWER_STATES.map((one) => ({
      to: `${MESSAGES_AT}?state=${one.key}`,
      name: one.name,
    })),
  },
];

/** sc-184409: the follow-up typed to Parking's one guest left. */
export const LAST_FOLLOW_UP = 'The car park opens at 17:30. Use the north gate.';

function lastFollowUp(step: Draft['step']): Draft {
  return {
    ...draftOf({ kind: 'all' }, step, false, 'parking'),
    body: [{ kind: 'text', text: LAST_FOLLOW_UP }],
    follows: 1,
    listed: 1,
  };
}

/** sc-184409: Soirely's 409 for a follow-up with nobody left: the refusal said in the conversation, the draft kept, the composer off. */
export function refusedFollowUp(inbox: Inbox): Inbox {
  const draft = inbox.draft;

  if (draft == null) return inbox;

  return {
    ...inbox,
    parkingGone: PARKING_OF,
    parkingLast: undefined,
    followRefused: { text: plainOf(draft.body) },
    draft: null,
    pane: { kind: 'convo', id: draft.thread },
  };
}

export const FOLLOW_REFUSED_FOCUS = 'follow-refused';

/** sc-187954: how long after the refusal opens the other session's Undo reaches Messages, time enough to move focus away first. */
export const RESTORED_AFTER_MS = 4000;

/** sc-187954: Undo in another session brings Parking's last guest back: the refusal goes and the kept draft is a follow-up again, open if Parking is, else waiting in Parking's box. */
export function restoredFollowUp(inbox: Inbox): Inbox {
  const kept = inbox.followRefused;

  if (kept == null) return inbox;

  const draft: Draft = {
    ...lastFollowUp('write'),
    body: kept.text === '' ? [] : [{ kind: 'text', text: kept.text }],
    restored: true,
  };
  const back = {
    ...inbox,
    parkingGone: PARKING_OF - 1,
    parkingBack: undefined,
    followRefused: undefined,
  };
  const here = inbox.pane.kind === 'convo' && inbox.pane.id === draft.thread;

  if (here) return { ...back, pane: { kind: 'compose' }, draft };

  return {
    ...back,
    followUps: [...(inbox.followUps ?? []).filter((one) => one.thread !== draft.thread), draft],
  };
}

/** Whether Soirely answers this press to Parking with sc-184409's 409. */
export function lastGoesAt(inbox: Inbox, at: 'send' | 'check'): boolean {
  return inbox.parkingLast === at && inbox.draft?.thread === 'parking';
}

/** sc-178356: Parking's guests still on the guest list, whom a follow-up goes to. */
export function parkingLeft(inbox: Inbox): number {
  return Math.max(0, PARKING_OF - (inbox.parkingGone ?? 0));
}

/** sc-187954: Parking's guests not reached, none once nobody is left on the list, so Parking then rests in Done as the product has it. */
export function parkingUnreached(inbox: Inbox): readonly Unreached[] {
  return parkingLeft(inbox) === 0 ? [] : inbox.unreached;
}

/** sc-174692: Parking's receipt counts only the guests still on the list; the demo's gone guests were among those reached. */
export function parkingReach(inbox: Inbox, unreached: readonly Unreached[]): Reach {
  return reachFrom(Math.max(parkingLeft(inbox), unreached.length), PARKING_SEEN, unreached);
}

export const NOW = '09:41';
export const HOST_NAMES: readonly string[] = ['Adaeze Obi', 'Tunde Bakare'];
export const HOSTS = new Intl.ListFormat('en', { type: 'conjunction' }).format(HOST_NAMES);
export const EVENT_NAME = 'Adaeze & Tunde’s wedding';
export const ORGANISATION = 'Ire Events';
export const GUESTS_N = 142;
export const BALANCE = 1500;
export { THEIR_LINK } from './inviteSms.ts';
export const PAGE_WHEN = `Thu, Nov 5 · ${writtenTime('18:00', 'en')} · The Landmark`;
export const ZONE = 'London time (GMT)';
export const ZONE_SHORT = 'London time';
export const ENDS = { date: 'Sat, Nov 7', time: '15:00', at: '2026-11-07T15:00:00Z' };
export const CLOCK = '2026-11-03T09:41:00Z';

export type Channel = 'email' | 'sms' | 'whatsApp';
export type Where = 'page' | Channel;
export type GuestId = 'ines' | 'lucia' | 'kwame' | 'marta' | 'valentina';
export type ConvoId =
  | GuestId
  | 'unknown'
  | 'parking'
  | 'invite'
  | 'receipts'
  | SentToId
  | 'auto'
  | `sched${string}`
  | `new${string}`
  | `change${string}`;

export interface SampleGuest {
  initials: string;
  name: string;
  contact: string;
  asked: string;
  where: Where;
  day: string;
  at: string;
  row: string;
  toldBy: Channel;
  /** The guest's other channels that can carry Soirely's notice when theirs can't now. */
  canAlso: readonly Channel[];
}

export const GUESTS: Record<GuestId, SampleGuest> = {
  ines: {
    initials: 'ID',
    name: 'Inês Duarte',
    contact: 'ines.duarte@sapo.pt',
    asked: 'Can we bring our son? Our sitter cancelled for Thursday.',
    where: 'page',
    day: 'Today',
    at: '08:12',
    row: '08:12',
    toldBy: 'email',
    canAlso: [],
  },
  lucia: {
    initials: 'LO',
    name: 'Lucía Ortega',
    contact: 'lucia.ortega@gmail.com',
    asked: 'Is there parking at The Landmark?',
    where: 'page',
    day: 'Today',
    at: '07:58',
    row: '07:58',
    toldBy: 'whatsApp',
    canAlso: ['email', 'sms'],
  },
  kwame: {
    initials: 'KM',
    name: 'Kwame Mensah',
    contact: '+44 7700 900412',
    asked: 'What is the dress code?',
    where: 'sms',
    day: 'Mon, Nov 2',
    at: '21:14',
    row: 'Mon',
    toldBy: 'sms',
    canAlso: ['email'],
  },
  marta: {
    initials: 'MS',
    name: 'Marta Silva',
    contact: 'marta.silva@gmail.com',
    asked: 'Thank you, see you Thursday!',
    where: 'page',
    day: 'Sat, Oct 31',
    at: '11:05',
    row: 'Sat',
    toldBy: 'email',
    canAlso: [],
  },
  valentina: {
    initials: 'VR',
    name: 'Valentina Restrepo',
    contact: '+57 310 555 0142',
    asked: 'Is there a shuttle from the hotel on Thursday?',
    where: 'whatsApp',
    day: 'Mon, Nov 2',
    at: '23:52',
    row: 'Mon',
    toldBy: 'whatsApp',
    canAlso: [],
  },
};

/** A guest as the open state has them: sc-3976's states change one fact of the sample, such as the channel they wrote by. */
export function guestOf(inbox: Pick<Inbox, 'notice'>, id: GuestId): SampleGuest {
  const turn = inbox.notice?.id === id ? inbox.notice.turn : undefined;

  return turn == null ? GUESTS[id] : { ...GUESTS[id], ...turn };
}

export const UNKNOWN = {
  address: 'm.dubois@orange.fr',
  text: 'Camille and I will both be there. Marc',
  day: 'Mon, Nov 2',
  at: '21:05',
  row: 'Mon',
} as const;

export const MATCHES: readonly { name: string; initials: string; line: string }[] = [
  { name: 'Camille Dubois', initials: 'CD', line: 'camille.dubois@orange.fr' },
  { name: 'Claude Dubois', initials: 'CD', line: MW.noEmail },
  { name: 'Duboise Akande', initials: 'DA', line: '+234 802 555 0199' },
];

export const ANSWERS: Partial<Record<GuestId, string>> = {
  ines: 'Of course. We will set a place for your son at your table.',
  kwame: 'Formal: suits and long dresses are welcome.',
  lucia: 'Yes: free parking under the hotel, entrance on Calle Mayor.',
  valentina: 'Yes. It leaves the hotel at 17:00 and again at 17:30.',
  marta: 'You are welcome, Marta. See you on Thursday.',
};

/** sc-3976 #187786: what an answered guest writes next, which brings their conversation back to Needs you. */
export const WROTE_AGAIN: Partial<Record<GuestId, string>> = {
  ines: 'Thank you! Could he sit with us rather than at the children’s table?',
};

/** What Soirely's notice costs per guest's number (sc-3928's utility credits for their number's country, and an SMS part's; the app's `NOTICE_CREDITS`), as sc-3929's preview would give it. */
const NOTICE_PRICE: Record<GuestId | 'unknown', Partial<Record<Channel, number>>> = {
  ines: {},
  lucia: { whatsApp: 4, sms: 14 },
  kwame: { sms: 9 },
  marta: {},
  valentina: { whatsApp: 2 },
  unknown: {},
};

/** `noticeNotSent`, as the app's `HELD_TOO_LONG`: Lucía's earlier question, and the answer whose WhatsApp notice waited 48 hours and could not go. */
export const HELD_TOO_LONG = {
  day: 'Sun, Nov 1',
  asked: 'Is there a vegetarian menu?',
  askedAt: '08:02',
  answer: 'Yes. Tell us on your page and the kitchen will plan for it.',
  answeredAt: '08:30',
};

export function noticePrice(id: GuestId | 'unknown', by: Channel): number {
  return noticeCredits(by, NOTICE_PRICE[id][by] ?? 0, noticeSmsOf(HOSTS, EVENT_NAME).parts);
}

export interface Notice {
  credits: number;
  cost: string | null;
  waits: string | null;
  others: readonly Channel[];
}

/** The composer's line before Send (sc-3976, sc-3931): the cost and the credits after, or the wait line and the channels that can tell them now. */
export function noticeOf(
  id: GuestId | 'unknown',
  by: Channel,
  balance: number,
  canAlso: readonly Channel[],
): Notice {
  const credits = noticePrice(id, by);

  if (credits === 0) return { credits, cost: null, waits: null, others: [] };
  if (credits > balance)
    return {
      credits,
      cost: null,
      waits: many(by === 'sms' ? 'smsWaits' : 'whatsAppWaits', 1),
      others: canAlso.filter((one) => one !== by && noticePrice(id, one) <= balance),
    };

  const uses = many(by === 'sms' ? 'noticeTextUses' : 'noticeWhatsAppUses', credits);

  return {
    credits,
    cost: `${uses} ${filled(MW.creditsAfter, { count: balance - credits })}`,
    waits: null,
    others: [],
  };
}

export type Token = 'greeting' | 'event' | 'date' | 'hosts';
export type Segment = { kind: 'text'; text: string } | { kind: 'token'; token: Token };

export const TOKENS: readonly Token[] = ['greeting', 'event', 'date', 'hosts'];

export function tokenWord(token: Token): string {
  switch (token) {
    case 'greeting':
      return MW.greeting;
    case 'event':
      return MW.tokenEvent;
    case 'date':
      return MW.tokenDate;
    default:
      return MW.tokenHosts;
  }
}

const greeted = (text: string): readonly Segment[] => [
  { kind: 'token', token: 'greeting' },
  { kind: 'text', text },
];

export const PARKING = {
  subject: 'Parking at The Landmark',
  body: greeted(', parking is on Marylebone Road. The car park entrance is on Melcombe Place.'),
  day: 'Mon, Nov 2',
  at: '18:20',
  row: 'Mon',
} as const;

export const INVITE = {
  day: 'Mon, Oct 12',
  row: 'Oct 12',
  date: 'Thursday, Nov 5',
  by: 'Friday, Oct 30',
};

export const NEW_MESSAGE = {
  subject: 'Parking and the dress code',
  body: greeted(
    ', a few things before Thursday. Parking is on Marylebone Road, and the dress code is formal. If anything changes for you, answer here.',
  ),
} as const;

export const FOLLOW_UP = 'Also: the car park closes at 23:30, so plan your way home.';

export function fill(body: readonly Segment[], greeting: string): string {
  return body
    .map((part) => {
      if (part.kind === 'text') return part.text;
      switch (part.token) {
        case 'greeting':
          return greeting;
        case 'event':
          return EVENT_NAME;
        case 'date':
          return INVITE.date;
        default:
          return HOSTS;
      }
    })
    .join('');
}

export function plainOf(body: readonly Segment[]): string {
  return body.map((part) => (part.kind === 'text' ? part.text : tokenWord(part.token))).join('');
}

export function blank(body: readonly Segment[]): boolean {
  return body.every((part) => part.kind === 'text' && part.text.trim() === '');
}

export {
  type Audience,
  type Condition,
  CONDITIONS,
  COMING,
  NOT_REPLIED,
  READER,
  audienceWords,
  chipWords,
  conditionWord,
  countOf,
  refusalOf,
  toLine,
} from './messagesTo.ts';

export interface Untellable {
  name: string;
  why: readonly string[];
}

/** Why each channel can't reach a guest, or null where it can. */
type Reasons = { name: string } & Record<Channel, string | null>;

const AMAKA: Reasons = {
  name: 'Amaka Eze',
  email: MW.noEmail,
  sms: null,
  whatsApp: MW.hasNotAgreedWhatsApp,
};
const PRIYANKA: Reasons = {
  name: 'Priyanka Nair',
  email: MW.noEmail,
  sms: null,
  whatsApp: MW.hasNotAgreedWhatsApp,
};
const TOMAS: Reasons = {
  name: 'Tomás Ferreira',
  email: MW.addressBouncing,
  sms: MW.noPhone,
  whatsApp: MW.noPhone,
};
const JOAQUIN: Reasons = {
  name: 'Joaquín Ruiz',
  email: MW.noEmail,
  sms: MW.noPhone,
  whatsApp: MW.noPhone,
};
const MEI: Reasons = {
  name: 'Mei Lin Chen',
  email: MW.noEmail,
  sms: MW.noPhone,
  whatsApp: MW.noPhone,
};

export type Ticks = Record<Channel, boolean>;

type Sample = 'all' | 'coming' | 'notReplied';

/** The guests some channel can't reach, by name, in the order the check names them (Web-1, Web-4, Web-Channels). */
const NAMED: Record<Sample, readonly Reasons[]> = {
  all: [
    AMAKA,
    PRIYANKA,
    TOMAS,
    {
      name: 'Sophie Laurent',
      email: MW.unsubscribed,
      sms: MW.stoppedTexts,
      whatsApp: MW.hasNotAgreedWhatsApp,
    },
    { name: 'Yuki Tanaka', email: MW.addressBouncing, sms: MW.noPhone, whatsApp: MW.noPhone },
    { name: 'Oluwaseun Adebayo', email: MW.addressBouncing, sms: MW.noPhone, whatsApp: MW.noPhone },
    { name: 'Lars Johansson', email: MW.unsubscribed, sms: MW.noPhone, whatsApp: MW.noPhone },
    {
      name: 'Fatima Zahra El Idrissi',
      email: MW.noEmail,
      sms: MW.stoppedTexts,
      whatsApp: MW.hasNotAgreedWhatsApp,
    },
    {
      name: 'Diego Herrera',
      email: MW.unsubscribed,
      sms: MW.stoppedTexts,
      whatsApp: MW.hasNotAgreedWhatsApp,
    },
    JOAQUIN,
    MEI,
  ],
  coming: [AMAKA, PRIYANKA, TOMAS, JOAQUIN],
  notReplied: [MEI],
};

/** Each sample's notices per channel with SMS alone, before WhatsApp takes its phones. */
const REACH: Record<Sample, Record<Channel, number>> = {
  all: { email: 124, sms: 39, whatsApp: 4 },
  coming: { email: 92, sms: 31, whatsApp: 3 },
  notReplied: { email: 23, sms: 9, whatsApp: 1 },
};

function whyOf(one: Reasons, ticks: Ticks): string[] {
  const told = CHANNELS.flatMap((channel) => {
    const reason = one[channel];

    return ticks[channel] && reason != null ? [reason] : [];
  });
  const off = !ticks.sms && one.sms == null ? [MW.smsIsOff] : [];

  return [...new Set([...told, ...off])];
}

/** Everyone no ticked channel can reach, with why: the named, then, with Email off, the sample's guests with no address it knows. */
export function untoldOf(audience: Audience, ticks: Ticks): readonly Untellable[] {
  const on = CHANNELS.filter((channel) => ticks[channel]);

  if (on.length === 0) return [];

  const sample = sampleOf(audience);
  const named = NAMED[sample].filter((one) => on.every((channel) => one[channel] != null));
  const people = named.map((one) => ({ name: one.name, why: whyOf(one, ticks) }));

  if (ticks.email) return people;

  const wa = whatsAppOf(audience);
  const left = (why: string, of: number) =>
    Math.max(0, of - named.filter((one) => one.whatsApp === why).length);
  const parts: readonly (readonly [number, readonly string[]])[] = ticks.sms
    ? [[wa.of - REACH[sample].sms - named.length, [MW.noPhone]]]
    : [
        [left(MW.noPhone, wa.noMobile), [MW.noPhone]],
        [left(MW.stoppedWhatsApp, wa.stopped), [MW.stoppedWhatsApp, MW.smsIsOff]],
        [left(MW.hasNotAgreedWhatsApp, wa.notAgreed), [MW.hasNotAgreedWhatsApp, MW.smsIsOff]],
      ];
  const crowd = parts.flatMap(([count, why]) => Array.from({ length: count }, () => why));

  return [...people, ...crowd.map((why, index) => ({ name: crowdName(index), why }))];
}

/** The check's See all: everyone, by name, in the reader's language's order. */
export function byName(people: readonly Untellable[], locale: string): Untellable[] {
  const order = new Intl.Collator(locale);

  return [...people].sort((one, other) => order.compare(one.name, other.name));
}

/** Which of the boards' three samples an audience counts as: All guests, Hasn't replied alone, or Coming (every other). */
export function sampleOf(audience: Audience): Sample {
  if (audience.kind !== 'who') return 'all';

  return audience.conditions[0] === 'notReplied' && audience.conditions.length === 1
    ? 'notReplied'
    : 'coming';
}

/** The category Meta approved Soirely's template in; the invitation is quoted at marketing (sc-45251). */
export type Category = 'utility' | 'marketing';

/** sc-3928's credits for one WhatsApp message, by the number's country; marketing is computed for three countries only. */
const WHATSAPP_RATES: readonly {
  country: string;
  code: string;
  utility: number;
  marketing: number | null;
}[] = [
  { country: 'NG', code: '+234', utility: 2, marketing: 10 },
  { country: 'BR', code: '+55', utility: 2, marketing: 12 },
  { country: 'MX', code: '+52', utility: 2, marketing: null },
  { country: 'GB', code: '+44', utility: 5, marketing: 12 },
  { country: 'FR', code: '+33', utility: 5, marketing: null },
  { country: 'ES', code: '+34', utility: 4, marketing: null },
  { country: 'DE', code: '+49', utility: 9, marketing: null },
  { country: 'US', code: '+1', utility: 1, marketing: null },
];

type Rate = (typeof WHATSAPP_RATES)[number];

function rateOf(rate: Rate | undefined, category: Category): number {
  return (category === 'marketing' ? rate?.marketing : rate?.utility) ?? 0;
}

export function whatsAppCredits(number: string): number {
  return rateOf(
    WHATSAPP_RATES.find((one) => number.startsWith(`${one.code} `)),
    'utility',
  );
}

/** The credits line's three forms (sc-45251), one home for Make live, the invitation's check and Tell guests. */
export function usesKey(texts: boolean, whatsApp: boolean) {
  if (!whatsApp) return 'textsUse' as const;

  return texts ? ('textsAndWhatsAppUse' as const) : ('whatsAppUse' as const);
}

export function creditsLine(texts: number, whatsApp: number, balance: number): string {
  const credits = texts + whatsApp;

  return `${many(usesKey(texts > 0, whatsApp > 0), credits)} ${filled(MW.creditsAfter, { count: balance - credits })}`;
}

/** One guest's message at their own country's rate, never one country's rate times the count. */
export function whatsAppCreditsIn(country: string, category: Category): number {
  return rateOf(
    WHATSAPP_RATES.find((one) => one.country === country),
    category,
  );
}

export const WHATSAPP_NUMBERS: Readonly<Record<string, string>> = {
  lucia: '+34 612 345 678',
  kwame: '+44 7700 900412',
  duboise: '+234 802 555 0199',
  rafael: '+55 21 99555 0142',
};

interface WhatsAppSample {
  reaches: readonly string[];
  noMobile: number;
  stopped: number;
  notAgreed: number;
}

/** WhatsApp per audience (sc-3950 spec §4): the guests it reaches, then each guest it can't, counted once. */
const WHATSAPP: Record<Sample, WhatsAppSample> = {
  all: {
    reaches: ['lucia', 'kwame', 'duboise', 'rafael'],
    noMobile: 102,
    stopped: 2,
    notAgreed: 34,
  },
  coming: { reaches: ['lucia', 'kwame', 'rafael'], noMobile: 65, stopped: 1, notAgreed: 27 },
  notReplied: { reaches: ['duboise'], noMobile: 16, stopped: 0, notAgreed: 8 },
};

export function whatsAppCreditsFor(ids: readonly string[]): number {
  return ids.reduce(
    (sum, id) => sum + (BEFORE_WHATSAPP.get(id) ?? whatsAppCredits(WHATSAPP_NUMBERS[id] ?? '')),
    0,
  );
}

function agreedWhatsApp(id: string): boolean {
  return WHATSAPP_NUMBERS[id] != null || BEFORE_WHATSAPP.has(id);
}

export interface WhatsAppReach {
  reaches: number;
  of: number;
  noMobile: number;
  stopped: number;
  notAgreed: number;
  /** While the template is marketing, guests with US numbers are outside its reach (pm #45460). */
  usNumbers: number;
  credits: number;
}

/** Who the meal or the seating condition matches, one by one: too few for the boards' three samples to stand in for (sc-216614, sc-216615). */
function fewOf(audience: Audience): readonly Matched[] | null {
  return audience.kind === 'who' &&
    audience.pick !== 'chosen' &&
    (asksMeals(audience.conditions) || holdsSeats(audience))
    ? whoMatches(audience.conditions, GROUPS)
    : null;
}

export function whatsAppOf(audience: Audience): WhatsAppReach {
  const few = fewOf(audience);

  if (few != null) {
    const notAgreed = few.filter((one) => one.mobile).length;

    return {
      reaches: 0,
      of: few.length,
      noMobile: few.length - notAgreed,
      stopped: 0,
      notAgreed,
      usNumbers: 0,
      credits: 0,
    };
  }

  const { reaches, noMobile, stopped, notAgreed } = WHATSAPP[sampleOf(audience)];

  return {
    reaches: reaches.length,
    of: reaches.length + noMobile + stopped + notAgreed,
    noMobile,
    stopped,
    notAgreed,
    usNumbers: 0,
    credits: whatsAppCreditsFor(reaches),
  };
}

export function whatsAppLine(audience: Audience): string {
  return reachWords(whatsAppOf(audience));
}

/** WhatsApp reaches {n} of {total}, then who it can't, the US part last. */
export function reachWords(reach: Omit<WhatsAppReach, 'credits'>): string {
  const cant = [
    ...(reach.noMobile > 0 ? [many('noMobile', reach.noMobile)] : []),
    ...(reach.stopped > 0 ? [many('stoppedCount', reach.stopped)] : []),
    ...(reach.notAgreed > 0 ? [many('notAgreedWhatsApp', reach.notAgreed)] : []),
    ...(reach.usNumbers > 0 ? [many('usNumbers', reach.usNumbers)] : []),
  ];

  return [
    filled(MW.whatsAppReaches, { count: reach.reaches, total: reach.of }),
    ...(cant.length > 0 ? [listed(cant)] : []),
  ].join(' · ');
}

/** Each audience's notices per channel and who no ticked channel reaches: the boards' sample (Web-1 and Web-4). */
export function figuresOf(
  audience: Audience,
  ticks: Ticks = TICKS,
  closed?: Closed,
): {
  counts: Record<Channel, number>;
  cantTell: number;
  names: readonly Untellable[];
  smsOff: number;
} {
  if (audience.kind === 'who' && audience.pick === 'chosen')
    return chosenFiguresOf(audience, ticks, closed);

  const few = fewOf(audience);

  if (few != null)
    return figuresFrom(
      few.map((one) => ({
        name: one.name,
        email: one.email ? null : MW.noEmail,
        sms: one.mobile ? null : MW.noPhone,
        whatsApp: MW.hasNotAgreedWhatsApp,
      })),
      ticks,
    );

  const base = REACH[sampleOf(audience)];
  const counts = ticks.sms && ticks.whatsApp ? { ...base, sms: base.sms - base.whatsApp } : base;
  const names = untoldOf(audience, ticks);
  const smsOff =
    ticks.email && !ticks.sms ? names.filter((one) => one.why.includes(MW.smsIsOff)).length : 0;

  return { counts, cantTell: names.length, names, smsOff };
}

/** SMS's reach for an audience: the sample's, or the chosen guests' own mobiles. */
export function smsSampleOf(audience: Audience, closed?: Closed): SmsSample | SmsReach {
  const few = fewOf(audience);

  if (few != null) return mobilesOf(few);
  if (audience.kind !== 'who' || audience.pick !== 'chosen') return sampleOf(audience);

  const people = pickedOf(chosenIds(audience));

  if (closed != null) return reachOfPicked(people, closed);

  return mobilesOf(people);
}

function mobilesOf(people: readonly { mobile: boolean }[]): SmsReach {
  const reaches = people.filter((one) => one.mobile).length;

  return { reaches, noMobile: people.length - reaches, stopped: 0 };
}

/** The check for guests chosen one by one: each told by email unless flagged, by text with a mobile; nobody in the sample agreed to WhatsApp. */
function chosenFiguresOf(
  audience: Audience,
  ticks: Ticks,
  closed: Closed | undefined,
): ReturnType<typeof figuresOf> {
  const reasons = pickedOf(chosenIds(audience)).map((one) => ({
    name: one.name,
    email: one.flag == null ? null : flagWord(one.flag),
    sms: closed != null ? smsWhyOfPicked(one, closed) : one.mobile ? null : MW.noPhone,
    whatsApp: MW.hasNotAgreedWhatsApp,
  }));

  return figuresFrom(reasons, ticks);
}

/** The check from each guest's own reasons, where nobody has agreed to WhatsApp. */
function figuresFrom(reasons: readonly Reasons[], ticks: Ticks): ReturnType<typeof figuresOf> {
  const on = CHANNELS.filter((channel) => ticks[channel]);
  const names =
    on.length === 0
      ? []
      : reasons
          .filter((one) => on.every((channel) => one[channel] != null))
          .map((one) => ({ name: one.name, why: whyOf(one, ticks) }));
  const counts = {
    email: reasons.filter((one) => one.email == null).length,
    sms: reasons.filter((one) => one.sms == null).length,
    whatsApp: 0,
  };
  const smsOff =
    ticks.email && !ticks.sms ? names.filter((one) => one.why.includes(MW.smsIsOff)).length : 0;

  return { counts, cantTell: names.length, names, smsOff };
}

/** With SMS and WhatsApp both ticked, whoever WhatsApp reaches gets it there and not by SMS. */
export function insteadOf(audience: Audience, ticks: Ticks): string | null {
  const reaches = whatsAppOf(audience).reaches;

  return ticks.sms && ticks.whatsApp && reaches > 0 ? many('insteadOfSms', reaches) : null;
}

export const CHANNELS: readonly Channel[] = ['email', 'sms', 'whatsApp'];

export function channelsOf(ticks: Ticks): readonly Channel[] {
  return CHANNELS.filter((channel) => ticks[channel]);
}

export function channelWord(channel: Channel): string {
  return channel === 'email' ? MW.email : channel === 'sms' ? MW.sms : MW.whatsApp;
}

export interface Check {
  count: number;
  pills: readonly { channel: Channel; count: number }[];
  told: string | null;
  smsOff: string | null;
  cantTell: number;
  cant: readonly Untellable[];
  untold: readonly Untellable[];
  credits: string | null;
  sms: string | null;
  /** Named under SMS's reach line: the guests it can't reach whom another channel can (sc-201616). */
  smsNames?: readonly Untellable[];
  whatsApp: string | null;
  instead: string | null;
  wait: string | null;
}

/** The check before it goes (sc-3942, sc-3963): who is told and how, who cannot be, and the credits. */
export function checkOf(
  audience: Audience,
  ticks: Ticks,
  groups: readonly Group[],
  hour?: Hour,
  closed?: Closed,
): Check {
  const count = countOf(audience, groups) ?? 0;
  const { counts, cantTell, names, smsOff } = figuresOf(audience, ticks, closed);
  const on = CHANNELS.filter((channel) => ticks[channel]);
  const texts =
    closed == null || chosenIds(audience).length === 0 ? null : goingOf(audience, closed, hour);
  const credits =
    (ticks.sms ? (texts?.credits ?? counts.sms) : 0) +
    (ticks.whatsApp ? whatsAppOf(audience).credits : 0);
  const nobody = on.length === 0 || (closed != null && cantTell >= count);
  const by = on.map((channel) =>
    channel === 'email' ? MW.byEmail : channel === 'sms' ? MW.bySms : MW.byWhatsApp,
  );

  return {
    count,
    pills: on.map((channel) => ({ channel, count: counts[channel] })),
    told: nobody ? MW.nobodyTold : filled(MW.toldThere, { channels: listed(by) }),
    smsOff: smsOff > 0 ? many('smsOff', smsOff) : null,
    cantTell,
    cant: names.slice(0, 2),
    untold: names,
    credits: closed != null && nobody ? null : checkCredits(ticks, credits),
    sms: ticks.sms ? smsReachLine(smsSampleOf(audience, closed)) : null,
    ...(ticks.sms && closed != null
      ? {
          smsNames: namedIn(audience, closed).filter(
            (one) => !names.some((other) => other.name === one.name),
          ),
        }
      : {}),
    whatsApp: ticks.whatsApp ? whatsAppLine(audience) : null,
    instead: insteadOf(audience, ticks),
    wait:
      texts == null
        ? waitLine(ticks, hour)
        : ticks.sms && texts.waiting > 0
          ? waitWords(true, false, texts.waiting, OPENS_AT)
          : null,
  };
}

function checkCredits(ticks: Ticks, credits: number): string | null {
  if (channelsOf(ticks).length === 0) return null;
  if (credits === 0) return MW.emailNoCredits;
  const after = filled(MW.creditsAfter, { count: BALANCE - credits });

  return `${ticks.whatsApp ? many('textsAndWhatsAppUse', credits) : many('textsUse', credits)} ${after}`;
}

/** A follow-up's check: its first message's guests still on the list. Under a change, only the change's guests (lead on #7940, as the app's `changeCheckOf`): those it could not tell stay untold, each ticked channel tells at most the rest, the credits scale with them, and the To group's reach lines go, since they count other guests. */
export function followCheckOf(
  draft: Pick<Draft, 'to' | 'ticks' | 'hour' | 'listed' | 'followCannot' | 'closed'>,
  groups: readonly Group[],
): Check {
  const all = checkOf(draft.to, draft.ticks, groups, draft.hour, draft.closed);
  if (draft.listed == null) return all;
  if (draft.followCannot == null) return { ...all, count: draft.listed };

  const count = draft.listed;
  const reach = Math.max(0, count - draft.followCannot);
  const pills = all.pills.map((pill) => ({ ...pill, count: Math.min(pill.count, reach) }));
  const countOn = (channel: Channel, of: Check['pills']) =>
    of.find((pill) => pill.channel === channel)?.count ?? 0;
  const wa = countOn('whatsApp', pills);
  const waCredits =
    wa === 0
      ? 0
      : Math.ceil(
          (whatsAppOf(draft.to).credits * wa) / Math.max(1, countOn('whatsApp', all.pills)),
        );
  const untold = all.untold.slice(0, pills.length === 0 ? count : draft.followCannot);
  const smsOff =
    draft.ticks.email && !draft.ticks.sms
      ? untold.filter((one) => one.why.includes(MW.smsIsOff)).length
      : 0;

  return {
    ...all,
    count,
    pills,
    smsOff: smsOff > 0 ? many('smsOff', smsOff) : null,
    cantTell: untold.length,
    cant: untold.slice(0, 2),
    untold,
    credits: checkCredits(draft.ticks, countOn('sms', pills) + waCredits),
    sms: null,
    whatsApp: null,
    instead: draft.ticks.sms && wa > 0 ? many('insteadOfSms', wa) : null,
  };
}

export function toldWords(ticks: Ticks): string {
  const on = CHANNELS.filter((channel) => ticks[channel]).map(channelWord);

  return [
    MW.onTheirPageLower,
    ...(on.length > 0 ? [filled(MW.toldByChannels, { channels: listed(on) })] : []),
  ].join(' · ');
}

export type Delivery =
  | 'scheduled'
  | 'delivered'
  | 'sent'
  | 'sending'
  | 'held'
  | 'bounced'
  | 'notsent'
  | 'unconfirmed'
  | 'optout'
  | 'none';
export type Kind =
  | 'inProgress'
  | 'held'
  | 'bounced'
  | 'failed'
  | 'notSent'
  | 'notConfirmed'
  | 'optedOut'
  | 'skipped'
  | 'none'
  | 'cant'
  | 'noEmail'
  | 'stopped'
  | 'pageOnly';
export type AddressFix = 'fixEmail' | 'addEmail' | 'addPhone';
export type Fix = AddressFix | 'toldInPerson' | 'copyLink' | 'trySms' | 'tellWhatsApp';

export interface Line {
  mark: Delivery;
  word: string;
  why?: string;
  under?: string;
}

export interface Unreached {
  id: string;
  initials: string;
  name: string;
  kind: Kind;
  lines: readonly Line[];
  fixes: readonly Fix[];
  address?: string;
  updated?: readonly string[];
  offer?: boolean;
  phone?: Phone;
  /** sc-3790's rule already applied: their own choice, else the host's Language, else the organisation's. */
  language?: GuestLanguage;
}

/** A mobile number Try SMS instead could text: its country's credits a part, the guest's own time now, and whether they stopped texts. */
export interface Phone {
  perPart: number;
  theirTime: string;
  stopped?: boolean;
  digits?: string;
}

export type Texted = 'sent' | 'waiting' | 'held';

/** An address saved in Who it reached, the guest's own, so every message sees it; Send again and Not now are per message. */
export interface Update {
  fix: AddressFix;
  address: string;
  sentOn: readonly MarksAt[];
  laterOn: readonly MarksAt[];
}

interface Saved {
  fix: AddressFix;
  address: string;
  sent: boolean;
  later: boolean;
}

export function savedOn(inbox: Inbox, id: string, thread: MarksAt): readonly Saved[] {
  return (inbox.updates[id] ?? []).map(({ sentOn, laterOn, ...one }) => ({
    ...one,
    sent: sentOn.includes(thread),
    later: laterOn.includes(thread),
  }));
}

const PAGE_LINE: Line = { mark: 'none', word: MW.theirPage, why: MW.notSeenYet };
export const NO_PHONE: Line = { mark: 'none', word: MW.sms, why: MW.noPhone };
export const NO_EMAIL: Line = { mark: 'none', word: MW.email, why: MW.noEmail };
const NOTHING: readonly Line[] = [
  { mark: 'none', word: MW.noEmail },
  { mark: 'none', word: MW.noPhone },
];

export function person(
  id: string,
  name: string,
  kind: Kind,
  lines: readonly Line[],
  fixes: readonly Fix[],
  last: Line = PAGE_LINE,
): Unreached {
  const initials = name
    .split(' ')
    .filter((_, index, all) => index === 0 || index === all.length - 1)
    .map((part) => part[0] ?? '')
    .join('');

  return { id, initials, name, kind, lines: [...lines, last], fixes };
}

export function emailBounced(one: Unreached): boolean {
  return one.lines.some((line) => line.word === `${MW.email} · ${MW.bounced}`);
}

export const bounced = (why: string): Line => ({
  mark: 'bounced',
  word: `${MW.email} · ${MW.bounced}`,
  why,
});
const unconfirmed: Line = {
  mark: 'unconfirmed',
  word: `${MW.sms} · ${MW.sent}`,
  why: MW.notConfirmed,
};
export const optedOut = (channel: 'email' | 'sms'): Line => ({
  mark: 'optout',
  word: `${channel === 'email' ? MW.email : MW.sms} · ${MW.notSent}`,
  why: channel === 'email' ? MW.unsubscribed : MW.stoppedTexts,
});

export const OLD_ADDRESS = 'tomas.ferreira@gmial.com';
export const NEW_ADDRESS = 'tomas.ferreira@gmail.com';
export const SENT_AGAIN_AT = '09:44';

/** Parking at The Landmark's eleven, grouped as sc-3966 counts them (Web-2, rebuilt). */
export const PARKING_UNREACHED: readonly Unreached[] = [
  {
    ...person(
      'tomas',
      'Tomás Ferreira',
      'bounced',
      [bounced(`${MW.doesntExist} (5.1.1)`), NO_PHONE],
      ['fixEmail', 'addPhone', 'toldInPerson'],
    ),
    address: OLD_ADDRESS,
  },
  {
    ...person(
      'yuki',
      'Yuki Tanaka',
      'bounced',
      [bounced(`${MW.inboxFull} (4.2.2)`), NO_PHONE],
      ['fixEmail', 'addPhone', 'toldInPerson'],
    ),
    address: 'yuki.tanaka@icloud.com',
  },
  {
    ...person(
      'seun',
      'Oluwaseun Adebayo',
      'bounced',
      [bounced(`${MW.refusedIt} (5.7.1)`), NO_PHONE],
      ['fixEmail', 'addPhone', 'toldInPerson'],
    ),
    address: 'seun.adebayo@yahoo.com',
  },
  person('amaka', 'Amaka Eze', 'notConfirmed', [unconfirmed, NO_EMAIL], ['toldInPerson']),
  person('priyanka', 'Priyanka Nair', 'notConfirmed', [unconfirmed, NO_EMAIL], ['toldInPerson']),
  person(
    'sophie',
    'Sophie Laurent',
    'optedOut',
    [optedOut('email'), optedOut('sms')],
    ['toldInPerson'],
  ),
  person(
    'lars',
    'Lars Johansson',
    'optedOut',
    [optedOut('email'), NO_PHONE],
    ['addPhone', 'toldInPerson'],
  ),
  person(
    'fatima',
    'Fatima Zahra El Idrissi',
    'optedOut',
    [optedOut('sms'), NO_EMAIL],
    ['addEmail', 'toldInPerson'],
  ),
  person(
    'diego',
    'Diego Herrera',
    'optedOut',
    [optedOut('email'), optedOut('sms')],
    ['toldInPerson'],
  ),
  person('joaquin', 'Joaquín Ruiz', 'none', NOTHING, ['addEmail', 'addPhone', 'toldInPerson']),
  person('mei', 'Mei Lin Chen', 'none', NOTHING, ['addEmail', 'addPhone', 'toldInPerson']),
];

/** Parking told by Email only (Messaging-B-Phone-More-2, 4): every reason sc-3942 words, and who Try SMS instead can reach. */
const emailFailed = (why: string): Line => ({
  mark: 'bounced',
  word: `${MW.email} · ${MW.failedReceipt}`,
  why,
});
const emailSkipped = (why: string): Line => ({
  mark: 'notsent',
  word: `${MW.email} · ${MW.notSent}`,
  why,
});
const withPhone = (one: Unreached, phone: Phone): Unreached => ({ ...one, phone });

export const REASONS_UNREACHED: readonly Unreached[] = [
  {
    ...person(
      'tomas',
      'Tomás Ferreira',
      'bounced',
      [bounced(`${MW.doesntExist} (5.1.1)`)],
      ['fixEmail', 'toldInPerson'],
    ),
    address: OLD_ADDRESS,
  },
  {
    ...withPhone(
      person(
        'olumide',
        'Olumide Bello',
        'bounced',
        [bounced(`${MW.inboxFull} (4.2.2)`)],
        ['fixEmail', 'toldInPerson'],
      ),
      { perPart: 62, theirTime: '10:41', digits: '2348035550142' },
    ),
    address: 'olumide.bello@outlook.com',
  },
  {
    ...withPhone(
      person(
        'chidi',
        'Chidi Okeke',
        'failed',
        [emailFailed(MW.couldNotSendEmail)],
        ['fixEmail', 'toldInPerson'],
      ),
      { perPart: 62, theirTime: '10:41', digits: '2348055550177' },
    ),
    address: 'chidi.okeke@gmail.com',
  },
  {
    ...withPhone(
      person(
        'rafael',
        'Rafael Costa',
        'failed',
        [emailFailed(MW.cannotEmailAddress)],
        ['fixEmail', 'toldInPerson'],
      ),
      { perPart: 10, theirTime: '06:41', digits: '5511955550123' },
    ),
    address: 'rafael.costa@uol.com.br',
    language: 'pt',
  },
  {
    ...withPhone(
      person('sophie', 'Sophie Laurent', 'optedOut', [optedOut('email')], ['toldInPerson']),
      { perPart: 8, theirTime: '10:41', digits: '33655501234' },
    ),
    language: 'fr',
  },
  {
    ...withPhone(
      person(
        'yuki',
        'Yuki Tanaka',
        'skipped',
        [emailSkipped(MW.addressBouncing)],
        ['fixEmail', 'toldInPerson'],
      ),
      { perPart: 9, theirTime: '09:41', digits: '819055501234' },
    ),
    address: 'yuki.tanaka@icloud.com',
  },
  withPhone(
    person(
      'diego',
      'Diego Herrera',
      'skipped',
      [emailSkipped(NW.reportedSpam), { mark: 'none', word: MW.stoppedTexts }],
      ['toldInPerson'],
    ),
    { perPart: 8, theirTime: '10:41', stopped: true },
  ),
  person('joaquin', 'Joaquín Ruiz', 'none', NOTHING, ['addEmail', 'addPhone', 'toldInPerson']),
  person('mei', 'Mei Lin Chen', 'none', NOTHING, ['addEmail', 'addPhone', 'toldInPerson']),
];

/** sc-156159: a message the stop cancelled while it waited. The stop overwrites what it waited for (credits, the morning, a retry), so every one reads the same on its own channel, with no line under it (14 Dec, dev3's #172867 and #172923). */
const caught = (channel: string): Line => ({
  mark: 'notsent',
  word: `${channel} · ${HW.caughtGroup}`,
});

/** Ngozi's text waited for credits and Liam's WhatsApp for his morning: the page cannot tell them apart. */
export const STOPPED_UNREACHED: readonly Unreached[] = [
  ...PARKING_UNREACHED,
  person('ngozi', 'Ngozi Umeh', 'stopped', [caught(MW.sms), NO_EMAIL], ['toldInPerson']),
  person('liam', 'Liam Walsh', 'stopped', [caught(MW.whatsApp), NO_EMAIL], ['toldInPerson']),
];

const REASONS_REACHED: readonly Unreached[] = [
  person(
    'kemi',
    'Kemi Bankole',
    'none',
    [{ mark: 'delivered', word: `${MW.email} · ${NW.reportedAsSpam}`, why: 'Mon, Nov 2, 18:42' }],
    [],
  ),
  person(
    'ines',
    'Inês Duarte',
    'none',
    [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: '18:21' }],
    [],
    { mark: 'delivered', word: MW.theirPage, why: filled(MW.seen, { time: '19:02' }) },
  ),
  person(
    'kwame',
    'Kwame Mensah',
    'none',
    [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: '18:21' }],
    [],
  ),
];

const QUIET_FROM = '20:00';

/** Quiet hours (sc-3946): a text waits while it is before 09:00 or from 20:00 in the guest's own time. */
export function isQuiet(theirTime: string): boolean {
  return theirTime < QUIET_UNTIL || theirTime >= QUIET_FROM;
}

/** Who Try SMS instead is offered to (sc-3966, Decided 13 Nov, point 1): a person not reached and not told, with nothing in progress, held or too late, a mobile that has not stopped texts, and no text for this message; whatever their email line reads. */
export function trySmsOffered(one: Unreached): boolean {
  return (
    one.phone != null &&
    one.phone.stopped !== true &&
    one.kind !== 'inProgress' &&
    one.kind !== 'held' &&
    !one.lines.some(
      (line) =>
        line.word.startsWith(MW.sms) ||
        line.mark === 'held' ||
        line.word.endsWith(MW.notSentTooLate),
    )
  );
}

export interface TrySms {
  credits: number;
  count: string;
  uses: string;
  after: string | null;
  waits: string | null;
  quiet: string | null;
}

/** Try SMS instead, pressed: the guest's own text counted (sc-3946), its credits (sc-3929's preview), and either wait (sc-3976, sc-3963). */
export function trySmsOf(phone: Phone, balance: number): TrySms {
  const sms = noticeSmsOf(HOSTS, EVENT_NAME);
  const credits = noticeCredits('sms', phone.perPart, sms.parts);
  const short = credits > balance;

  return {
    credits,
    count: many('smsCount', sms.parts, { encoding: smsEncoding(sms.text), chars: sms.chars }),
    uses: many('noticeTextUses', credits),
    after: short ? null : filled(MW.creditsAfter, { count: balance - credits }),
    waits: short ? many('smsWaits', 1) : null,
    quiet: isQuiet(phone.theirTime) ? filled(NW.textWaitsUntil, { time: QUIET_UNTIL }) : null,
  };
}

export function textedOf(phone: Phone, balance: number): Texted {
  const cost = trySmsOf(phone, balance);

  if (cost.waits != null) return 'held';

  return cost.quiet == null ? 'sent' : 'waiting';
}

const TEXTED_LINE: Record<Texted, Line> = {
  sent: { mark: 'sent', word: `${MW.sms} · ${MW.sent}`, why: NOW },
  waiting: { mark: 'held', word: MW.sms, why: filled(NW.waitingUntil, { time: QUIET_UNTIL }) },
  held: { mark: 'held', word: `${MW.sms} · ${MW.held}` },
};

export function textedPerson(one: Unreached, texted: Texted | undefined): Unreached {
  if (texted == null) return one;

  return {
    ...one,
    kind: texted === 'held' ? 'held' : 'inProgress',
    lines: [...one.lines.slice(0, -1), TEXTED_LINE[texted], ...one.lines.slice(-1)],
    fixes: ['toldInPerson'],
  };
}

/** sc-115363: offered wherever Mark as told in person is, to a mobile number that has not stopped texts; Soirely sends nothing. */
export function tellOffered(one: Unreached): boolean {
  return one.phone != null && one.phone.stopped !== true && one.fixes.includes('toldInPerson');
}

export function offeredTell(one: Unreached): Unreached {
  if (!tellOffered(one) || one.fixes.includes('tellWhatsApp')) return one;

  const at = one.fixes.indexOf('toldInPerson');

  return { ...one, fixes: [...one.fixes.slice(0, at), 'tellWhatsApp', ...one.fixes.slice(at)] };
}

/** WhatsApp's own address on the device with the notice Try SMS instead sends, in the guest's language, never wa.me or a web page (sc-26025). */
export function tellHref(one: Unreached): string {
  const text = noticeIn(one.language ?? ORGANISATION_LANGUAGE, HOSTS, EVENT_NAME);

  return `whatsapp://send?phone=${one.phone?.digits ?? ''}&text=${encodeURIComponent(text)}`;
}

function offeredSms(one: Unreached): Unreached {
  if (!trySmsOffered(one)) return { ...one, fixes: one.fixes.filter((fix) => fix !== 'trySms') };

  return one.fixes.includes('trySms') ? one : { ...one, fixes: ['trySms', ...one.fixes] };
}

const NOT_INVITED: Line = { mark: 'none', word: MW.theirInvitation, why: MW.notYetInvited };

/** The 58 guests one day's Reminders to answer reached (sc-3974); the three it could not reach are AUTO_SENT's unreached. */
const AUTO_REACHED_NAMES: readonly string[] = [
  'Abena Mensah',
  'Adwoa Banda',
  'Ama Adebayo',
  'Amara Nwosu',
  'Bayo Okafor',
  'Bisi Adewale',
  'Bruno Alves',
  'Camille Dubois',
  'Carmen Reyes',
  'Chidi Okeke',
  'Clara Moreau',
  'Dayo Afolabi',
  'Diego Torres',
  'Efua Amoah',
  'Elena Rossi',
  'Farid Haddad',
  'Femi Ogunde',
  'Gabriel Mendes',
  'Gloria Eze',
  'Hana Sato',
  'Hannah Schmidt',
  'Hugo Lambert',
  'Ifeoma Bello',
  'Ikenna Nwosu',
  'Inês Duarte',
  'Ivan Petrov',
  'Jana Weber',
  'Jide Usman',
  'Kemi Bankole',
  'Kiran Park',
  'Kojo Asante',
  'Kunle Owusu',
  'Kwame Mensah',
  'Kwesi Boateng',
  'Leila Diallo',
  'Lucía Ortega',
  'Marta Silva',
  'Mateo Gomez',
  'Maya Jensen',
  'Nadia Kamara',
  'Ngozi Obi',
  'Nico Fernandes',
  'Ola Quaye',
  'Oscar Berger',
  'Pedro Santos',
  'Precious Abara',
  'Quentin Varga',
  'Rafael Costa',
  'Rosa Campos',
  'Sanjay Ito',
  'Sofia Lima',
  'Uche Okafor',
  'Vera Yilmaz',
  'Wei Zhou',
  'Ximena Soto',
  'Yetunde Bakare',
  'Yusuf Tanaka',
  'Zara Yamada',
];

const byGuestName = (a: string, b: string): number => a.localeCompare(b, 'en');

/** One day's Reminders to answer (sc-3974, #108088): who it was for when it went at 10:00, and the three it could not reach, each with sc-3942's reason. */
export const AUTO_SENT = {
  day: 'Thu, Oct 29',
  row: 'Oct 29',
  at: '10:00',
  of: 61,
  unreached: [
    person('joaquin', 'Joaquín Ruiz', 'cant', [], [], NO_EMAIL),
    person('lars', 'Lars Johansson', 'optedOut', [], [], optedOut('email')),
    person('tomas', 'Tomás Ferreira', 'bounced', [], [], bounced(`${MW.doesntExist} (5.1.1)`)),
  ] as readonly Unreached[],
  /** Every guest it reached, by name, as an opened manual send orders them (pm, 29 Nov, on #108146). */
  reached: [...AUTO_REACHED_NAMES].sort(byGuestName).map((name, index) =>
    person(`reached${index}`, name, 'none', [], [], {
      mark: 'delivered',
      word: `${MW.email} · ${MW.delivered}`,
      why: `10:0${index % 3}`,
    }),
  ),
} as const;

const emailAt = (at: string): Line => ({
  mark: 'delivered',
  word: `${MW.email} · ${MW.delivered}`,
  why: at,
});
const smsAt = (at: string): Line => ({
  mark: 'delivered',
  word: `${MW.sms} · ${MW.delivered}`,
  why: at,
});
export const SMS_WAITING: Line = {
  mark: 'held',
  word: MW.sms,
  why: filled(NW.waitingUntil, { time: QUIET_UNTIL }),
};
const SMS_HELD: Line = { mark: 'held', word: `${MW.sms} · ${MW.heldForCredits}` };
const SMS_TOO_LATE: Line = { mark: 'notsent', word: `${MW.sms} · ${MW.notSentTooLate}` };
const SMS_STOPPED_AFTER_A_DAY: Line = {
  mark: 'notsent',
  word: `${MW.sms} · ${MW.notSentStoppedAfterADay}`,
};
const SMS_FAILED_LINE = (code: '30003' | '30005'): Line => ({
  mark: 'bounced',
  word: `${MW.sms} · ${MW.failedReceipt}`,
  why: failedWhy(code),
});

/** sc-112821: the reached guests whose channels are not email alone, each line as Who it reached words it for a manual send (sc-3942, sc-3946). */
const BOTH_LINES: Readonly<Record<string, readonly Line[]>> = {
  'Bruno Alves': [emailAt('10:00'), optedOut('sms')],
  'Camille Dubois': [emailAt('10:00'), SMS_STOPPED_AFTER_A_DAY],
  'Chidi Okeke': [emailAt('10:00'), SMS_FAILED_LINE('30005')],
  'Gabriel Mendes': [smsAt('10:01')],
  'Hana Sato': [emailAt('10:00'), SMS_WAITING],
  'Inês Duarte': [optedOut('sms'), emailAt('10:01')],
  'Kwame Mensah': [emailAt('10:00'), smsAt('10:01')],
  'Lucía Ortega': [emailAt('10:00'), SMS_HELD],
  'Pedro Santos': [emailAt('10:00'), SMS_TOO_LATE],
};

/** sc-112821: one day's Reminders to answer by email and by SMS, as each guest's invitation went; a guest counts as reached when either channel delivered. */
export const AUTO_SENT_BOTH = {
  ...AUTO_SENT,
  of: 64,
  unreached: [
    person('joaquin', 'Joaquín Ruiz', 'cant', [], [], NO_EMAIL),
    person('rafael', 'Rafael Costa', 'failed', [], [], SMS_FAILED_LINE('30003')),
    person('valentina', 'Valentina Restrepo', 'inProgress', [], [], SMS_WAITING),
    person('ana', 'Ana Pereira', 'held', [], [], SMS_HELD),
    person('mei', 'Mei Lin Chen', 'notSent', [], [], SMS_TOO_LATE),
  ] as readonly Unreached[],
  reached: [...AUTO_REACHED_NAMES, 'Lars Johansson'].sort(byGuestName).map((name, index) => {
    const lines =
      name === 'Lars Johansson'
        ? [optedOut('email'), smsAt('10:01')]
        : (BOTH_LINES[name] ?? [emailAt(`10:0${index % 3}`)]);

    return person(`reached${index}`, name, 'none', lines.slice(0, -1), [], lines.at(-1));
  }),
} as const;

const whatsAppAt = (at: string): Line => ({
  mark: 'delivered',
  word: `${MW.whatsApp} · ${MW.delivered}`,
  why: at,
});
const WHATSAPP_HELD_FOR_CREDITS: Line = {
  mark: 'held',
  word: `${MW.whatsApp} · ${MW.heldForCredits}`,
};
const WHATSAPP_TOO_LATE: Line = { mark: 'notsent', word: `${MW.whatsApp} · ${MW.notSentTooLate}` };

/** sc-181859: the reached guests invited by WhatsApp, on the same day's lines as sc-112821's. */
const WHATSAPP_LINES: Readonly<Record<string, readonly Line[]>> = {
  ...BOTH_LINES,
  'Gabriel Mendes': [whatsAppAt('10:01')],
  'Kwame Mensah': [emailAt('10:00'), whatsAppAt('10:01')],
  'Lucía Ortega': [emailAt('10:00'), WHATSAPP_HELD_FOR_CREDITS],
  'Pedro Santos': [emailAt('10:00'), WHATSAPP_TOO_LATE],
};

/** sc-181859: the same day's Reminders to answer with its WhatsApp setting on. A reminder waiting for credits is Held: waiting for credits, and one whose task closed first is Not sent: too late, never charged (pm, #188603). */
export const AUTO_SENT_WHATSAPP = {
  ...AUTO_SENT_BOTH,
  day: new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date('2026-10-29T00:00:00Z')),
  unreached: [
    person('joaquin', 'Joaquín Ruiz', 'cant', [], [], NO_EMAIL),
    person('rafael', 'Rafael Costa', 'failed', [], [], SMS_FAILED_LINE('30003')),
    person('valentina', 'Valentina Restrepo', 'inProgress', [], [], SMS_WAITING),
    person('ana', 'Ana Pereira', 'held', [], [], WHATSAPP_HELD_FOR_CREDITS),
    person('mei', 'Mei Lin Chen', 'notSent', [], [], WHATSAPP_TOO_LATE),
  ] as readonly Unreached[],
  reached: [...AUTO_REACHED_NAMES, 'Lars Johansson'].sort(byGuestName).map((name, index) => {
    const lines =
      name === 'Lars Johansson'
        ? [optedOut('email'), smsAt('10:01')]
        : (WHATSAPP_LINES[name] ?? [emailAt(`10:0${index % 3}`)]);

    return person(`reached${index}`, name, 'none', lines.slice(0, -1), [], lines.at(-1));
  }),
} as const;

export type AutoSent = typeof AUTO_SENT | typeof AUTO_SENT_BOTH | typeof AUTO_SENT_WHATSAPP;

export function autoSentOf(both: boolean, whatsApp = false): AutoSent {
  return whatsApp ? AUTO_SENT_WHATSAPP : both ? AUTO_SENT_BOTH : AUTO_SENT;
}

export function autoSentReach(both = false, whatsApp = false): Reach {
  const sent = autoSentOf(both, whatsApp);

  return reachFrom(sent.of, 0, sent.unreached);
}

/** The channels the send went by, as a manual send's head names them (sc-112821, sc-181859). */
export function autoSentChannels(both: boolean, whatsApp = false): string {
  return whatsApp
    ? listed([MW.email, MW.sms, MW.whatsApp])
    : both
      ? listed([MW.email, MW.sms])
      : MW.email;
}

const BEFORE_PLAN = autoSeed('bycPaidOn').plan;

type BeforeGuest = { name: string; email: boolean; phone: BeforePhone | null };

/** sc-4329: the 12 coming, in the order they said Coming; their emails and phones are the plan's own coming guests'. */
const BEFORE_NAMES = [
  'Abena Mensah',
  'Bruno Alves',
  'Camille Dubois',
  'Diego Torres',
  'Hana Sato',
  'Inês Duarte',
  'Jana Weber',
  'Kwame Mensah',
  'Lucía Ortega',
  'Joaquín Ruiz',
  'Chidi Okeke',
  'Mei Lin Chen',
] as const;

const BEFORE_COMING: readonly BeforeGuest[] = BEFORE_PLAN.guests
  .filter((guest) => guest.answer === 'coming')
  .map((guest, index) => ({
    name: BEFORE_NAMES[index] ?? '',
    email: guest.noEmail !== true,
    phone: guest.phone ?? null,
  }));

/** Before you come's guests who agreed to WhatsApp, each at their country's WhatsApp credits, so a resend tells them there as the send did (sc-159881). */
const BEFORE_WHATSAPP: ReadonlyMap<string, number> = new Map(
  BEFORE_COMING.flatMap(({ phone }, index) =>
    phone?.by === 'whatsApp'
      ? [[`before${index}`, beforeCredits(BEFORE_PLAN, phone)] as const]
      : [],
  ),
);

/** The credits there were at 10:00 when some went: the three phone-only guests' 28 + 2 + 4, as the app's. */
export const PARTIAL_CREDITS = 34;

const paidWord = (phone: BeforePhone): string => (phone.by === 'sms' ? MW.sms : MW.whatsApp);
const paidDelivered = (phone: BeforePhone): Line => ({
  mark: 'delivered',
  word: `${paidWord(phone)} · ${MW.delivered}`,
  why: '10:01',
});
const paidHeld = (phone: BeforePhone): Line => ({
  mark: 'held',
  word: `${paidWord(phone)} · ${MW.held}`,
  under: MW.heldNoCredits,
});
const paidTooLate = (phone: BeforePhone): Line => ({
  mark: 'notsent',
  word: `${paidWord(phone)} · ${MW.notSentTooLate}`,
  under: MW.tooLateNoCredits,
});
const NOT_REACHED_NO_EMAIL: Line = { mark: 'none', word: MW.notReachedWord, why: MW.noEmail };

/** The partial send's texts: the budget spent on guests with no email first, then in the order they said Coming, each at its own country's rate (the AC). */
function partialTexts(): ReadonlyMap<string, Line> {
  const left = { credits: PARTIAL_CREDITS };
  const order = [
    ...BEFORE_COMING.filter((one) => !one.email),
    ...BEFORE_COMING.filter((one) => one.email),
  ];
  const texts = new Map<string, Line>();
  for (const { name, phone } of order) {
    if (phone == null) continue;
    const cost = beforeCredits(BEFORE_PLAN, phone);
    if (cost <= left.credits) {
      left.credits -= cost;
      texts.set(name, paidDelivered(phone));
    } else texts.set(name, paidHeld(phone));
  }

  return texts;
}

const PARTIAL_TEXTS = partialTexts();

function beforeLines(
  key: BeforeSentKey,
  index: number,
  { name, email: emailed, phone }: BeforeGuest,
): readonly Line[] {
  const email = emailed ? [emailAt(index < 5 ? '10:00' : '10:01')] : [];

  if (phone == null) return email;
  switch (key) {
    case 'beforeSentEmailOnly':
      return email.length > 0 ? email : [NOT_REACHED_NO_EMAIL];
    case 'beforeSentHeld':
      return [...email, paidHeld(phone)];
    case 'beforeSentTooLate':
      return [...email, paidTooLate(phone)];
    case 'beforeSentPartial': {
      const text = PARTIAL_TEXTS.get(name);

      return text == null ? email : [...email, text];
    }
  }
}

const BEFORE_MISSED: Record<BeforeSentKey, Kind> = {
  beforeSentHeld: 'held',
  beforeSentTooLate: 'notSent',
  beforeSentEmailOnly: 'noEmail',
  beforeSentPartial: 'held',
};

/** Each country's time at the demo's 09:41 UTC and a sample number, so Try SMS instead can count and time a text (sc-159881). */
const BEFORE_NUMBERS: Readonly<Record<string, Omit<Phone, 'perPart'>>> = {
  ES: { theirTime: '10:41', digits: '34655501234' },
  NG: { theirTime: '10:41', digits: '2348095550123' },
  US: { theirTime: '04:41', digits: '12025550147' },
  GB: { theirTime: '09:41', digits: '447700900123' },
};

function beforePhone(phone: BeforePhone | null): Pick<Unreached, 'phone'> {
  const number = phone == null ? undefined : BEFORE_NUMBERS[phone.country];

  return phone == null || number == null
    ? {}
    : { phone: { ...number, perPart: textCredits({ parts: 1, country: phone.country }) } };
}

function beforeSent(key: BeforeSentKey): { unreached: Unreached[]; reached: Unreached[] } {
  const people = BEFORE_COMING.map((one, index) => {
    const { name } = one;
    const lines = beforeLines(key, index, one);
    const kind = lines.some((line) => line.mark === 'delivered') ? 'none' : BEFORE_MISSED[key];

    return {
      ...person(
        `before${index}`,
        name,
        kind,
        lines.slice(0, -1),
        kind === 'noEmail' ? ['addEmail', 'toldInPerson'] : kind === 'none' ? [] : ['toldInPerson'],
        lines.at(-1),
      ),
      ...beforePhone(one.phone),
    };
  }).sort((a, b) => byGuestName(a.name, b.name));

  return {
    unreached: people.filter((one) => one.kind !== 'none'),
    reached: people.filter((one) => one.kind === 'none'),
  };
}

/** sc-4329's Who it reached for the day's Before you come, as the spec's table names each state. */
export const BEFORE_SENT: Readonly<
  Record<BeforeSentKey, { unreached: Unreached[]; reached: Unreached[] }>
> = {
  beforeSentHeld: beforeSent('beforeSentHeld'),
  beforeSentTooLate: beforeSent('beforeSentTooLate'),
  beforeSentEmailOnly: beforeSent('beforeSentEmailOnly'),
  beforeSentPartial: beforeSent('beforeSentPartial'),
};

type AutoSendOf = {
  autoBoth?: boolean | undefined;
  autoWhatsApp?: boolean | undefined;
  autoBefore?: BeforeSentKey | undefined;
};

export interface AutoSendView {
  title: string;
  channels: string;
  day: string;
  at: string;
  row: string;
  what: string;
  reach: Reach;
  sum: string;
  unreached: readonly Unreached[];
  reached: readonly Unreached[];
  inset: 'held' | 'tooLate' | null;
}

/** The automatic send the Messages state opens: a day's Reminders to answer, or a day's Before you come (sc-4329). */
export function autoSendOf({ autoBoth, autoWhatsApp, autoBefore }: AutoSendOf): AutoSendView {
  if (autoBefore == null) {
    const both = autoBoth === true;
    const whatsApp = autoWhatsApp === true;
    const sent = autoSentOf(both, whatsApp);
    const reach = autoSentReach(both, whatsApp);

    return {
      title: autoSentTitle(),
      channels: autoSentChannels(both, whatsApp),
      day: sent.day,
      at: sent.at,
      row: sent.row,
      what: SENT_WORDS.what,
      reach,
      sum: filled(MW.reached, { count: reach.reached, total: reach.of }),
      unreached: sent.unreached,
      reached: sent.reached,
      inset: null,
    };
  }

  const sent = BEFORE_SENT[autoBefore];
  const reach = reachFrom(BEFORE_COMING.length, 0, sent.unreached);

  return {
    title: filled(MW.automaticRow, { name: AW.before }),
    channels:
      autoBefore === 'beforeSentEmailOnly' ? MW.email : listed([MW.email, MW.sms, MW.whatsApp]),
    day: 'Fri, Dec 18',
    at: '10:00',
    row: 'Dec 18',
    what: AW.beforeWhen,
    reach,
    sum: reachLine(reach, filled(MW.reached, { count: reach.reached, total: reach.of })),
    unreached: sent.unreached,
    reached: sent.reached,
    inset:
      autoBefore === 'beforeSentTooLate'
        ? 'tooLate'
        : autoBefore === 'beforeSentEmailOnly'
          ? null
          : 'held',
  };
}

export const INVITE_UNREACHED: readonly Unreached[] = [
  person(
    'joaquin',
    'Joaquín Ruiz',
    'none',
    NOTHING,
    ['addEmail', 'addPhone', 'copyLink'],
    NOT_INVITED,
  ),
  person('mei', 'Mei Lin Chen', 'none', NOTHING, ['addEmail', 'addPhone', 'copyLink'], NOT_INVITED),
];

const smsFailed = (id: string, name: string, why: string, seenAt?: string): Unreached =>
  person(
    id,
    name,
    'none',
    [
      { mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: NOW },
      { mark: 'bounced', word: `${MW.sms} · ${MW.failedReceipt}`, why },
    ],
    [],
    seenAt == null
      ? undefined
      : { mark: 'delivered', word: MW.theirPage, why: filled(MW.seen, { time: seenAt }) },
  );

/** `reachedSmsFailed`: reached by email, their text failed, one of each provider reason (sc-3946, l10n #45569). */
export const SMS_FAILED: readonly Unreached[] = [
  smsFailed('chidi', 'Chidi Okonkwo', failedWhy('30005'), '09:42'),
  smsFailed('ana', 'Ana Pereira', failedWhy('30006')),
  smsFailed('hana', 'Hana Sato', failedWhy('30003')),
  smsFailed('mateo', 'Mateo García', failedWhy('30007')),
  smsFailed('lea', 'Léa Martin', failedWhy('other', '30008')),
  smsFailed('joao', 'João Santos', failedWhy('none')),
  smsFailed('ngozi', 'Ngozi Eze', failedWhy('country')),
];

/** Who a message just sent reached so far (sentReached): two in progress drawn, the rest counted. */
export const SO_FAR = {
  reached: 38,
  inProgress: 56,
  more: 54,
  progress: [
    person(
      'kwame',
      'Kwame Mensah',
      'inProgress',
      [
        { mark: 'sending', word: MW.email, why: MW.sending },
        { mark: 'sent', word: `${MW.sms} · ${MW.sent}`, why: NOW },
      ],
      ['toldInPerson'],
    ),
    person(
      'marta',
      'Marta Silva',
      'inProgress',
      [{ mark: 'sent', word: `${MW.email} · ${MW.sent}`, why: NOW }],
      ['toldInPerson'],
    ),
  ],
  done: [
    person(
      'ines',
      'Inês Duarte',
      'none',
      [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: NOW }],
      [],
      {
        mark: 'delivered',
        word: MW.theirPage,
        why: filled(MW.seen, { time: '09:42' }),
      },
    ),
  ],
  cant: [
    {
      ...person(
        'tomas',
        'Tomás Ferreira',
        'notSent',
        [
          { mark: 'notsent', word: `${MW.email} · ${MW.notSent}`, why: MW.addressBouncing },
          NO_PHONE,
        ],
        ['fixEmail', 'addPhone', 'toldInPerson'],
      ),
      address: OLD_ADDRESS,
    },
    person('joaquin', 'Joaquín Ruiz', 'none', NOTHING, ['addEmail', 'addPhone', 'toldInPerson']),
  ],
};

const PAGE_ONLY_LINE: Line = { mark: 'none', word: MW.legendPageOnly };
const pageOnly = (id: string, name: string): Unreached =>
  person(id, name, 'pageOnly', [], ['toldInPerson'], PAGE_ONLY_LINE);

export const PAGE_ONLY: readonly Unreached[] = [
  {
    ...withPhone(pageOnly('kwame', 'Kwame Mensah'), {
      perPart: 9,
      theirTime: NOW,
      digits: '447700900412',
    }),
    address: 'kwame.mensah@outlook.com',
  },
  { ...pageOnly('marta', 'Marta Silva'), address: 'marta.silva@gmail.com' },
  { ...pageOnly('tomas', 'Tomás Ferreira'), address: OLD_ADDRESS },
  pageOnly('joaquin', 'Joaquín Ruiz'),
];

const PAGE_ONLY_BOUNCING: readonly string[] = [OLD_ADDRESS];

const emailWorks = (one: Unreached): boolean =>
  one.address != null && !PAGE_ONLY_BOUNCING.includes(one.address);

/** A page-only person with the addresses saved for them on any message: a phone added has no rate on record, so it is texted at the one credit the check counts for it. */
function pageOnlySaved(one: Unreached, updates: readonly Update[] = []): Unreached {
  const email = updates.filter((update) => update.fix !== 'addPhone').at(-1);
  const added = updates.some((update) => update.fix === 'addPhone');

  return {
    ...one,
    ...(email == null ? {} : { address: email.address }),
    ...(added && one.phone == null ? { phone: { perPart: 1, theirTime: NOW } } : {}),
  };
}

/** Who a resend of a page-only message tells on each ticked channel: WhatsApp in place of a text (sc-3954). */
function pageOnlyBy(one: Unreached, ticks: Ticks): Ticks {
  const whatsApp = ticks.whatsApp && WHATSAPP_NUMBERS[one.id] != null;

  return {
    email: ticks.email && emailWorks(one),
    sms: ticks.sms && !whatsApp && one.phone != null && one.phone.stopped !== true,
    whatsApp,
  };
}

function pageOnlyWhy(one: Unreached, ticks: Ticks): readonly string[] {
  return [
    ...(ticks.email && !emailWorks(one)
      ? [one.address == null ? MW.noEmail : MW.addressBouncing]
      : []),
    ...(ticks.sms && (one.phone == null || one.phone.stopped === true)
      ? [one.phone == null ? MW.noPhone : MW.stoppedTexts]
      : []),
    ...(ticks.whatsApp && WHATSAPP_NUMBERS[one.id] == null ? [MW.hasNotAgreedWhatsApp] : []),
  ];
}

const CHANNEL_WORD: Record<keyof Ticks, string> = {
  email: MW.email,
  sms: MW.sms,
  whatsApp: MW.whatsApp,
};
const NOTHING_ON: Partial<Record<keyof Ticks, string>> = { email: MW.noEmail, sms: MW.noPhone };

function derivedWhy(one: Unreached, channel: keyof Ticks): string | null {
  if (channel === 'email') {
    if (one.address == null) return MW.noEmail;

    return pickedOf([one.id]).some((it) => it.bounces) ? MW.addressBouncing : null;
  }
  if (channel === 'whatsApp') {
    return agreedWhatsApp(one.id) ? null : MW.hasNotAgreedWhatsApp;
  }
  if (one.phone == null) return MW.noPhone;

  return one.phone.stopped === true ? MW.stoppedTexts : null;
}

/** Still can't be told: the reason for each ticked channel only, the row's own where it has one (pm, 14 Dec, on ux's #168691); `paged` when the last line is their page's. */
function whyOnTicks(one: Unreached, ticks: Ticks, paged = true): readonly string[] {
  const lines = paged ? one.lines.slice(0, -1) : one.lines;

  return (['email', 'sms', 'whatsApp'] as const)
    .filter((channel) => ticks[channel])
    .flatMap((channel) => {
      const line = lines.find(
        ({ word }) =>
          word === CHANNEL_WORD[channel] ||
          word.startsWith(`${CHANNEL_WORD[channel]} · `) ||
          word === NOTHING_ON[channel],
      );
      const why = line == null ? derivedWhy(one, channel) : (line.why ?? line.word);

      return why == null ? [] : [why];
    });
}

const RESENT_LINE: Record<'email' | 'whatsApp', Line> = {
  email: { mark: 'sending', word: MW.email, why: MW.sending },
  whatsApp: { mark: 'sending', word: MW.whatsApp, why: MW.sending },
};

const WHATSAPP_HELD: Line = { mark: 'held', word: `${MW.whatsApp} · ${MW.held}` };

export function resentPerson(one: Unreached, resent: Resent | undefined): Unreached {
  const told = resent?.people[one.id];

  if (told == null) return one;

  const textHeld = resent?.textHeld?.includes(one.id) === true;
  const whatsAppHeld = resent?.whatsAppHeld?.includes(one.id) === true;
  const went: readonly (readonly [boolean, string, Line])[] = [
    [told.email, MW.email, RESENT_LINE.email],
    [told.sms, MW.sms, TEXTED_LINE[textHeld ? 'held' : 'sent']],
    [told.whatsApp, MW.whatsApp, whatsAppHeld ? WHATSAPP_HELD : RESENT_LINE.whatsApp],
  ];
  const lines = went
    .filter(([on]) => on)
    .reduce<readonly Line[]>(
      (now, [, channel, line]) => sentInPlace(now, channel, line),
      one.lines,
    );
  const going = told.email || (told.sms && !textHeld) || (told.whatsApp && !whatsAppHeld);

  return { ...one, kind: going ? 'inProgress' : 'held', lines, fixes: ['toldInPerson'] };
}

function pageOnlyNow(
  one: Unreached,
  told: Ticks | undefined,
  texted: Texted | undefined,
  whatsAppHeld = false,
): Unreached {
  const whatsApp = whatsAppHeld ? WHATSAPP_HELD : RESENT_LINE.whatsApp;
  const lines = [
    ...(told?.email === true ? [RESENT_LINE.email] : []),
    ...(texted == null ? [] : [TEXTED_LINE[texted]]),
    ...(told?.whatsApp === true ? [whatsApp] : []),
  ];

  if (lines.length === 0) return offeredSms(one);

  return {
    ...one,
    kind: lines.length === 1 && (texted === 'held' || whatsAppHeld) ? 'held' : 'inProgress',
    lines,
    fixes: ['toldInPerson'],
  };
}

/** A scheduled message that went (sc-166191): seen by as many as one sent from New is (`outOf`), and one reached guest drawn, delivered at its time. */
export const SCHED_SEEN = 3;

function schedReached(sched: Sched): readonly Unreached[] {
  return [
    person(
      'ines',
      'Inês Duarte',
      'none',
      [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: sched.time }],
      [],
      { mark: 'delivered', word: MW.theirPage, why: filled(MW.seen, { time: '09:14' }) },
    ),
  ];
}

export const PARKING_REACHED: readonly Unreached[] = [
  person(
    'ines',
    'Inês Duarte',
    'none',
    [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: '09:12' }],
    [],
    { mark: 'delivered', word: MW.theirPage, why: filled(MW.seen, { time: '09:20' }) },
  ),
  person(
    'kwame',
    'Kwame Mensah',
    'none',
    [{ mark: 'delivered', word: `${MW.sms} · ${MW.delivered}`, why: '09:13' }],
    [],
  ),
];

export const INVITE_REACHED: readonly Unreached[] = [
  person(
    'ines',
    'Inês Duarte',
    'none',
    [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: '10:02' }],
    [],
    { mark: 'delivered', word: MW.theirInvitation, why: filled(MW.seen, { time: '10:15' }) },
  ),
  person(
    'kwame',
    'Kwame Mensah',
    'none',
    [{ mark: 'delivered', word: `${MW.sms} · ${MW.delivered}`, why: '10:03' }],
    [],
    { mark: 'none', word: MW.theirInvitation, why: MW.notSeenYet },
  ),
];

export function fixWord(fix: Fix): string {
  switch (fix) {
    case 'fixEmail':
      return MW.fixEmail;
    case 'addEmail':
      return MW.addEmail;
    case 'addPhone':
      return MW.addPhone;
    case 'copyLink':
      return MW.copyLink;
    case 'trySms':
      return MW.trySmsInstead;
    case 'tellWhatsApp':
      return MW.tellOnWhatsApp;
    default:
      return MW.toldInPerson;
  }
}

export interface Reach {
  reached: number;
  of: number;
  seen: number;
  parts: readonly { kind: 'reached' | Kind; count: number }[];
}

export const KIND_ORDER: readonly Kind[] = [
  'inProgress',
  'held',
  'bounced',
  'failed',
  'notSent',
  'stopped',
  'notConfirmed',
  'optedOut',
  'skipped',
  'noEmail',
  'none',
  'cant',
  'pageOnly',
];

export function reachFrom(of: number, seen: number, unreached: readonly Unreached[]): Reach {
  const parts = KIND_ORDER.map((kind) => ({
    kind,
    count: unreached.filter((one) => one.kind === kind).length,
  })).filter((part) => part.count > 0);

  return {
    reached: of - unreached.length,
    of,
    seen,
    parts: [{ kind: 'reached', count: of - unreached.length }, ...parts],
  };
}

export function legendWord(kind: 'reached' | Kind): string {
  switch (kind) {
    case 'reached':
      return MW.legendReached;
    case 'inProgress':
      return MW.legendInProgress;
    case 'held':
      return MW.legendHeld;
    case 'skipped':
      return MW.legendSkipped;
    case 'bounced':
      return MW.legendBounced;
    case 'failed':
      return MW.failedReceipt;
    case 'notConfirmed':
      return MW.legendNotConfirmed;
    case 'optedOut':
      return MW.legendOptedOut;
    case 'notSent':
      return MW.legendNotSent;
    case 'cant':
      return MW.legendCantBeTold;
    case 'noEmail':
      return MW.legendNoEmail;
    case 'stopped':
      return HW.caughtGroup;
    case 'pageOnly':
      return MW.legendPageOnly;
    default:
      return MW.legendNoEmailOrPhone;
  }
}

export function reachLine(reach: Reach, lead?: string): string {
  return [...(lead == null ? [] : [lead]), ...countedOf(reach)].join(' · ');
}

function countedOf(reach: Reach): readonly string[] {
  return reach.parts.flatMap((part) => {
    switch (part.kind) {
      case 'inProgress':
        return [many('inProgressCount', part.count)];
      case 'held':
        return [many('heldCount', part.count)];
      case 'skipped':
        return [many('skippedCount', part.count)];
      case 'bounced':
        return [many('bouncedCount', part.count)];
      case 'failed':
        return [many('failedCount', part.count)];
      case 'notSent':
        return [many('notSentCount', part.count)];
      case 'notConfirmed':
        return [many('notConfirmedCount', part.count)];
      case 'optedOut':
        return [many('optedOutCount', part.count)];
      case 'none':
        return [many('noEmailOrPhoneCount', part.count)];
      case 'cant':
        return [many('cantBeToldCount', part.count)];
      case 'noEmail':
        return [many('noEmailCount', part.count)];
      case 'stopped':
        return [`${HW.caughtGroup} · ${part.count}`];
      case 'pageOnly':
        return [many('pageOnlyCount', part.count)];
      default:
        return [];
    }
  });
}

export const PARKING_OF = GUESTS_N;
export const PARKING_SEEN = 87;
export const INVITE_REACH = { reached: 140, of: GUESTS_N, seen: 121 };

export function isFixedThread(thread: ConvoId): thread is 'parking' | 'invite' | 'receipts' {
  return thread === 'parking' || thread === 'invite' || thread === 'receipts';
}

/** One sent message, whose marks, fixes and resends are its own (sc-205047): its conversation's first message, or its nth follow-up. */
export type MarksAt = ConvoId | `${ConvoId}+${number}`;

type Sends = Pick<Inbox, 'outs'> & Partial<Pick<Inbox, 'pane' | 'resend'>>;

/** A follow-up's place is kept from when it went, as a Cancel can take away one before it. */
function nthOf(inbox: Pick<Inbox, 'outs'>, out: Out): number {
  const before = isFixedThread(out.thread) ? 1 : 0;
  const at = inbox.outs.filter((one) => one.thread === out.thread).indexOf(out);

  return out.nth ?? Math.max(0, at) + before;
}

export function addressOf(inbox: Pick<Inbox, 'outs'>, out: Out): MarksAt {
  const nth = nthOf(inbox, out);

  return nth === 0 ? out.thread : `${out.thread}+${nth}`;
}

export function outAt(inbox: Pick<Inbox, 'outs'>, at: MarksAt): Out | undefined {
  return inbox.outs.find((out) => addressOf(inbox, out) === at);
}

function nextNth(inbox: Pick<Inbox, 'outs'>, thread: ConvoId): number {
  const outs = inbox.outs.filter((out) => out.thread === thread);

  return Math.max(isFixedThread(thread) ? 0 : -1, ...outs.map((out) => nthOf(inbox, out))) + 1;
}

export function reachedOfOut(out: Out): ReachedOf {
  if (channelsOf(out.ticks).length === 0) return 'pageOnly';

  return out.closed == null ? 'new' : 'cannotText';
}

function pageOnlyFollowUp(inbox: Pick<Inbox, 'outs'> | undefined, thread: ConvoId): boolean {
  const last = inbox?.outs.filter((out) => out.thread === thread).at(-1);

  return isFixedThread(thread) && last != null && channelsOf(last.ticks).length === 0;
}

/** The message whose Who it reached or resend is open, else the conversation's last for a message sent from here. */
export function marksAt(inbox: Sends, thread: ConvoId, of: ReachedOf): MarksAt {
  if (inbox.resend?.thread === thread && inbox.resend.at != null) return inbox.resend.at;
  if (inbox.pane?.kind === 'reached' && inbox.pane.thread === thread && inbox.pane.at != null)
    return inbox.pane.at;

  const last = inbox.outs.filter((out) => out.thread === thread).at(-1);

  return last != null && (of === 'new' || of === 'pageOnly' || of === 'cannotText')
    ? addressOf(inbox, last)
    : thread;
}

export function openOf(inbox: Inbox, thread: ConvoId): ReachedOf {
  if (inbox.resend?.thread === thread && inbox.resend.of != null) return inbox.resend.of;
  if (inbox.pane.kind === 'reached' && inbox.pane.thread === thread) return inbox.pane.of;

  return reachedOfThread(thread, inbox);
}

export function parkingOf(inbox: Pick<Inbox, 'reasons'>): ReachedOf {
  return inbox.reasons === true ? 'reasons' : 'parking';
}

export function reachedOfThread(
  thread: ConvoId,
  inbox?: Pick<Inbox, 'reasons' | 'outs' | 'scheds' | 'autoBefore'>,
): ReachedOf {
  if (thread === 'auto' && inbox?.autoBefore != null) return 'before';
  if (pageOnlyFollowUp(inbox, thread)) return 'pageOnly';
  if (thread === 'parking' && inbox?.reasons === true) return 'reasons';
  if (
    inbox?.scheds.some((one) => one.id === thread && one.outcome === 'sent') === true &&
    inbox.outs.every((out) => out.thread !== thread)
  )
    return 'sched';
  if (isFixedThread(thread)) return thread;

  const last = inbox?.outs.filter((out) => out.thread === thread).at(-1);

  if (last?.closed != null && channelsOf(last.ticks).length > 0) return 'cannotText';

  return last != null && channelsOf(last.ticks).length === 0 ? 'pageOnly' : 'new';
}

export function phoneProblem(value: string): string | null {
  const typed = value.trim();

  return typed.startsWith('+') && typed.replaceAll(/\D/gu, '').length >= 7 ? null : MW.phoneShape;
}

const UPDATED_WORDS: Record<AddressFix, string> = {
  fixEmail: MW.emailChangedSince,
  addEmail: MW.emailAddedSince,
  addPhone: MW.phoneAddedSince,
};

function sentOver(lines: readonly Line[], update: Saved): readonly Line[] {
  const phone = update.fix === 'addPhone';
  const channel = phone ? MW.sms : MW.email;
  const sent: Line = {
    mark: 'sent',
    word: `${channel} · ${MW.sent} · ${SENT_AGAIN_AT}`,
    why: update.address,
  };
  const at = lines.findIndex(
    (line) => line.word.startsWith(channel) || line.word === (phone ? MW.noPhone : MW.noEmail),
  );

  return at < 0 ? [sent, ...lines] : lines.map((line, index) => (index === at ? sent : line));
}

/** A person as their saved addresses leave them: each channel's line kept until it is sent again, then In progress. */
export function updatedPerson(person: Unreached, updates: readonly Saved[]): Unreached {
  if (updates.length === 0) return person;
  if (updates.every((one) => one.sent))
    return {
      ...person,
      kind: 'inProgress',
      lines: updates.reduce(sentOver, person.lines),
      fixes: ['toldInPerson'],
    };

  const used = updates.map((one) => one.fix);
  const offer = updates.some((one) => !one.later);

  return {
    ...person,
    fixes: offer ? [] : person.fixes.filter((fix) => !(used as readonly Fix[]).includes(fix)),
    updated: updates.map((one) => UPDATED_WORDS[one.fix]),
    offer,
  };
}

/** Parking's shape told by email and WhatsApp (sc-3950 spec §3's sample), for WhatsApp's receipts. */
export const RECEIPTS = {
  ticks: { email: true, sms: false, whatsApp: true } as Ticks,
  reached: 124,
  cant: 18,
  emailAt: '18:21',
};

/** Boards v515: nothing held, so WhatsApp went with the email, 18:20 to 18:24. */
const RECEIPT: Record<string, Line> = {
  lucia: { mark: 'sent', word: `${MW.whatsApp} · ${MW.sent}`, why: '18:20' },
  duboise: { mark: 'delivered', word: `${MW.whatsApp} · ${MW.delivered}`, why: '18:21' },
  kwame: { mark: 'delivered', word: `${MW.whatsApp} · ${MW.read}`, why: '18:24' },
  rafael: { mark: 'bounced', word: `${MW.whatsApp} · ${MW.failedReceipt}` },
};

const RECEIPTS_FOR: readonly (readonly [string, string])[] = [
  ['lucia', 'Lucía Ortega'],
  ['duboise', 'Duboise Akande'],
  ['kwame', 'Kwame Mensah'],
  ['rafael', 'Rafael Costa'],
];

export function receiptPeople(): readonly Unreached[] {
  return RECEIPTS_FOR.map(([id, name]) =>
    person(
      id,
      name,
      'none',
      [
        { mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: RECEIPTS.emailAt },
        RECEIPT[id] ?? { mark: 'sent', word: `${MW.whatsApp} · ${MW.sent}` },
      ],
      [],
    ),
  );
}

/** Not reached on any channel, each with WhatsApp's reason (`opted_out`, `no_whatsapp_consent`). */
export const RECEIPTS_UNREACHED: readonly Unreached[] = [
  person(
    'amaka',
    'Amaka Eze',
    'cant',
    [
      NO_EMAIL,
      { mark: 'notsent', word: `${MW.whatsApp} · ${MW.notSent}`, why: MW.hasNotAgreedWhatsApp },
    ],
    [],
  ),
  person(
    'sophie',
    'Sophie Laurent',
    'cant',
    [
      optedOut('email'),
      { mark: 'optout', word: `${MW.whatsApp} · ${MW.notSent}`, why: MW.stoppedWhatsApp },
    ],
    [],
  ),
];

export const RECEIPTS_REACH: Reach = {
  reached: RECEIPTS.reached,
  of: GUESTS_N,
  seen: PARKING_SEEN,
  parts: [
    { kind: 'reached', count: RECEIPTS.reached },
    { kind: 'cant', count: RECEIPTS.cant },
  ],
};

const RECEIPTS_REACHED: readonly Unreached[] = [
  person(
    'ines',
    'Inês Duarte',
    'none',
    [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: RECEIPTS.emailAt }],
    [],
    { mark: 'delivered', word: MW.theirPage, why: filled(MW.seen, { time: '09:20' }) },
  ),
];

/** The receipts' Who it reached (boards v509): its WhatsApp four as their own group, never a filter, then Can't be told and Reached. */
function receiptsWho(): Who {
  const four = receiptPeople();

  return {
    reach: RECEIPTS_REACH,
    line: reachLine(RECEIPTS_REACH),
    groups: [
      { key: 'whatsApp', name: MW.whatsApp, people: four, count: four.length, more: 0 },
      {
        key: 'cant',
        name: MW.legendCantBeTold,
        people: RECEIPTS_UNREACHED,
        count: RECEIPTS.cant,
        more: RECEIPTS.cant - RECEIPTS_UNREACHED.length,
      },
      { key: 'told', name: MW.markedAsTold, people: [], count: 0, more: 0 },
      {
        key: 'reached',
        name: MW.legendReached,
        people: RECEIPTS_REACHED,
        count: RECEIPTS.reached,
        more: RECEIPTS.reached - RECEIPTS_REACHED.length,
      },
    ],
    waiting: [],
  };
}

/** The invitation by WhatsApp (sc-45251): Who it reached with SMS ticked, or with only email and WhatsApp. */
export type WhatsAppInviteOf = 'whatsAppInvite' | 'whatsAppInviteNoSms';

const WA_SENT_ON = 'Nov 3';
const viaWhatsApp = (word: string, mark: Delivery, why?: string): Line => ({
  mark,
  word: `${MW.whatsApp} · ${word}`,
  ...(why == null ? {} : { why }),
});
const emailDelivered: Line = {
  mark: 'delivered',
  word: `${MW.email} · ${MW.delivered}`,
  why: '10:01',
};
const smsDelivered: Line = { mark: 'delivered', word: `${MW.sms} · ${MW.delivered}`, why: '10:01' };
const nowInvited: Line = {
  mark: 'delivered',
  word: MW.theirInvitation,
  why: filled(MW.bySoirelysMessage, { date: WA_SENT_ON }),
};
const usNumber = viaWhatsApp(MW.notSent, 'notsent', MW.hasUsNumber);
const notAgreed = viaWhatsApp(MW.notSent, 'notsent', MW.hasNotAgreedWhatsApp);
const TRY_SMS: readonly Fix[] = ['trySms', 'copyLink'];

/** The wedding's fourteen Not yet invited, sent at marketing by email, WhatsApp and SMS, or without SMS: Delivered or Read is Invited, Sent is not yet. */
function whatsAppInviteWho(sms: boolean): Who {
  const femi = person(
    'femi-ogundipe',
    'Femi Ogundipe',
    'inProgress',
    [
      { mark: 'sent', word: `${MW.email} · ${MW.sent}`, why: '10:01' },
      viaWhatsApp(MW.sent, 'sent', '10:02'),
    ],
    [],
    NOT_INVITED,
  );
  const catarina = person(
    'catarina-reis',
    'Catarina Reis',
    'failed',
    [NO_EMAIL, viaWhatsApp(MW.failedReceipt, 'bounced')],
    TRY_SMS,
    NOT_INVITED,
  );
  const chuka = person(
    'chuka-nwankwo',
    'Chuka Nwankwo',
    'none',
    [emailDelivered, viaWhatsApp(MW.delivered, 'delivered', '10:02')],
    [],
    nowInvited,
  );
  const dami = person(
    'dami-oladipo',
    'Dami Oladipo',
    'none',
    [emailDelivered, viaWhatsApp(MW.read, 'delivered', '10:06')],
    [],
    nowInvited,
  );
  const unreached = sms
    ? [femi, catarina]
    : [
        femi,
        person(
          'kenji-watanabe',
          'Kenji Watanabe',
          'bounced',
          [
            {
              mark: 'bounced',
              word: `${MW.email} · ${MW.bounced}`,
              why: `${MW.doesntExist} (5.1.1)`,
            },
            usNumber,
          ],
          TRY_SMS,
          NOT_INVITED,
        ),
        catarina,
        person('yusuf', 'Yusuf Ibrahim', 'cant', [NO_EMAIL, notAgreed], TRY_SMS, NOT_INVITED),
      ];
  const drawn = sms
    ? [
        chuka,
        dami,
        person(
          'kenji-watanabe',
          'Kenji Watanabe',
          'none',
          [emailDelivered, smsDelivered, usNumber],
          [],
          nowInvited,
        ),
        person(
          'yusuf',
          'Yusuf Ibrahim',
          'none',
          [NO_EMAIL, smsDelivered, notAgreed],
          [],
          nowInvited,
        ),
      ]
    : [
        chuka,
        dami,
        person('lina-saleh', 'Lina Saleh', 'none', [emailDelivered, usNumber], [], nowInvited),
      ];
  const reach = reachFrom(14, 0, unreached);

  return {
    reach,
    line: reachLine(reach),
    groups: [
      ...KIND_ORDER.map((kind) => {
        const these = unreached.filter((one) => one.kind === kind);

        return { key: kind, name: legendWord(kind), people: these, count: these.length, more: 0 };
      }),
      { key: 'told', name: MW.markedAsTold, people: [], count: 0, more: 0 },
      {
        key: 'reached',
        name: MW.legendReached,
        people: drawn,
        count: reach.reached,
        more: reach.reached - drawn.length,
      },
    ],
    waiting: unreached.filter((one) => one.kind !== 'inProgress'),
  };
}

export type Show = 'everyone' | 'notReached' | 'reached' | 'told' | Kind;

export interface ReachGroup {
  key: 'reached' | 'told' | 'whatsApp' | Kind;
  name: string;
  people: readonly Unreached[];
  count: number;
  more: number;
}

export interface Who {
  reach: Reach;
  line: string;
  groups: readonly ReachGroup[];
  /** Who a resend is for: not reached, not marked as told, and not in progress. */
  waiting: readonly Unreached[];
  waitingCount?: number;
}

function baseOf(of: ReachedOf): readonly Unreached[] {
  switch (of) {
    case 'parking':
      return PARKING_UNREACHED;
    case 'reasons':
      return REASONS_UNREACHED;
    case 'invite':
      return INVITE_UNREACHED;
    case 'stopped':
      return STOPPED_UNREACHED;
    default:
      return SO_FAR.cant;
  }
}

const VALENTINA = person(
  'valentina',
  'Valentina Restrepo',
  'inProgress',
  [{ mark: 'held', word: MW.sms, why: filled(NW.waitingUntil, { time: QUIET_UNTIL }) }, NO_EMAIL],
  ['toldInPerson'],
);

function progressOf(inbox: Pick<Inbox, 'quietText'>): readonly Unreached[] {
  return inbox.quietText === true ? [VALENTINA, ...SO_FAR.progress] : SO_FAR.progress;
}

export function arrivedPerson({ updated: _updated, offer: _offer, ...one }: Unreached): Unreached {
  return {
    ...one,
    kind: 'none',
    lines: one.lines.map((line) =>
      line.mark === 'sent' || line.mark === 'sending'
        ? {
            mark: 'delivered',
            word: `${line.word.split(' · ')[0] ?? ''} · ${MW.delivered}`,
            why: SENT_AGAIN_AT,
          }
        : line,
    ),
    fixes: [],
  };
}

function nowOf(
  inbox: Inbox,
  at: MarksAt,
  base: readonly Unreached[],
  markable: readonly Unreached[] = base,
): {
  people: readonly Unreached[];
  marked: readonly Unreached[];
  arrived: readonly Unreached[];
  told: ReachGroup;
} {
  const marks = inbox.marked[at] ?? [];
  const landed = inbox.landed?.[at] ?? [];
  const resent = inbox.resent?.[at];
  const now = (one: Unreached, saved: readonly Saved[]) =>
    offeredTell(
      offeredSms(
        resentPerson(textedPerson(updatedPerson(one, saved), textedIn(inbox, at, one.id)), resent),
      ),
    );
  const mine = (one: Unreached) => now(one, savedOn(inbox, one.id, at));
  const left = base.filter((one) => !marks.includes(one.id));
  const marked = marks
    .flatMap((id) => markable.filter((one) => one.id === id))
    .map(mine)
    .map(({ updated: _updated, offer: _offer, ...one }) => ({
      ...one,
      lines: [...one.lines, markedLine()],
      fixes: [],
    }));

  return {
    people: left.filter((one) => !landed.includes(one.id)).map(mine),
    marked,
    arrived: left
      .filter((one) => landed.includes(one.id))
      .map((one) =>
        arrivedPerson(
          now(
            one,
            savedOn(inbox, one.id, at).filter((saved) => saved.sent),
          ),
        ),
      ),
    told: { key: 'told', name: MW.markedAsTold, people: marked, count: marked.length, more: 0 },
  };
}

function isSettled(out: Out): boolean {
  return (
    out.stage === 'sent' && (out.handedOff !== true || out.invite != null || out.change != null)
  );
}

function sentWho(inbox: Inbox, at: MarksAt, groups: readonly Group[]): Who {
  const out = outAt(inbox, at) ?? justSent;
  const { count, reached: final, soFar } = outReach(out, groups);
  const settled = isSettled(out);
  const first = settled ? final : soFar;
  const cant = (out.results?.unreached ?? SO_FAR.cant).slice(0, Math.max(0, count - first));
  const going = settled ? 0 : Math.max(0, count - first - cant.length);
  const drawnProgress = progressOf(inbox).slice(0, going);
  const { people, marked, arrived, told } = nowOf(inbox, at, cant, [...drawnProgress, ...cant]);
  const waiting = people.filter((one) => one.kind !== 'inProgress' && one.kind !== 'held');
  const sent = people.filter((one) => one.kind === 'inProgress');
  const untold = people.filter((one) => one.kind !== 'inProgress');
  const delivered = first + arrived.length;
  const reached = delivered + marked.length;
  const drawn = [
    ...arrived,
    ...(inbox.smsFailed === true ? SMS_FAILED : []),
    ...(out.results?.reached ?? SO_FAR.done),
  ].slice(0, delivered);
  const reachedGroup: ReachGroup = {
    key: 'reached',
    name: MW.legendReached,
    people: drawn,
    count: delivered,
    more: delivered - drawn.length,
  };

  if (settled) {
    const more = count - first - cant.length;
    const kinds = KIND_ORDER.map((kind) => {
      const these = people.filter((one) => one.kind === kind);
      const extra = kind === 'none' ? more : 0;

      return {
        key: kind,
        name: legendWord(kind),
        people: these,
        count: these.length + extra,
        more: extra,
      };
    });
    const reach: Reach = {
      reached,
      of: count,
      seen: out.seen,
      parts: [
        { kind: 'reached', count: reached },
        ...kinds
          .filter((group) => group.count > 0)
          .map((group) => ({ kind: group.key, count: group.count })),
      ],
    };

    return {
      reach,
      line: reachLine(reach),
      groups: [...kinds, told, reachedGroup],
      waiting,
      waitingCount: waiting.length + more,
    };
  }

  const marks = inbox.marked[at] ?? [];
  const left = drawnProgress.filter((one) => !marks.includes(one.id));
  const progress = [...left, ...sent];
  const inProgress = going - (drawnProgress.length - left.length) + sent.length;

  return {
    reach: {
      reached,
      of: count,
      seen: out.seen,
      parts: [
        { kind: 'reached', count: reached },
        { kind: 'inProgress', count: inProgress },
        ...(untold.length > 0 ? [{ kind: 'cant' as const, count: untold.length }] : []),
      ],
    },
    line: [
      many('inProgressCount', inProgress),
      ...(untold.length > 0 ? [many('cantBeToldCount', untold.length)] : []),
    ].join(' · '),
    groups: [
      {
        key: 'inProgress',
        name: MW.legendInProgress,
        people: progress,
        count: inProgress,
        more: inProgress - progress.length,
      },
      { key: 'cant', name: MW.legendCantBeTold, people: untold, count: untold.length, more: 0 },
      told,
      reachedGroup,
    ],
    waiting,
  };
}

export function markedLine(): Line {
  return {
    mark: 'delivered',
    word: filled(MW.markedToldLine, { who: READER, when: SENT_AGAIN_AT }),
  };
}

function pageOnlyWho(inbox: Inbox, at: MarksAt, groups: readonly Group[]): Who {
  const of = countOf(outAt(inbox, at)?.to ?? COMING, groups) ?? 0;
  const marks = inbox.marked[at] ?? [];
  const resent = inbox.resent?.[at];
  const drawn = PAGE_ONLY.slice(0, of).map((one) =>
    pageOnlyNow(
      one,
      resent?.people[one.id],
      textedIn(inbox, at, one.id),
      resent?.whatsAppHeld?.includes(one.id),
    ),
  );
  const people = drawn.filter((one) => !marks.includes(one.id));
  const marked = marks
    .flatMap((id) => drawn.filter((one) => one.id === id))
    .map(({ updated: _updated, offer: _offer, ...one }) => ({
      ...one,
      lines: [...(one.kind === 'pageOnly' ? [] : one.lines), markedLine()],
      fixes: [],
    }));
  const more = Math.max(0, of - drawn.length);
  const moreTold = resent?.more === true ? more : 0;
  const counted: Partial<Record<Kind, number>> = {
    inProgress: moreTold,
    pageOnly: more - moreTold,
  };
  const kinds = KIND_ORDER.map((kind) => {
    const these = people.filter((one) => one.kind === kind);
    const count = these.length + (counted[kind] ?? 0);

    return { key: kind, name: legendWord(kind), people: these, count, more: count - these.length };
  });
  const reach: Reach = {
    reached: marked.length,
    of,
    seen: 0,
    parts: [
      { kind: 'reached', count: marked.length },
      ...kinds
        .filter((group) => group.count > 0)
        .map((group) => ({ kind: group.key, count: group.count })),
    ],
  };
  const waiting = people.filter((one) => one.kind === 'pageOnly');

  return {
    reach,
    line: countedOf(reach).join(' · '),
    groups: [
      ...kinds,
      { key: 'told', name: MW.markedAsTold, people: marked, count: marked.length, more: 0 },
      { key: 'reached', name: MW.legendReached, people: [], count: 0, more: 0 },
    ],
    waiting,
    waitingCount: waiting.length + more - moreTold,
  };
}

const isNotReachedNoEmail = (line: Line): boolean =>
  line.word === MW.notReachedWord && line.why === MW.noEmail;

/** A channel's line in place of the one it went on before, or first when it had none (sc-3966: replaced once it is sent again). */
function sentInPlace(lines: readonly Line[], channel: string, sent: Line): readonly Line[] {
  const at = lines.findIndex((line) => line.word.startsWith(`${channel} · `));

  return at < 0 ? [sent, ...lines] : lines.map((line, index) => (index === at ? sent : line));
}

/** One of Before you come's guests as what went since leaves them: Not reached only while nothing has (sc-4329, Decided 24 Oct), then "No email address" alone as a manual row reads, an email sent in its place, and each text or WhatsApp over the line it went on before. */
function beforeNow(one: Unreached, inbox: Inbox, thread: ConvoId): Unreached {
  const saved = savedOn(inbox, one.id, thread);
  const texted = textedIn(inbox, thread, one.id);
  const resent = inbox.resent?.[thread];
  const whatsApp = resent?.people[one.id]?.whatsApp === true;
  const whatsAppHeld = whatsApp && resent?.whatsAppHeld?.includes(one.id) === true;
  const emailed = saved.length > 0 && saved.every((update) => update.sent);

  if (texted == null && !whatsApp && !emailed) {
    if (inbox.beforeOff?.known !== true) return offeredTell(offeredSms(updatedPerson(one, saved)));
    const unsent = saved.map((update) => ({ ...update, later: true }));
    const now = offeredTell(updatedPerson(one, unsent));

    return { ...now, fixes: now.fixes.filter((fix) => fix !== 'trySms') };
  }

  const settled = one.lines.map((line) =>
    isNotReachedNoEmail(line) ? { mark: 'none' as const, word: MW.noEmail } : line,
  );
  const emailedLines = emailed ? saved.reduce(sentOver, settled) : settled;
  const textedLines =
    texted == null ? emailedLines : sentInPlace(emailedLines, MW.sms, TEXTED_LINE[texted]);
  const lines = whatsApp
    ? sentInPlace(textedLines, MW.whatsApp, whatsAppHeld ? WHATSAPP_HELD : RESENT_LINE.whatsApp)
    : textedLines;
  const going = emailed || texted === 'sent' || texted === 'waiting' || (whatsApp && !whatsAppHeld);

  return offeredTell({
    ...one,
    kind: going ? 'inProgress' : 'held',
    lines,
    fixes: ['toldInPerson'],
  });
}

/** Before you come resends to none on their way, in progress or held for credits, and to none it was too late for, as it is never sent once the event has started. */
const BEFORE_NOT_RESENT: readonly Kind[] = ['inProgress', 'held', 'notSent'];

/** The day's Before you come (sc-4329) as sc-3966 lists any send, so its rows take the same actions by the same rules (sc-159881). */
function beforeWho(inbox: Inbox, thread: ConvoId): Who {
  const sent = BEFORE_SENT[inbox.autoBefore ?? 'beforeSentEmailOnly'];
  const marks = inbox.marked[thread] ?? [];
  const mine = (one: Unreached) => beforeNow(one, inbox, thread);
  const people = sent.unreached.filter((one) => !marks.includes(one.id)).map(mine);
  const marked = marks
    .flatMap((id) => sent.unreached.filter((one) => one.id === id))
    .map(mine)
    .map(({ updated: _updated, offer: _offer, ...one }) => ({
      ...one,
      lines: [...one.lines, markedLine()],
      fixes: [],
    }));
  const reach = reachFrom(BEFORE_COMING.length, 0, people);

  return {
    reach,
    line: reachLine(reach, filled(MW.reached, { count: reach.reached, total: reach.of })),
    groups: [
      ...KIND_ORDER.map((kind) => {
        const these = people.filter((one) => one.kind === kind);

        return { key: kind, name: legendWord(kind), people: these, count: these.length, more: 0 };
      }),
      { key: 'told', name: MW.markedAsTold, people: marked, count: marked.length, more: 0 },
      {
        key: 'reached',
        name: MW.legendReached,
        people: sent.reached,
        count: sent.reached.length,
        more: 0,
      },
    ],
    waiting:
      inbox.beforeOff?.known === true
        ? []
        : people.filter((one) => !BEFORE_NOT_RESENT.includes(one.kind)),
  };
}

/** The API's 409 on a send of Before you come while it is off (sc-172092): nothing sent or charged, and the page now knows. */
export const offRefuses = (inbox: Inbox, thread: ConvoId): boolean =>
  openOf(inbox, thread) === 'before' && inbox.beforeOff != null;

/** Who it reached for one message: its summary, its groups in Everyone's order, and who a resend is for; `groups` are the event's own. */
export function whoOf(
  inbox: Inbox,
  of: ReachedOf,
  thread: ConvoId,
  groups: readonly Group[],
  at: MarksAt = marksAt(inbox, thread, of),
): Who {
  if (of === 'receipts') return receiptsWho();
  if (of === 'before') return beforeWho(inbox, thread);
  if (of === 'pageOnly') return pageOnlyWho(inbox, at, groups);
  if (of === 'cannotText') return cannotTextWho(inbox, at);
  if (of === 'whatsAppInvite' || of === 'whatsAppInviteNoSms')
    return whatsAppInviteWho(of === 'whatsAppInvite');

  if (of === 'new') return sentWho(inbox, at, groups);

  const base = baseOf(of);
  const { people, marked, arrived, told } = nowOf(inbox, at, base);
  const waiting = people.filter((one) => one.kind !== 'inProgress' && one.kind !== 'held');
  const sched = of === 'sched' ? inbox.scheds.find((one) => one.id === thread) : undefined;

  if (sched != null) {
    const { reached, of: total } = schedReach(sched, groups, marked.length + arrived.length);
    const progress = people.filter((one) => one.kind === 'inProgress');
    const reach: Reach = {
      reached,
      of: total,
      seen: SCHED_SEEN,
      parts: [
        { kind: 'reached', count: reached },
        ...(progress.length > 0 ? [{ kind: 'inProgress' as const, count: progress.length }] : []),
        ...(waiting.length > 0 ? [{ kind: 'cant' as const, count: waiting.length }] : []),
      ],
    };
    const delivered = reached - marked.length;
    const drawn = [...arrived, ...schedReached(sched)];

    return {
      reach,
      line: [
        ...(progress.length > 0 ? [many('inProgressCount', progress.length)] : []),
        ...(waiting.length > 0 ? [many('cantBeToldCount', waiting.length)] : []),
      ].join(' · '),
      groups: [
        {
          key: 'inProgress',
          name: MW.legendInProgress,
          people: progress,
          count: progress.length,
          more: 0,
        },
        { key: 'cant', name: MW.legendCantBeTold, people: waiting, count: waiting.length, more: 0 },
        told,
        {
          key: 'reached',
          name: MW.legendReached,
          people: drawn,
          count: delivered,
          more: delivered - drawn.length,
        },
      ],
      waiting,
    };
  }

  const reach =
    of === 'invite'
      ? reachFrom(INVITE_REACH.of, INVITE_REACH.seen, people)
      : parkingReach(inbox, people);
  const delivered = reach.reached - marked.length;
  const drawn = [
    ...arrived,
    ...(of === 'invite' ? INVITE_REACHED : of === 'reasons' ? REASONS_REACHED : PARKING_REACHED),
  ];

  return {
    reach,
    line: reachLine(reach),
    groups: [
      ...KIND_ORDER.map((kind) => {
        const these = people.filter((one) => one.kind === kind);

        return { key: kind, name: legendWord(kind), people: these, count: these.length, more: 0 };
      }),
      told,
      {
        key: 'reached',
        name: MW.legendReached,
        people: drawn,
        count: delivered,
        more: delivered - drawn.length,
      },
    ],
    waiting,
  };
}

function isNotReached(group: ReachGroup): boolean {
  return group.key !== 'told' && group.key !== 'reached' && group.key !== 'whatsApp';
}

export interface ShowItem {
  key: Show;
  word: string;
  count: number;
}

/** The Filter's choices, each counted: Everyone, Not reached, each group there is, Reached and Marked as told. */
export function showItems(who: Who): readonly ShowItem[] {
  const groups = who.groups.filter(isNotReached);

  return [
    { key: 'everyone', word: MW.everyone, count: who.reach.of },
    {
      key: 'notReached',
      word: MW.notReachedWord,
      count: groups.reduce((sum, group) => sum + group.count, 0),
    },
    ...groups
      .filter((group) => group.count > 0)
      .map((group) => ({ key: group.key as Kind, word: group.name, count: group.count })),
    { key: 'reached', word: MW.legendReached, count: who.reach.reached },
    {
      key: 'told',
      word: MW.markedAsTold,
      count: who.groups.find((group) => group.key === 'told')?.count ?? 0,
    },
  ];
}

export const EMPTY_LINE: Partial<Record<Show, string>> = {
  notReached: MW.nobodyLeft,
  reached: MW.nobodyReached,
  told: MW.nobodyMarked,
};

const ALWAYS: readonly Show[] = ['everyone', 'notReached', 'reached', 'told'];

/** The one time the Filter moves on its own (sc-3966's AC): a group offered only while it has someone, left with nobody, gives way to Not reached, or to Everyone once nobody is left not reached. */
export function showAfter(who: Who, show: Show): Show {
  const items = showItems(who);

  if (ALWAYS.includes(show) || items.some((item) => item.key === show)) return show;

  return (items.find((item) => item.key === 'notReached')?.count ?? 0) > 0
    ? 'notReached'
    : 'everyone';
}

export function shownOf(
  who: Who,
  show: Show,
): { heading: string; groups: readonly ReachGroup[]; empty: string | null } {
  const item = showItems(who).find((one) => one.key === show);
  const count = item?.count ?? 0;
  const heading =
    show === 'notReached'
      ? filled(MW.notReached, { count })
      : `${item?.word ?? legendWord(show as Kind)} · ${count}`;
  const groups = who.groups.filter((group) => {
    switch (show) {
      case 'everyone':
        return group.count > 0;
      case 'notReached':
        return isNotReached(group) && group.count > 0;
      default:
        return group.key === show;
    }
  });
  const empty = groups.every((group) => group.count === 0) ? (EMPTY_LINE[show] ?? null) : null;

  return { heading, groups, empty };
}

const EMAIL_NOW: readonly string[] = ['yuki'];
const TEXT_NOW: readonly string[] = ['amaka', 'priyanka'];
const STILL_FIRST: readonly string[] = ['joaquin', 'sophie'];

export interface ResendCheck {
  waiting: number;
  count: number;
  inProgress: number;
  held: number;
  unconfirmed: number;
  still: number;
  cant: readonly string[];
  credits: number;
  whatsAppCredits: number;
  /** Those it texts, which wait while there are no credits; whoever WhatsApp tells is not texted too (sc-3954). */
  texts: number;
  whatsApps: number;
}

function tellableOf(
  inbox: Inbox,
  waiting: readonly Unreached[],
  at: MarksAt,
  ticks: Ticks,
  of: ReachedOf,
) {
  const sampled = of === 'parking' || of === 'new';
  const unsent = (id: string) => savedOn(inbox, id, at).filter((one) => !one.sent);
  const byPhone = (one: Unreached) =>
    (of === 'cannotText' &&
      one.fixes.includes('trySms') &&
      recoveryOf(inbox, at, one.id)?.shut == null) ||
    ((of === 'reasons' || of === 'before') && one.phone != null && one.phone.stopped !== true);
  const byEmail = (one: Unreached) =>
    (sampled && EMAIL_NOW.includes(one.id)) ||
    (of === 'cannotText' && pickedOf([one.id]).some((it) => it.flag == null && !it.bounces)) ||
    unsent(one.id).some((update) => update.fix !== 'addPhone');
  const newPhone = (one: Unreached) => unsent(one.id).some((update) => update.fix === 'addPhone');
  const byText = (one: Unreached) =>
    (sampled && TEXT_NOW.includes(one.id)) || byPhone(one) || newPhone(one);
  const byWhatsApp = (one: Unreached) => ticks.whatsApp && agreedWhatsApp(one.id);
  const tellable = waiting.filter(
    (one) => (ticks.email && byEmail(one)) || (ticks.sms && byText(one)) || byWhatsApp(one),
  );

  return {
    tellable,
    emailed: ticks.email ? tellable.filter(byEmail) : [],
    texted: ticks.sms
      ? tellable.filter(
          (one) =>
            !byWhatsApp(one) && (one.kind === 'notConfirmed' || byPhone(one) || newPhone(one)),
        )
      : [],
    whatsApped: tellable.filter(byWhatsApp),
    byPhone,
    newPhone,
  };
}

function pageOnlyResend(inbox: Inbox, who: Who, ticks: Ticks): ResendCheck {
  const countIn = (key: ReachGroup['key']) =>
    who.groups.find((group) => group.key === key)?.count ?? 0;
  const by = (one: Unreached) => pageOnlyBy(one, ticks);
  const saved = who.waiting.map((one) => pageOnlySaved(one, inbox.updates[one.id]));
  const tellable = saved.filter((one) => channelsOf(by(one)).length > 0);
  const still = saved.filter((one) => !tellable.includes(one));
  const waiting = who.waitingCount ?? who.waiting.length;
  const more = waiting - who.waiting.length;
  const moreTold = ticks.email ? more : 0;
  const texted = tellable.filter((one) => by(one).sms);
  const whatsApped = tellable.filter((one) => by(one).whatsApp);
  const whatsAppCredits = whatsAppCreditsFor(whatsApped.map((one) => one.id));

  return {
    waiting,
    count: tellable.length + moreTold,
    inProgress: countIn('inProgress'),
    held: countIn('held'),
    unconfirmed: 0,
    still: still.length + more - moreTold,
    cant: still.map((one) => [one.name, ...pageOnlyWhy(one, ticks)].join(' · ')),
    credits: texted.reduce((sum, one) => sum + (one.phone?.perPart ?? 1), 0) + whatsAppCredits,
    whatsAppCredits,
    texts: texted.length,
    whatsApps: whatsApped.length,
  };
}

/** A resend's check, from Who it reached as it is now: who can be told again, and who still can't. */
export function resendOf(
  inbox: Inbox,
  thread: ConvoId,
  ticks: Ticks,
  groups: readonly Group[],
  of: ReachedOf = openOf(inbox, thread),
): ResendCheck {
  const who = whoOf(inbox, of, thread, groups);

  if (of === 'pageOnly') return pageOnlyResend(inbox, who, ticks);

  const { waiting, groups: listed } = who;
  const countIn = (key: ReachGroup['key']) => listed.find((group) => group.key === key)?.count ?? 0;
  const { tellable, texted, whatsApped, byPhone } = tellableOf(
    inbox,
    waiting,
    marksAt(inbox, thread, of),
    ticks,
    of,
  );
  const still = waiting.filter((one) => !tellable.includes(one));
  const shown =
    of === 'parking'
      ? [
          ...STILL_FIRST.flatMap((id) => still.filter((one) => one.id === id)),
          ...still.filter((one) => !STILL_FIRST.includes(one.id)),
        ].slice(0, 2)
      : still;
  const more = (who.waitingCount ?? waiting.length) - waiting.length;
  const whatsAppCredits = whatsAppCreditsFor(whatsApped.map((one) => one.id));

  return {
    waiting: waiting.length + more,
    count: tellable.length,
    inProgress: countIn('inProgress'),
    held: countIn('held'),
    unconfirmed: tellable.filter((one) => one.kind === 'notConfirmed').length,
    still: still.length + more,
    cant: shown.map((one) => [one.name, ...whyOnTicks(one, ticks, of !== 'before')].join(' · ')),
    credits:
      texted.reduce((sum, one) => sum + (byPhone(one) ? (one.phone?.perPart ?? 1) : 1), 0) +
      whatsAppCredits,
    whatsAppCredits,
    texts: texted.length,
    whatsApps: whatsApped.length,
  };
}

export type Stage = 'countdown' | 'unconfirmed' | 'sending' | 'sent' | 'failed';

export interface Out {
  thread: ConvoId;
  subject: string;
  body: readonly Segment[];
  to: Audience;
  ticks: Ticks;
  stage: Stage;
  left: number;
  at: string;
  seen: number;
  soFar?: number;
  /** A mid-send snapshot a `?state=` opens on: it stays sending, so its row and Who it reached keep one count and both keep "so far" (qa #195698). */
  midSend?: true;
  /** Sent after sending live: its handoff has ended and its count stays where it was, without "so far", as the product's does (pm, 19 Dec; qa #195698). */
  handedOff?: true;
  /** An invitation from the composer (sc-3971): Soirely's card, the hosts' note, and whom it went to. */
  invite?: InviteOut;
  change?: ChangeOut;
  heldAfterSend?: HeldAfterSend;
  /** sc-134174: the Cancel did not stop it; said under its bubble until the next send. */
  notCancelled?: NotCancelled | undefined;
  /** sc-178356: a follow-up goes only to the first message's guests still on the list. */
  listed?: number | undefined;
  /** sc-134137: Cancel pressed and on its way; the countdown holds at its number until Soirely answers. Each hold has its own number, so each gets its own answer. */
  holding?: number;
  /** sc-203924: what Soirely says of its Cancel once the ten seconds and the browser's wait are both over. */
  settles?: Settles;
  /** Kept here, so leaving Messages and coming back does not say it again. */
  unconfirmedSaid?: true;
  nth?: number;
  results?: Results;
  gained?: number;
  /** The countries Soirely could not text when it went, and those Twilio then refused (sc-201616). */
  closed?: Closed | undefined;
  smsRefused?: Closed | undefined;
  since?: Since | undefined;
  hour?: Hour | undefined;
  /** sc-134137: a Send or Schedule that failed after a Cancel closed its check; said under its own bubble, the box left as it is. */
  notSent?: NotSentOut | undefined;
}

export interface NotSentOut {
  why: 'offline' | 'refused';
  at?: { day: string; time: string };
  waiting?: boolean;
  again?: 'offline' | 'refused';
}

export interface Results {
  unreached: readonly Unreached[];
  reached: readonly Unreached[];
}

export interface ChangeOut {
  items: readonly string[];
  /** Who it went to, by kind, in place of the To line (sc-4330, pm on #178572). */
  to: string;
  /** The same audience without its To, for the follow-up's locked chip (pm on #198276). */
  chip: string;
  /** The guest's email subject, by kind, as the opened card's title (sc-4330, ux on #179093). */
  subject: string;
  lines: readonly string[];
  count: number;
  reached: number;
  channels: readonly Channel[];
  /** sc-4330 (#179094): its one guest has since been removed or erased. */
  gone?: boolean;
  /** Each item's guests at send time, in the items' order, when they differ (sc-183315); null where an older receipt kept no count. */
  audiences?: readonly (number | null)[];
}

export interface Draft {
  thread: ConvoId;
  to: Audience;
  ticks: Ticks;
  subject: string;
  body: readonly Segment[];
  step: 'write' | 'preview' | 'check';
  seed: number;
  openTo?: boolean;
  opens?: 'insert' | 'previewAs' | 'filling' | 'failed' | undefined;
  previewAs?: PersonId;
  /** The preview answers 404 for them: removed from the guest list while the host writes, or a companion. */
  gone?: readonly PersonId[];
  /** Out of Preview as, once the preview found they are no longer a guest. */
  dropped?: readonly PersonId[];
  /** The one the status line names, until the host picks someone or closes the preview. */
  goneSaid?: PersonId | undefined;
  /** Nobody was left in Preview as: Preview is not offered while To is this one. */
  nobodyLeft?: { name: string; to: Audience };
  /** The confirmed Send was answered that this To reaches nobody, so nothing went (sc-203614). */
  foundNobody?: Audience;
  /** sc-182975: the guest list did not load, and this many more Try agains fail too. */
  listFails?: number | undefined;
  seeAll?: boolean;
  hour?: Hour | undefined;
  /** The countries Soirely cannot text, and what they are by the time Send reaches it (sc-201616). */
  closed?: Closed | undefined;
  closes?: Closed | undefined;
  /** An invitation refused as Send was pressed: its last route had closed. */
  shut?: boolean | undefined;
  invite?: InviteDraft;
  follows?: number | undefined;
  /** A change's follow-up: its locked chip beside To, since a change's audience is no To group (pm on #198276). */
  followTo?: string | undefined;
  /** sc-178356: the first message's guests still on the list, whom this follow-up goes to. */
  listed?: number | undefined;
  /** Under a change, those among `listed` the change could not tell, which its follow-up's check keeps untold (lead on #7940). */
  followCannot?: number | undefined;
  /** sc-134137: Send to {count} people pressed and Soirely not yet answered, or why it was not sent. */
  going?: 'waiting' | 'offline' | 'refused' | undefined;
  /** sc-3981: who Send reminder left out, said while To is still the guests it chose. */
  leftOut?: LeftOut & { to: Audience };
  /** sc-216604: opened by Write to them, and the See picks list ‹ See picks goes back to. */
  from?: string;
  /** ux #172989 on sc-172489: a New whose Cancel was answered while the host was elsewhere; its row reads Cancelled until it is opened. */
  cancelled?: { at: string } | undefined;
  /** sc-173263: a Cancelled row the host opened and left waits untagged, and still opens with the cancelled line. */
  wasCancelled?: boolean;
  /** sc-187954: the refused follow-up given back by Undo elsewhere; its count line is the field's description. */
  restored?: boolean;
}

export interface Sched {
  id: ConvoId;
  subject: string;
  body: readonly Segment[];
  to: Audience;
  ticks: Ticks;
  day: string;
  time: string;
  cancelledAt: string | null;
  cancelledBy?: string;
  outcome?: 'sent' | 'tooLate';
  /** sc-3963: its event is paused, so it waits whichever side of its time it is. */
  paused?: boolean;
  /** sc-3963: Soirely cancelled it because its event finished first. */
  finished?: boolean;
  /** sc-156159: Soirely cancelled it when it stopped the organisation's messages. */
  stopped?: boolean;
}

export interface Answer {
  text: string;
  at: string;
  stage: 'sending' | 'told' | 'seen';
  seen?: string;
  /** The channel Soirely's notice went by, when it was not the guest's own. */
  by?: Channel;
  /** A notice held for credits, or one that waited and could not go. */
  notice?: 'held' | 'tooLate';
  /** sc-3976: the notice refused on its channel, with Who it reached's reason, or waiting for quiet hours to end. */
  refused?: { reason: string; mark: Delivery };
  waits?: string;
  /** No channel could tell them: the answer is on their page with no notice line. */
  untold?: boolean;
}

export type ReachedOf =
  | 'parking'
  | 'reasons'
  | 'invite'
  | 'receipts'
  | 'new'
  | 'pageOnly'
  | 'sched'
  | 'stopped'
  | 'before'
  | 'cannotText'
  | WhatsAppInviteOf;

export function inDraft(inbox: Inbox): boolean {
  const pane = inbox.pane;

  if (pane.kind === 'idle') return false;
  return pane.kind !== 'convo' || pane.id === inbox.draft?.thread;
}

export type Pane =
  | { kind: 'idle' }
  | { kind: 'convo'; id: ConvoId }
  | { kind: 'compose' }
  | { kind: 'reached'; of: ReachedOf; thread: ConvoId; at?: MarksAt | undefined };

/** sc-219127: the moved date or dates a Coming guest is asked about. */
export type AskedDates = 'date' | 'dates';

export interface Told {
  item: string;
  line: string;
  asked?: AskedDates;
  venue?: boolean;
  kind?: TellKind;
  field?: Field;
  /** The one guest it goes to, for Replace link. */
  name?: string;
  /** The guests this change is for, when a send's changes go to different guests (sc-183315). */
  guests?: readonly string[];
}

export interface Inbox {
  loading: boolean;
  present: readonly ConvoId[];
  done: readonly ConvoId[];
  doneAt: Partial<Record<ConvoId, string>>;
  answers: Partial<Record<GuestId | 'unknown', readonly Answer[]>>;
  /** What is typed and not sent in each guest's reply box, kept while the host is elsewhere. */
  replies?: Readonly<Record<string, string>>;
  /** sc-3976 (Decided, 17 Dec): guests whose latest message is answered; they sit in Done with neither Mark as done nor Mark as waiting until they write again. */
  answered?: readonly GuestId[];
  /** Answered guests who have written again since: how many answers their new message comes after. */
  wroteAgain?: Partial<Record<GuestId, number>>;
  balance: number;
  /** `noticeNotSent`: Lucía's earlier question, whose answer's notice was held 48 hours for credits. */
  heldTooLong?: boolean;
  arrived: ConvoId | null;
  /** The arrived row's wash and its "now"; the settle clears only this, so the row keeps its place and time. */
  fresh: ConvoId | null;
  matched: string | null;
  pane: Pane;
  draft: Draft | null;
  /** Each New left while Soirely answered its Send or after it was refused, and a box displaced by one: each keeps its own row. */
  asides?: readonly Draft[];
  /** What Soirely answers a New set aside, by its thread; with none, it goes. */
  asideFails?: Partial<Record<ConvoId, 'offline' | 'refused'>>;
  cancelled: boolean;
  /** sc-178072: the Send or Later… that failed while a Cancel was held, said beside the cancelled line once the Cancel answers. */
  failedBeside?: NotSentOut | undefined;
  outs: readonly Out[];
  scheds: readonly Sched[];
  unreached: readonly Unreached[];
  /** Keyed by guest id: the addresses Who it reached saved for each guest, seen by every message. */
  updates: Readonly<Record<string, readonly Update[]>>;
  marked: Readonly<Partial<Record<MarksAt, readonly string[]>>>;
  resend: {
    thread: ConvoId;
    ticks: Ticks;
    of?: ReachedOf;
    at?: MarksAt;
    edge?: ShortWindowEdge;
  } | null;
  untold: readonly Told[];
  toldAs?: SampleEvent | null;
  /** sc-3978: who stopped each guest writing from their page, and when. */
  stopped?: Partial<Record<GuestId, Stop>>;
  /** `reachedSmsFailed`: the just-sent message's texts that failed, each with its provider's reason (sc-3946). */
  smsFailed?: boolean;
  /** sc-3976: the open state's facts about one guest's notice and conversation. */
  notice?: NoticeCase;
  /** sc-46343: one guest's taps on the WhatsApp invitation's answer buttons. */
  tap?: TapCase;
  /** Parking told by Email only, with every reason sc-3942 words (sc-3966's `reasons`). */
  reasons?: boolean;
  /** sc-156159's `stoppedCaught`: Parking went by WhatsApp as well, so Liam's caught WhatsApp message is one it sent. */
  stoppedCaught?: boolean;
  texted?: Readonly<Record<string, Texted>>;
  resent?: Readonly<Partial<Record<MarksAt, Resent>>>;
  landed?: Readonly<Partial<Record<MarksAt, readonly string[]>>>;
  quietText?: boolean;
  /** sc-112821: the day's Reminders to answer went by email and by SMS, each guest on their invitation's channels. */
  autoBoth?: boolean;
  /** sc-181859: the day's Reminders to answer went by WhatsApp too, its setting on. */
  autoWhatsApp?: boolean;
  autoBefore?: BeforeSentKey;
  /** sc-174692: every guest the invitation went to has since been removed or erased, so it counts nobody. */
  inviteGone?: boolean;
  /** sc-178356: how many of the guests Parking went to have since been removed or erased; a follow-up goes to the rest. */
  parkingGone?: number;
  /** sc-184409: Parking's last guest is removed in another session as this press reaches Soirely: Send, or the check's Send. */
  parkingLast?: 'send' | 'check' | undefined;
  /** sc-184409: the follow-up Soirely refused because nobody was left, kept as typed under the refusal. */
  followRefused?: { text: string } | undefined;
  /** sc-187954: Undo in another session brings Parking's last guest back while the refusal shows. */
  parkingBack?: boolean | undefined;
  /** sc-156159: whether the organisation's messages are stopped and the page knows, held here so every pane reads it. */
  halt?: Halt;
  /** sc-156159: where Send was last refused for the stop, and how many times, so each press reads out again. */
  refused?: { at: string; count: number } | undefined;
  /** sc-172489: a follow-up being written, kept in its own conversation's box while the host is elsewhere. */
  followUps?: readonly Draft[] | undefined;
  /** sc-172092: Before you come switched off after its send, and whether the page knows yet; a check opened before it learns of it at its Send's 409. */
  beforeOff?: { known: boolean };
}

export interface Resent {
  people: Readonly<Record<string, Ticks>>;
  more: boolean;
  whatsAppHeld?: readonly string[];
  textHeld?: readonly string[];
}

export const TICKS: Ticks = { email: true, sms: true, whatsApp: false };
const ALL_TICKED: Ticks = { email: true, sms: true, whatsApp: true };

/** The channels a conversation's message went on: a sample's own, never its follow-up's, the first send's, or a scheduled message's own. */
export function wentOnOf(inbox: Inbox, thread: ConvoId): Ticks {
  if (thread === 'receipts') return RECEIPTS.ticks;
  if (thread === 'auto' && inbox.autoBefore != null)
    return inbox.autoBefore === 'beforeSentEmailOnly'
      ? EMAIL_ONLY
      : { email: true, sms: true, whatsApp: true };
  if (thread === 'parking' && inbox.reasons === true) return EMAIL_ONLY;
  if (thread === 'parking' && inbox.stoppedCaught === true) return ALL_TICKED;
  if (isFixedThread(thread)) return TICKS;

  return (
    outsIn(inbox, thread)[0]?.ticks ?? inbox.scheds.find((one) => one.id === thread)?.ticks ?? TICKS
  );
}

export function resendTicksOf(
  inbox: Inbox,
  thread: ConvoId,
  of: ReachedOf = openOf(inbox, thread),
): Ticks {
  const went = outAt(inbox, marksAt(inbox, thread, of))?.ticks ?? wentOnOf(inbox, thread);

  return channelsOf(went).length === 0 || of === 'pageOnly' ? EMAIL_ONLY : went;
}

function textedAt(thread: MarksAt, id: string): string {
  return `${thread}:${id}`;
}

export function textedIn(
  inbox: Pick<Inbox, 'texted'>,
  thread: MarksAt,
  id: string,
): Texted | undefined {
  return inbox.texted?.[textedAt(thread, id)];
}

const ALL: readonly ConvoId[] = [
  'ines',
  'lucia',
  'kwame',
  'unknown',
  'parking',
  'sched',
  'marta',
  'invite',
];

export const SCHEDULED: Sched = {
  id: 'sched',
  subject: 'On the day: where to find us',
  body: greeted(
    ', we start at 18:00 at The Landmark, 222 Marylebone Road. The doors open at 17:30.',
  ),
  to: COMING,
  ticks: TICKS,
  day: '2026-11-05',
  time: '09:00',
  cancelledAt: null,
};

/** sc-156159: a waiting message Soirely cancelled whole when it stopped Ire Events' messages. */
export const STOPPED_CAUGHT = { cancelledAt: '09:20', cancelledBy: 'Soirely', stopped: true };

export const STOPPED_SCHED: Sched = { ...SCHEDULED, ...STOPPED_CAUGHT };

/** The stop cancels every message still waiting, so the page shows it caught as soon as it learns of the stop. */
function caughtIfWaiting(one: Sched): Sched {
  return one.cancelledAt == null && one.outcome == null ? { ...one, ...STOPPED_CAUGHT } : one;
}

/** sc-3963's waits and endings, as Messaging-B-Phone-More-2 draws them: paused before its time and after it, cancelled when the event finished, and too late 48 hours on. */
export function schedOf(
  state:
    | 'scheduledPaused'
    | 'scheduledPausedEdit'
    | 'scheduledPausedLate'
    | 'scheduledFinished'
    | 'scheduledTooLate',
): Sched {
  switch (state) {
    case 'scheduledPausedLate':
      return { ...SCHEDULED, paused: true, day: '2026-11-03', time: '08:00' };
    case 'scheduledFinished':
      return { ...SCHEDULED, cancelledAt: '09:30', cancelledBy: 'Soirely', finished: true };
    case 'scheduledTooLate':
      return { ...SCHEDULED, day: '2026-10-31', outcome: 'tooLate' };
    default:
      return { ...SCHEDULED, paused: true };
  }
}

export function isNew(id: ConvoId): boolean {
  return id.startsWith('new');
}

export function isChange(id: ConvoId): boolean {
  return id.startsWith('change');
}

export function changeTitle(change: ChangeOut): string {
  const [one] = change.items;

  return change.items.length === 1 && one != null
    ? filled(MW.changeOne, { what: one })
    : filled(MW.changeMany, { count: change.items.length });
}

export function isSched(id: ConvoId): boolean {
  return id.startsWith('sched');
}

function nextId(taken: ReadonlySet<string>, stem: 'new' | 'sched' | 'change'): ConvoId {
  if (!taken.has(stem)) return stem;

  let n = 2;

  while (taken.has(`${stem}${n}`)) n += 1;

  return `${stem}${n}`;
}

export function freshId(inbox: Inbox): ConvoId {
  const taken = inbox.outs.map((out) => out.thread);

  return nextId(new Set([...taken, ...asidesOf(inbox).map((one) => one.thread)]), 'new');
}

export function asidesOf(inbox: Pick<Inbox, 'asides'>): readonly Draft[] {
  return inbox.asides ?? [];
}

export function asideOf(inbox: Pick<Inbox, 'asides'>, id: ConvoId): Draft | null {
  return asidesOf(inbox).find((one) => one.thread === id) ?? null;
}

export function dayWords(day: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

export function draftOf(
  to: Audience,
  step: Draft['step'] = 'write',
  full = true,
  thread: ConvoId = 'new',
): Draft {
  return {
    thread,
    to,
    ticks: TICKS,
    subject: full ? NEW_MESSAGE.subject : '',
    body: full ? NEW_MESSAGE.body : [],
    step,
    seed: 0,
  };
}

/** An invitation on the composer (sc-3971): Soirely's own words, a note for their page, Email and SMS. */
export function inviteDraftOf(to: Audience, thread: ConvoId = 'new'): Draft {
  return {
    ...draftOf(to, 'write', false, thread),
    ticks: INVITE_TICKS,
    invite: { note: '', again: false, wrong: false, pressed: false },
  };
}

/** The invitation's check, with Messages' own figures for whoever only it counts. */
export function inviteCheck(
  draft: Pick<Draft, 'to' | 'ticks' | 'invite' | 'closed' | 'hour'>,
  balance: number,
  groups: readonly Group[],
) {
  return inviteCheckOf(
    draft.to,
    draft.ticks,
    draft.invite?.again === true,
    figuresOf(draft.to, draft.ticks, draft.closed),
    balance,
    groups,
    draft.invite?.wa,
    draft.invite?.remindersSms === true,
    draft.invite?.remindersWhatsApp === true,
    draft.closed,
    draft.hour,
    draft.invite?.everyEmail === true,
  );
}

/** QA's edge case on sc-3942 (#93537): the longest Subject the API takes, with nowhere to break. */
export const UNBROKEN_SUBJECT = 'ThursdayDinnerAtTheWren'.repeat(7).slice(0, 150);

/** QA's edge case on sc-3942 (#94879): a message taller than the pane, well under the Message's 10,000. */
export const TALL_BODY = Array.from(
  { length: 24 },
  () =>
    'Thursday at 18:00 the ceremony begins at The Landmark; the doors open at 17:30, and the shuttle leaves Baker Street every fifteen minutes from 17:00.',
).join('\n\n');

const TALL: readonly Segment[] = [...NEW_MESSAGE.body, { kind: 'text', text: `\n\n${TALL_BODY}` }];

function outOf(stage: Stage, extra: Partial<Out> = {}): Out {
  return {
    thread: 'new',
    subject: NEW_MESSAGE.subject,
    body: NEW_MESSAGE.body,
    to: COMING,
    ticks: TICKS,
    stage,
    left: 10,
    at: NOW,
    seen: 3,
    ...extra,
  };
}

/** The message Who it reached opens on mid-send: still sending, its count so far the heading's (qa3 #195148, lead on PR #7832). */
const justSent = outOf('sending', { soFar: SO_FAR.reached, midSend: true });

function wall(iso: string, timeZone: string, parts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, ...parts }).format(new Date(iso));
}

function placeName(venue: SampleEvent['venue']): string {
  return venue == null ? '' : venue.name || (venue.address ?? '');
}

function venueTold(was: SampleEvent['venue'], now: SampleEvent['venue']): Told | null {
  const old = placeName(was);
  const is = placeName(now);

  if (old === '' && is === '') return null;
  if (old === '')
    return { field: 'venue', item: MW.newVenue, line: filled(MW.venueAdded, { new: is }) };
  if (is === '')
    return { field: 'venue', item: MW.venueToConfirm, line: filled(MW.venueGone, { old }) };
  if (was != null && now != null && was.name !== '' && was.name === now.name) {
    const address = now.address ?? '';

    if (address === '' || address === (was.address ?? '')) return null;
    if ((was.address ?? '') === '')
      return {
        field: 'venue',
        item: MW.itemAddressAdded,
        line: filled(MW.venueAt, { name: now.name, address }),
      };

    return {
      field: 'venue',
      item: MW.newAddress,
      line: filled(MW.venueMoved, { new: address, old: was.address ?? '' }),
    };
  }

  return old === is
    ? null
    : { field: 'venue', item: MW.newVenue, line: filled(MW.venueMoved, { new: is, old }) };
}

/** What a save changed that guests rely on (sc-4330): the event's days, the start time and the venue, each from what guests were last told. */
export function toldOf(was: SampleEvent, now: SampleEvent): Told[] {
  const day = (iso: string) =>
    wall(iso, now.timeZone, { weekday: 'short', month: 'short', day: 'numeric' });
  const days = (event: SampleEvent) => {
    const first = day(event.startsAt);
    const last = day(new Date(Date.parse(event.endsAt) - 1).toISOString());

    return first === last
      ? { words: first, several: false }
      : { words: `${first} – ${last}`, several: true };
  };
  const time = (iso: string) => writtenTime(iso, 'en-US', now.timeZone);
  const told: Told[] = [];
  const daysWere = days(was);
  const daysAre = days(now);

  if (daysWere.words !== daysAre.words)
    told.push({
      field: 'date',
      item: daysAre.several ? MW.newDates : MW.newDate,
      asked: daysAre.several ? 'dates' : 'date',
      line: filled(daysAre.several ? MW.datesMoved : MW.dateMoved, {
        new: daysAre.words,
        old: daysWere.words,
      }),
    });
  if (time(was.startsAt) !== time(now.startsAt))
    told.push({
      field: 'start',
      item: MW.newStartTime,
      line: filled(MW.startMoved, { new: time(now.startsAt), old: time(was.startsAt) }),
    });

  const venue = venueTold(was.venue, now.venue);
  const address = now.venue?.address ?? '';

  if (venue != null)
    told.push(address !== '' && !venue.line.includes(address) ? { ...venue, venue: true } : venue);

  return told;
}

export const STARTS_LATER: Told = {
  field: 'start',
  item: MW.newStartTime,
  line: filled(MW.startMoved, { new: writtenTime('17:30', 'en'), old: writtenTime('18:00', 'en') }),
};

export const ROSEWOOD = {
  name: 'Rosewood London',
  address: '252 High Holborn, London WC1V 7EN',
  city: 'London',
};

export const NEW_PLACE: Told = {
  field: 'venue',
  item: MW.newVenue,
  line: filled(MW.venueMoved, { new: ROSEWOOD.name, old: 'The Landmark' }),
  venue: true,
};

/** sc-183315's two-versus-three: three guests, the days for the first two, the venue for all three. */
export const MIXED_GUESTS = ['Lucía Ortega', 'Kwame Mensah', 'Inês Duarte'] as const;

export const DAY_LATER: Told = {
  field: 'date',
  item: MW.newDates,
  asked: 'dates',
  line: filled(MW.datesMoved, { new: 'Fri, Nov 6 – Sun, Nov 8', old: 'Thu, Nov 5 – Sat, Nov 7' }),
};

export const DAY_LATER_FOR_TWO: Told = { ...DAY_LATER, guests: MIXED_GUESTS.slice(0, 2) };
export const NEW_PLACE_FOR_ALL: Told = { ...NEW_PLACE, guests: MIXED_GUESTS };

/** Three guests: one by email and WhatsApp, one whose text waits for credits; each counted once per item. */
const MIXED_REACH = {
  count: 3,
  reached: 3,
  channels: ['email', 'sms', 'whatsApp'],
  note: '',
  audiences: [2, 3],
} as const;

const CHANGE_NOTE =
  'We have brought the start forward half an hour, so there is time for photographs before dinner. Dinner is still at 20:00.';

const CHANGE_REACH = {
  count: 130,
  reached: 128,
  channels: ['email', 'sms'],
  note: CHANGE_NOTE,
} as const;

/** A call-off goes to all guests, so it counts the whole list, as the app's demo does (lead on #7940). */
const CALL_OFF_REACH = { ...CHANGE_REACH, count: 142, reached: 133 } as const;

const ON_EVENT = { event: EVENT_NAME };

const CALLED_OFF: Told = {
  kind: 'callOff',
  item: MW.itemCalledOff,
  line: filled(MW.calledOffLine, ON_EVENT),
};

const ENDED_EARLY: Told = {
  kind: 'endNow',
  item: MW.itemEnded,
  line: filled(MW.endedLine, ON_EVENT),
};

const NEW_LINK: Told = {
  kind: 'link',
  name: 'Kwame Mensah',
  item: filled(MW.itemLink, { name: 'Kwame Mensah' }),
  line: filled(MW.linkLine, ON_EVENT),
};

const LINK_REACH = { count: 1, reached: 1, channels: ['email'], note: '' } as const;

/** Two guests with an email address and no mobile number: told by Email only (qa2's #185782). */
const EMAIL_REACH = { count: 2, reached: 2, channels: ['email'], note: CHANGE_NOTE } as const;
const SMS_REACH = { count: 2, reached: 2, channels: ['sms'], note: CHANGE_NOTE } as const;
/** An older notice whose recorded send cannot establish its channels. */
const NO_CHANNEL_REACH = { count: 130, reached: 128, channels: [], note: CHANGE_NOTE } as const;

/** A change's audience by kind: the row's To line, and the follow-up's locked chip, the same guests without the To (sc-4330, pm on #178572 and #198276). */
const CHANGE_AUDIENCES: Partial<Record<TellKind, { to: string; chip: string }>> = {
  callOff: { to: MW.toAll, chip: MW.allGuests },
  resume: { to: MW.changeToPaused, chip: MW.chipPaused },
  tables: { to: MW.changeToTables, chip: MW.chipTables },
  menu: { to: MW.changeToMenu, chip: MW.chipMenu },
};

const INVITED_AUDIENCE = { to: MW.changeToInvited, chip: MW.chipInvited };

export function changeAudienceOf(changes: readonly Told[]): { to: string; chip: string } {
  const kinds = [...new Set(changes.map((told) => told.kind ?? 'fields'))];
  const names = [...new Set(changes.map((told) => told.name))];
  const groups = new Set(changes.map((told) => told.guests?.join('|')));
  const [kind] = kinds;
  const [name] = names;

  if (kinds.length > 1 || names.length > 1 || groups.size > 1)
    return { to: MW.changeToEach, chip: MW.chipEach };
  if (name != null) return { to: filled(MW.changeToGuest, { name }), chip: name };

  return (kind == null ? undefined : CHANGE_AUDIENCES[kind]) ?? INVITED_AUDIENCE;
}

/** The locked chip under a sent change: its audience and the count still on the list, the audience alone at zero (pm on #198276). */
export function changeFollowChip(change: ChangeOut, left: number): string {
  return left === 0 ? change.chip : `${change.chip} · ${left}`;
}

const SUBJECT_OF: Record<TellKind, string> = {
  fields: MW.changedEvent,
  pause: MW.pausedEvent,
  resume: MW.resumedEvent,
  callOff: MW.calledOffEvent,
  endNow: MW.endedEvent,
  tables: MW.tablesEvent,
  menu: MW.menuEvent,
  link: MW.linkEvent,
};

/** The subject the guest's email had: one kind its own, field changes or several kinds `Changed:` (the API's change_notice.subject). */
export function changeSubjectOf(changes: readonly Told[]): string {
  const kinds = [...new Set(changes.map((told) => told.kind ?? 'fields'))];
  const [kind] = kinds;

  return filled(kinds.length === 1 && kind != null ? SUBJECT_OF[kind] : MW.changedEvent, {
    event: EVENT_NAME,
  });
}

/** sc-219127: the message as the guest gets it, the question last when a date in it moved. */
export function messageLines(changes: readonly Told[]): string[] {
  return [
    ...changes.map((told) => told.line),
    ...(changes.some((told) => told.asked != null) ? [MW.stillCome] : []),
  ];
}

/** What Send on Tell guests leaves in Messages (sc-4330): one row for the message, its reach and the hosts' note. */
export function changeOutOf(
  changes: readonly Told[],
  reach: {
    count: number;
    reached: number;
    channels: readonly Channel[];
    note: string;
    audiences?: readonly (number | null)[] | undefined;
  },
  thread: ConvoId = 'change',
  gone = false,
): Out {
  return {
    ...outOf('sent', {
      thread,
      subject: '',
      body: reach.note === '' ? [] : [{ kind: 'text', text: reach.note }],
      to: { kind: 'all' },
      ticks: {
        email: reach.channels.includes('email'),
        sms: reach.channels.includes('sms'),
        whatsApp: reach.channels.includes('whatsApp'),
      },
    }),
    change: {
      items: changes.map((told) => told.item),
      ...(gone ? { to: MW.changeToGone, chip: MW.chipGone } : changeAudienceOf(changes)),
      subject: changeSubjectOf(changes),
      ...(gone ? { gone } : {}),
      lines:
        reach.audiences == null
          ? messageLines(changes)
          : changes.map((told) => messageLines([told]).join(' ')),
      count: reach.count,
      reached: reach.reached,
      channels: reach.channels,
      ...(reach.audiences == null ? {} : { audiences: reach.audiences }),
    },
  };
}

export function changeId(inbox: Inbox): ConvoId {
  return nextId(new Set(inbox.outs.map((out) => out.thread)), 'change');
}

function compose(base: Inbox, to: Audience, step: Draft['step'], ticks: Ticks = TICKS): Inbox {
  return { ...base, pane: { kind: 'compose' }, draft: { ...draftOf(to, step), ticks } };
}

/** The composer after Send was pressed with fields that fail (sc-3942): nothing sent, every sentence shown. */
function refusedSeed(base: Inbox, state: Parameters<typeof refusalSeedOf>[0]): Inbox {
  const seed = refusalSeedOf(state);
  const draft = draftOf(seed.chooseNone ? CHOSE_NOBODY : COMING);
  const body: readonly Segment[] =
    seed.body === 'blank'
      ? []
      : seed.body === 'long'
        ? [...draft.body, { kind: 'text', text: `\n\n${LONG_TAIL}` }]
        : draft.body;

  return {
    ...base,
    pane: { kind: 'compose' },
    draft: { ...draft, subject: seed.subject === 'long' ? LONG_SUBJECT : draft.subject, body },
  };
}

/** sc-156159: a stop the page knows has cancelled the scheduled message already. */
export function seedOf(state: MessagesState | null): Inbox {
  const seeded = stateSeedOf(state);

  if (!isStoppedState(state)) return seeded;

  const halt = haltOf(state);

  return {
    ...seeded,
    halt,
    scheds: halt.known
      ? seeded.scheds.map((one) => (one.id === SCHEDULED.id ? STOPPED_SCHED : one))
      : seeded.scheds,
  };
}

/** Send as Soirely answers it: a country that closed while the check was open is closed from here on. */
export function closedNow(draft: Draft): Draft {
  return draft.closes == null
    ? draft
    : { ...draft, closed: draft.closes, closes: undefined, seeAll: false };
}

export function inviteShut(draft: Draft, balance: number, groups: readonly Group[]): boolean {
  return (
    draft.invite != null &&
    draft.closes != null &&
    inviteCheck(closedNow(draft), balance, groups).kind === 'refused'
  );
}

/** Send by SMS refused: what closed while its preview was open is closed from here on. */
function shutSince(out: Out): Out {
  return out.since?.closes == null ? out : { ...out, since: { closed: out.since.closes } };
}

function cannotTextInbox(base: Inbox, state: CannotTextState): Inbox {
  const { to, step, invite, ticks, sent, trying: _trying, ...countries } = cannotTextSeedOf(state);
  const draft: Draft = {
    ...(invite ? inviteDraftOf(to) : draftOf(to, step)),
    ...countries,
    ticks,
    step,
  };

  if (sent == null) return { ...base, pane: { kind: 'compose' }, draft };

  return {
    ...base,
    pane: { kind: 'reached', of: 'cannotText', thread: draft.thread },
    outs: [
      {
        ...going(draft),
        stage: 'sent',
        left: 0,
        handedOff: true,
        smsRefused: sent.refused,
        since: sent.since,
      },
    ],
  };
}

/** sc-204301 and sc-204340: four guests, one of whom a text can reach, open on the send check. */
function sendCheckInbox(base: Inbox, seed: SendCheckSeed): Inbox {
  const { flow, ticks, closed, hour, credits } = seed;
  const { to } = cannotTextSeedOf('cannotTextNotSent');
  const inbox: Inbox = {
    ...base,
    ...(credits ? {} : { balance: 0 }),
    pane: { kind: 'compose' },
  };

  if (flow === 'invite' || flow === 'inviteAll') {
    const all = flow === 'inviteAll';
    const draft = inviteDraftOf(all ? { kind: 'all' } : to);

    return {
      ...inbox,
      draft: {
        ...draft,
        step: 'check',
        ticks,
        closed,
        hour,
        invite: { ...draft.invite!, note: NOTE, pressed: true, everyEmail: all },
      },
    };
  }
  if (flow === 'message')
    return { ...inbox, draft: { ...draftOf(to, 'check'), ticks, closed, hour } };

  const first = { ...draftOf(to), ticks: EMAIL_ONLY, closed, hour };
  const sent: Inbox = {
    ...inbox,
    outs: [{ ...going(first), stage: 'sent', left: 0, handedOff: true }],
  };

  return {
    ...sent,
    draft: {
      ...draftOf(to, 'check', false, first.thread),
      ...routesAfter(sent.outs.at(-1)),
      ...followUpOf(sent, first.thread, GROUPS),
      body: [{ kind: 'text', text: FOLLOW_UP }],
      ticks,
    },
  };
}

function stateSeedOf(state: MessagesState | null): Inbox {
  const base: Inbox = {
    loading: false,
    present: ALL,
    done: ['marta'],
    doneAt: {},
    answers: {},
    balance: BALANCE,
    arrived: null,
    fresh: null,
    matched: null,
    pane: { kind: 'idle' },
    draft: null,
    cancelled: false,
    outs: [],
    scheds: [SCHEDULED],
    unreached: PARKING_UNREACHED,
    updates: {},
    marked: {},
    resend: null,
    untold: [],
  };
  const open = (id: ConvoId) => ({ kind: 'convo', id }) as const;
  const parkingReached = { kind: 'reached', of: 'parking', thread: 'parking' } as const;
  const saved = (id: string, fix: AddressFix, address: string, more: Partial<Update> = {}) => ({
    ...base,
    pane: parkingReached,
    updates: { [id]: [{ fix, address, sentOn: [], laterOn: [], ...more }] },
  });

  const allTicked = ALL_TICKED;
  const reasons: Inbox = {
    ...base,
    reasons: true,
    unreached: REASONS_UNREACHED,
    pane: { kind: 'reached', of: 'reasons', thread: 'parking' },
  };

  const seeAll = (inbox: Inbox): Inbox =>
    inbox.draft == null ? inbox : { ...inbox, draft: { ...inbox.draft, seeAll: true } };
  const none: Ticks = { email: false, sms: false, whatsApp: false };
  const sendCheck = sendCheckSeedOf(state);

  if (isCannotTextState(state)) return cannotTextInbox(base, state);
  if (sendCheck != null) return sendCheckInbox(base, sendCheck);

  switch (state) {
    case 'channelsWrite':
      return compose(base, COMING, 'write', allTicked);
    case 'channelsCheck':
      return compose(base, COMING, 'check', allTicked);
    case 'channelsCant':
      return compose(base, { kind: 'all' }, 'check', allTicked);
    case 'channelsSeeAll':
      return seeAll(compose(base, { kind: 'all' }, 'check', allTicked));
    case 'channelsMany':
      return seeAll(compose(base, COMING, 'check', { ...none, whatsApp: true }));
    case 'channelsNone':
      return compose(base, COMING, 'check', none);
    case 'whatsAppLine':
      return compose(base, { kind: 'all' }, 'write', allTicked);
    case 'smsLine':
      return compose(base, { kind: 'all' }, 'write');
    case 'checkQuiet':
    case 'checkQuietBoth':
    case 'checkNow': {
      const at = compose(base, COMING, 'check', state === 'checkQuietBoth' ? allTicked : TICKS);

      return at.draft == null
        ? at
        : { ...at, draft: { ...at.draft, hour: state === 'checkNow' ? 'live' : 'quiet' } };
    }
    case 'reachedSmsFailed':
      return {
        ...base,
        pane: { kind: 'reached', of: 'new', thread: 'new' },
        outs: [justSent],
        smsFailed: true,
      };
    case 'previewFirstText':
      return {
        ...base,
        pane: { kind: 'compose' },
        draft: { ...draftOf(COMING), step: 'preview', previewAs: 'amaka' },
      };
    case 'checkWhatsApp':
      return compose(base, { kind: 'all' }, 'check', allTicked);
    case 'whatsAppRead':
      return {
        ...base,
        present: ALL.map((id) => (id === 'parking' ? 'receipts' : id)),
        pane: { kind: 'reached', of: 'receipts', thread: 'receipts' },
      };
    case 'automaticSent':
      return { ...base, present: [...ALL, 'auto'] };
    case 'automaticSentOpen':
    case 'automaticSentLoading':
      return { ...base, present: [...ALL, 'auto'], pane: open('auto') };
    case 'automaticSentBoth':
      return { ...base, present: [...ALL, 'auto'], pane: open('auto'), autoBoth: true };
    case 'automaticSentWhatsApp':
      return {
        ...base,
        present: [...ALL, 'auto'],
        pane: open('auto'),
        autoBoth: true,
        autoWhatsApp: true,
      };
    case 'beforeSentHeld':
    case 'beforeSentTooLate':
    case 'beforeSentEmailOnly':
    case 'beforeSentPartial':
      return { ...base, present: [...ALL, 'auto'], pane: open('auto'), autoBefore: state };
    case 'beforeSentOff':
      return {
        ...base,
        present: [...ALL, 'auto'],
        pane: open('auto'),
        autoBefore: 'beforeSentEmailOnly',
        beforeOff: { known: true },
      };
    case 'beforeSentOffStale':
      return {
        ...base,
        present: [...ALL, 'auto'],
        pane: open('auto'),
        autoBefore: 'beforeSentEmailOnly',
        beforeOff: { known: false },
        resend: { thread: 'auto', ticks: { email: true, sms: true, whatsApp: false } },
      };
    case 'first':
    case 'closedDraft':
      return { ...base, present: [] };
    case 'closedDraftAnswer':
      return { ...base, present: ['valentina'], done: [] };
    case 'closedEnded':
      return { ...base, present: ALL.filter((id) => id !== 'sched'), scheds: [] };
    case 'loading':
      return { ...base, loading: true };
    case 'conversation':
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
    case 'stopAction':
    case 'stopAsk':
    case 'stopFailed':
      return { ...base, pane: open('ines') };
    case 'stopped':
    case 'letAgainFailed':
    case 'stoppedNoManage':
      return {
        ...base,
        pane: open('ines'),
        stopped: { ines: { by: OTHER_MEMBER, at: STOPPED_AT } },
      };
    case 'replyArrived':
      return { ...base, present: ALL.filter((id) => id !== 'lucia'), pane: open('ines') };
    case 'manyNeedsYou':
      return { ...base, pane: open('parking') };
    case 'answerOffline':
    case 'answerRefused':
    case 'answerRole':
    case 'answerUnconfirmed':
    case 'markDoneFailed':
      return { ...base, pane: open('ines') };
    case 'markWaitingFailed':
      return { ...base, done: ['ines', 'marta'], doneAt: { ines: '09:20' }, pane: open('ines') };
    case 'chooseGuestFailed':
      return { ...base, pane: open('unknown') };
    case 'changeGuestFailed':
      return { ...base, pane: open('unknown'), matched: 'Camille Dubois' };
    case 'followFewer':
      return { ...base, pane: open('parking'), parkingGone: 2 };
    case 'followGone':
      return { ...base, pane: open('parking'), parkingGone: PARKING_OF };
    case 'followLastSend':
    case 'followLastCheck':
      return {
        ...base,
        pane: { kind: 'compose' },
        parkingGone: PARKING_OF - 1,
        parkingLast: state === 'followLastSend' ? 'send' : 'check',
        draft: lastFollowUp(state === 'followLastSend' ? 'write' : 'check'),
      };
    case 'followRefused':
    case 'followRestored':
      return {
        ...refusedFollowUp({
          ...base,
          parkingGone: PARKING_OF - 1,
          draft: lastFollowUp('write'),
        }),
        ...(state === 'followRestored' ? { parkingBack: true } : {}),
      };
    case 'manyDone':
    case 'manyDoneReadOnly':
      return {
        ...base,
        done: ['parking', 'marta'],
        doneAt: { parking: '10:05' },
        pane: open('parking'),
      };
    case 'answered':
    case 'answeredWritesAgain':
      return {
        ...base,
        answered: ['ines'],
        answers: {
          ines: [{ text: ANSWERS.ines ?? '', at: '09:20', stage: 'seen', seen: '09:31' }],
        },
        pane: open('ines'),
      };
    case 'channelReply':
      return { ...base, pane: open('kwame') };
    case 'noticeCost':
      return { ...base, pane: open('lucia') };
    case 'noticeWaits':
      return { ...base, balance: 2, pane: open('lucia') };
    case 'noticeNotSent':
      return { ...base, balance: 2, heldTooLong: true, pane: open('lucia') };
    case 'stoppedCaught':
      return {
        ...base,
        pane: { kind: 'reached', of: 'stopped', thread: 'parking' },
        scheds: [STOPPED_SCHED],
        stoppedCaught: true,
      };
    case 'stoppedWhole':
      return { ...base, pane: open('sched'), scheds: [STOPPED_SCHED] };
    case 'to':
    case 'write':
    case 'messagesStopped':
    case 'stoppedAtSend':
      return compose(base, COMING, 'write');
    case 'preview':
      return compose(base, COMING, 'preview');
    case 'check':
    case 'later':
      return compose(base, COMING, 'check');
    case 'checkAll':
      return compose(base, { kind: 'all' }, 'check');
    case 'checkNotReplied':
      return compose(base, NOT_REPLIED, 'check');
    case 'checkChannels':
      return compose(base, COMING, 'check', { email: true, sms: false, whatsApp: false });
    case 'cancelled':
      return { ...compose(base, COMING, 'write'), cancelled: true };
    case 'checkWaiting':
    case 'checkOffline':
    case 'checkRefused': {
      const check = compose(base, COMING, 'check');
      const going =
        state === 'checkWaiting' ? 'waiting' : state === 'checkOffline' ? 'offline' : 'refused';

      return check.draft == null ? check : { ...check, draft: { ...check.draft, going } };
    }
    case 'cancelHeld':
      return { ...base, pane: open('new'), outs: [outOf('countdown', { left: 1, holding: 1 })] };
    case 'cancelThenSendFailed':
    case 'cancelThenScheduleFailed':
    case 'cancelThenSendFailedAgain':
    case 'cancelThenScheduleFailedAgain':
      return cancelThenFailed(
        base,
        state === 'cancelThenScheduleFailed' || state === 'cancelThenScheduleFailedAgain',
        state === 'cancelThenSendFailedAgain' || state === 'cancelThenScheduleFailedAgain',
      );
    case 'cancelThenNewFailed':
      return cancelThenNewFailed(base);
    case 'cancelBesideSendOffline':
    case 'cancelBesideSendRefused':
    case 'cancelBesideScheduleOffline':
    case 'cancelBesideScheduleRefused':
    case 'cancelBesideCleared':
    case 'cancelBesideNone':
      return cancelledBeside(base, state);
    case 'countdown':
    case 'sending':
    case 'sent':
    case 'failed':
      return { ...base, pane: open('new'), outs: [outOf(state)] };
    case 'noSubject':
      return { ...base, pane: open('new'), outs: [outOf('sent', { subject: '', seen: 12 })] };
    case 'unbrokenSubject':
      return { ...base, pane: open('new'), outs: [outOf('sent', { subject: UNBROKEN_SUBJECT })] };
    case 'tallMessage':
      return { ...base, pane: open('new'), outs: [outOf('sent', { body: TALL })] };
    case 'tallFollowUp':
      return {
        ...base,
        pane: open('new'),
        outs: [
          outOf('sent', { body: TALL, seen: 41 }),
          outOf('sending', {
            subject: '',
            body: [{ kind: 'text', text: FOLLOW_UP }],
            at: '10:05',
            soFar: 20,
          }),
        ],
      };
    case 'followUp':
      return {
        ...base,
        pane: open('new'),
        outs: [
          outOf('sent', { seen: 41 }),
          outOf('sending', {
            subject: '',
            body: [{ kind: 'text', text: FOLLOW_UP }],
            at: '10:05',
            soFar: 20,
          }),
        ],
      };
    case 'sentReached':
      return {
        ...base,
        pane: { kind: 'reached', of: 'new', thread: 'new' },
        outs: [justSent],
      };
    case 'sentPageOnly':
    case 'sentPageOnlyResent': {
      const sent: Inbox = {
        ...base,
        pane: { kind: 'reached', of: 'pageOnly', thread: 'new' },
        outs: [outOf('sent', { ticks: none })],
      };

      return state === 'sentPageOnly'
        ? sent
        : changed(sent, { kind: 'resent', thread: 'new', ticks: resendTicksOf(sent, 'new') });
    }
    case 'reached':
    case 'fix':
      return { ...base, pane: parkingReached };
    case 'reasons':
    case 'trySms':
    case 'trySmsQuiet':
    case 'tellWhatsApp':
    case 'tellQuestion':
    case 'tellNotSaved':
      return reasons;
    case 'trySmsShort':
      return { ...reasons, balance: 0 };
    case 'trySmsSent':
      return changed(reasons, { kind: 'textSms', id: 'olumide' });
    case 'resendLeftOut':
    case 'resendShortAsk':
      return {
        ...changed(
          { ...changed(reasons, { kind: 'textSms', id: 'chidi' }), balance: 0 },
          { kind: 'textSms', id: 'olumide' },
        ),
        pane: open('parking'),
        resend: { thread: 'parking', ticks: TICKS },
      };
    case 'closedReached':
      return {
        ...reasons,
        present: ALL.filter((id) => id !== 'sched'),
        scheds: [],
        updates: { tomas: [{ fix: 'fixEmail', address: NEW_ADDRESS, sentOn: [], laterOn: [] }] },
      };
    case 'reachedQuiet':
      return {
        ...base,
        quietText: true,
        pane: { kind: 'reached', of: 'new', thread: 'new' },
        outs: [justSent],
      };
    case 'filterMenu':
    case 'filtered':
      return { ...base, pane: parkingReached };
    case 'fixed':
      return saved('tomas', 'fixEmail', NEW_ADDRESS);
    case 'sentAgain':
      return saved('tomas', 'fixEmail', NEW_ADDRESS, { sentOn: ['parking'] });
    case 'notNow':
      return saved('tomas', 'fixEmail', NEW_ADDRESS, { laterOn: ['parking'] });
    case 'added':
      return saved('joaquin', 'addEmail', 'joaquin.ruiz@gmail.com');
    case 'addedPhone':
      return saved('lars', 'addPhone', '+46 70 123 45 67');
    case 'told':
      return changed({ ...base, pane: parkingReached }, { kind: 'toldInPerson', id: 'amaka' });
    case 'resend':
      return {
        ...base,
        pane: open('parking'),
        resend: { thread: 'parking', ticks: resendTicksOf(base, 'parking') },
      };
    case 'resendInvited':
      return {
        ...base,
        pane: open('invite'),
        resend: { thread: 'invite', ticks: resendTicksOf(base, 'invite') },
      };
    case 'resendSent':
      return {
        ...base,
        pane: open('new'),
        outs: [outOf('sent', { handedOff: true })],
        resend: { thread: 'new', ticks: TICKS },
      };
    case 'untold':
      return { ...base, pane: open('ines'), untold: [STARTS_LATER] };
    case 'untoldMerged':
      return { ...base, untold: [STARTS_LATER, NEW_PLACE] };
    case 'changeRow':
      return { ...base, outs: [changeOutOf([STARTS_LATER], CHANGE_REACH)] };
    case 'changeSent':
      return { ...base, pane: open('change'), outs: [changeOutOf([STARTS_LATER], CHANGE_REACH)] };
    case 'changeSentEmail':
      return { ...base, pane: open('change'), outs: [changeOutOf([STARTS_LATER], EMAIL_REACH)] };
    case 'changeSentSms':
      return { ...base, pane: open('change'), outs: [changeOutOf([STARTS_LATER], SMS_REACH)] };
    case 'changeSentNoChannels':
      return {
        ...base,
        pane: open('change'),
        outs: [changeOutOf([STARTS_LATER], NO_CHANNEL_REACH)],
      };
    case 'changeSentCallOff':
      return { ...base, pane: open('change'), outs: [changeOutOf([CALLED_OFF], CALL_OFF_REACH)] };
    case 'changeSentEndNow':
      return { ...base, pane: open('change'), outs: [changeOutOf([ENDED_EARLY], CHANGE_REACH)] };
    case 'changeSentLink':
      return { ...base, pane: open('change'), outs: [changeOutOf([NEW_LINK], LINK_REACH)] };
    case 'changeSentGone':
      return {
        ...base,
        pane: open('change'),
        outs: [changeOutOf([NEW_LINK], LINK_REACH, 'change', true)],
      };
    case 'changeMerged':
      return { ...base, outs: [changeOutOf([STARTS_LATER, NEW_PLACE], CHANGE_REACH)] };
    case 'changeMixed':
    case 'changeMixedPartial':
      return {
        ...base,
        pane: open('change'),
        outs: [
          {
            ...changeOutOf(
              [DAY_LATER_FOR_TWO, NEW_PLACE_FOR_ALL],
              state === 'changeMixed' ? MIXED_REACH : { ...MIXED_REACH, audiences: [null, 3] },
            ),
            heldAfterSend: { sms: 1, whatsApp: 0, guests: 1 },
          },
        ],
      };
    case 'changeDone':
      return {
        ...base,
        outs: [
          changeOutOf([{ kind: 'menu', item: MW.itemMenu, line: '' }], {
            count: 6,
            reached: 6,
            channels: ['email'],
            note: '',
          }),
        ],
      };
    case 'invited':
      return { ...base, pane: open('invite') };
    case 'invitedReached':
      return { ...base, pane: { kind: 'reached', of: 'invite', thread: 'invite' } };
    case 'invitedGone':
      return { ...base, pane: open('invite'), inviteGone: true };
    case 'invitedGoneReached':
      return {
        ...base,
        pane: { kind: 'reached', of: 'invite', thread: 'invite' },
        inviteGone: true,
      };
    case 'notMatched':
    case 'matchPicker':
      return { ...base, pane: open('unknown') };
    case 'matched':
      return { ...base, pane: open('unknown'), matched: 'Camille Dubois' };
    case 'scheduled':
    case 'scheduledEdit':
    case 'sendNow':
    case 'cancelAsk':
    case 'editConflict':
    case 'editSent':
    case 'editCancelled':
    case 'editTooLate':
      return { ...base, pane: open('sched') };
    case 'scheduledCancelled':
      return {
        ...base,
        pane: open('sched'),
        scheds: [{ ...SCHEDULED, cancelledAt: '09:46' }],
      };
    case 'scheduledPaused':
    case 'scheduledPausedEdit':
    case 'scheduledPausedLate':
    case 'scheduledFinished':
    case 'scheduledTooLate':
      return { ...base, pane: open('sched'), scheds: [schedOf(state)] };
    case 'insert':
    case 'previewAs':
    case 'previewGreetAs':
    case 'previewChose':
    case 'previewLoading':
    case 'previewFailed':
    case 'previewGone':
    case 'previewMarkup':
    case 'typedBraces':
    case 'previewBraces':
    case 'noTokens':
      return {
        ...base,
        pane: { kind: 'compose' },
        draft: { ...draftOf(COMING), ...previewDraftOf(state) },
      };
    case 'countPending':
    case 'countPendingNobody':
    case 'countNobody':
    case 'countFailed':
    case 'countFailedNobody':
    case 'countFailedAgain':
    case 'countTimedOut':
    case 'countTimedOutAgain':
    case 'countNamesLost':
    case 'countNamesLostAgain':
    case 'countNamesLostNobody':
      return compose(base, NOT_REPLIED, 'write');
    case 'countSwitched':
      return compose(base, COMING, 'write');
    case 'previewNobody':
      return compose(base, { kind: 'who', conditions: [] }, 'write');
    case 'composeListFailed':
    case 'composeListFailedAgain':
      return {
        ...base,
        pane: { kind: 'compose' },
        draft: { ...draftOf(COMING), listFails: state === 'composeListFailed' ? 0 : 1 },
      };
    case 'composeListFailedNobody': {
      const nobody = compose(base, { kind: 'who', conditions: [] }, 'write');

      return nobody.draft == null
        ? nobody
        : { ...nobody, draft: { ...nobody.draft, listFails: 0 } };
    }
    case 'previewGoneLast': {
      const to = choseAudience([idOf('Camille Dubois')]);

      return {
        ...base,
        pane: { kind: 'compose' },
        draft: { ...draftOf(to), nobodyLeft: { name: 'Camille Dubois', to } },
      };
    }
    case 'heldSent':
    case 'heldSentOne':
    case 'heldSentSms':
    case 'heldSentSmsOne':
    case 'heldSentBoth':
    case 'heldSentBothOne':
    case 'heldSentBothSame': {
      const heldAfterSend = heldAfterSendOf(state);

      return {
        ...base,
        balance: 0,
        pane: open('new'),
        outs: [outOf('sent', heldAfterSend == null ? {} : { heldAfterSend })],
      };
    }
    case 'sendWithout':
      return {
        ...base,
        balance: 0,
        pane: open('new'),
        outs: [outOf('countdown', { ticks: EMAIL_ONLY })],
      };
    case 'newCancelledInFollowUp':
    case 'newCancelledInNew':
    case 'newCancelledOpened':
    case 'newCancelledAside':
    case 'newCancelledTwo':
      return cancelledAwaySeed(base, state);
    default: {
      if (isEditCountState(state)) return { ...base, pane: open('sched') };

      const notice = noticeCaseOf(state);

      if (notice != null) return noticeSeed(base, notice);

      const tap = tapCaseOf(state);

      if (tap != null) return tapSeed(base, tap);

      const invite = inviteSeedOf(
        state === 'inviteStopped' || isInviteCountState(state) || isPreviewHeldState(state)
          ? 'inviteWrite'
          : state,
      );

      if (invite?.kind === 'draft') {
        const seeded: Inbox = {
          ...base,
          pane: { kind: 'compose' },
          draft: {
            ...inviteDraftOf(invite.to),
            step: invite.step,
            openTo: invite.openTo,
            invite: invite.invite,
            ...(invite.ticks == null ? {} : { ticks: invite.ticks }),
          },
        };

        return invite.balance == null ? seeded : { ...seeded, balance: invite.balance };
      }
      if (invite?.kind === 'reached')
        return { ...base, pane: { kind: 'reached', of: invite.of, thread: 'invite' } };
      if (invite?.kind === 'out') {
        const draft = inviteDraftOf(invite.to);
        const check = inviteCheck(draft, BALANCE, GROUPS);
        const count = check.count;

        return {
          ...base,
          pane: open('new'),
          outs: [
            {
              ...going({ ...draft, subject: MW.invitation }),
              stage: invite.stage,
              left: invite.left,
              invite: {
                note: invite.invite.note,
                again: false,
                count,
                reached: count - check.cant,
                greeting: firstGreeting(invite.to),
              },
            },
          ],
        };
      }

      if (isRefusalState(state)) return refusedSeed(base, state);
      if (isNotCancelledState(state)) return notCancelledSeed(base, state);
      if (isUnconfirmedState(state)) return unconfirmedSeed(base, state);
      if (isReceiptState(state)) return twoReceiptsSeed(base, state);
      if (isShortWindowState(state)) return shortWindowSeed(base, state);
      if (isUseAnswerState(state)) return { ...base, pane: open('lucia') };
      if (isChooseState(state)) {
        const seed = chooseSeedOf(state);

        return {
          ...base,
          pane: { kind: 'compose' },
          draft: { ...draftOf(choseAudience(seed.chosen)), openTo: seed.open },
        };
      }

      const waits = waitsTicksOf(state);

      if (waits != null) return { ...compose(base, COMING, 'check', waits), balance: 0 };

      const seed = toSeedOf(state);

      if (seed?.kind === 'compose')
        return {
          ...base,
          pane: { kind: 'compose' },
          draft: { ...draftOf(seed.to), openTo: seed.open },
        };
      if (seed?.kind === 'convo')
        return {
          ...base,
          present: [...ALL, ...seed.more],
          pane: open(seed.id),
          untold: seed.untold === true ? [STARTS_LATER] : [],
        };

      return base;
    }
  }
}

function noticeSeed(base: Inbox, notice: NoticeCase): Inbox {
  const seeded: Inbox = { ...base, notice, pane: { kind: 'convo', id: notice.id } };

  if (notice.answered != null && notice.id !== 'unknown') {
    const { seen } = notice.answered;
    const answer: Answer = {
      text: ANSWERS[notice.id] ?? '',
      at: '09:20',
      stage: seen == null ? 'told' : 'seen',
      untold: true,
      ...(seen == null ? {} : { seen }),
    };

    return {
      ...seeded,
      answered: [...(base.answered ?? []), notice.id],
      answers: { ...base.answers, [notice.id]: [answer] },
    };
  }
  if (notice.ask != null) return { ...seeded, balance: 2 };
  if (notice.id === 'valentina') return { ...seeded, present: [...ALL, 'valentina'] };
  if (notice.id === 'unknown') return { ...seeded, matched: MATCHES[0]?.name ?? null };

  return seeded;
}

function tapSeed(base: Inbox, tap: TapCase): Inbox {
  const seeded: Inbox = {
    ...base,
    tap,
    notice: {
      id: tap.id,
      turn: tap.turn,
      ...(tap.extras == null ? {} : { extras: tap.extras }),
      ...(tap.blocks == null ? {} : { blocks: tap.blocks }),
    },
    pane: { kind: 'convo', id: tap.id },
  };

  if (tap.first === true)
    return { ...seeded, present: [...base.present, tap.id], done: [tap.id, ...base.done] };

  return tap.done
    ? { ...seeded, done: [...base.done, tap.id], doneAt: { ...base.doneAt, [tap.id]: DONE_AT } }
    : seeded;
}

export type Lead =
  | { kind: 'guest'; initials: string; unread: boolean }
  | { kind: 'unknown' }
  | { kind: 'many' }
  | { kind: 'auto' };

export interface Tag {
  kind: 'notyet' | 'waiting' | 'ended';
  word: string;
}

export interface Row {
  id: ConvoId;
  title: string;
  line: string;
  when: string;
  lead: Lead;
  tag: Tag | null;
  fresh: boolean;
}

export interface Sections {
  top: readonly Row[];
  needs: readonly Row[];
  scheduled: readonly Row[];
  done: readonly Row[];
}

const GUEST_IDS: readonly GuestId[] = ['ines', 'lucia', 'kwame', 'marta', 'valentina'];

export function isGuest(id: ConvoId): id is GuestId {
  return (GUEST_IDS as readonly string[]).includes(id);
}

/** The key of a reply box's unsent words: an unknown sender's are the matched guest's, so matching another never shows them. */
export function replyAt(inbox: Pick<Inbox, 'matched'>, id: GuestId | 'unknown'): string {
  return id === 'unknown' ? `unknown:${inbox.matched ?? ''}` : id;
}

/** A guest whose latest message the hosts answered: in Done, offering neither Mark as done nor Mark as waiting (sc-3976, Decided, 17 Dec). */
export function answeredOf(inbox: Pick<Inbox, 'answered'>, id: ConvoId): boolean {
  return isGuest(id) && (inbox.answered ?? []).includes(id);
}

const PREVIEW_MOST = 80;

/** A reply's first line for its row, cut at a word: the row's text is also its accessible name. */
function firstLine(text: string): string {
  const first = text.split('\n', 1)[0] ?? text;
  const cut = upToVisible(first, PREVIEW_MOST);

  if (cut === first) return first;

  const end = first[cut.length] === ' ' ? cut.length : cut.lastIndexOf(' ');

  return `${(end > 0 ? cut.slice(0, end) : cut).replace(/[\s.,;:!?]+$/u, '')}…`;
}

export function whereWord(where: Where): string {
  return where === 'page' ? MW.onGuestPage : channelWord(where);
}

function guestRow(inbox: Inbox, id: GuestId): Row {
  const guest = guestOf(inbox, id);
  const done = inbox.done.includes(id);
  const answer = inbox.answers[id]?.at(-1);
  const arrived = inbox.arrived === id;
  const fresh = inbox.fresh === id;
  const after = inbox.wroteAgain?.[id];
  const again =
    after != null && (inbox.answers[id]?.length ?? 0) <= after ? WROTE_AGAIN[id] : undefined;
  const said = again ?? (answer == null ? guest.asked : firstLine(answer.text));
  const line = [
    answer == null || again != null ? whereWord(guest.where) : MW.onGuestPage,
    said,
    ...(done && answer == null ? [filled(MW.doneByShort, { name: READER })] : []),
  ].join(' · ');
  const tapped = inbox.tap?.id === id ? tapRow(inbox.tap, guest.name) : null;

  return {
    id,
    title: guest.name,
    line: tapped?.line ?? line,
    when:
      tapped?.when ??
      (fresh ? MW.now : again != null ? NOW : (answer?.at ?? (arrived ? NOW : guest.row))),
    lead: { kind: 'guest', initials: guest.initials, unread: !done && !answeredOf(inbox, id) },
    tag: null,
    fresh,
  };
}

function laterOf(inbox: Inbox, id: GuestId | 'unknown') {
  const extras = inbox.notice?.id === id ? (inbox.notice.extras ?? []) : [];

  return [...extras]
    .reverse()
    .find((one): one is Extract<Extra, { kind: 'later' }> => one.kind === 'later');
}

function unknownRow(inbox: Inbox): Row {
  const answer = inbox.answers.unknown?.at(-1);
  const later = laterOf(inbox, 'unknown');
  const said = answer == null ? (later?.text ?? UNKNOWN.text) : firstLine(answer.text);
  const match = MATCHES.find((one) => one.name === inbox.matched);

  return {
    id: 'unknown',
    title: match?.name ?? (addressesHidden(inbox.notice) ? NW.unknownSender : UNKNOWN.address),
    line: `${answer == null ? MW.email : MW.onGuestPage} · ${said}`,
    when: answer?.at ?? later?.at ?? UNKNOWN.row,
    lead:
      match == null
        ? { kind: 'unknown' }
        : { kind: 'guest', initials: match.initials, unread: !inbox.done.includes('unknown') },
    tag: match == null ? { kind: 'notyet', word: MW.notMatched } : null,
    fresh: false,
  };
}

export function outReach(
  out: Out,
  groups: readonly Group[],
): {
  count: number;
  reached: number;
  soFar: number;
  seen: number;
} {
  const count =
    out.invite?.count ?? out.change?.count ?? out.listed ?? countOf(out.to, groups) ?? 0;

  if (out.closed != null && channelsOf(out.ticks).length > 0) {
    const reached = cannotTextReached(out);

    const marked = (out.soFar ?? 0) + (out.gained ?? 0);

    return { count, reached: reached + marked, soFar: marked, seen: out.seen };
  }

  const told =
    channelsOf(out.ticks).length === 0
      ? 0
      : count - (out.results?.unreached.length ?? figuresOf(out.to, out.ticks).cantTell);

  const soFar = out.soFar ?? (channelsOf(out.ticks).length === 0 ? 0 : Math.round(count * 0.4));

  return {
    count,
    reached:
      (out.invite?.reached ?? out.change?.reached ?? (out.handedOff === true ? soFar : told)) +
      (out.gained ?? 0),
    soFar,
    seen: out.seen,
  };
}

/** A sending or sent row names its audience (the conversation's first message; a change's own To words), who sent it and how, then its status (pm, 13 Dec, on sc-144027). */
export function outLine(
  out: Out,
  groups: readonly Group[],
  to: Audience | string = out.to,
): string {
  const reach = outReach(out, groups);
  const channels =
    out.change == null ? channelsOf(out.ticks).map(channelWord) : changeToldBy(out.change.channels);
  const about = (status: string) => sentLine(out.change?.to ?? to, groups, channels, status);

  switch (out.stage) {
    case 'countdown':
      return filled(MW.sendingIn, { count: out.left });
    case 'unconfirmed':
      return UNCONFIRMED_WORDS[out.settles?.language ?? 'en'];
    case 'sending':
      return about(filled(MW.reachedSoFar, { count: reach.soFar, total: reach.count }));
    case 'sent':
      return about(filled(MW.reached, { count: reach.reached, total: reach.count }));
    default:
      return MW.nothingWasSent;
  }
}

/** A change's channels, as its row and opened header name them: `told by` the channels its Send recorded, and nothing with none (sc-4330, pm's Clarified, 17 Dec). */
export function changeToldBy(channels: readonly Channel[]): readonly string[] {
  const on = CHANNELS.filter((channel) => channels.includes(channel)).map(channelWord);

  return on.length === 0 ? [] : [filled(MW.toldByChannels, { channels: listed(on) })];
}

/** A message's name: its Subject, or with none its first line, shortened (pm, 7 Nov). */
export function outTitle(out: Pick<Out, 'subject' | 'body'>): string {
  const subject = out.subject.trim();

  if (subject !== '') return subject;

  const first = plainOf(out.body).trim().split('\n')[0]?.trim() ?? '';

  if (first.length <= 40) return first;

  const cut = first.slice(0, 41);
  const end = cut.lastIndexOf(' ');

  return `${(end > 0 ? cut.slice(0, end) : cut).replace(/[\s.,;:!?]+$/u, '')}…`;
}

export function outsIn(inbox: Inbox, thread: ConvoId): readonly Out[] {
  return inbox.outs.filter((out) => out.thread === thread);
}

export type FollowUp = Pick<Draft, 'follows' | 'followTo' | 'listed' | 'followCannot'>;

/** What makes a draft in this conversation a follow-up; empty where it is a New message or an invitation. */
export function followUpOf(inbox: Inbox, thread: ConvoId, groups: readonly Group[]): FollowUp {
  if (isSentTo(thread)) return { follows: resolvedCount(thread) };

  const [first] = outsIn(inbox, thread);

  if (thread === 'invite' || first?.invite != null) return {};

  const listed =
    thread === 'parking' && inbox.parkingGone != null ? { listed: parkingLeft(inbox) } : {};

  if (first == null) return isFixedThread(thread) ? { follows: parkingLeft(inbox), ...listed } : {};

  const { change } = first;

  if (change == null) return { follows: outReach(first, groups).count, ...listed };

  const left = change.gone === true ? 0 : outReach(first, groups).count;

  return {
    follows: left,
    followTo: changeFollowChip(change, left),
    listed: left,
    followCannot: Math.min(left, change.count - change.reached),
  };
}

/** What a follow-up starts from: the countries closed for the last send, as they are now (sc-201616). */
export function routesAfter(out: Out | undefined): Pick<Draft, 'closed' | 'closes' | 'hour'> {
  return out?.closed == null ? {} : { ...(out.since ?? { closed: out.closed }), hour: out.hour };
}

function busy(out: Out | undefined): boolean {
  return out != null && out.stage !== 'sent';
}

function followUpLine(out: Out, groups: readonly Group[], to: Audience | string): string {
  return out.stage === 'unconfirmed'
    ? unconfirmedRow(out.settles?.language ?? 'en')
    : `${MW.followUp} · ${outLine(out, groups, to)}`;
}

function manyRow(id: ConvoId, title: string, line: string, when: string, tag: Tag | null): Row {
  return { id, title, line, when, lead: { kind: 'many' }, tag, fresh: false };
}

/** Who cancelled a scheduled message and when: the reader, or (sc-3963's refused save) a colleague. */
export function cancelledWords(sched: Sched): string {
  return filled(MW.cancelledBy, {
    name: sched.cancelledBy ?? READER,
    time: sched.cancelledAt ?? '',
  });
}

/** A day's Reminders to answer (sc-3974, #108088): a sent message with no host-written subject, so its title is [en]'s `Automatic · {name}`; never tagged, so never in Needs you; a Before you come's count is its Who it reached's, marks and resends with it (sc-159881). */
export function autoSentRow(inbox: Inbox): Row {
  const send = autoSendOf(inbox);
  const reach = inbox.autoBefore == null ? send.reach : beforeWho(inbox, 'auto').reach;

  return {
    id: 'auto',
    title: send.title,
    line: `${send.channels} · ${filled(MW.reached, { count: reach.reached, total: reach.of })}`,
    when: send.row,
    lead: { kind: 'auto' },
    tag: null,
    fresh: false,
  };
}

export function autoSentTitle(): string {
  return filled(MW.automaticRow, { name: AW.reminders });
}

/** A scheduled message that went, counted as its check counted it, less whoever Who it reached marked as told (sc-166191). */
export function schedReach(
  sched: Sched,
  groups: readonly Group[],
  told = 0,
): { reached: number; of: number; missed: number } {
  const of = countOf(sched.to, groups) ?? 0;
  const missed = Math.max(0, figuresOf(sched.to, sched.ticks).cantTell - told);

  return { reached: of - missed, of, missed };
}

function schedRow(sched: Sched, groups: readonly Group[], told = 0): Row {
  if (sched.stopped === true)
    return manyRow(
      sched.id,
      outTitle(sched),
      `${toLine(sched.to, groups)} · ${dayWords(sched.day)}, ${sched.time}`,
      '',
      { kind: 'ended', word: HW.rowStatus },
    );
  if (sched.cancelledAt != null)
    return manyRow(
      sched.id,
      outTitle(sched),
      cancelledWords(sched).split('.')[0] ?? '',
      sched.cancelledAt,
      { kind: 'ended', word: MW.cancelledTag },
    );
  if (sched.outcome === 'sent') {
    const reach = schedReach(sched, groups, told);

    return manyRow(
      sched.id,
      outTitle(sched),
      sentLine(
        sched.to,
        groups,
        channelsOf(sched.ticks).map(channelWord),
        filled(MW.reached, { count: reach.reached, total: reach.of }),
      ),
      sched.time,
      reach.missed > 0
        ? { kind: 'waiting', word: filled(MW.notReached, { count: reach.missed }) }
        : null,
    );
  }
  if (sched.outcome === 'tooLate')
    return manyRow(
      sched.id,
      outTitle(sched),
      `${toLine(sched.to, groups)} · ${dayWords(sched.day)}, ${sched.time}`,
      '',
      { kind: 'ended', word: MW.notSentTooLate },
    );

  return manyRow(
    sched.id,
    outTitle(sched),
    `${toLine(sched.to, groups)} · ${dayWords(sched.day)}, ${sched.time}`,
    '',
    { kind: 'notyet', word: MW.scheduled },
  );
}

export function rowOf(inbox: Inbox, id: ConvoId, groups: readonly Group[]): Row {
  if (isGuest(id)) return guestRow(inbox, id);
  if (id === 'unknown') return unknownRow(inbox);
  if (id === 'auto') return autoSentRow(inbox);

  const last = outsIn(inbox, id).at(-1);
  const sched = inbox.scheds.find((one) => one.id === id);

  if (sched != null && last == null) return schedRow(sched, groups, gainedAt(inbox, id));

  const own = ownRow(inbox, id, groups);

  if (own == null) return threadRow(inbox, id, groups);
  if (last == null || !busy(last)) return own;

  const to = isSentTo(id) ? SENT_TO_MESSAGES[id].to : { kind: 'all' as const };

  return { ...own, line: followUpLine(last, groups, to), when: last.at };
}

/** A conversation whose first message the page starts with, so its row is its own until a follow-up is busy under it. */
function ownRow(inbox: Inbox, id: ConvoId, groups: readonly Group[]): Row | null {
  const last = outsIn(inbox, id).at(-1);

  if (isSentTo(id)) return sentToRow(id, groups);
  if (id === 'parking')
    return manyRow(
      id,
      PARKING.subject,
      sentLine(
        { kind: 'all' },
        groups,
        channelsOf(wentOnOf(inbox, id)).map(channelWord),
        parkingLeft(inbox) === 0
          ? MW.noRecipientsLeft
          : filled(MW.reached, {
              count: parkingReach(inbox, inbox.unreached).reached,
              total: parkingLeft(inbox),
            }),
      ),
      last == null ? PARKING.row : last.at,
      parkingUnreached(inbox).length === 0
        ? null
        : { kind: 'waiting', word: filled(MW.notReached, { count: inbox.unreached.length }) },
    );
  if (id === 'receipts')
    return manyRow(
      id,
      PARKING.subject,
      sentLine(
        { kind: 'all' },
        groups,
        channelsOf(RECEIPTS.ticks).map(channelWord),
        filled(MW.reached, { count: RECEIPTS_REACH.reached, total: RECEIPTS_REACH.of }),
      ),
      PARKING.row,
      { kind: 'waiting', word: filled(MW.notReached, { count: RECEIPTS.cant }) },
    );
  if (id === 'invite')
    return manyRow(
      id,
      MW.invitation,
      sentLine(
        { kind: 'all' },
        groups,
        channelsOf(INVITE_TICKS).map(channelWord),
        inbox.inviteGone === true
          ? MW.noRecipientsLeft
          : filled(MW.reached, {
              count: INVITE_REACH.reached + gainedAt(inbox, 'invite'),
              total: INVITE_REACH.of,
            }),
      ),
      last == null ? INVITE.row : last.at,
      null,
    );

  return null;
}

function threadRow(inbox: Inbox, id: ConvoId, groups: readonly Group[]): Row {
  const outs = outsIn(inbox, id);
  const first = outs[0];
  const last = outs.at(-1);

  if (first == null || last == null) {
    const aside = asideOf(inbox, id);
    const draft = aside ?? inbox.draft;
    const to = draft?.to ?? { kind: 'all' };
    const title = draft?.invite == null ? MW.newMessage : MW.invitation;
    const failed = aside?.going === 'offline' || aside?.going === 'refused';
    const cancelled = aside?.cancelled;

    if (aside != null && cancelled != null)
      return manyRow(
        id,
        aside.subject.trim() === '' ? title : aside.subject,
        `${toLine(to, groups)} · ${MW.notSentYet}`,
        cancelled.at,
        { kind: 'ended', word: MW.cancelledTag },
      );

    return manyRow(
      id,
      title,
      `${toLine(to, groups)} · ${MW.notSentYet}`,
      NOW,
      failed ? { kind: 'notyet', word: MW.notSent } : null,
    );
  }

  const title = first.change == null ? outTitle(first) : changeTitle(first.change);
  const named = first.change?.to ?? first.to;
  const missed = missedBy(inbox, last, groups);

  if (last.stage === 'sent' && (litOf(inbox) !== id || last.change != null) && missed > 0)
    return manyRow(id, title, outLine(withMarks(inbox, last, groups), groups, named), last.at, {
      kind: 'waiting',
      word: filled(MW.notReached, { count: missed }),
    });

  const line =
    outs.length > 1 && busy(last)
      ? followUpLine(withMarks(inbox, last, groups), groups, named)
      : outLine(withMarks(inbox, last, groups), groups, named);

  return manyRow(
    id,
    title,
    line,
    last.at,
    last.stage === 'failed' ? { kind: 'notyet', word: MW.notSent } : null,
  );
}

function missedBy(inbox: Inbox, out: Out, groups: readonly Group[]): number {
  switch (reachedOfOut(out)) {
    case 'pageOnly':
      return figuresOf(out.to, out.ticks).cantTell;
    case 'cannotText': {
      const { count, reached } = outReach(withMarks(inbox, out, groups), groups);

      return count - reached;
    }
    default: {
      const who = sentWho(inbox, addressOf(inbox, out), groups);

      return who.waitingCount ?? who.waiting.length;
    }
  }
}

function gainedAt(inbox: Pick<Inbox, 'marked' | 'landed'>, at: MarksAt): number {
  return (inbox.marked[at]?.length ?? 0) + (inbox.landed?.[at]?.length ?? 0);
}

/** A message counts the guests marked as told on it, or reached again, as its Who it reached heading does (sc-3966, #195148; sc-205047). */
export function withMarks(
  inbox: Pick<Inbox, 'marked' | 'landed' | 'outs'>,
  out: Out,
  groups: readonly Group[],
): Out {
  const gained = gainedAt(inbox, addressOf(inbox, out));

  if (gained === 0) return out;

  return out.closed == null && !isSettled(out)
    ? { ...out, soFar: outReach(out, groups).soFar + gained }
    : { ...out, gained };
}

export function litOf(inbox: Inbox): ConvoId | null {
  switch (inbox.pane.kind) {
    case 'convo':
      return inbox.pane.id;
    case 'reached':
      return inbox.pane.thread;
    case 'compose':
      return inbox.draft?.thread ?? null;
    default:
      return null;
  }
}

function threadsOf(inbox: Inbox): ConvoId[] {
  const ids: ConvoId[] = [
    ...new Set(
      inbox.outs
        .map((out) => out.thread)
        .filter((id) => id !== 'parking' && id !== 'receipts' && id !== 'invite' && !isChange(id)),
    ),
  ];
  const draft = inbox.draft;
  const open =
    inbox.pane.kind === 'compose' &&
    draft != null &&
    isNew(draft.thread) &&
    !ids.includes(draft.thread)
      ? [draft.thread]
      : [];
  const asides = asidesOf(inbox).filter((one) => !ids.includes(one.thread));
  const cancelled = asides
    .filter((one) => one.cancelled != null)
    .sort((one, two) => (two.cancelled?.at ?? '').localeCompare(one.cancelled?.at ?? ''));
  const setAside = asides.filter((one) => one.cancelled == null).reverse();

  return [...open, ...[...cancelled, ...setAside].map((one) => one.thread), ...ids.reverse()];
}

export function sectionsOf(inbox: Inbox, groups: readonly Group[]): Sections {
  const here = (id: ConvoId) => inbox.present.includes(id);
  const lit = litOf(inbox);
  const top: Row[] = [];
  const needs: Row[] = [];
  const done: Row[] = [];
  const marked = (id: ConvoId) => inbox.done.includes(id);
  const needing = (row: Row) => row.tag != null && !marked(row.id);
  const threads = threadsOf(inbox);

  for (const id of threads) {
    const last = outsIn(inbox, id).at(-1);
    const row = rowOf(inbox, id, groups);

    if (
      id === lit ||
      last == null ||
      last.stage === 'countdown' ||
      last.stage === 'unconfirmed' ||
      last.stage === 'sending'
    )
      top.push(row);
    else if (needing(row)) needs.push(row);
    else done.push(doneRow(row));
  }

  const changes = [...new Set(inbox.outs.map((out) => out.thread).filter(isChange))]
    .reverse()
    .map((id) => rowOf(inbox, id, groups));

  needs.unshift(...changes.filter(needing));
  done.unshift(...changes.filter((row) => !needing(row)).map(doneRow));

  const scheds = inbox.scheds.filter(
    (one) => (one.id !== 'sched' || here('sched')) && outsIn(inbox, one.id).length === 0,
  );
  const ended = scheds
    .filter((one) => one.cancelledAt != null || one.outcome != null)
    .map((one) => ({
      row: schedRow(one, groups, gainedAt(inbox, one.id)),
      at: stampOf(NW.today, one.time),
    }));

  const arrived = inbox.arrived;
  const waiting = [
    ...[
      ...(['ines', 'lucia', 'valentina', 'kwame', 'unknown'] as const).filter(
        (id) => id !== arrived && here(id) && !inbox.done.includes(id) && !answeredOf(inbox, id),
      ),
      ...(here('parking') && parkingUnreached(inbox).length > 0 && !marked('parking')
        ? (['parking'] as const)
        : []),
      ...(here('receipts') && !marked('receipts') ? (['receipts'] as const) : []),
    ].map((id) => ({ row: rowOf(inbox, id, groups), at: askedAt(inbox, id) })),
    ...ended.filter((one) => one.row.tag?.kind === 'waiting' && !marked(one.row.id)),
  ].sort((one, two) => two.at.localeCompare(one.at));

  if (
    arrived != null &&
    here(arrived) &&
    !inbox.done.includes(arrived) &&
    !answeredOf(inbox, arrived)
  )
    needs.push(rowOf(inbox, arrived, groups));
  needs.push(...waiting.map((one) => one.row));
  done.push(
    ...ended
      .filter((one) => one.row.tag?.kind !== 'waiting' || marked(one.row.id))
      .map((one) => doneRow(one.row)),
  );
  const toMany = (id: ConvoId) => id === 'parking' || id === 'receipts';
  const markedDone = [...new Set([...(inbox.answered ?? []), ...inbox.done])]
    .filter((id) => here(id) && !threads.includes(id) && !scheds.some((one) => one.id === id))
    .map((id) => ({ id, row: doneRow(rowOf(inbox, id, groups)) }));

  done.unshift(...markedDone.filter((one) => toMany(one.id)).map((one) => one.row));
  done.push(...markedDone.filter((one) => !toMany(one.id)).map((one) => one.row));
  done.push(
    ...SENT_TO.filter((id) => here(id) && outsIn(inbox, id).length === 0).map((id) =>
      sentToRow(id, groups),
    ),
  );
  if (here('parking') && parkingUnreached(inbox).length === 0 && !marked('parking'))
    done.push(rowOf(inbox, 'parking', groups));
  if (here('auto')) done.push(autoSentRow(inbox));
  if (here('invite')) done.push(rowOf(inbox, 'invite', groups));

  return {
    top,
    needs,
    scheduled: scheds
      .filter((one) => one.cancelledAt == null && one.outcome == null)
      .map((one) => schedRow(one, groups)),
    done,
  };
}

/** A message to many marked done keeps its row in Done without the Not reached tag that would put it in Needs you (AC 23). */
function doneRow(row: Row): Row {
  return row.tag?.kind === 'waiting' ? { ...row, tag: null } : row;
}

function askedAt(inbox: Inbox, id: ConvoId): string {
  if (isGuest(id)) {
    const guest = guestOf(inbox, id);

    return stampOf(guest.day, guest.at);
  }

  if (id !== 'unknown') return stampOf(PARKING.day, PARKING.at);

  const later = laterOf(inbox, id);

  return later == null ? stampOf(UNKNOWN.day, UNKNOWN.at) : stampOf(NW.today, later.at);
}

export function rowsInOrder(sections: Sections): readonly Row[] {
  return [...sections.top, ...sections.needs, ...sections.scheduled, ...sections.done];
}

export function countsOf(inbox: Inbox): { waiting: number; notMatched: number } {
  const open = (id: ConvoId) =>
    inbox.present.includes(id) && !inbox.done.includes(id) && !answeredOf(inbox, id);
  const guests = (['ines', 'lucia', 'kwame', 'valentina'] as const).filter(open).length;

  return {
    waiting: guests + (inbox.matched != null && open('unknown') ? 1 : 0),
    notMatched: inbox.matched == null && open('unknown') ? 1 : 0,
  };
}

export function waitingLine(inbox: Inbox): { line: string; name: string } | null {
  const { waiting, notMatched } = countsOf(inbox);
  const parts = [
    ...(waiting > 0 ? [many('waiting', waiting)] : []),
    ...(notMatched > 0 ? [many('notMatchedCount', notMatched)] : []),
  ];

  return parts.length === 0
    ? null
    : { line: parts.join(' · '), name: [MESSAGES_WORD, ...parts].join(', ') };
}

export interface AnswerChange {
  kind: 'answer';
  id: GuestId | 'unknown';
  text: string;
  by?: Channel;
  refused?: Answer['refused'];
  waits?: string;
  untold?: boolean;
}

export type Change =
  | { kind: 'open'; id: ConvoId }
  | { kind: 'idle' }
  | { kind: 'arrive'; id: ConvoId }
  | { kind: 'settle' }
  | { kind: 'done'; id: ConvoId; at: string }
  | { kind: 'waiting'; id: ConvoId }
  | AnswerChange
  | { kind: 'reply'; id: GuestId | 'unknown'; text: string }
  | { kind: 'told'; id: GuestId | 'unknown' }
  | { kind: 'compose'; draft: Draft }
  | { kind: 'draft'; draft: Partial<Draft> }
  | { kind: 'go' }
  | { kind: 'press' }
  | { kind: 'followRefused' }
  | { kind: 'followRestored' }
  | { kind: 'tick' }
  | { kind: 'hold'; at?: number }
  | { kind: 'waitedOut'; holding: number }
  | { kind: 'unconfirmedSaid' }
  | { kind: 'settled' }
  | { kind: 'cancel'; at?: number }
  | { kind: 'stage'; from: Stage; to: Stage }
  | { kind: 'tryAgain' }
  | { kind: 'answeredAgain' }
  | { kind: 'asideAnswered'; thread: ConvoId; nobody?: boolean }
  | { kind: 'reached'; of: ReachedOf; thread: ConvoId; at?: MarksAt | undefined }
  | { kind: 'toldInPerson'; id: string; thread?: ConvoId }
  | { kind: 'undoTold'; id: string; thread: ConvoId }
  | { kind: 'fixed'; id: string; thread: ConvoId; fix: AddressFix; address: string }
  | { kind: 'notNow'; id: string; thread: ConvoId }
  | { kind: 'sendAgain'; id: string; thread: ConvoId }
  | { kind: 'textSms'; id: string; thread?: ConvoId }
  | { kind: 'resend'; resend: Ticks | null; of?: ReachedOf; at?: MarksAt }
  | { kind: 'resent'; thread: ConvoId; ticks: Ticks }
  | { kind: 'landed'; at: MarksAt; ids: readonly string[] }
  | { kind: 'untold'; untold: readonly Told[] }
  | { kind: 'tellSent'; untold: readonly Told[]; out: Out | null }
  | { kind: 'match'; name: string }
  | { kind: 'schedule'; day: string; time: string }
  | { kind: 'resched'; id: ConvoId; sched: Partial<Sched> }
  | { kind: 'sendNow'; id: ConvoId }
  | { kind: 'stop'; id: GuestId; stop: Stop }
  | { kind: 'letWrite'; id: GuestId }
  | { kind: 'halted'; halt: Halt; refusedAt: string | null }
  | { kind: 'unrefused'; at: string };

function lastAt(outs: readonly Out[], stage: Stage): number {
  for (let at = outs.length - 1; at >= 0; at -= 1) if (outs[at]?.stage === stage) return at;

  return -1;
}

/** The counting message a Cancel was pressed on, by its place in `outs`, or the last one counting (⌘ Z). */
function countingAt(inbox: Inbox, at: number | undefined): number {
  const stage = at == null ? undefined : inbox.outs[at]?.stage;

  return at != null && (stage === 'countdown' || stage === 'unconfirmed')
    ? at
    : lastAt(inbox.outs, 'countdown');
}

/** Where a working Cancel leaves focus: a Scheduled row's Send now, back in its row, or the field the words went back to (sc-134174). */
export function cancelledFocus(inbox: Inbox, at?: number): 'send-now' | 'body' {
  const out = inbox.outs[countingAt(inbox, at)];

  return out != null && inbox.scheds.some((one) => one.id === out.thread) ? 'send-now' : 'body';
}

function restage(inbox: Inbox, from: Stage, next: (out: Out) => Out): Inbox {
  const at = lastAt(inbox.outs, from);

  if (at < 0) return inbox;

  return { ...inbox, outs: inbox.outs.map((out, index) => (index === at ? next(out) : out)) };
}

function textOf(text: string): Segment[] {
  return [{ kind: 'text', text }];
}

/** ux #172989's five states: "Dinner starts at seven" sent, then "Band call at five" cancelled while the host was writing elsewhere. */
function cancelledAwaySeed(base: Inbox, state: CancelledAwayState): Inbox {
  const dinner = outOf('sent', {
    subject: AWAY.dinner.subject,
    body: textOf(AWAY.dinner.text),
    to: { kind: 'all' },
    at: AWAY.dinner.at,
    seen: 41,
  });
  const asideAs = (
    thread: ConvoId,
    one: { subject: string; text: string; at: string },
    to: Audience,
  ): Draft => ({
    ...draftOf(to, 'write', false, thread),
    subject: one.subject,
    body: textOf(one.text),
    cancelled: { at: one.at },
  });
  const band = asideAs('new2', AWAY.band, COMING);
  const reply = asideAs('new3', AWAY.reply, NOT_REPLIED);
  const followUp: Draft = {
    ...draftOf(dinner.to, 'write', false, dinner.thread),
    body: textOf(AWAY.followUp),
    follows: outReach(dinner, GROUPS).count,
  };
  const second: Draft = { ...reply, cancelled: undefined };
  const at: Inbox = { ...base, outs: [dinner] };

  switch (state) {
    case 'newCancelledInFollowUp':
      return { ...at, pane: { kind: 'compose' }, draft: followUp, asides: [band] };
    case 'newCancelledInNew':
      return { ...at, pane: { kind: 'compose' }, draft: second, asides: [band] };
    case 'newCancelledOpened':
      return opened({ ...at, pane: { kind: 'compose' }, draft: followUp, asides: [band] }, 'new2');
    case 'newCancelledAside':
      return opened({ ...at, pane: { kind: 'compose' }, draft: second, asides: [band] }, 'new2');
    case 'newCancelledTwo':
      return { ...at, pane: { kind: 'convo', id: dinner.thread }, asides: [band, reply] };
  }
}

/** ux #172989: a New message's Cancel answered while the host is in another box leaves that box alone, and its words wait as their own row. */
export function cancelsAway(inbox: Inbox, at?: number): boolean {
  const out = inbox.outs[countingAt(inbox, at)];

  if (out == null || out.invite != null || out.change != null || !isNew(out.thread)) return false;
  if (outsIn(inbox, out.thread).length > 1) return false;

  const here =
    (inbox.pane.kind === 'convo' && inbox.pane.id === out.thread) ||
    (inbox.pane.kind === 'compose' && inbox.draft?.thread === out.thread);

  return !here;
}

/** A new send takes the earlier message's Not cancelled. line away (sc-134174). */
function unsaid(outs: readonly Out[]): Out[] {
  return outs.map((out) => (out.notCancelled == null ? out : { ...out, notCancelled: undefined }));
}

/** sc-134174's states: the follow-up, New, or a Scheduled row's Send now, its Cancel refused, counting at 7 or gone. */
function notCancelledSeed(base: Inbox, state: Parameters<typeof notCancelledOf>[0]): Inbox {
  const { line, counting, of } = notCancelledOf(state);
  const stage: Stage = counting ? 'countdown' : 'sent';
  const left = counting ? LEFT_AT_OPEN : 0;

  switch (of) {
    case 'followUp':
      return {
        ...base,
        pane: { kind: 'convo', id: 'new' },
        outs: [
          outOf('sent', { seen: 41 }),
          outOf(stage, {
            subject: '',
            body: [{ kind: 'text', text: FOLLOW_UP }],
            at: '10:05',
            left,
            notCancelled: line,
          }),
        ],
      };
    case 'new':
      return {
        ...base,
        pane: { kind: 'convo', id: 'new' },
        outs: [outOf(stage, { left, notCancelled: line })],
      };
    case 'sendNow':
      return {
        ...base,
        pane: { kind: 'convo', id: SCHEDULED.id },
        outs: [
          outOf(stage, {
            thread: SCHEDULED.id,
            subject: SCHEDULED.subject,
            body: SCHEDULED.body,
            to: SCHEDULED.to,
            ticks: SCHEDULED.ticks,
            left,
            notCancelled: line,
          }),
        ],
      };
  }
}

function unreachedIn(...ids: readonly string[]): readonly Unreached[] {
  return ids.flatMap((id) => PARKING_UNREACHED.filter((one) => one.id === id));
}

function followUpResults(emailAt: string, textAt: string): Results {
  return {
    unreached: unreachedIn('tomas', 'yuki', 'amaka', 'sophie', 'joaquin'),
    reached: [
      person(
        'marta',
        'Marta Silva',
        'none',
        [{ mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: emailAt }],
        [],
      ),
      person(
        'priyanka',
        'Priyanka Nair',
        'none',
        [{ mark: 'delivered', word: `${MW.sms} · ${MW.delivered}`, why: textAt }],
        [],
      ),
    ],
  };
}

function twoReceiptsSeed(base: Inbox, state: ReceiptState): Inbox {
  const outs = [
    outOf('sent', {
      at: '09:12',
      seen: 41,
      results: { unreached: unreachedIn('tomas', 'priyanka', 'sophie'), reached: PARKING_REACHED },
    }),
    outOf('sent', {
      subject: '',
      body: textOf(FOLLOW_UP),
      at: '09:30',
      seen: 12,
      results: followUpResults('09:30', '09:31'),
    }),
  ];
  const reached = { kind: 'reached', of: 'new', thread: 'new' } as const;

  switch (state) {
    case 'twoReceipts':
      return { ...base, pane: { kind: 'convo', id: 'new' }, outs };
    case 'twoReceiptsFirst':
      return { ...base, pane: { ...reached, at: 'new' }, outs };
    case 'twoReceiptsFollowUp':
      return { ...base, pane: { ...reached, at: 'new+1' }, outs };
  }
}

/** The one guest a resend can tell: Email can reach them again, and their text waits, with no credits left, so the check is taller than a short window (sc-207881). */
const SHORT_WINDOW_ONE: Unreached = {
  ...person(
    'yuki',
    'Yuki Tanaka',
    'notConfirmed',
    [bounced(`${MW.inboxFull} (4.2.2)`), unconfirmed],
    ['fixEmail', 'toldInPerson'],
  ),
  address: 'yuki.tanaka@icloud.com',
};

const SHORT_WINDOW_PROGRESS: readonly Unreached[] = (
  [
    ['pilar', 'Pilar Moreno'],
    ['tariq', 'Tariq Aziz'],
    ['hanna', 'Hanna Lindqvist'],
  ] as const
).map(([id, name]) =>
  person(
    id,
    name,
    'inProgress',
    [{ mark: 'sent', word: `${MW.email} · ${MW.sent}`, why: '09:12' }, NO_PHONE],
    ['toldInPerson'],
  ),
);

function shortWindowSeed(base: Inbox, state: ShortWindowState): Inbox {
  const sent = outOf('sent', {
    at: '09:12',
    seen: 41,
    results: {
      unreached: [SHORT_WINDOW_ONE, ...SHORT_WINDOW_PROGRESS],
      reached: PARKING_REACHED,
    },
  });
  const inbox: Inbox = { ...base, balance: 0, outs: [sent], pane: { kind: 'convo', id: 'new' } };
  const resend = { thread: 'new', ticks: TICKS, of: 'new', at: 'new' } as const;

  switch (state) {
    case 'shortResend':
      return inbox;
    case 'shortResendWho':
      return { ...inbox, pane: { kind: 'reached', of: 'new', thread: 'new', at: 'new' } };
    case 'shortResendCheck':
      return { ...inbox, resend };
    case 'shortResendEdge':
      return { ...inbox, resend: { ...resend, edge: 'forward' } };
    case 'shortResendEdgeBack':
      return { ...inbox, resend: { ...resend, edge: 'back' } };
  }
}

function unconfirmedSeed(base: Inbox, state: UnconfirmedState): Inbox {
  const { left, settles } = unconfirmedOf(state);

  return {
    ...base,
    pane: { kind: 'convo', id: 'new' },
    outs: [
      outOf('sent', { seen: 41 }),
      outOf(left === 0 ? 'unconfirmed' : 'countdown', {
        subject: '',
        body: textOf(FOLLOW_UP),
        at: '10:05',
        left,
        settles,
        results: followUpResults('10:05', '10:06'),
        ...(left === 0 ? {} : { holding: 1 }),
      }),
    ],
  };
}

/** The browser stops waiting for Cancel's answer: the ten seconds ran on meanwhile, so either some are left to try again in, or nothing can be said yet. */
function waitedOut(out: Out): Out {
  const { holding: _holding, ...rest } = out;
  const left = Math.max(0, out.left - WAIT_SECONDS);

  return left === 0
    ? { ...rest, stage: 'unconfirmed', left }
    : { ...rest, left, notCancelled: 'offline' };
}

export function unconfirmedAt(inbox: Inbox): number {
  return lastAt(inbox.outs, 'unconfirmed');
}

/** The host confirmed this Send, so a late answer to an earlier Cancel waits for its answer rather than taking its box (sc-203924). */
export function sendWaits(inbox: Pick<Inbox, 'draft' | 'followUps'>): boolean {
  return [inbox.draft, ...(inbox.followUps ?? [])].some((one) => one?.going === 'waiting');
}

export function inConversation(inbox: Inbox, id: ConvoId): boolean {
  return (
    (inbox.pane.kind === 'convo' && inbox.pane.id === id) ||
    (inbox.pane.kind === 'compose' && inbox.draft?.thread === id)
  );
}

function settled(inbox: Inbox): Inbox {
  const at = unconfirmedAt(inbox);
  const out = inbox.outs[at];

  if (out == null) return inbox;
  if (out.settles?.by === 'went') {
    const { settles: _settles, unconfirmedSaid: _said, ...rest } = out;
    const went: Out = { ...rest, stage: 'sent', notCancelled: 'went' };

    return { ...inbox, outs: inbox.outs.map((one, index) => (index === at ? went : one)) };
  }
  if (inConversation(inbox, out.thread)) return changed(inbox, { kind: 'cancel', at });

  const outs = inbox.outs.filter((_, index) => index !== at);
  const typed =
    inbox.draft?.thread === out.thread
      ? inbox.draft
      : (inbox.followUps?.find((one) => one.thread === out.thread) ?? null);

  return {
    ...inbox,
    outs,
    draft: inbox.draft?.thread === out.thread ? null : inbox.draft,
    followUps: [
      ...(inbox.followUps ?? []).filter((one) => one.thread !== out.thread),
      {
        ...draftOf(out.to, 'write', false, out.thread),
        ...followUpOf({ ...inbox, outs }, out.thread, GROUPS),
        ...routesAfter(out),
        ticks: out.ticks,
        subject: out.subject,
        body: backInTheBox(out, typed),
        cancelled: { at: out.at },
      },
    ],
  };
}

/** sc-134137: a Send or Schedule that failed after a Cancel closed its check, said with the check's own words; a Schedule names its time. */
export function notSentWords(notSent: NotSentOut): string {
  const offline = notSent.why === 'offline';

  if (notSent.at == null) return offline ? MW.failOffline : MW.failRefused;

  return filled(offline ? MW.notScheduledOffline : MW.notScheduledRefused, {
    date: dayWords(notSent.at.day),
    time: notSent.at.time,
  });
}

/** sc-178072: a Send that failed in the same box while its Cancel was held, kept to be said beside the cancelled line. */
function failedBefore(inbox: Inbox): NotSentOut | undefined {
  const going = inbox.draft?.going;

  return going === 'offline' || going === 'refused' ? { why: going } : undefined;
}

/** sc-178072: the Not sent line goes when the host opens the check again or empties the box, as a failure line does today. */
function besideAfter(beside: NotSentOut | undefined, next: Partial<Draft>): NotSentOut | undefined {
  if (beside == null) return undefined;
  if (next.step === 'check') return undefined;
  if (next.body != null && blank(next.body)) return undefined;

  return beside;
}

/** A Cancel's words go back first, then a blank line, then what the same conversation's box held. */
function backInTheBox(out: Out, draft: Draft | null): readonly Segment[] {
  if (draft == null || draft.thread !== out.thread || blank(draft.body)) return out.body;

  return [...out.body, { kind: 'text', text: '\n\n' }, ...draft.body];
}

export const GATES =
  'The gates open at 17:30, not 17:00. Come to the side gate on Marylebone Road.';

export const NOT_SCHEDULED_AT = { day: '2026-11-05', time: '17:00' };

/** The box of a follow-up to `new`'s sent message, its words given back by a Cancel. */
function followUpDraft(base: Inbox, body: readonly Segment[]): Draft {
  return {
    ...draftOf(COMING, 'write', false),
    ...followUpOf({ ...base, outs: [outOf('sent')] }, 'new', GROUPS),
    body,
  };
}

function cancelThenFailed(base: Inbox, scheduled: boolean, failsAgain: boolean): Inbox {
  const notSent: NotSentOut = scheduled
    ? { why: 'refused', at: NOT_SCHEDULED_AT }
    : { why: 'offline' };

  return {
    ...base,
    pane: { kind: 'compose' },
    cancelled: true,
    draft: followUpDraft(base, [{ kind: 'text', text: GATES }]),
    outs: [
      outOf('sent', { seen: 41 }),
      outOf('failed', {
        subject: '',
        body: [{ kind: 'text', text: FOLLOW_UP }],
        at: '10:05',
        notSent: failsAgain ? { ...notSent, again: scheduled ? 'offline' : 'refused' } : notSent,
      }),
    ],
  };
}

/** sc-178072: the follow-up cancelled at "Sending in 1…", then the Gates follow-up's Send or Later… failing before that Cancel answered. */
function cancelledBeside(base: Inbox, state: (typeof CANCEL_BESIDE_STATES)[number]['key']): Inbox {
  const why = state.endsWith('Refused') ? 'refused' : 'offline';
  const failedBeside: NotSentOut | undefined =
    state === 'cancelBesideCleared' || state === 'cancelBesideNone'
      ? undefined
      : state.startsWith('cancelBesideSchedule')
        ? { why, at: NOT_SCHEDULED_AT }
        : { why };
  const draft = followUpDraft(base, [
    { kind: 'text', text: FOLLOW_UP },
    { kind: 'text', text: '\n\n' },
    { kind: 'text', text: GATES },
  ]);

  return {
    ...base,
    pane: { kind: 'compose' },
    cancelled: true,
    failedBeside,
    draft,
    outs: [outOf('sent', { seen: 41 })],
  };
}

function triedAgain(inbox: Inbox): Inbox {
  return restage(inbox, 'failed', (out) =>
    out.notSent == null ? out : { ...out, notSent: { ...out.notSent, waiting: true } },
  );
}

function answeredAgain(inbox: Inbox): Inbox {
  const at = lastAt(inbox.outs, 'failed');
  const out = inbox.outs[at];

  if (out?.notSent?.waiting !== true) return inbox;

  const { again, waiting: _waiting, ...notSent } = out.notSent;

  if (again != null)
    return {
      ...inbox,
      outs: inbox.outs.map((one, index) =>
        index === at ? { ...one, notSent: { ...notSent, why: again } } : one,
      ),
    };

  const when = out.notSent?.at;

  if (when == null)
    return {
      ...inbox,
      outs: inbox.outs.map((one, index) =>
        index === at ? { ...one, stage: 'countdown', left: 10, notSent: undefined } : one,
      ),
    };

  return {
    ...inbox,
    outs: inbox.outs.filter((_, index) => index !== at),
    scheds: [
      ...inbox.scheds,
      {
        id: nextId(new Set(inbox.scheds.map((one) => one.id)), 'sched'),
        subject: out.subject,
        body: out.body,
        to: out.to,
        ticks: out.ticks,
        day: when.day,
        time: when.time,
        cancelledAt: null,
      },
    ],
  };
}

export const SHUTTLE = 'Shuttle from the station';

function cancelThenNewFailed(base: Inbox): Inbox {
  return {
    ...base,
    pane: { kind: 'compose' },
    cancelled: true,
    draft: followUpDraft(base, [{ kind: 'text', text: GATES }]),
    asides: [
      {
        ...draftOf(COMING, 'check', false, 'new2'),
        subject: SHUTTLE,
        body: [
          {
            kind: 'text',
            text: 'A shuttle leaves Baker Street station at 16:30 and 17:00 for the gates.',
          },
        ],
        going: 'waiting',
      },
    ],
    asideFails: { new2: 'refused' },
    outs: [outOf('sent', { seen: 41 })],
  };
}

/** A New left while Soirely answers its Send, or refused, keeps its own row; any other draft stays as it was. */
function setsAside(inbox: Inbox): boolean {
  const draft = inbox.draft;

  return (
    inbox.pane.kind === 'compose' &&
    draft?.going != null &&
    draft.invite == null &&
    isNew(draft.thread) &&
    outsIn(inbox, draft.thread).length === 0
  );
}

/** A New with words the host leaves for a conversation waits as its own untagged row (sc-173263). */
function leavesWords(inbox: Inbox): boolean {
  const draft = inbox.draft;

  return (
    inbox.pane.kind === 'compose' &&
    draft != null &&
    draft.going == null &&
    draft.invite == null &&
    isNew(draft.thread) &&
    outsIn(inbox, draft.thread).length === 0 &&
    asideOf(inbox, draft.thread) == null &&
    hasWords(draft)
  );
}

function leftFor(inbox: Inbox, pane: Pane): Inbox {
  const left = { ...inbox, pane };

  return (setsAside(inbox) || leavesWords(inbox)) && inbox.draft != null
    ? { ...left, draft: null, asides: [...asidesOf(inbox), inbox.draft] }
    : left;
}

/** New opens the latest New waiting untagged, never a Cancelled or failed one (sc-173263). */
export function latestWaitingNew(inbox: Pick<Inbox, 'asides'>): ConvoId | null {
  const waiting = asidesOf(inbox).filter((one) => one.cancelled == null && one.going == null);

  return waiting.at(-1)?.thread ?? null;
}

function asideOfCancelled(inbox: Inbox, id: ConvoId): boolean {
  const aside = asideOf(inbox, id);

  return aside != null && openedCancelled(aside);
}

function openedCancelled(aside: Draft): boolean {
  return aside.cancelled != null || (aside.wasCancelled === true && aside.going == null);
}

function writesIn(inbox: Inbox, id: ConvoId): boolean {
  const draft = inbox.draft;

  return draft != null && draft.thread === id && draft.invite == null && hasWords(draft);
}

/** Who it reached and its resend come back to the box as it was left; an open resend check stays in its place (sc-205047). */
function backInItsBox(inbox: Inbox, id: ConvoId): Inbox {
  const resending = inbox.resend?.thread === id;

  return {
    ...inbox,
    pane: resending ? { kind: 'convo', id } : { kind: 'compose' },
    refused: undefined,
    resend: resending ? inbox.resend : null,
  };
}

function resendsIn(inbox: Inbox): ConvoId {
  const pane = inbox.pane;

  if (inbox.resend != null) return inbox.resend.thread;
  if (pane.kind === 'convo') return pane.id;
  if (pane.kind === 'reached') return pane.thread;

  return (pane.kind === 'compose' ? inbox.draft?.thread : null) ?? 'parking';
}

/** A row set aside opens with its words; the box it displaces keeps them, a New as its own row and a follow-up in its own conversation (sc-172489). */
function opened(inbox: Inbox, id: ConvoId): Inbox {
  const aside = asideOf(inbox, id);

  if (aside == null) return leftFor(inbox, { kind: 'convo', id });

  return {
    ...inbox,
    ...displaced(inbox, id),
    pane: { kind: 'compose' },
    draft: {
      ...aside,
      going: aside.foundNobody === aside.to ? undefined : aside.going,
      cancelled: undefined,
      wasCancelled: openedCancelled(aside),
      seed: (inbox.draft?.seed ?? 0) + 1,
    },
    cancelled: openedCancelled(aside),
    refused: undefined,
  };
}

/** The box a row's opening displaces keeps its words: a New as its own row, a follow-up in its own conversation. */
function displaced(inbox: Inbox, id: ConvoId): Pick<Inbox, 'asides' | 'followUps'> {
  const draft = inbox.draft;
  const others = asidesOf(inbox).filter((one) => one.thread !== id);
  const keep = draft != null && draft.thread !== id && hasWords(draft) ? draft : null;

  if (keep == null) return { asides: others, followUps: inbox.followUps };
  if (outsIn(inbox, keep.thread).length === 0)
    return { asides: [...others, keep], followUps: inbox.followUps };

  return {
    asides: others,
    followUps: [...(inbox.followUps ?? []).filter((one) => one.thread !== keep.thread), keep],
  };
}

/** ‹ Messages keeps what opening another conversation keeps: a New set aside, and a follow-up's box with words in it. */
function idled(inbox: Inbox): Inbox {
  const left = leftFor(inbox, { kind: 'idle' });
  const draft = left.draft;
  const kept =
    draft != null &&
    draft.invite == null &&
    !blank(draft.body) &&
    outsIn(inbox, draft.thread).length > 0;

  return { ...left, draft: kept ? draft : null, cancelled: false };
}

/** Before a New opened from another page: the open box keeps its words, as opening another conversation keeps them. */
export function setAside(inbox: Inbox): Inbox {
  const left = idled(inbox);

  return { ...left, ...displaced(left, freshId(left)), draft: null };
}

export function backTo(inbox: Pick<Inbox, 'asides'>, id: ConvoId): string | null {
  const aside = asideOf(inbox, id);

  if (aside == null) return null;
  if (aside.foundNobody === aside.to) return 'refused';
  if (aside.going === 'waiting') return 'check';

  return aside.going == null ? 'body' : 'not-sent';
}

function asideAnswered(inbox: Inbox, thread: ConvoId, nobody = false): Inbox {
  const aside = asideOf(inbox, thread);

  if (aside?.going !== 'waiting') return inbox;
  if (nobody)
    return {
      ...inbox,
      asides: asidesOf(inbox).map((one) =>
        one === aside ? { ...aside, step: 'write', going: 'refused', foundNobody: aside.to } : one,
      ),
    };

  const { [thread]: fails, ...asideFails } = inbox.asideFails ?? {};
  const others = asidesOf(inbox).filter((one) => one !== aside);

  if (fails != null)
    return {
      ...inbox,
      asides: asidesOf(inbox).map((one) => (one === aside ? { ...aside, going: fails } : one)),
      asideFails,
    };

  return { ...inbox, asides: others, outs: [...unsaid(inbox.outs), going(aside)] };
}

function going(
  draft: Pick<Draft, 'thread' | 'subject' | 'body' | 'to' | 'ticks' | 'closed' | 'hour'> & {
    listed?: number | undefined;
  },
): Out {
  const closed = chosenIds(draft.to).length === 0 ? undefined : draft.closed;

  return {
    ...(draft.listed == null ? {} : { listed: draft.listed }),
    ...(closed == null ? {} : { closed, hour: draft.hour }),
    thread: draft.thread,
    subject: draft.subject,
    body: draft.body,
    to: draft.to,
    ticks: draft.ticks,
    stage: 'countdown',
    left: 10,
    at: NOW,
    seen: closed == null ? 3 : 1,
  };
}

function firstGreeting(to: Audience): string {
  const first = firstOf(to, GROUPS);

  return first == null ? '' : greetingOf(first);
}

function invitationOut(draft: Draft, inbox: Inbox): Out {
  const check = inviteCheck(draft, inbox.balance, GROUPS);

  return {
    ...going({ ...draft, subject: MW.invitation }),
    invite: {
      note: draft.invite?.note.trim() ?? '',
      again: draft.invite?.again === true,
      count: check.count,
      reached: check.count - check.cant,
      greeting: firstGreeting(draft.to),
    },
  };
}

/** Before you come's resend, sent on each channel the host ticked as the check counted it: an email to each address added since, WhatsApp to each who agreed to it in place of a text, a text to each other mobile, and Held once the credits run out. */
function beforeResent(inbox: Inbox, thread: ConvoId, ticks: Ticks): Inbox {
  const texted: Record<string, Texted> = { ...inbox.texted };
  const updates = { ...inbox.updates };
  const was = inbox.resent?.[thread] ?? { people: {}, more: false };
  const people: Record<string, Ticks> = { ...was.people };
  const whatsAppHeld = [...(was.whatsAppHeld ?? [])];
  const left = { balance: inbox.balance };

  for (const one of beforeWho(inbox, thread).waiting) {
    const emailed =
      ticks.email &&
      savedOn(inbox, one.id, thread).some((update) => !update.sent && update.fix !== 'addPhone');
    const whatsApp = ticks.whatsApp && BEFORE_WHATSAPP.has(one.id);

    if (emailed)
      updates[one.id] = (updates[one.id] ?? []).map((update) =>
        update.sentOn.includes(thread) ? update : { ...update, sentOn: [...update.sentOn, thread] },
      );
    if (whatsApp) {
      const credits = BEFORE_WHATSAPP.get(one.id) ?? 0;

      people[one.id] = { email: false, sms: false, whatsApp: true };
      if (credits > left.balance) whatsAppHeld.push(one.id);
      else left.balance -= credits;
    } else if (ticks.sms && one.phone != null && one.phone.stopped !== true) {
      const sent = textedOf(one.phone, left.balance);

      texted[textedAt(thread, one.id)] = sent;
      if (sent !== 'held') left.balance -= one.phone.perPart;
    }
  }

  return {
    ...inbox,
    balance: left.balance,
    texted,
    updates,
    resent: { ...inbox.resent, [thread]: { people, more: false, whatsAppHeld } },
  };
}

/** A page-only message's resend, sent: each still on their page only told on the channels the check counted, texts and WhatsApp charged as Send by SMS is, and held without the credits. */
function resentOn(inbox: Inbox, thread: ConvoId, ticks: Ticks): Inbox {
  if (offRefuses(inbox, thread)) return { ...inbox, beforeOff: { known: true } };
  if (openOf(inbox, thread) === 'before') return beforeResent(inbox, thread, ticks);
  if (openOf(inbox, thread) !== 'pageOnly') return sentAgainTo(inbox, thread, ticks);

  const kept = marksAt(inbox, thread, 'pageOnly');
  const marks = inbox.marked[kept] ?? [];
  const was = inbox.resent?.[kept] ?? { people: {}, more: false };
  const people: Record<string, Ticks> = { ...was.people };
  const texted: Record<string, Texted> = { ...inbox.texted };
  const whatsAppHeld = [...(was.whatsAppHeld ?? [])];
  const left = { balance: inbox.balance };

  for (const listed of PAGE_ONLY) {
    const one = pageOnlySaved(listed, inbox.updates[listed.id]);
    const at = textedAt(kept, one.id);

    if (marks.includes(one.id) || was.people[one.id] != null || texted[at] != null) continue;

    const by = pageOnlyBy(one, ticks);

    if (by.email || by.whatsApp) people[one.id] = { ...by, sms: false };
    if (by.whatsApp) {
      const credits = whatsAppCreditsFor([one.id]);

      if (credits > left.balance) whatsAppHeld.push(one.id);
      else left.balance -= credits;
    }
    if (by.sms && one.phone != null) {
      const sent = textedOf(one.phone, left.balance);

      texted[at] = sent;
      if (sent !== 'held') left.balance -= one.phone.perPart;
    }
  }

  return {
    ...inbox,
    balance: left.balance,
    texted,
    resent: {
      ...inbox.resent,
      [kept]: { people, more: was.more || ticks.email, whatsAppHeld },
    },
  };
}

/** Every other message's resend, sent: each guest its check counted is on their way again on that message only, and charged as the check said (sc-205047). */
function sentAgainTo(inbox: Inbox, thread: ConvoId, ticks: Ticks): Inbox {
  const of = openOf(inbox, thread);
  const at = marksAt(inbox, thread, of);
  const { waiting } = whoOf(inbox, of, thread, GROUPS, at);
  const { tellable, emailed, texted, whatsApped, byPhone, newPhone } = tellableOf(
    inbox,
    waiting,
    at,
    ticks,
    of,
  );
  const was = inbox.resent?.[at] ?? { people: {}, more: false };
  const people: Record<string, Ticks> = { ...was.people };
  const whatsAppHeld = [...(was.whatsAppHeld ?? [])];
  const textHeld = [...(was.textHeld ?? [])];
  const texts: Record<string, Texted> = { ...inbox.texted };
  const updates = { ...inbox.updates };
  let left = inbox.balance;

  for (const one of tellable) {
    const saved = updates[one.id] ?? [];
    const goes = (update: Update) => (update.fix === 'addPhone' ? ticks.sms : ticks.email);
    const isSaved = saved.some((update) => !update.sentOn.includes(at) && goes(update));

    if (isSaved)
      updates[one.id] = saved.map((update) =>
        update.sentOn.includes(at) || !goes(update)
          ? update
          : { ...update, sentOn: [...update.sentOn, at] },
      );
    if (texted.includes(one) && one.phone != null && byPhone(one)) {
      const sent = textedOf(one.phone, left);

      texts[textedAt(at, one.id)] = sent;
      if (sent !== 'held') left -= one.phone.perPart;
      continue;
    }

    const by: Ticks = {
      email: emailed.includes(one) && !isSaved,
      sms: texted.includes(one) && !newPhone(one),
      whatsApp: whatsApped.includes(one),
    };
    const credits = by.whatsApp ? whatsAppCreditsFor([one.id]) : texted.includes(one) ? 1 : 0;

    if (channelsOf(by).length > 0) people[one.id] = by;
    if (credits <= left) left -= credits;
    else (by.whatsApp ? whatsAppHeld : textHeld).push(one.id);
  }

  return {
    ...inbox,
    balance: left,
    texted: texts,
    updates,
    resent: { ...inbox.resent, [at]: { ...was, people, whatsAppHeld, textHeld } },
  };
}

export function flyingOf(inbox: Inbox): readonly { at: MarksAt; ids: readonly string[] }[] {
  const outs = inbox.outs
    .filter((out) => reachedOfOut(out) !== 'pageOnly')
    .map((out) => ({ of: reachedOfOut(out), thread: out.thread, at: addressOf(inbox, out) }));
  const samples = [
    { of: parkingOf(inbox), thread: 'parking' as ConvoId },
    { of: 'invite' as const, thread: 'invite' as ConvoId },
    ...inbox.scheds
      .filter((one) => one.outcome === 'sent')
      .map((one) => ({ of: 'sched' as const, thread: one.id })),
  ].map((one) => ({ ...one, at: one.thread as MarksAt }));

  return [...samples, ...outs].flatMap(({ of, thread, at }) => {
    const again = (id: string) => {
      const saved = savedOn(inbox, id, at);

      return (
        textedIn(inbox, at, id) === 'sent' ||
        inbox.resent?.[at]?.people[id] != null ||
        (saved.length > 0 && saved.every((one) => one.sent))
      );
    };
    const ids = whoOf(inbox, of, thread, GROUPS, at)
      .groups.filter((group) => group.key === 'inProgress')
      .flatMap((group) => group.people.map((one) => one.id))
      .filter(again);

    return ids.length === 0 ? [] : [{ at, ids }];
  });
}

/** Those on their way that were not when the page opened: a state that opens on a Send again stays as drawn. */
export function flyingSince(
  inbox: Inbox,
  drawn: ReturnType<typeof flyingOf>,
): ReturnType<typeof flyingOf> {
  return flyingOf(inbox).flatMap(({ at, ids }) => {
    const were = drawn.filter((one) => one.at === at).flatMap((one) => one.ids);
    const since = ids.filter((id) => !were.includes(id));

    return since.length === 0 ? [] : [{ at, ids: since }];
  });
}

/** A message going to guests whose address was put right first goes to the new one, so they are not among those it cannot tell. */
function alreadyFixed(inbox: Inbox, out: Out): Out {
  const unreached = SO_FAR.cant.filter((one) => (inbox.updates[one.id] ?? []).length === 0);

  return reachedOfOut(out) !== 'new' || unreached.length === SO_FAR.cant.length
    ? out
    : { ...out, results: { unreached, reached: SO_FAR.done } };
}

export function changed(inbox: Inbox, change: Change): Inbox {
  switch (change.kind) {
    case 'stop':
      return { ...inbox, stopped: { ...inbox.stopped, [change.id]: change.stop } };
    case 'letWrite':
      return {
        ...inbox,
        stopped: Object.fromEntries(
          Object.entries(inbox.stopped ?? {}).filter(([id]) => id !== change.id),
        ),
      };
    case 'open': {
      const waiting = inbox.followUps?.find((one) => one.thread === change.id);

      if (waiting != null) {
        const kept = displaced(inbox, change.id);

        return {
          ...inbox,
          ...kept,
          pane: { kind: 'compose' },
          draft: {
            ...waiting,
            ...(openedCancelled(waiting) ? { cancelled: undefined, wasCancelled: true } : {}),
            seed: (inbox.draft?.seed ?? 0) + 1,
          },
          followUps: kept.followUps?.filter((one) => one !== waiting),
          cancelled: openedCancelled(waiting),
          refused: undefined,
          resend: null,
        };
      }

      if (writesIn(inbox, change.id)) return backInItsBox(inbox, change.id);

      return {
        ...opened(inbox, change.id),
        cancelled: asideOfCancelled(inbox, change.id),
        refused: undefined,
        resend: inbox.resend?.thread === change.id ? inbox.resend : null,
      };
    }
    case 'idle':
      return idled(inbox);
    case 'arrive':
      return {
        ...inbox,
        present: inbox.present.includes(change.id) ? inbox.present : [...inbox.present, change.id],
        done: inbox.done.filter((id) => id !== change.id),
        ...(answeredOf(inbox, change.id)
          ? {
              answered: (inbox.answered ?? []).filter((id) => id !== change.id),
              wroteAgain: {
                ...inbox.wroteAgain,
                [change.id]: inbox.answers[change.id as GuestId]?.length ?? 0,
              },
            }
          : {}),
        arrived: change.id,
        fresh: change.id,
      };
    case 'settle':
      return { ...inbox, fresh: null };
    case 'done':
      return {
        ...inbox,
        done: [change.id, ...inbox.done.filter((id) => id !== change.id)],
        doneAt: { ...inbox.doneAt, [change.id]: change.at },
        arrived: inbox.arrived === change.id ? null : inbox.arrived,
        fresh: inbox.fresh === change.id ? null : inbox.fresh,
      };
    case 'waiting':
      return { ...inbox, done: inbox.done.filter((id) => id !== change.id) };
    case 'answer': {
      const by =
        change.by ?? (change.id === 'unknown' ? 'email' : guestOf(inbox, change.id).toldBy);
      const untold = change.untold === true;
      const credits = change.refused == null && !untold ? noticePrice(change.id, by) : 0;
      const held = credits > inbox.balance;
      const answer: Answer = {
        text: change.text,
        at: NOW,
        stage: change.refused == null && change.waits == null && !untold ? 'sending' : 'told',
        ...(untold ? { untold } : {}),
        ...(change.by != null ? { by } : {}),
        ...(held ? { notice: 'held' as const } : {}),
        ...(change.refused == null ? {} : { refused: change.refused }),
        ...(change.waits == null ? {} : { waits: change.waits }),
      };

      const answered =
        isGuest(change.id) && !answeredOf(inbox, change.id)
          ? [...(inbox.answered ?? []), change.id]
          : inbox.answered;

      return {
        ...inbox,
        balance: held ? inbox.balance : inbox.balance - credits,
        answers: { ...inbox.answers, [change.id]: [...(inbox.answers[change.id] ?? []), answer] },
        replies: { ...inbox.replies, [replyAt(inbox, change.id)]: '' },
        ...(answered == null ? {} : { answered }),
      };
    }
    case 'reply':
      return {
        ...inbox,
        replies: { ...inbox.replies, [replyAt(inbox, change.id)]: change.text },
      };
    case 'told':
      return {
        ...inbox,
        answers: {
          ...inbox.answers,
          [change.id]: (inbox.answers[change.id] ?? []).map((answer) =>
            answer.stage === 'sending' ? { ...answer, stage: 'told' } : answer,
          ),
        },
      };
    case 'compose':
      return {
        ...inbox,
        pane: { kind: 'compose' },
        draft: change.draft,
        cancelled: false,
        failedBeside: undefined,
        refused: undefined,
      };
    case 'unrefused':
      return inbox.refused?.at === change.at ? { ...inbox, refused: undefined } : inbox;
    case 'halted': {
      const at = change.refusedAt;
      const was = inbox.refused?.at === at ? inbox.refused.count : 0;

      return {
        ...inbox,
        halt: change.halt,
        refused: at == null ? inbox.refused : { at, count: was + 1 },
        scheds: change.halt.known ? inbox.scheds.map(caughtIfWaiting) : inbox.scheds,
      };
    }
    case 'draft':
      return inbox.draft == null
        ? inbox
        : {
            ...inbox,
            draft: { ...inbox.draft, ...change.draft },
            failedBeside: besideAfter(inbox.failedBeside, change.draft),
          };
    case 'go': {
      if (inbox.draft == null) return inbox;
      if (inviteShut(inbox.draft, inbox.balance, GROUPS))
        return { ...inbox, draft: { ...closedNow(inbox.draft), shut: true } };

      const draft = closedNow(inbox.draft);

      if (lastGoesAt(inbox, 'check')) return refusedFollowUp(inbox);

      const out = draft.invite == null ? going(draft) : invitationOut(draft, inbox);
      const nth = nextNth(inbox, draft.thread);

      return {
        ...inbox,
        outs: [
          ...unsaid(inbox.outs),
          { ...alreadyFixed(inbox, out), ...(nth === 0 ? {} : { nth }) },
        ],
        draft: null,
        cancelled: false,
        failedBeside: undefined,
        pane: inDraft(inbox) ? { kind: 'convo', id: draft.thread } : inbox.pane,
      };
    }
    case 'followRefused':
      return refusedFollowUp(inbox);
    case 'followRestored':
      return restoredFollowUp(inbox);
    case 'press':
      return inbox.draft == null
        ? inbox
        : {
            ...inbox,
            outs: unsaid(inbox.outs),
            failedBeside: undefined,
            draft: { ...inbox.draft, going: 'waiting' },
          };
    case 'tick':
      return {
        ...inbox,
        outs: inbox.outs.map((out) =>
          out.stage !== 'countdown' || out.holding != null
            ? out
            : out.left <= 1 && out.settles != null
              ? { ...out, stage: 'unconfirmed', left: 0, notCancelled: undefined }
              : out.left <= 1
                ? { ...out, stage: 'sending', left: 0, notCancelled: atZero(out.notCancelled) }
                : { ...out, left: out.left - 1 },
        ),
      };
    case 'hold': {
      const at = countingAt(inbox, change.at);
      const holding = Math.max(0, ...inbox.outs.map((out) => out.holding ?? 0)) + 1;

      return {
        ...inbox,
        outs: inbox.outs.map((out, index) =>
          index === at && out.holding == null ? { ...out, holding, notCancelled: undefined } : out,
        ),
      };
    }
    case 'waitedOut':
      return {
        ...inbox,
        outs: inbox.outs.map((out) => (out.holding === change.holding ? waitedOut(out) : out)),
      };
    case 'unconfirmedSaid':
      return {
        ...inbox,
        outs: inbox.outs.map((out) =>
          out.stage === 'unconfirmed' ? { ...out, unconfirmedSaid: true } : out,
        ),
      };
    case 'settled':
      return settled(inbox);
    case 'cancel': {
      const at = countingAt(inbox, change.at);
      const out = inbox.outs[at];

      if (out == null) return inbox;

      const sched = inbox.scheds.find((one) => one.id === out.thread);

      if (cancelsAway(inbox, at))
        return {
          ...inbox,
          outs: inbox.outs.filter((_, index) => index !== at),
          asides: [
            ...asidesOf(inbox),
            {
              ...draftOf(out.to, 'write', false, out.thread),
              ...routesAfter(out),
              ticks: out.ticks,
              subject: out.subject,
              body: out.body,
              cancelled: { at: out.at },
            },
          ],
        };

      if (sched != null)
        return {
          ...inbox,
          outs: inbox.outs.filter((_, index) => index !== at),
          pane: { kind: 'convo', id: sched.id },
        };

      const outs = inbox.outs.filter((_, index) => index !== at);

      return {
        ...inbox,
        outs,
        cancelled: true,
        failedBeside: failedBefore(inbox) ?? inbox.failedBeside,
        pane: { kind: 'compose' },
        resend: null,
        draft: {
          thread: out.thread,
          to: out.to,
          ticks: out.ticks,
          subject: out.invite == null ? out.subject : '',
          body: backInTheBox(out, inbox.draft),
          step: 'write',
          seed: (inbox.draft?.seed ?? 0) + 1,
          ...(out.closed == null ? {} : { closed: out.closed, hour: out.hour }),
          ...(out.invite == null
            ? followUpOf({ ...inbox, outs }, out.thread, GROUPS)
            : {
                invite: {
                  note: out.invite.note,
                  again: out.invite.again,
                  wrong: false,
                  pressed: false,
                },
              }),
        },
      };
    }
    case 'stage':
      return restage(inbox, change.from, (out) => ({
        ...out,
        stage: change.to,
        ...(change.from === 'sending' && change.to === 'sent' ? { handedOff: true as const } : {}),
      }));
    case 'tryAgain':
      return triedAgain(inbox);
    case 'answeredAgain':
      return answeredAgain(inbox);
    case 'asideAnswered':
      return asideAnswered(inbox, change.thread, change.nobody);
    case 'reached':
      return {
        ...inbox,
        pane:
          change.of === 'before'
            ? { kind: 'convo', id: change.thread }
            : { kind: 'reached', of: change.of, thread: change.thread, at: change.at },
        resend: null,
      };
    case 'toldInPerson': {
      const on = change.thread ?? 'parking';
      const thread = marksAt(inbox, on, openOf(inbox, on));
      const marks = inbox.marked[thread] ?? [];

      return {
        ...inbox,
        unreached:
          thread === 'parking'
            ? inbox.unreached.filter((one) => one.id !== change.id)
            : inbox.unreached,
        marked: {
          ...inbox.marked,
          [thread]: marks.includes(change.id) ? marks : [...marks, change.id],
        },
      };
    }
    case 'undoTold': {
      const kept = new Set([...inbox.unreached.map((one) => one.id), change.id]);
      const thread = marksAt(inbox, change.thread, openOf(inbox, change.thread));

      return {
        ...inbox,
        unreached:
          thread === 'parking'
            ? (inbox.reasons === true ? REASONS_UNREACHED : PARKING_UNREACHED).filter((one) =>
                kept.has(one.id),
              )
            : inbox.unreached,
        marked: {
          ...inbox.marked,
          [thread]: (inbox.marked[thread] ?? []).filter((id) => id !== change.id),
        },
      };
    }
    case 'fixed':
    case 'notNow':
    case 'sendAgain': {
      const { id } = change;
      const at = marksAt(inbox, change.thread, openOf(inbox, change.thread));
      const now = inbox.updates[id] ?? [];
      const next =
        change.kind === 'fixed'
          ? [...now, { fix: change.fix, address: change.address, sentOn: [], laterOn: [] }]
          : now.map((one) =>
              one.sentOn.includes(at)
                ? one
                : change.kind === 'notNow'
                  ? { ...one, laterOn: [...one.laterOn, at] }
                  : { ...one, sentOn: [...one.sentOn, at] },
            );

      return { ...inbox, updates: { ...inbox.updates, [id]: next } };
    }
    case 'textSms': {
      const on = change.thread ?? (inbox.pane.kind === 'reached' ? inbox.pane.thread : 'parking');
      const at = marksAt(inbox, on, openOf(inbox, on));
      const recovery = recoveryOf(inbox, at, change.id);
      const phone =
        recovery?.phone ??
        [...REASONS_UNREACHED, ...PAGE_ONLY, ...BEFORE_SENT.beforeSentEmailOnly.unreached].find(
          (one) => one.id === change.id,
        )?.phone;

      if (phone == null) return inbox;
      if (recovery?.shut != null) return { ...inbox, outs: inbox.outs.map(shutSince) };

      const texted = textedOf(phone, inbox.balance);
      const { credits } = trySmsOf(phone, inbox.balance);

      return {
        ...inbox,
        balance: texted === 'held' ? inbox.balance : inbox.balance - credits,
        texted: {
          ...inbox.texted,
          [textedAt(at, change.id)]: texted,
        },
      };
    }
    case 'resend': {
      const of = change.of ?? inbox.resend?.of;
      const at = change.at ?? inbox.resend?.at;
      const thread = resendsIn(inbox);

      if (change.resend == null) {
        const closed = { ...inbox, resend: null };

        return inbox.resend != null && writesIn(inbox, thread)
          ? backInItsBox(closed, thread)
          : closed;
      }

      return {
        ...inbox,
        pane: { kind: 'convo', id: thread },
        resend: {
          thread,
          ticks: change.resend,
          ...(of == null ? {} : { of }),
          ...(at == null ? {} : { at }),
        },
      };
    }
    case 'resent':
      return resentOn(inbox, change.thread, change.ticks);
    case 'landed':
      return {
        ...inbox,
        unreached:
          change.at === 'parking'
            ? inbox.unreached.filter((one) => !change.ids.includes(one.id))
            : inbox.unreached,
        landed: {
          ...inbox.landed,
          [change.at]: [...(inbox.landed?.[change.at] ?? []), ...change.ids],
        },
      };
    case 'untold':
      return { ...inbox, untold: change.untold, toldAs: null };
    case 'tellSent':
      return {
        ...inbox,
        untold: change.untold,
        toldAs: null,
        outs: change.out == null ? inbox.outs : [...unsaid(inbox.outs), change.out],
      };
    case 'match':
      return { ...inbox, matched: change.name };
    case 'schedule': {
      const draft = inbox.draft;

      if (draft == null) return inbox;

      const id = nextId(new Set(inbox.scheds.map((one) => one.id)), 'sched');

      return {
        ...inbox,
        scheds: [
          ...inbox.scheds,
          {
            id,
            subject: draft.subject,
            body: draft.body,
            to: draft.to,
            ticks: draft.ticks,
            day: change.day,
            time: change.time,
            cancelledAt: null,
          },
        ],
        draft: null,
        failedBeside: undefined,
        pane: { kind: 'convo', id },
      };
    }
    case 'resched':
      return {
        ...inbox,
        scheds: inbox.scheds.map((one) =>
          one.id === change.id ? { ...one, ...change.sched } : one,
        ),
      };
    case 'sendNow': {
      const sched = inbox.scheds.find((one) => one.id === change.id);

      if (sched == null) return inbox;

      return {
        ...inbox,
        outs: [...unsaid(inbox.outs), going({ ...sched, thread: sched.id })],
        pane: { kind: 'convo', id: sched.id },
      };
    }
    default:
      return inbox;
  }
}

/** The inbox as it was left, so the sidebar's count and a return to Messages keep it. */
let kept: Inbox | null = null;

/** Replies still on their way. Messages opened again reads the kept inbox before the page it replaces has landed them. */
const onTheirWay = new Map<AnswerChange['id'], AnswerChange>();

export function keepInbox(inbox: Inbox): void {
  kept = inbox;
}

export function keptInbox(): Inbox {
  return [...onTheirWay.values()].reduce(changed, kept ?? seedOf(null));
}

export function startAnswer(answer: AnswerChange): void {
  onTheirWay.set(answer.id, answer);
}

export function endAnswer(id: AnswerChange['id']): void {
  onTheirWay.delete(id);
}

/** Lands every reply still on its way in the kept inbox, as the host leaves Messages. */
export function landAnswers(): void {
  kept = keptInbox();
  onTheirWay.clear();
}

/** The Automatic messages card as it was left, so a draft stays a draft, and a live event live, on a return to Messages. */
let keptAuto: AutoState | null = null;
let wasDraft = false;

export function keepAutomatic(automatic: AutoState): void {
  keptAuto = { ...automatic, loading: false, notLoaded: false, confirm: null, said: '' };
  wasDraft ||= !automatic.plan.published;
}

/** What a return to Messages opens on: the card as left, following an event made live or taken back to draft on another page. */
export function keptAutomatic(draft: boolean): AutoState {
  if (keptAuto == null) return autoSeed(draft ? 'draft' : 'live');
  if (keptAuto.plan.published !== draft) return keptAuto;

  return draft ? autoSeed('draft') : { ...publish(keptAuto), said: '' };
}

/** Whether a draft was made live here: Back to that draft's link then keeps it live. */
export function madeLiveHere(): boolean {
  return wasDraft && keptAuto?.plan.published === true;
}

export function resetInbox(): void {
  kept = null;
  onTheirWay.clear();
  keptAuto = null;
  wasDraft = false;
  shortcutsOn = true;
}

let shortcutsOn = true;

export function singleKeys(): boolean {
  return shortcutsOn;
}

export function setSingleKeys(on: boolean): void {
  shortcutsOn = on;
}

export const TELL = {
  count: 130,
  pills: [
    { channel: 'email', count: 128 },
    { channel: 'sms', count: 30 },
    { channel: 'whatsApp', count: 4 },
  ] as const,
  cannot: 2,
  credits: 30 + whatsAppCreditsFor(WHATSAPP.all.reaches),
  movedTo: '2026-11-05T17:30:00Z',
};
