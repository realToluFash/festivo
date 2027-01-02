import {
  type AudienceBook,
  type AutomaticSendDetails,
  type AutomaticSendRow,
  type Composed,
  type CreditsWarning,
  type ConversationRow,
  type GuestMessageChannel,
  type GuestMessageCheck,
  type GuestMessageDetails,
  type GuestMessageInput,
  type GuestMessageRow,
  type HeldMessage,
  ApiError,
  cancelAnswered,
  followUpRefusalOf,
  type OrganisationEvent,
  type PickableGuest,
  realtimeTopic,
} from '@soirely/api-client';
import {
  type MessageToken,
  NotReached,
  answeredWithin,
  byGuest,
  closedOf,
  conversationsOf,
  followUpBusy,
  clearRestoredFollowUp,
  followUpRecipientCount,
  type FollowUpRefusal,
  conversationInitials,
  personRowWords,
  messageDayAt,
  opensDay,
  formatEventClock,
  messageConversationRows,
  formatEventDate,
  formatEventMoment,
  heldListLine,
  numberFormat,
  overLimits,
  type Counting,
  roleHolds,
  serverClock,
  countdownDeadline,
  countdownRunOut,
  countdownShows,
  type CountdownNow,
  readFewAtATime,
  type Who,
  audienceRefusal,
  backInTheBox,
  hasMessageWords,
  keepWaitingNew,
  latestWaitingNew,
  type LeaveMessages,
  waitingNewId,
  type WaitingNewMessage,
  deletedGroups,
  groupsOf,
  rowWhen,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { getNetworkStateAsync } from 'expo-network';
import {
  Fragment,
  type ReactNode,
  type RefObject,
  createContext,
  createRef,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  type LayoutChangeEvent,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { api } from '../../api.ts';
import { ConversationListRow } from './ConversationListRow.tsx';
import { conversationScrollsWhole } from './conversationScrollRules.ts';
import { listEndRoom } from './listEndRoom.ts';
import { PersonConversation } from './PersonConversation.tsx';
import {
  MessagesStopNotice,
  StopRefusalLine,
  refusedByStop,
  useMessagesStop,
  useStopRefusal,
} from '../MessagesStop.tsx';
import { followReadingAgain, readAgainAfterFailing } from '../../followTopic.ts';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import {
  ALL_GUESTS,
  BLANK,
  type Counts,
  type SendKey,
  type SendProblem,
  TO_CHOICES,
  type ToChoice,
  type Written,
  countOf,
  firstOver,
  quickOf,
  whoKey,
  followAudience,
  followFoot,
  checkLine,
  draftLine,
  headLine,
  reachedHeaderLine,
  countedFor,
  confirmNewMessage,
  followUpsWithConfirmed,
  confirmCheckedFollowUp,
  conversationMessage,
  inputOf,
  keepSentNew,
  latestAsks,
  messagePeople,
  heldTitle,
  messageTitle,
  rowsWithNewMessages,
  rowLine,
  sendingAfterCountdown,
  sendKey,
  messageRequest,
  sendFailed,
  sendProblem,
  takesPress,
  refusalWords,
  answering,
  WAITING,
  type Going,
  toWords,
  type Unloaded,
  unloadedOf,
} from '../../kit/guestMessages.ts';
import { arrivalFocusKey, forgetFocusAtZero } from '../../kit/focusAtZero.ts';
import { forgetQueued, skipQueued } from '../../kit/queuedAtZero.ts';
import {
  keepRefused,
  letIn,
  tellRefused,
  wasRefused,
  watchRefused,
} from '../../kit/messagesRefused.ts';
import { newsLeft } from '../../kit/messagesLeft.ts';
import { refusesAtOnce } from '../../kit/messagesStop.ts';
import {
  type Reminder,
  leavesToGuest,
  reminderCancelled,
  reminderWent,
} from '../../kit/guestReminder.ts';
import {
  afterRefusal,
  firstStopped,
  followUpCancelUnconfirmed,
  followUpCancelOutcome,
  type Missed,
  overAfter,
  readAsStopped,
} from '../../kit/notCancelled.ts';
import { fieldOfWire, fieldWire, inserted, outsideToken } from '../../kit/messageField.ts';
import {
  type PreviewAnswer,
  type Previewing,
  type Reach,
  peopleAmong,
  peopleInTo,
  previewAnswered,
  previewBandGone,
  previewChosen,
  previewOpens,
  previewRetried,
} from '../../kit/messagePreview.ts';
import { type AutomaticLoad, entryLineOf } from '../../kit/automaticMessages.ts';
import {
  type SaveRefusal,
  audienceOf,
  laterFirst,
  rowMoment,
  saveRefusalOf,
  unsent,
  writtenOf,
} from '../../kit/scheduledMessages.ts';
import {
  scrollTopAt,
  HOLD_STARTS,
  type Hold,
  holdAfter,
  messageFootScrollTop,
  type RefusedAt,
  settleTo,
  subjectTopAt,
  toHeadAt,
  checkScrollsWhole,
} from '../../kit/checkSettle.ts';
import { hiddenAtFoot, phoneOnItsSide } from '../../kit/keyboard.ts';
import { onItsSideTyping } from '../../kit/createWalk.ts';
import { meshFor } from '../../kit/today.ts';
import { useServerNow } from '../../kit/serverNow.ts';
import { type Stale } from '../../offline.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import {
  keepAttempt,
  keptAttempts,
  settleAttempt,
  triedAttempt,
  watchAttempts,
} from '../../kit/attemptStore.ts';
import {
  type KeptAttempt,
  type SettledAttempt,
  foundLine,
  lookUp,
  mayBeAccepted,
  sendKept,
  unsureLine,
  withoutPending,
} from '../../kit/unconfirmedSend.ts';
import { useSignedIn } from '../../signedIn.ts';
import { useUnconfirmedSend } from './useUnconfirmedSend.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { useWindowFrame } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { afterMount } from '../afterMount.ts';
import { PaneBell, usePaneAssistant } from '../BellButton.tsx';
import { type Switched, SwitchedNotice } from '../SwitchedNotice.tsx';
import { bodyEdges, sideInsets } from '../bodyEdges.ts';
import { EventThumb } from '../EventThumb.tsx';
import { focusChecked } from '../Field.tsx';
import { KeysClear } from '../KeysClear.tsx';
import {
  blurNatively,
  keyboardTopNow,
  putKeysAway,
  putKeysDownThen,
  useKeysUp,
  watchKeyboardTop,
} from '../keyboardWatch.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { ChangeReceiptLines } from '../TellGuests.tsx';
import { OfflineBand } from '../OfflineBand.tsx';
import { OfflineBandBounds, useOfflineBandGuard } from '../OfflineBandGuard.tsx';
import { HeldAbove, HoldsAbove, useBandHold } from '../OfflineScrollHold.tsx';
import { readOut, ReadsAloud, sayThenMove, useReadOut } from '../ReadOut.tsx';
import { BodyTop, Screen, useWindowOrigin } from '../Screen.tsx';
import {
  focusField,
  focusScreenReaderWithFallback,
  keepFieldFocusFrom,
  moveScreenReaderFocus,
  arriveFocusHandoff,
  stopFocusHandoff,
  watchFocusHandoff,
  watchListFocus,
} from '../screenReaderFocus.ts';
import { Avatar, Back, Pill } from '../SettingsParts.tsx';
import {
  type Anchor,
  Row,
  RowList,
  RowShapes,
  type RowTag,
  TextAction,
  anchorUnder,
} from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { Toast } from '../Toast.tsx';
import { BodyTitle, MeasuredWords } from '../Title.tsx';
import { HeaderRow } from '../HeaderRow.tsx';
import { TopPrimary, usePrimaryLabel } from '../TopPrimary.tsx';
import { pageTitle } from '../topTitle.ts';
import { actionsUnder } from '../../layout/titleFit.ts';
import { titleSize as drawnSize } from '../../layout/textSize.ts';
import { useEdgeSwipeBack } from '../useEdgeSwipeBack.ts';
import { useSystemBack } from '../useSystemBack.ts';
import { useUnderTabs } from '../underTabs.ts';
import {
  ComposerSend,
  type FieldWords,
  LandscapeComposer,
  MiniComposer,
  NewComposer,
  OnlySendCard,
  RefusedLine,
  SendButton,
  ToHead,
  WhyNot,
  useLimitWords,
  useTokenNames,
} from './Composer.tsx';
import { ComposerBesideSend, pageBesideSend } from './ComposerBesideSend.tsx';
import { CreditsBanners } from './CreditsBanners.tsx';
import { useCreditsBanners } from './useCreditsBanners.ts';
import { AutomaticCard, AutomaticTile } from './AutomaticCard.tsx';
import { MessageListRow } from './MessageListRow.tsx';
import { keepsNewCountdown } from './keepsNewCountdown.ts';
import { messageSection } from './messageSection.ts';
import { ToAudience } from './ToAudience.tsx';
import { chipWords, refusalLine } from '../../kit/whoWords.ts';
import { toldAtSend } from '../../kit/toldAtSend.ts';
import { useAudienceMatch } from './useAudienceMatch.ts';
import { useCheckPage } from './useCheckPage.ts';
import { useRefusalLeft } from './useRefusalLeft.ts';
import { PhoneBar } from './PhoneBar.tsx';
import { OverFrame, OverTabs } from '../FrameOverlay.tsx';
import { Pushed } from './Pushed.tsx';
import { PushedConversationFocus } from './PushedConversationFocus.tsx';
import {
  AutomaticSent,
  automaticName,
  sentChannels,
  sentTitle,
  sentWhen,
} from './AutomaticSent.tsx';
import { InvitationSaid } from './Invitation.tsx';
import { HeldPage } from './HeldPage.tsx';
import {
  CheckCard,
  ConversationOnScreen,
  DayRule,
  forgetSaidLines,
  HostMessage,
  NotCancelledLine,
  FailedMessageLine,
  SendingLine,
  SentMessage,
  sentLine,
  StatusLine,
} from './Thread.tsx';
import { useTextsReach } from './LetThemKnowBy.tsx';
import { ResendCard } from './ResendCard.tsx';
import { WhoReachedPane } from './WhoReachedPane.tsx';
import {
  CountdownLine,
  EditingLine,
  FollowLine,
  type Held,
  SystemLine,
  Unsent,
  laterParts,
} from './Unsent.tsx';
import { UnconfirmedCancelLine } from './UnconfirmedCancelLine.tsx';
import { showsFailedRead } from './failedRead.ts';
import { CountedRow } from './CountedRow.tsx';
import { gate } from './messagesGate.ts';
import { WhenItGoes } from './WhenItGoes.tsx';
import { InsertMenu, MessagePreview, PreviewBar } from './WriteItOnce.tsx';
import { useEventAssistant } from '../assistant/EventAssistant.tsx';
import {
  shareComposer,
  takeWaiting,
  useMessageDraftShared,
  waitInMessages,
} from '../assistant/messageDraftStore.ts';

const READ_EVERY_MS = 30_000;
const NEW_READ_RETRY_DELAYS_MS = [5_000, 10_000];
/** After the new message's heading has taken focus, which would cut the words off. */
const SAID_AFTER_FOCUS_MS = 1500;
/** A menu or sheet has closed and the field can take focus again. */
const SETTLED_MS = 400;
/** The check's last row, scrolled to the stream's end: its action, the card's padding under it and the stream's. */
const CHECK_FOOT = tokens.sizeHitPhonePrimary + tokens.spaceXl + 2 * tokens.spaceLg;
/** After the ten seconds end, Soirely has waited its three seconds for a Cancel on its way and the worker has handed the message to the sender (sc-134137). */
const COUNTDOWN_SETTLES_MS = 4500;

export interface PageBack {
  label: string;
  go: () => void;
  /** The label is already the whole Back, heard as itself. */
  plain?: boolean;
  /** The page draws its own one bar, as the demo's New message does on a phone: the frame draws no header and no tabs (sc-32077, ux on sc-93683's #117841). */
  ownBar: boolean;
}

type Open =
  | { kind: 'new' }
  | { kind: 'person'; key: string }
  | { kind: 'automatic' }
  /** `resend`: Resend to the {n} not reached's check, in place of that message's receipt (sc-3966). */
  | {
      kind: 'message';
      id: string;
      openedOnCancel?: boolean;
      countdownFocus?: string | undefined;
      newCountdown?: GuestMessageDetails | undefined;
      /** New's check, kept on a phone's screen until this message's page is drawn over it (sc-203546). */
      check?: Draft | undefined;
      resend?: { id: string; channels: GuestMessageChannel[] } | undefined;
    }
  /** Who it reached of one message, `of` the conversation it is in. */
  | { kind: 'reached'; id: string; of: string }
  | { kind: 'sent'; row: AutomaticSendRow; resend?: GuestMessageChannel[] }
  /** Waiting for credits (sc-3932); `from` the sent message it was opened from, `of` that message's conversation (sc-203693). */
  | { kind: 'held'; from?: { id: string; of: string } };

type ListLoad =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'forbidden' }
  | { kind: 'loaded'; rows: GuestMessageRow[]; automatic: AutomaticSendRow[] };

type Step =
  | { kind: 'write' }
  | { kind: 'checking' }
  /** `channels` are those the figures were worked out for, which a tick in the check asks again. */
  | {
      kind: 'check';
      check: GuestMessageCheck;
      channels: readonly GuestMessageChannel[];
      /** Send to {count} people pressed, or why it was not sent (sc-134695). */
      going?: Going | undefined;
    };

type DraftRefusal = { words: string };

export interface Draft {
  /** A follow-up, written under the conversation's first message: it goes to whom that message went (sc-3942). */
  follows: { id: string; people: number } | null;
  written: Written;
  step: Step;
  over: readonly ('subject' | 'message')[];
  refused: FieldWords;
  line: DraftRefusal | null;
  cancelled?: boolean;
  rowId?: string;
  scheduling?: boolean;
  request?: SendKey | undefined;
  /** When `request` was pressed, on Soirely's clock (sc-203546). */
  pressedAt?: string | undefined;
}

type SentDraft = Counting & {
  written: Written;
  sentAt: string;
  follows: string | null;
  people?: number;
};

type UnconfirmedCancel = {
  snapshot: SentDraft;
  tries: number;
};

type FailedFollowUp = ReturnType<typeof messageRequest> & {
  written: Written;
  offline: boolean;
  waiting: boolean;
};

const NEW_DRAFT: Draft = {
  follows: null,
  written: BLANK,
  step: { kind: 'write' },
  over: [],
  refused: {},
  line: null,
};

/** The check greyed while Soirely answers its Send to {count} people. */
const waits = (step: Step) => step.kind === 'check' && answering(step.going);

const ignoreNavBottom = () => undefined;

const unsureOf = (draft: Draft | null) =>
  draft?.step.kind === 'check' ? draft.step.going?.unsure : undefined;

const withGoing = (draft: Draft, going: Going): Draft =>
  draft.step.kind === 'check' ? { ...draft, step: { ...draft.step, going } } : draft;

const keptOf = (draft: Draft): KeptAttempt | null =>
  draft.step.kind === 'check' && draft.request != null && draft.pressedAt != null
    ? {
        request: draft.request,
        pressedAt: draft.pressedAt,
        written: draft.written,
        check: draft.step.check,
        channels: draft.step.channels,
        tries: 0,
      }
    : null;

const keptDraft = (kept: KeptAttempt): Draft => ({
  ...NEW_DRAFT,
  written: kept.written,
  step: {
    kind: 'check',
    check: kept.check,
    channels: kept.channels,
    going: { notSent: null, unsure: { tries: kept.tries, looking: false } },
  },
  request: kept.request,
  pressedAt: kept.pressedAt,
});

const deviceOnline = () => getNetworkStateAsync().then((state) => state.isConnected !== false);

const NO_COUNTS: Counts = {};
const SENDING_ROWS_ID = 'messages.sendingRows';
const NEEDS_ROWS_ID = 'messages.needsRows';
const SCHEDULED_ROWS_ID = 'messages.scheduledRows';
const DONE_ROWS_ID = 'messages.doneRows';
const MESSAGE_ROW_SECTIONS = [SENDING_ROWS_ID, NEEDS_ROWS_ID, SCHEDULED_ROWS_ID, DONE_ROWS_ID];
const MESSAGE_TITLE_ID = 'messages.title';
const CONVERSATION_BACK_ID = 'messages.conversation.back';
const NEW_BACK_ID = 'messages.new.back';
const MESSAGE_ROW_PREFIX = 'messages.listRow.';

function messageRowFocusId(id: string) {
  return Platform.OS === 'android' ? `${MESSAGE_ROW_PREFIX}${id}` : undefined;
}

function watchMessageListFocus(view: ViewInstance | null) {
  return watchListFocus(view, MESSAGE_ROW_SECTIONS, MESSAGE_ROW_PREFIX, MESSAGE_TITLE_ID);
}

/** The countdown on a message, Sending… once it is over after a Cancel that failed, and that Cancel's line under it (sc-134174). */
function CountingOn({
  message,
  missed,
  eventId,
  cancelRef,
  countdownFocus,
  phone = false,
  onCancel,
  onOver,
  cancelOut,
  followUp = false,
}: {
  message: Counting;
  followUp?: boolean;
  /** A Cancel's answer is still out, or it stopped the message and its row still counts (sc-166073). */
  cancelOut: boolean;
  missed: Missed | null;
  eventId: string;
  cancelRef: RefObject<ViewInstance | null>;
  countdownFocus?: string | undefined;
  phone?: boolean;
  onCancel: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation();
  const mine = missed?.id === message.id ? missed : null;

  return (
    <>
      {mine?.line === 'went' ? (
        <SendingLine words={t('eventMessages.sending')} />
      ) : (
        <CountdownLine
          key={message.id}
          eventId={eventId}
          message={message}
          cancelRef={cancelRef}
          countdownFocus={countdownFocus}
          countdownLineFocus={
            phone && countdownFocus != null ? `${countdownFocus}.line` : undefined
          }
          onCancel={onCancel}
          onOver={mine == null ? undefined : onOver}
          cancelOut={cancelOut}
          quietAtEnd={followUp && (cancelOut || mine != null)}
        />
      )}
      {mine != null && <NotCancelledLine id={message.id} line={mine.line} tries={mine.tries} />}
    </>
  );
}

const NO_WARNINGS: readonly CreditsWarning[] = [];

/** An event's Messages in the app, as its demo draws them: one pane at a time on a phone, the list and the pane side by side on an iPad. */
export function EventMessages({
  event,
  kind,
  titleRef,
  onBack,
  onReplyBy,
  opens,
  remind,
  onReminded,
  fromPicks = false,
  onLeaveReminder,
  offline = null,
  moved = null,
  untold = null,
  toldSends = 0,
}: {
  event: OrganisationEvent;
  /** Guests have not been told yet (sc-4330), at the head of the list. */
  untold?: ReactNode;
  /** Each Send from Tell guests? reads the list again, for its Change row. */
  toldSends?: number;
  kind: LayoutKind;
  titleRef: RefObject<TextHandle | null>;
  onBack: (back: PageBack | null) => void;
  /** The event as last loaded, once Soirely stops answering: on a phone's New message its band goes under the one bar. */
  offline?: Stale | null;
  /** Opens the event's Reply by, where the member may change it. */
  onReplyBy?: ((opener: RefObject<ViewInstance | null>) => void) | undefined;
  /** The conversation it opens on, from the toast after Make live's Send them (sc-3971). */
  opens?: string | undefined;
  /** The guests a New message opens with chosen: one from Send reminder on their details (sc-155983), or the party leads from Write to them on the Menu (sc-216604). */
  remind: readonly string[] | null;
  /** The reminder is open, so it isn't opened again. */
  onReminded: () => void;
  /** Opened by Write to them: what is written waits in Messages when the host goes back to the Menu. */
  fromPicks?: boolean;
  /** Back from the reminder, to the guest's details or the Menu it was opened from. */
  onLeaveReminder: () => void;
  /** Now working in ‹name›. once a link from another organisation moved the account here, until the person moves on (sc-133431). */
  moved?: Switched | null;
}) {
  const { t } = useTranslation();
  const { organisation, account } = useSignedIn();
  const accountId = account?.id ?? null;
  const limits = useLimitWords();
  const now = useServerNow(Date.parse(event.startsAt));
  const phone = kind === 'phone';
  const { fontScale } = useWindowDimensions();
  const composerInList = conversationScrollsWhole(phone, fontScale);
  const reads = event.permissions.includes('messages.read');
  const manages = event.permissions.includes('messages.manage');
  const closed = closedOf(event, now);
  const closedWords = closed == null ? null : t(`eventMessages.${closed}`);
  const writes = manages && closed == null;
  const [list, setList] = useState<ListLoad>(() => ({
    kind: wasRefused(accountId, event.id) ? 'forbidden' : 'loading',
  }));
  const [newMessages, setNewMessages] = useState<readonly GuestMessageDetails[]>([]);
  const lastListed = useRef<{
    eventId: string;
    rows: ReadonlyMap<string, GuestMessageRow['state']>;
  } | null>(null);
  const [held, setHeld] = useState<HeldMessage[]>([]);
  const [auto, setAuto] = useState<AutomaticLoad>({ kind: 'loading' });
  const autoRowRef = useRef<ViewInstance>(null);
  const heldRowRef = useRef<ViewInstance>(null);
  /** Each sent message's own Waiting for credits, so Back from the queue lands on the one pressed. */
  const [heldWayRefs] = useState(() => new Map<string, RefObject<ViewInstance | null>>());
  const heldWayRefOf = (id: string) => {
    const known = heldWayRefs.get(id);
    if (known != null) return known;
    const ref = createRef<ViewInstance>();
    heldWayRefs.set(id, ref);

    return ref;
  };
  const backFromQueue = useRef<string | null>(null);
  const [inbox, setInbox] = useState<ConversationRow[]>([]);
  const [open, setOpen] = useState<Open | null>(() =>
    opens == null
      ? null
      : opens.startsWith('guest:') || opens.startsWith('sender:')
        ? { kind: 'person', key: opens }
        : { kind: 'message', id: opens },
  );
  // On a phone every page is pushed; in tablet portrait Automatic messages and Waiting for credits are too, as their demos have it.
  const pushes =
    phone || (kind === 'tabletPortrait' && (open?.kind === 'automatic' || open?.kind === 'held'));
  const credits = useCreditsBanners(
    auto.kind === 'loaded' ? (auto.card.creditsWarnings ?? NO_WARNINGS) : null,
    () => api.askOwnersForCredits(event.organisationId, event.id),
    moveScreenReaderFocus,
    open == null || !pushes,
  );
  const showing =
    open == null ? 'list' : open.kind === 'message' ? `message:${open.id}` : open.kind;
  const [landedOn] = useState(showing);
  const stop = useMessagesStop();
  const stopWords = useStopRefusal('stillHere');
  /** Where Soirely's stop last refused a Send, so the refusal stays on that page until another opens (sc-156159). */
  const [stopRefused, setStopRefused] = useState<{ on: string; press: number } | null>(null);
  const refuseForStop = () =>
    setStopRefused((was) => ({ on: showing, press: (was?.press ?? 0) + 1 }));
  const stopLine =
    stopRefused?.on === showing ? (
      <StopRefusalPosition>
        <StopRefusalLine
          refusal={stopWords}
          press={stopRefused.press}
          end
          testID="messages.stop.refused"
        />
      </StopRefusalPosition>
    ) : null;
  const [movedOn, setMovedOn] = useState(false);
  if (moved != null && showing !== landedOn && !movedOn) setMovedOn(true);
  const notice = moved == null || movedOn ? null : <SwitchedNotice said={moved} />;
  const cancelledChecks = useRef(new Map<string, number>());
  const restored = useRef(
    new Map<string, { draft: Draft; awaitingOpen: boolean; cancelled: boolean }>(),
  );
  const [cancelledMessages, setCancelledMessages] = useState<ReadonlySet<string>>(() => new Set());
  const [failedFollowUps, setFailedFollowUps] = useState<FailedFollowUp[]>([]);
  const [{ ask, refusedFollowUps }, setFollowUpReads] = useState<{
    ask: number;
    refusedFollowUps: ReadonlyMap<string, FollowUpRefusal>;
  }>(() => ({ ask: 0, refusedFollowUps: new Map() }));
  const retrying = useRef(new Set<string>());
  const visible = useRef(open);
  useLayoutEffect(() => {
    visible.current = open;
  }, [open]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const currentDraft = useRef(draft);
  const takenDraft = useRef<Draft | null>(null);
  const schedulesOut = useRef(new Set<string>());
  useLayoutEffect(() => {
    currentDraft.current = draft;
    takenDraft.current = null;
  }, [draft]);
  const [reminder, setReminder] = useState<Reminder>(null);
  const [remindedOf, setRemindedOf] = useState<readonly string[] | null>(null);
  if (remind != null && remind !== remindedOf) {
    setRemindedOf(remind);
    if (writes) {
      setDraft({ ...NEW_DRAFT, written: { ...BLANK, to: { kind: 'chosen', ids: [...remind] } } });
      setOpen({ kind: 'new' });
      setReminder({ at: 'draft' });
    }
  }
  const [tallies, setCounts] = useState<Counts>(NO_COUNTS);
  const [detail, setDetail] = useState<GuestMessageDetails | null>(null);
  const sentDetails = useRef(new Map<string, GuestMessageDetails>());
  // Counted so a second Cancel in the same words draws the banner afresh and is read out again (sc-161764).
  const [told, setTold] = useState<{
    words: string;
    n: number;
    at: number;
    shown: boolean;
  } | null>(null);
  const tell = (words: string) =>
    setTold((was) => ({ words, n: (was?.n ?? 0) + 1, at: Date.now(), shown: false }));
  const [navBottom, setNavBottom] = useState<number | null>(null);
  const bodyTop = useContext(BodyTop);
  const insets = useSafeAreaInsets();
  const underTabs = useUnderTabs();
  const [pinnedHeight, setPinnedHeight] = useState(0);
  const listScroll = useRef<ScrollViewInstance>(null);
  const listHold = useBandHold(listScroll);
  const inFront = useContext(ReadsAloud);
  const conversationGuard = useOfflineBandGuard(offline != null, {
    enabled: inFront && phone && open?.kind === 'message',
  });
  const [failedId, setFailedId] = useState<string | null>(null);
  const [sent, setSent] = useState<SentDraft | null>(null);
  const waitingForOutcome = useRef(new Set<string>());
  const [unconfirmed, setUnconfirmed] = useState<ReadonlyMap<string, UnconfirmedCancel>>(
    () => new Map(),
  );
  const checkingCancel = useRef(new Set<string>());
  /** The Cancel that did not stop a message, said with it until the next send (sc-134174); `tries` says a repeat again. */
  const [missed, setMissed] = useState<Missed | null>(null);
  /** A message said to have gone whose read did not reach Soirely, read again when the list next loads (sc-134174). */
  const unread = useRef<{ message: GuestMessageDetails | null; id: string } | null>(null);

  useEffect(() => {
    if (missed == null) forgetSaidLines();
  }, [missed]);

  useEffect(() => forgetSaidLines, []);
  useEffect(() => forgetFocusAtZero, []);
  useEffect(() => forgetQueued, []);

  const [waitingNews, setWaitingNews] = useState<readonly WaitingNewMessage<Draft>[]>(() =>
    newsLeft.of(event.id),
  );
  const keepForMessages = useEffectEvent((leave: LeaveMessages<Draft>) => {
    if (!fromPicks) return;
    const written =
      open?.kind === 'new' &&
      draft != null &&
      draft.follows == null &&
      !waits(draft.step) &&
      !draft.scheduling &&
      hasMessageWords(draft.written.subject, draft.written.message);
    leave(
      written
        ? keepWaitingNew(waitingNews, { id: draft.rowId ?? waitingNewId(), draft })
        : waitingNews,
    );
  });
  useEffect(() => {
    const leave = newsLeft.taken(event.id);

    return () => keepForMessages(leave);
  }, [event.id]);
  /** Counted so each refusal brings the kept attempts back, for when access returns (sc-217042). */
  const [refusals, setRefusals] = useState(0);
  const lookingUp = useRef(new Set<string>());
  const [thisPage] = useState(() => ({}));
  /** What Check status found, said as its record opens and before focus moves to it. */
  const foundSaid = useRef<{ id: string; words: string } | null>(null);
  const statusRef = useRef<ViewInstance>(null);
  /** Each send with no answer yet, by its key: its own row stands for it, whatever the list says (sc-203546). */
  const pendingKeys = [draft, ...waitingNews.map((row) => row.draft)]
    .flatMap((one) =>
      one?.follows == null && one?.request != null && waits(one.step) ? [one.request.key] : [],
    )
    .sort()
    .join(' ');

  useEffect(() => {
    if (accountId == null || !manages) return undefined;
    let current = true;
    void keptAttempts(accountId, event.id).then((kept) => {
      if (!current) return;
      setWaitingNews((was) => {
        const known = new Set(
          [currentDraft.current, ...was.map((row) => row.draft)].map((one) => one?.request?.key),
        );
        const back = kept.filter((one) => !known.has(one.request.key));

        return back.length === 0
          ? was
          : [
              ...was,
              ...back.map((one) => ({ id: `kept:${one.request.key}`, draft: keptDraft(one) })),
            ];
      });
    });

    return () => {
      current = false;
    };
  }, [accountId, event.id, manages, refusals]);
  const [sendNow, setSendNow] = useState<{
    id: string;
    check: GuestMessageCheck | null;
    going?: Going;
  } | null>(null);
  /** The Scheduled message whose own Send now takes focus once its row shows it again. */
  const [nowFocus, setNowFocus] = useState<string | null>(null);
  const nowFocused = useCallback(() => setNowFocus(null), []);
  const [later, setLater] = useState<{
    for: 'new' | 'edit';
    at: string;
    refused: string | null;
    busy: boolean;
  } | null>(null);
  const [editing, setEditing] = useState<{
    id: string;
    version: number;
    /** The message as Edit opened it, kept on screen once it has gone or ended, so the refusal shows where the Editing line was until Reload. */
    was: GuestMessageDetails;
    written: Written;
    refused: SaveRefusal | null;
    wrong: string | null;
    busy: boolean;
  } | null>(null);
  const laterRef = useRef<ViewInstance>(null);
  /** Each countdown's own Cancel, so one ending never asks after another's focus (lead's #171960 on sc-134137). */
  const [cancelRefs] = useState(() => new Map<string, RefObject<ViewInstance | null>>());
  const cancelRefOf = (id: string) => {
    const known = cancelRefs.get(id);
    if (known != null) return known;
    const ref = createRef<ViewInstance>();
    cancelRefs.set(id, ref);

    return ref;
  };
  const alertRef = useRef<ViewInstance>(null);
  /** A Cancel on its way for each message, so one never blocks another's (lead's #171748 on sc-134137). */
  const stopping = useRef(new Set<string>());
  const backInTheBoxOnce = useRef(new Set<string>());
  const [cancelOut, setCancelOut] = useState<ReadonlySet<string>>(() => new Set());
  const key = useRef<SendKey | null>(null);
  const headRef = useRef<TextHandle>(null);
  const checkRef = useRef<TextHandle>(null);
  // The record's title takes headRef while the check is still mounted, whose later unmount would clear it.
  const givingWayHeadRef = useRef<TextHandle>(null);
  const confirmRef = useRef<ViewInstance>(null);
  const focusHandoff = useRef<string>(null);
  useEffect(
    () => () => {
      if (focusHandoff.current != null) stopFocusHandoff(focusHandoff.current);
    },
    [],
  );
  const chipRef = useRef<ViewInstance>(null);
  const sendRef = useRef<ViewInstance>(null);
  const subjectRef = useRef<TextInputInstance>(null);
  const bodyRef = useRef<TextInputInstance>(null);
  const focusMessageRef = useRef<() => void>(null);
  const focusMessage = useCallback(() => {
    if (focusMessageRef.current != null) focusMessageRef.current();
    else bodyRef.current?.focus();
  }, []);
  const focusBody = useRef(false);
  const subjectPending = useRef(false);

  useEffect(() => {
    if (remind == null) return;
    focusBody.current = true;
    onReminded();
  }, [remind, onReminded]);

  const [picks, setPicks] = useState(false);
  const names = useTokenNames();
  const insertRef = useRef<ViewInstance>(null);
  const caret = useRef<number | null>(null);
  const resumeAt = useRef<number | null>(null);
  const [inserting, setInserting] = useState(false);
  const [insertAt, setInsertAt] = useState<Anchor | null>(null);
  const [guests, setGuests] = useState<PickableGuest[] | null>(null);
  const [reached, setReach] = useState<Reach>({});
  const [gone, setGone] = useState<readonly string[]>([]);
  const [nobodyLeft, setNobodyLeft] = useState<{ name: string; to: string } | null>(null);
  const [book, setBook] = useState<AudienceBook | null>(null);
  const [toRefused, setToRefused] = useState<string | null>(null);
  const [toRefusals, setToRefusals] = useState(0);
  const [sendRefusals, setSendRefusals] = useState(0);
  const composerRefusals = sendRefusals + (stopRefused?.on === showing ? stopRefused.press : 0);
  const [failed, setFailed] = useState<Readonly<Record<Unloaded, boolean>>>({
    saved: false,
    guests: false,
  });
  const [trying, setTrying] = useState<Unloaded | null>(null);
  const [previewing, setPreviewing] = useState<Previewing | null>(null);
  const previewedLast = useRef<Previewing | null>(null);

  const again = useCallback(() => setFollowUpReads((was) => ({ ...was, ask: was.ask + 1 })), []);
  const [failing] = useState(() =>
    readAgainAfterFailing<'list' | 'open' | 'follows'>(again, READ_EVERY_MS),
  );

  useEffect(() => failing.stop, [failing]);
  useEffect(
    () =>
      watchRefused(accountId, event.id, () => {
        failing.answered('list');
        setDraft(null);
        setWaitingNews([]);
        setLater(null);
        setPreviewing(null);
        setPicks(false);
        setInserting(false);
        setOpen(null);
        setList({ kind: 'forbidden' });
        setRefusals((was) => was + 1);
      }),
    [accountId, event.id, failing],
  );
  const keysUp = useKeysUp();
  const frame = useWindowFrame();
  const phoneLandscape = phoneOnItsSide({ phone, ...frame });
  const paneSide = kind === 'tabletLandscape' ? 28 : 24;
  const [asks] = useState(latestAsks);
  const givingWay = open?.kind === 'message' ? open.check : undefined;
  const newDraft = open?.kind === 'new' ? draft : (givingWay ?? null);
  const writtenNow = (givingWay ?? draft)?.written;
  const writingTo = writtenNow?.to ?? ALL_GUESTS;
  const textsReach = useTextsReach(
    event.id,
    writingTo,
    newDraft != null,
    writtenNow?.channels ?? [],
  );
  const counted = useAudienceMatch(
    event.id,
    newDraft != null && writingTo.kind === 'conditions' ? writingTo.conditions : null,
    offline == null,
  );
  const groups = groupsOf(book, counted.match?.conditions ?? []);
  // Guests who…'s count is To's count: the chip, Preview as and Send read it as they read a quick pick's.
  const counts: Counts =
    counted.match == null ? tallies : { ...tallies, [whoKey(writingTo)]: counted.match.count };
  const reach: Reach =
    counted.match == null
      ? reached
      : { ...reached, [whoKey(writingTo)]: counted.match.guests.map((guest) => guest.id) };
  const chip = (to: Who) => chipWords(to, counts, book?.audiences ?? [], t, currentLocale());

  useEffect(() => {
    if (!reads) {
      failing.answered('list');
      return undefined;
    }
    let current = true;
    // A read started before a refusal cannot show that access came back.
    const unwatch = watchRefused(accountId, event.id, () => {
      current = false;
    });

    gate(
      (signal) =>
        Promise.all([
          api.guestMessages(event.id, { signal }),
          api.conversations(event.id, { signal }).then((answer) => answer.conversations),
        ]),
      () => !current,
    ).then(
      ([found, conversations]) => {
        if (!current) return;
        letIn(accountId, event.id);
        setInbox(conversations);
        const previous = lastListed.current?.eventId === event.id ? lastListed.current.rows : null;
        const listed = new Map(found.messages.map((row) => [row.id, row.state]));
        lastListed.current = { eventId: event.id, rows: listed };
        failing.answered('list');
        const active = visible.current;
        const newId = active?.kind === 'message' ? active.newCountdown?.id : undefined;
        setList((was) => {
          const previousNew =
            was.kind === 'loaded' && newId != null
              ? was.rows.find((row) => row.id === newId)
              : undefined;
          const rows =
            previousNew == null
              ? found.messages
              : found.messages.map((row) => keepSentNew(row, previousNew));

          return { kind: 'loaded', rows, automatic: found.automatic };
        });
        setNewMessages((was) => {
          if (was.length === 0) return was;
          const counting = was.filter((message) =>
            message.follows != null && message.state === 'sent'
              ? listed.get(message.id) !== 'sent'
              : keepsNewCountdown(message, listed, previous),
          );

          return counting.length === was.length ? was : counting;
        });
      },
      (error: unknown) => {
        if (!current) return;
        if (error instanceof ApiError && error.status === 403) {
          keepRefused(accountId, event.id);
          failing.answered('list');
          setList({ kind: 'forbidden' });
        } else {
          failing.failed('list');
          setList((was) =>
            was.kind === 'loaded' || was.kind === 'forbidden' ? was : { kind: 'failed' },
          );
        }
      },
    );

    return () => {
      current = false;
      unwatch();
    };
  }, [accountId, event.id, reads, ask, failing, toldSends]);

  const replyBy = event.replyBy ?? null;

  useEffect(() => {
    if (!reads) return undefined;
    let current = true;

    gate(
      (signal) => api.waitingForCredits(event.id, { signal }),
      () => !current,
    ).then(
      (found) => current && setHeld(found),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [event.id, reads, ask]);

  // With nothing waiting there is no list to stay on; opened from a message, the queue says it is empty (sc-203693).
  if (open?.kind === 'held' && open.from == null && held.length === 0 && list.kind === 'loaded')
    setOpen(null);

  useEffect(() => {
    if (!reads) return undefined;
    let current = true;

    gate(
      (signal) => api.automaticMessages(event.id, { signal }),
      () => !current,
    ).then(
      (card) => current && setAuto({ kind: 'loaded', card }),
      () => current && setAuto((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, reads, ask, replyBy]);

  const rows = useMemo(
    () =>
      rowsWithNewMessages(
        list.kind === 'loaded' ? withoutPending(list.rows, new Set(pendingKeys.split(' '))) : null,
        phone ? newMessages.filter((one) => one.follows != null) : newMessages,
      ).filter((row) => !cancelledMessages.has(row.id)),
    [list, phone, newMessages, cancelledMessages, pendingKeys],
  );
  const conversations = useMemo(() => conversationsOf(rows), [rows]);
  // A follow-up opens its conversation, at the first message.
  const openId =
    open == null ||
    open.kind === 'new' ||
    open.kind === 'automatic' ||
    open.kind === 'person' ||
    open.kind === 'sent'
      ? null
      : open.kind === 'held'
        ? (open.from?.of ?? null)
        : open.kind === 'message'
          ? (rows.find((row) => row.id === open.id)?.follows ?? open.id)
          : open.id;
  const openConversation = conversations.find((one) => one.id === openId) ?? null;
  const newCountdown = open?.kind === 'message' ? open.newCountdown : undefined;
  const [newReadRetries] = useState(() => new WeakMap<GuestMessageDetails, number>());
  const conversation = conversationMessage(
    detail,
    openId,
    newMessages,
    open?.kind === 'message' && openConversation?.first.state === 'sent'
      ? open.newCountdown
      : undefined,
  );
  const followPeople = messagePeople(conversation);
  const followRefusal = openId == null ? undefined : refusedFollowUps.get(openId);
  const followRecipients =
    followRefusal != null
      ? 0
      : conversation == null
        ? undefined
        : followUpRecipientCount(conversation, followPeople);
  const followingOpen =
    open?.kind === 'message' &&
    open.resend == null &&
    draft?.follows?.id === openId &&
    followRecipients !== 0;
  const followCheck = followingOpen && draft?.step.kind === 'check' ? draft : null;
  const followToFolded = phone && followCheck != null;
  const pinsComposer = !composerInList && !followToFolded;
  const followIds =
    open?.kind === 'message' || open?.kind === 'held'
      ? (openConversation?.messages.slice(1) ?? []).map((one) => one.id).join(' ')
      : '';
  const [followed, setFollowed] = useState<{
    of: string;
    messages: GuestMessageDetails[];
  } | null>(null);
  const [followFailed, setFollowFailed] = useState<string | null>(null);
  const sentDay = open?.kind === 'sent' ? open.row.id : null;
  const beforeOpen = open?.kind === 'sent' && open.row.name === 'beforeYouCome';
  const [sentSend, setSentSend] = useState<AutomaticSendDetails | null>(null);
  const [sentFailed, setSentFailed] = useState<string | null>(null);

  useEffect(() => {
    if (sentDay == null) return undefined;
    let current = true;

    gate(
      (signal) => api.automaticSend(event.id, sentDay, { signal }),
      () => !current,
    ).then(
      (found) => {
        if (!current) return;
        setSentSend(found);
        setSentFailed(null);
      },
      () => current && setSentFailed(sentDay),
    );

    return () => {
      current = false;
    };
  }, [event.id, sentDay, ask]);

  useEffect(() => {
    if (openId == null) {
      failing.answered('open');
      return undefined;
    }
    let current = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const localNew = newCountdown?.id === openId ? newCountdown : undefined;
    const retryOpenRead = (retrySoon: boolean) => {
      if (retrySoon && localNew != null) {
        const attempts = newReadRetries.get(localNew) ?? 0;
        const delay = NEW_READ_RETRY_DELAYS_MS[attempts];
        if (delay != null) {
          failing.answered('open');
          retry = setTimeout(() => {
            newReadRetries.set(localNew, attempts + 1);
            read();
          }, delay);
          return;
        }
      }
      failing.failed('open');
    };
    const read = () => {
      void gate(
        (signal) => api.guestMessage(event.id, openId, { signal }),
        () => !current,
      ).then(
        (found) => {
          if (!current) return;
          const shown =
            localNew == null ? found : keepSentNew(found, sentDetails.current.get(openId));
          if (shown.state === 'sent' && !shown.sending) sentDetails.current.set(openId, shown);
          setNewMessages((was) => confirmNewMessage(was, shown));
          setDetail(shown);
          setFailedId(null);
          if (localNew != null && sendingAfterCountdown(shown)) retryOpenRead(true);
          else failing.answered('open');
          setFollowUpReads((was) => {
            const refusedFollowUps = clearRestoredFollowUp(was.refusedFollowUps, found, ask);
            return refusedFollowUps === was.refusedFollowUps ? was : { ...was, refusedFollowUps };
          });
        },
        (error: unknown) => {
          if (!current) return;
          setFailedId(openId);
          retryOpenRead(!(error instanceof ApiError) || error.status >= 500);
        },
      );
    };

    read();

    return () => {
      current = false;
      clearTimeout(retry);
    };
  }, [event.id, openId, ask, failing, newCountdown, newReadRetries]);

  useEffect(() => {
    if (openId == null || followIds === '') {
      failing.answered('follows');
      return undefined;
    }
    let current = true;

    readFewAtATime(
      followIds.split(' '),
      (id) =>
        gate(
          (signal) => api.guestMessage(event.id, id, { signal }),
          () => !current,
        ),
      () => !current,
    ).then(
      (found) => {
        if (!current) return;
        failing.answered('follows');
        setFollowed({ of: openId, messages: found });
        setFollowFailed(null);
      },
      () => {
        if (!current) return;
        failing.failed('follows');
        setFollowFailed(openId);
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, openId, followIds, ask, failing]);

  const visibleFollowUps = useMemo(
    () => followed?.messages.filter((one) => !cancelledMessages.has(one.id)) ?? [],
    [followed, cancelledMessages],
  );
  const loadedFollowUps = followIds !== '' && followed?.of === openId ? visibleFollowUps : [];
  const confirmedFollowUps = newMessages.filter(
    (one) => one.follows != null && one.follows === openId && !cancelledMessages.has(one.id),
  );
  const followUps = followUpsWithConfirmed(loadedFollowUps, confirmedFollowUps);
  const unconfirmedFollow = [...unconfirmed.values()].find(
    (one) => one.snapshot.follows === openId,
  );
  const unconfirmedWords = t('eventMessages.cancelUnconfirmed');
  const newestFollow =
    openConversation != null && openConversation.messages.length > 1
      ? openConversation.newest
      : null;
  const localFollow = unconfirmedFollow?.snapshot ?? sent;
  const pendingFollow =
    localFollow != null &&
    localFollow.follows != null &&
    localFollow.follows === openId &&
    !followUps.some((one) => one.id === localFollow.id)
      ? localFollow
      : null;
  const messageFailed = showsFailedRead({
    failed: failedId === openId,
    ids: openId == null ? [] : [openId],
    loaded: [detail?.id, sent?.id],
  });
  const followsFailed = showsFailedRead({
    failed: followFailed === openId,
    ids: followIds === '' ? [] : followIds.split(' '),
    loaded: [...followUps.map((one) => one.id), sent?.id],
  });

  useEffect(() => {
    if (!reads) return undefined;
    const stop = followReadingAgain(
      [realtimeTopic('EventMessages', event.id), realtimeTopic('EventReplies', event.id)],
      () => api.guestMessagesSubscription(event.id),
      again,
      READ_EVERY_MS,
    );
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') again();
    });

    return () => {
      stop();
      foreground.remove();
    };
  }, [event.id, reads, again]);

  // Counted again each time To is about to be used, so a guest added since is in the figure.
  const writing = open?.kind === 'new';
  // Read again once the connection is back, so a read that failed while offline is not left failed.
  const online = offline == null;

  useEffect(() => {
    if (!manages) return undefined;
    let current = true;
    const set = (choice: ToChoice, count: number) => {
      if (current) setCounts((was) => ({ ...was, [choice]: count }));
    };

    const settled = (list: Unloaded, ok: boolean) => {
      if (current) setFailed((was) => ({ ...was, [list]: !ok }));
    };

    api.audienceBook(event.id).then(
      (found) => {
        if (current) setBook(found);
        settled('saved', true);
      },
      () => settled('saved', false),
    );

    for (const choice of TO_CHOICES) {
      const read =
        choice === 'all'
          ? api.guestMessageGuests(event.id).then(
              (found) => {
                if (current) setGuests(found);
                settled('guests', true);

                return found.length;
              },
              (error: unknown) => {
                settled('guests', false);
                throw error;
              },
            )
          : api.audienceMatch(event.id, [{ type: choice }]).then((match) => {
              const ids = match.guests.map((guest) => guest.id);
              if (current) setReach((was) => ({ ...was, [choice]: ids }));

              return match.count;
            });

      read.then(
        (count) => set(choice, count),
        () => undefined,
      );
    }

    return () => {
      current = false;
    };
  }, [event.id, manages, writing, online]);

  const unloaded = unloadedOf(failed, { saved: book, guests });
  const tryAgain = (list: Unloaded) => {
    if (trying != null) return;
    setTrying(list);
    const read =
      list === 'saved'
        ? api.audienceBook(event.id).then(setBook)
        : api.guestMessageGuests(event.id).then((found) => {
            setGuests(found);
            setCounts((was) => ({ ...was, all: found.length }));
          });
    read
      .then(
        () => setFailed((was) => ({ ...was, [list]: false })),
        () => undefined,
      )
      .finally(() => setTrying(null));
  };

  const editAgain = () => {
    previewedLast.current = previewing;
    setPreviewing(null);
  };
  const leaveWriting = () => {
    if (draft == null) return;
    if (open?.kind === 'new' && draft.follows == null) {
      if (hasMessageWords(draft.written.subject, draft.written.message)) {
        const id = draft.rowId ?? waitingNewId();
        setWaitingNews((was) => keepWaitingNew(was, { id, draft }));
      }
      setLater((was) => (was?.for === 'new' ? null : was));
      setDraft(null);
    } else if (open?.kind === 'message' && draft.follows != null && draft.follows.id === openId) {
      const { id } = draft.follows;
      if (hasMessageWords('', draft.written.message) && !waits(draft.step) && !draft.scheduling)
        restored.current.set(id, {
          draft,
          awaitingOpen: false,
          cancelled: restored.current.get(id)?.cancelled ?? false,
        });
      else if (!waits(draft.step) && !draft.scheduling) restored.current.delete(id);
      setDraft(null);
    }
  };

  const focusDraftBody = () => focusField(bodyRef.current);
  const lowerKeysBeside = () => {
    if (!phone) putKeysAway();
  };
  const openWaitingNew = (row: WaitingNewMessage<Draft>) => {
    leaveWriting();
    setWaitingNews((was) => was.filter((one) => one.id !== row.id));
    setPicks(false);
    setPreviewing(null);
    setDraft({ ...row.draft, rowId: row.id });
    if (row.draft.cancelled && phone) tell(t('eventMessages.cancelledBack'));
    if (row.draft.step.kind === 'write') {
      if (open?.kind === 'new') setTimeout(focusDraftBody, SETTLED_MS);
      else focusBody.current = true;
    }
    setOpen({ kind: 'new' });
  };

  const restoreFollowUp = (id: string): boolean => {
    const saved = restored.current.get(id);
    if (saved == null || (!saved.awaitingOpen && draft?.follows?.id === id)) return false;

    restored.current.set(id, { ...saved, awaitingOpen: false });
    currentDraft.current = saved.draft;
    setDraft(saved.draft);
    if (phone && saved.cancelled) tell(t('eventMessages.cancelledBack'));

    return saved.awaitingOpen && saved.cancelled;
  };

  const backFromReached = (id: string) => {
    if (restoreFollowUp(id)) focusBody.current = true;
    setOpen({ kind: 'message', id });
  };

  const openQueueFrom = (id: string) => {
    lowerKeysBeside();
    leaveWriting();
    setOpen({ kind: 'held', from: { id, of: openId ?? id } });
    again();
  };
  const backToQueued = ({ id, of }: { id: string; of: string }) => {
    backFromQueue.current = id;
    restoreFollowUp(of);
    setOpen({ kind: 'message', id: of });
  };

  const queueFrom = open?.kind === 'held' ? open.from : undefined;
  const leavesReminder = leavesToGuest(reminder, open, openId);
  const back =
    open == null
      ? null
      : (open.kind === 'new' ||
            (open.kind === 'message' &&
              editing != null &&
              (detail?.id === editing.id || followUps.some((one) => one.id === editing.id)))) &&
          previewing != null
        ? editAgain
        : open.kind === 'sent' && open.resend != null
          ? () => setOpen({ kind: 'sent', row: open.row })
          : open.kind === 'message' && followingOpen && previewing != null
            ? editAgain
            : open.kind === 'reached'
              ? () => backFromReached(open.of)
              : queueFrom != null
                ? () => backToQueued(queueFrom)
                : open.kind === 'automatic' || open.kind === 'held'
                  ? () => {
                      const row = open.kind === 'automatic' ? autoRowRef : heldRowRef;
                      setOpen(null);
                      setTimeout(() => moveScreenReaderFocus(row.current), 350);
                    }
                  : leavesReminder
                    ? onLeaveReminder
                    : () => {
                        leaveWriting();
                        setOpen(null);
                      };
  // The refusal is no page of its own: Back, the bell and the tabs are the frame's again.
  const forbidden = !reads || list.kind === 'forbidden';
  useReadOut(forbidden ? `${t('forbidden.title')}. ${t('forbidden.body')}` : null, {
    interrupts: true,
  });
  // A reminder goes back to its guest from the iPad's panes upright too; on its side the sidebar's Guests does (sc-155983), or Menu for Write to them (sc-216604).
  const goesBack = !forbidden && (pushes || (kind === 'tabletPortrait' && leavesReminder));
  const backLabel = t(
    open?.kind === 'reached' || beforeOpen || queueFrom != null || leavesReminder
      ? 'focusedScreen.back'
      : 'eventNav.messages',
  );
  const backKey =
    open == null
      ? ''
      : `${open.kind}.${open.kind === 'person' ? open.key : (openId ?? sentDay ?? '')}`;
  const latestBack = useRef(back);
  const ownBar = phone && (open?.kind === 'new' || givingWay != null);

  useEffect(() => {
    latestBack.current = back;
  });

  useEffect(() => {
    onBack(
      goesBack && backKey !== ''
        ? {
            label: backLabel,
            go: () => latestBack.current?.(),
            plain: queueFrom != null,
            ownBar,
          }
        : null,
    );
  }, [goesBack, backKey, backLabel, queueFrom, ownBar, onBack]);

  useEffect(() => () => onBack(null), [onBack]);

  useSystemBack(goesBack && open != null, () => back?.());
  const swipe = useEdgeSwipeBack(goesBack && open != null, () => back?.());

  const guestPhone = phone && open?.kind === 'person' && open.key.startsWith('guest:');
  const focusConversationHeading = Platform.OS === 'android' && open?.kind === 'message';
  const focusPushedHeading = phone && focusConversationHeading;
  const countdownFocus = open?.kind === 'message' ? open.countdownFocus : undefined;
  const focusCountdownOnArrival = useCallback(() => {
    if (countdownFocus != null) arriveFocusHandoff(countdownFocus);
  }, [countdownFocus]);
  const arrived = arrivalFocusKey(
    guestPhone ? '' : backKey,
    focusConversationHeading ? conversation != null : detail?.id === openId,
    open?.kind === 'message' && open.openedOnCancel === true,
    focusConversationHeading,
  );

  const focusOnArrival = useCallback(
    (cancelled: () => boolean) => {
      const queued = backFromQueue.current;
      backFromQueue.current = null;
      const way = queued == null ? null : heldWayRefs.get(queued)?.current;
      if (way != null) {
        moveScreenReaderFocus(way);
        return;
      }
      if (visible.current?.kind === 'new' && unsureOf(currentDraft.current) != null) return;
      const body = focusBody.current;
      focusBody.current = false;
      if (body) {
        focusMessage();
        return;
      }

      const land = () => {
        if (cancelled()) return;
        const heading = headRef.current;
        if (focusConversationHeading) {
          void focusScreenReaderWithFallback(
            heading,
            () => (cancelled() ? null : headRef.current),
            CONVERSATION_BACK_ID,
          );
          return;
        }
        moveScreenReaderFocus(heading ?? chipRef.current);
      };
      const said = foundSaid.current;
      foundSaid.current = null;
      if (said != null && visible.current?.kind === 'message' && visible.current.id === said.id)
        sayThenMove(said.words, land);
      else land();
    },
    [focusConversationHeading, focusMessage, heldWayRefs],
  );

  useEffect(() => {
    if (arrived === '' || focusPushedHeading) return undefined;
    if (subjectPending.current) {
      subjectPending.current = false;
      return undefined;
    }
    let cancelled = false;
    const later = setTimeout(() => focusOnArrival(() => cancelled), 400);

    return () => {
      cancelled = true;
      clearTimeout(later);
    };
  }, [arrived, focusOnArrival, focusPushedHeading]);

  const stepKind = draft?.step.kind;

  useEffect(() => {
    const at = resumeAt.current;
    resumeAt.current = null;
    if (stepKind === 'write' && at != null) {
      const later = setTimeout(() => {
        focusChecked(bodyRef);
        bodyRef.current?.setSelection(at, at);
      }, 350);

      return () => clearTimeout(later);
    }
    if (stepKind !== 'check' || unsureOf(currentDraft.current) != null) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(checkRef.current), 350);

    return () => clearTimeout(later);
  }, [showing, stepKind]);

  // When the ten seconds end the API sends it, and the page reads it again to show it going; of two follow-ups counting, the first to end is read first (lead's #171748 on sc-134137).
  const followCounting = followUps.find((one) => one.state === 'countdown');
  const countingOn: Counting | null =
    followCounting ??
    (newestFollow?.state === 'countdown'
      ? newestFollow
      : (pendingFollow ??
        (detail?.id === openId && detail?.state === 'countdown'
          ? detail
          : sent?.id === openId
            ? sent
            : null)));
  const countingId = countingOn?.id;
  const countingSendsAt = countingOn?.sendsAt ?? null;
  const countingShownAt = countingOn?.countdownShownAt ?? null;

  useEffect(() => {
    if (countingId == null) return undefined;
    // Read here, not while drawing: the countdown sets its end as it is first drawn, after this screen.
    const ends = countdownDeadline({
      id: countingId,
      sendsAt: countingSendsAt,
      countdownShownAt: countingShownAt,
    });
    if (ends == null) return undefined;
    const later = setTimeout(
      again,
      Math.max(0, Date.parse(ends) - serverClock.now().getTime()) + COUNTDOWN_SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [countingId, countingSendsAt, countingShownAt, again]);

  const opened = detail?.id === openId ? detail : null;

  const change = (next: (was: Draft) => Draft) =>
    setDraft((was) => (was == null ? was : next(was)));

  const changeIt = () => {
    if (draft?.step.kind !== 'check' || waits(draft.step)) return;
    const end = fieldOfWire(draft.written.message, names).length;
    caret.current = end;
    resumeAt.current = end;
    change((was) => (waits(was.step) ? was : { ...was, step: { kind: 'write' } }));
  };

  const write = (next: Partial<Written>) => {
    if (next.to != null) setToRefused(null);
    change((was) => {
      if (waits(was.step)) return was;
      const written = { ...was.written, ...next };
      if (
        was.follows == null &&
        next.to == null &&
        next.channels == null &&
        written.subject === was.written.subject &&
        written.message === was.written.message
      )
        return was;
      const still = overLimits(written.subject, written.message);
      const refused = { ...was.refused };

      if (next.subject != null) delete refused.subject;
      if (next.message != null) delete refused.message;

      return {
        follows: was.follows,
        ...(was.rowId == null ? {} : { rowId: was.rowId }),
        written,
        step: { kind: 'write' },
        over: was.over.filter((field) => still[field] != null),
        refused,
        line: null,
        cancelled: was.cancelled === true && next.message == null,
      };
    });
  };

  /** Send refused by the composer: its line over it or under a field, counted so the same refusal twice shows twice. */
  const refuseSend = (said: Partial<Draft>) => {
    setSendRefusals((was) => was + 1);
    change((was) => ({ ...was, ...said }));
  };

  const nobody = (to: Who) => {
    setCounts((was) => ({ ...was, [whoKey(to)]: 0 }));
    setToRefusals((was) => was + 1);
    change((was) => ({ ...was, step: { kind: 'write' }, cancelled: false }));
    readOut(t('eventMessages.nobodyMatches'));
    moveScreenReaderFocus(chipRef.current);
  };

  const refuse = (
    problem: Exclude<SendProblem, { kind: 'nobody' | 'lost' }>,
    { keepKeyboardDown = false } = {},
  ) => {
    if (problem.kind === 'fields') {
      refuseSend({ step: { kind: 'write' }, refused: problem, cancelled: false });
      const field = problem.subject != null ? subjectRef : bodyRef;
      if (keepKeyboardDown) setTimeout(() => moveScreenReaderFocus(field.current), 350);
      else setTimeout(() => focusChecked(field), 50);

      return;
    }
    const words = refusalWords(problem, t);

    refuseSend({ step: { kind: 'write' }, line: { words }, cancelled: false });
  };

  const chooseNone = () => {
    setPicks(false);
    setToRefused(t('eventMessages.chooseOne'));
    setToRefusals((was) => was + 1);
    setTimeout(() => moveScreenReaderFocus(chipRef.current), SETTLED_MS);
  };

  /** Send refused before asking Soirely (sc-31556): nobody chosen beside To; no condition, or a deleted group's, beside Send. */
  const refusedTo = (to: Who): boolean => {
    if (to.kind === 'chosen' && to.ids.length === 0) {
      chooseNone();

      return true;
    }
    // A quick pick matching nobody keeps its own answer, Nobody matches beside To.
    const count = quickOf(to) == null ? countOf(to, counts) : null;
    const refusal = audienceRefusal(to, deletedGroups(to, groups), count);
    if (refusal == null) return false;
    refuseSend({ line: { words: refusalLine(refusal, t) } });

    return true;
  };

  const refuseFollowUp = (error: unknown, follows: string | null, body: string): boolean => {
    if (follows == null) return false;
    const words = followUpRefusalOf(error);
    if (words == null) return false;
    setFollowUpReads((was) => ({
      ask: was.ask + 1,
      refusedFollowUps: new Map(was.refusedFollowUps).set(follows, {
        body,
        words,
        readAfter: was.ask,
      }),
    }));
    if (currentDraft.current?.follows?.id === follows) {
      asks.passOver();
      setDraft((was) =>
        was?.follows?.id === follows
          ? { ...was, step: { kind: 'write' }, line: null, scheduling: false, request: undefined }
          : was,
      );
      putKeysAway();
    }
    return true;
  };

  const check = () => {
    if (draft == null || !writes || waits(draft.step) || draft.written.message.trim() === '')
      return;
    if (draft.follows != null && followRecipients === 0) return;
    setTold((was) => toldAtSend(was, t('eventMessages.cancelledBack')));
    if (refusesAtOnce(stop?.stoppedAt)) {
      change((was) => ({ ...was, step: { kind: 'write' }, line: null, cancelled: false }));
      refuseForStop();

      return;
    }
    const keyboardField =
      Platform.OS === 'android' && phone && draft.follows != null && keysUp
        ? subjectRef.current?.isFocused()
          ? subjectRef.current
          : bodyRef.current
        : null;
    if (keyboardField == null) putKeysAway();
    const { written } = draft;
    const first = firstOver(written);

    if (first != null) {
      if (keyboardField != null) blurNatively(keyboardField);
      const still = overLimits(written.subject, written.message);

      refuseSend({
        over: (['subject', 'message'] as const).filter((field) => still[field] != null),
        line: null,
      });
      const field = first === 'subject' ? subjectRef : bodyRef;
      setTimeout(() => moveScreenReaderFocus(field.current), 350);

      return;
    }
    if (draft.follows == null && refusedTo(written.to)) return;
    change((was) => ({
      ...was,
      step: { kind: 'checking' },
      refused: {},
      line: null,
      cancelled: false,
    }));
    const asked = asks.ask();

    const ask = () =>
      answeredWithin(
        api.guestMessageCheck(event.id, inputOf(written, draft.follows?.id ?? null)),
        () => new NotReached(),
      );
    const answer =
      keyboardField == null
        ? ask()
        : new Promise<Awaited<ReturnType<typeof ask>>>((resolve, reject) => {
            putKeysDownThen(
              () => {
                if (asks.keeps(asked)) void ask().then(resolve, reject);
                else reject(new NotReached());
              },
              SETTLED_MS,
              keyboardField,
            );
          });
    answer.then(
      (found) => {
        if (!asks.keeps(asked)) return;
        if (found.people === 0) nobody(written.to);
        else
          // A check answered after the words changed is dropped.
          change((was) =>
            was.step.kind === 'checking'
              ? { ...was, step: { kind: 'check', check: found, channels: written.channels } }
              : was,
          );
      },
      (error: unknown) => {
        if (!asks.keeps(asked)) return;
        if (refuseFollowUp(error, draft.follows?.id ?? null, written.message)) return;
        const problem = sendProblem(error);

        if (problem.kind === 'nobody') nobody(written.to);
        else if (problem.kind === 'lost')
          refuseSend({
            step: { kind: 'write' },
            line: { words: t('eventMessages.figuresFailed') },
          });
        else refuse(problem, { keepKeyboardDown: true });
      },
    );
  };

  /** A tick in the check: the chips change at once, and the figures follow the last tick's answer. */
  const recheck = (channels: GuestMessageChannel[]) => {
    if (draft == null) return;
    const written = { ...draft.written, channels };
    const asked = asks.ask();

    change((was) => ({ ...was, written: { ...was.written, channels } }));
    answeredWithin(
      api.guestMessageCheck(event.id, inputOf(written, draft.follows?.id ?? null)),
      () => new NotReached(),
    ).then(
      (found) => {
        if (!asks.keeps(asked)) return;
        change((was) =>
          was.step.kind === 'check'
            ? { ...was, step: { kind: 'check', check: found, channels } }
            : was,
        );
      },
      (error: unknown) => {
        if (!asks.keeps(asked)) return;
        if (refuseFollowUp(error, draft.follows?.id ?? null, written.message)) return;
        const problem = sendProblem(error);

        if (problem.kind === 'nobody') nobody(written.to);
        else if (problem.kind === 'lost')
          refuseSend({
            step: { kind: 'write' },
            line: { words: t('eventMessages.figuresFailed') },
          });
        else refuse(problem);
      },
    );
  };

  /** Under To the ticks only change what is written; in the check they ask its figures again. */
  const tick = (channels: GuestMessageChannel[]) => {
    if (draft != null && waits(draft.step)) return;
    if (draft?.step.kind === 'check') recheck(channels);
    else {
      asks.passOver();
      write({ channels });
    }
  };

  /** The check greyed while Soirely answers the press, or with the line saying why it was not sent. */
  const going = (next: Going | undefined) =>
    change((was) =>
      was.step.kind === 'check' ? { ...was, step: { ...was.step, going: next } } : was,
    );

  const onAttempt = (request: SendKey, next: (was: Draft) => Draft) => {
    setWaitingNews((was) =>
      was.map((row) =>
        row.draft.request?.key === request.key ? { ...row, draft: next(row.draft) } : row,
      ),
    );
    setDraft((was) => (was?.request?.key === request.key ? next(was) : was));
  };

  const settled = (
    outcome:
      | Omit<Extract<SettledAttempt, { state: 'accepted' }>, 'by'>
      | Omit<Extract<SettledAttempt, { state: 'refused' }>, 'by'>,
  ) => {
    if (accountId != null) void settleAttempt(accountId, event.id, { ...outcome, by: thisPage });
  };

  const keepFailed = (
    request: ReturnType<typeof messageRequest>,
    written: Written,
    error: unknown,
  ) =>
    setFailedFollowUps((was) => [
      ...was,
      {
        ...request,
        written,
        offline: sendProblem(error).kind === 'lost',
        waiting: false,
      },
    ]);

  const retryFollowUp = (failed: FailedFollowUp) => {
    if (retrying.current.has(failed.key)) return;
    retrying.current.add(failed.key);
    const changeFailure = (next: (was: FailedFollowUp) => FailedFollowUp) =>
      setFailedFollowUps((was) => was.map((one) => (one.key === failed.key ? next(one) : one)));
    changeFailure((was) => ({ ...was, waiting: true }));
    answeredWithin(failed.attempt(), () => new NotReached())
      .then(
        (answer) => {
          setFailedFollowUps((was) => was.filter((one) => one.key !== failed.key));
          if (failed.input.goes === 'later' && failed.input.at != null) {
            readOut(
              t(
                'eventMessages.scheduledSaid',
                laterParts(answer.goesAt ?? failed.input.at, event.timeZone),
              ),
              {
                afterMs: SAID_AFTER_FOCUS_MS,
              },
            );
          } else {
            setSent({
              id: answer.id,
              written: failed.written,
              sentAt: answer.sentAt,
              sendsAt: answer.goesAt,
              follows: failed.input.follows ?? null,
            });
          }
          again();
        },
        (error: unknown) =>
          changeFailure((was) => ({
            ...was,
            waiting: false,
            offline: sendProblem(error).kind === 'lost',
          })),
      )
      .finally(() => retrying.current.delete(failed.key));
  };

  /** Soirely has the new message: its page opens in the check's place where that is still on screen, and its draft goes. */
  const newWent = (
    id: string,
    message: GuestMessageDetails | undefined,
    counts: boolean,
    request: SendKey,
    countdownFocus?: string,
  ) => {
    setReminder((was) => reminderWent(was, id));
    const countdown = message?.state === 'countdown' ? message : undefined;
    const opening =
      visible.current?.kind === 'new' && currentDraft.current?.request?.key === request.key;
    if (countdown != null) {
      // The tablet row reads its clock edges before the bubble mounts.
      if (opening) countdownShows(countdown);
      setNewMessages((was) => [countdown, ...was.filter((one) => one.id !== countdown.id)]);
    }
    setWaitingNews((was) => was.filter((one) => one.draft.request?.key !== request.key));
    setDraft((was) => (was?.request?.key === request.key ? null : was));
    if (opening) {
      if (message != null && !counts) {
        setDetail(message);
        const words = foundLine(message, t, {
          timeZone: event.timeZone,
          clockLocale: currentLocale(),
          locale: dateLocale(),
          organisation: organisation?.name ?? '',
        });
        foundSaid.current = words == null ? null : { id, words };
      }
      setOpen({
        kind: 'message',
        id,
        openedOnCancel: counts,
        countdownFocus,
        newCountdown: countdown,
        check: phone ? (currentDraft.current ?? undefined) : undefined,
      });
      if (countdownFocus == null) {
        setTimeout(() => moveScreenReaderFocus(cancelRefOf(id).current), SETTLED_MS);
      }
    }
    if (countdownFocus != null && (!opening || !counts)) stopFocusHandoff(countdownFocus);
  };

  /** An attempt this page brought back unconfirmed, whose answer reached the page it was sent from. */
  const settledElsewhere = useEffectEvent((outcome: SettledAttempt) => {
    if (outcome.by === thisPage) return;
    const { request } = outcome;
    if (outcome.state === 'refused') {
      onAttempt(request, (was) => ({
        ...withGoing(was, { notSent: outcome.notSent }),
        request,
      }));
      return;
    }
    const { id, message, sentAt, sendsAt, written } = outcome;
    if (sendsAt != null) setSent({ id, written, sentAt, sendsAt, follows: null });
    newWent(id, message, sendsAt != null, request);
    again();
  });

  useEffect(
    () =>
      accountId == null || !manages
        ? undefined
        : watchAttempts(accountId, event.id, (outcome) => settledElsewhere(outcome)),
    [accountId, event.id, manages],
  );

  /** Asks what became of the send, and sends nothing (sc-203546). */
  const checkStatus = () => {
    const unsure = unsureOf(draft);
    if (draft?.request == null || draft.pressedAt == null || unsure == null) return;
    const { request, pressedAt, written } = draft;
    if (lookingUp.current.has(request.key)) return;
    lookingUp.current.add(request.key);
    onAttempt(request, (was) =>
      withGoing(was, { notSent: null, unsure: { tries: unsure.tries, looking: true } }),
    );
    void lookUp(() =>
      answeredWithin(
        api.guestMessageAttempt(event.id, request.key, pressedAt),
        () => new NotReached(),
      ),
    )
      .then((found) => {
        if (found.state === 'unknown') {
          if (accountId != null)
            void triedAttempt(accountId, event.id, request.key, unsure.tries + 1);
          onAttempt(request, (was) =>
            unsureOf(was) == null
              ? was
              : withGoing(was, {
                  notSent: null,
                  unsure: { tries: unsure.tries + 1, looking: false },
                }),
          );
          return;
        }
        if (found.state === 'forbidden') {
          tellRefused(accountId, event.id);
          return;
        }
        if (key.current?.key === request.key) key.current = null;
        if (found.state === 'refused') {
          // Soirely takes nothing more under that key, so the next Send mints its own.
          const spent = { ...request, of: '' };
          const notSent = t('eventMessages.failRefused');
          settled({ state: 'refused', request: spent, notSent });
          onAttempt(request, (was) => ({
            ...withGoing(was, { notSent }),
            request: spent,
            pressedAt: undefined,
          }));
          return;
        }
        const { message } = found;
        const counts = message.state === 'countdown';
        settled({
          state: 'accepted',
          request,
          id: message.id,
          written,
          sentAt: message.sentAt,
          sendsAt: counts ? message.sendsAt : null,
          message,
        });
        if (counts)
          setSent({
            id: message.id,
            written,
            sentAt: message.sentAt,
            sendsAt: message.sendsAt,
            follows: null,
          });
        newWent(message.id, message, counts, request);
        again();
      })
      .finally(() => lookingUp.current.delete(request.key));
  };

  const beingScheduled = (one: Draft) =>
    one.request != null && schedulesOut.current.has(one.request.key);

  const send = (written: Written, without: GuestMessageChannel[] = []) => {
    if (draft == null || waits(draft.step)) return;
    const follows = draft.follows?.id ?? null;
    if (follows != null && followRecipients === 0) return;
    if (beingScheduled(draft) || !takesPress(takenDraft, draft)) return;
    setLater((was) => (was?.for === 'new' ? null : was));

    const beforeSend = cancelledChecks.current.get(follows ?? '') ?? 0;
    key.current = sendKey(
      draft.request ?? (follows == null ? null : key.current),
      written,
      randomUUID,
      null,
      follows,
      without,
    );
    const requestKey = key.current;
    let countdownFocus: string | undefined;
    if (follows == null && Platform.OS === 'android') {
      const handoffKey = randomUUID();
      if (
        watchFocusHandoff(
          confirmRef.current,
          handoffKey,
          [`${handoffKey}.cancel`, `${handoffKey}.bubble`],
          phone,
        )
      ) {
        countdownFocus = handoffKey;
        focusHandoff.current = handoffKey;
      }
    }
    const input: GuestMessageInput = {
      ...inputOf(written, follows),
      ...(without.length > 0 ? { without } : {}),
      ...(draft.step.kind === 'check' && draft.step.check.rates != null
        ? { rates: draft.step.check.rates }
        : {}),
      goes: 'countdown',
    };
    const request = messageRequest(api, event.id, input, requestKey.key);
    const pressedAt = serverClock.now().toISOString();
    const kept = keptOf({ ...draft, written, request: requestKey, pressedAt });
    const keep = async () => {
      if (accountId != null && kept != null) await keepAttempt(accountId, event.id, kept);
    };
    setMissed(null);
    change((was) =>
      was.step.kind === 'check'
        ? {
            ...was,
            request: requestKey,
            pressedAt,
            step: { ...was.step, going: WAITING },
            line: null,
            cancelled: false,
          }
        : was,
    );
    const attempt =
      phone && follows != null && keysUp
        ? new Promise<Awaited<ReturnType<typeof request.attempt>>>((resolve, reject) => {
            const field = subjectRef.current?.isFocused() ? subjectRef.current : bodyRef.current;
            putKeysDownThen(() => void request.attempt().then(resolve, reject), SETTLED_MS, field);
          })
        : follows == null
          ? sendKept(deviceOnline, keep, request.attempt)
          : request.attempt();
    answeredWithin(attempt, () => new NotReached()).then(
      (answer) => {
        if (key.current === requestKey) key.current = null;
        setSent({ id: answer.id, written, sentAt: answer.sentAt, sendsAt: answer.goesAt, follows });
        if (follows == null) {
          settled({
            state: 'accepted',
            request: requestKey,
            id: answer.id,
            written,
            sentAt: answer.sentAt,
            sendsAt: answer.goesAt,
            message: answer.message,
          });
          newWent(answer.id, answer.message, answer.goesAt != null, requestKey, countdownFocus);
        } else if (
          (cancelledChecks.current.get(follows) ?? 0) === beforeSend &&
          currentDraft.current?.request === requestKey
        ) {
          restored.current.delete(follows);
          setDraft((was) => (was?.request === requestKey ? null : was));
          if (visible.current?.kind === 'message' && visible.current.id === follows)
            setTimeout(() => moveScreenReaderFocus(cancelRefOf(answer.id).current), SETTLED_MS);
        }
        again();
      },
      (error: unknown) => {
        if (countdownFocus != null) stopFocusHandoff(countdownFocus);
        if (refuseFollowUp(error, follows, written.message)) return;
        if (follows == null && mayBeAccepted(error)) {
          onAttempt(requestKey, (was) =>
            withGoing(was, { notSent: null, unsure: { tries: 0, looking: false } }),
          );
          return;
        }
        const refusedWords = t(
          sendProblem(error).kind === 'lost'
            ? 'eventMessages.sendOffline'
            : 'eventMessages.failRefused',
        );
        if (follows == null)
          settled({ state: 'refused', request: requestKey, notSent: refusedWords });
        if (
          follows == null &&
          (visible.current?.kind !== 'new' || currentDraft.current?.request !== requestKey)
        ) {
          const failed = (was: Draft | null): Draft | null =>
            was?.request === requestKey && was.step.kind === 'check'
              ? {
                  ...was,
                  step: {
                    ...was.step,
                    going: { notSent: refusedWords },
                  },
                }
              : was;
          setWaitingNews((was) =>
            was.map((row) => {
              const updated = failed(row.draft);
              return updated == null || updated === row.draft ? row : { ...row, draft: updated };
            }),
          );
          setDraft(failed);
          return;
        }
        if (follows != null && (cancelledChecks.current.get(follows) ?? 0) !== beforeSend) {
          keepFailed(request, written, error);
          return;
        }
        if (currentDraft.current?.request !== requestKey) return;
        if (refusedByStop(error)) {
          change((was) => ({ ...was, step: { kind: 'write' }, line: null, cancelled: false }));
          refuseForStop();
          again();

          return;
        }
        const failed = sendFailed(sendProblem(error), t);

        if (failed.kind === 'notSent') going({ notSent: failed.words });
        else if (failed.kind === 'nobody') nobody(written.to);
        else refuse(failed);
      },
    );
  };

  const cancelUnconfirmed = (snapshot: SentDraft, tries: number) => {
    if (backInTheBoxOnce.current.has(snapshot.id)) return;
    skipQueued(snapshot.id);
    waitingForOutcome.current.add(snapshot.id);
    setUnconfirmed((was) => new Map(was).set(snapshot.id, { snapshot, tries }));
    setMissed((one) => (one?.id === snapshot.id ? null : one));
  };

  const clearUnconfirmed = (id: string) => {
    if (!waitingForOutcome.current.delete(id)) return;
    setUnconfirmed((was) => {
      const next = new Map(was);
      next.delete(id);
      return next;
    });
  };

  const sentSnapshot = (message: GuestMessageDetails | null, id: string): SentDraft | null =>
    sent?.id === id
      ? sent
      : message == null
        ? null
        : {
            id,
            sentAt: message.sentAt,
            sendsAt: message.sendsAt,
            written: writtenOf(message),
            follows: message.follows,
            people: messagePeople(message),
          };

  const stopCountdown = (message: GuestMessageDetails | null, counting: Counting) => {
    const { id } = counting;
    if (stopping.current.has(id) || waitingForOutcome.current.has(id)) return;
    stopping.current.add(id);
    setCancelOut((was) => new Set(was).add(id));
    const was = missed;
    setMissed((one) => (one?.id === id ? null : one));
    const snapshot = sentSnapshot(message, id);
    const isFollowUp = snapshot?.follows != null && message?.goes !== 'later';
    let stop = true;

    const cancel = gate.write(() => api.stopGuestMessageCountdown(event.id, id));
    if (isFollowUp) {
      void cancel.catch((error: unknown) => {
        if (!waitingForOutcome.current.has(id) || !(error instanceof ApiError)) return;
        if (error.status === 404 || (error.status === 409 && error.problem.state === 'cancelled')) {
          stopped(message, id, snapshot);
        } else if (error.status === 409) {
          clearUnconfirmed(id);
          setMissed({ id, line: 'went', tries: (was?.id === id ? was.tries : 0) + 1 });
          readWent(message, id);
        }
      });
    }

    cancelAnswered(cancel, () => countdownRunOut(counting), {
      late: () => stopped(message, id, snapshot),
      lateAfterShortWait: isFollowUp,
    })
      .then(
        () => stopped(message, id),
        (error: unknown) => {
          const after = afterRefusal(was, counting, error, backInTheBoxOnce.current);
          if (after == null) return;
          stop = after.stopped;
          if (after.stopped) stopped(message, id);
          else if (isFollowUp && followUpCancelUnconfirmed(counting, error)) {
            cancelUnconfirmed(snapshot, after.missed.tries);
          } else setMissed(after.missed);
        },
      )
      .finally(() => {
        if (!stop) setCancelOut((was) => dropped(was, id));
        stopping.current.delete(id);
        again();
      });
  };

  const stopped = (
    message: GuestMessageDetails | null,
    id: string,
    snapshot = sentSnapshot(message, id),
  ) => {
    if (!firstStopped(backInTheBoxOnce.current, message, id)) return;
    clearUnconfirmed(id);

    setSent((one) => (one?.id === id ? null : one));
    setNewMessages((was) => was.filter((one) => one.id !== id));
    setMissed((one) => (one?.id === id ? null : one));
    if (message?.goes === 'later') {
      readOut(t('eventMessages.cancelledSaid'));
      setNowFocus(id);
    } else if (snapshot == null) {
      readOut(t('eventMessages.cancelledSaid'));
      setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
    } else if (snapshot.follows != null) {
      const { follows, written } = snapshot;
      const active = visible.current;
      const here = active?.kind === 'message' && active.id === follows;
      const saved = restored.current.get(follows);
      const was =
        !saved?.awaitingOpen && currentDraft.current?.follows?.id === follows
          ? currentDraft.current
          : saved?.draft;
      const first = sentDetails.current.get(follows);
      const recipients =
        first == null
          ? ((openId === follows ? followRecipients : undefined) ??
            was?.follows?.people ??
            snapshot.people ??
            messagePeople(message))
          : followUpRecipientCount(first, messagePeople(first));
      const returned: Draft = {
        ...NEW_DRAFT,
        written: {
          ...written,
          message: backInTheBox(
            written.message,
            was != null && !waits(was.step) && !was.scheduling ? was.written.message : '',
          ),
        },
        follows: { id: follows, people: recipients },
        cancelled: !phone,
      };
      cancelledChecks.current.set(follows, (cancelledChecks.current.get(follows) ?? 0) + 1);
      restored.current.set(follows, { draft: returned, awaitingOpen: !here, cancelled: true });
      setCancelledMessages((was) => new Set(was).add(id));
      if (!here) {
        readOut(t('eventMessages.cancelledSaid'));
        return;
      }
      setLater((was) => (was?.for === 'new' ? null : was));
      currentDraft.current = returned;
      setDraft(returned);
      if (recipients === 0) {
        readOut(t('eventMessages.cancelledSaid'));
        setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
        return;
      }
      setTimeout(() => focusField(bodyRef.current), SETTLED_MS);
      if (phone) tell(t('eventMessages.cancelledBack'));
      else readOut(t('eventMessages.cancelledBack'));
    } else {
      const active = visible.current;
      const returned = { ...NEW_DRAFT, written: snapshot.written, cancelled: true, rowId: id };
      if (message?.kind !== 'invitation') {
        setCancelledMessages((was) => new Set(was).add(id));
        if (active?.kind !== 'message' || active.id !== id) {
          setWaitingNews((was) =>
            keepWaitingNew(was, { id, draft: returned, cancelledAt: snapshot.sentAt }),
          );
          readOut(t('eventMessages.cancelledSaid'));
          return;
        }
      }
      setDraft(returned);
      setReminder((was) => reminderCancelled(was, id));
      focusBody.current = true;
      setOpen({ kind: 'new' });
      if (phone) tell(t('eventMessages.cancelledBack'));
      else readOut(t('eventMessages.cancelledBack'), { afterMs: SAID_AFTER_FOCUS_MS });
    }
  };

  const overAfterMissed = (message: GuestMessageDetails | null, id: string) => {
    const snapshot = sentSnapshot(message, id);
    if (snapshot?.follows != null && message?.goes !== 'later' && missed?.id === id) {
      cancelUnconfirmed(snapshot, missed.tries);
      again();
      return;
    }
    setMissed((was) => overAfter(was, id));
    readWent(message, id);
  };

  const rereadUnconfirmed = useEffectEvent(() => {
    for (const [id, pending] of unconfirmed) {
      if (checkingCancel.current.has(id)) continue;
      checkingCancel.current.add(id);
      const settle = (read: GuestMessageDetails | null, error?: unknown) => {
        if (!waitingForOutcome.current.has(id)) return;
        const outcome = followUpCancelOutcome(read, error);
        if (outcome === 'cancelled') {
          stopped(null, id, pending.snapshot);
        } else if (outcome != null) {
          clearUnconfirmed(id);
          setMissed({ id, line: 'went', tries: pending.tries });
          setSent((one) => (one?.id === id ? null : one));
          setNewMessages((was) => [outcome, ...was.filter((one) => one.id !== id)]);
          setFollowed((was) =>
            was?.of === outcome.follows
              ? { ...was, messages: was.messages.map((one) => (one.id === id ? outcome : one)) }
              : was,
          );
        }
      };

      api
        .guestMessage(event.id, id)
        .then(
          (found) => settle(found),
          (error: unknown) => settle(null, error),
        )
        .finally(() => {
          checkingCancel.current.delete(id);
        });
    }
  });

  useEffect(() => {
    rereadUnconfirmed();
  }, [ask]);

  /** Soirely's read of a message said to have gone; one that does not answer is read again with the list's next load. */
  const readWent = (message: GuestMessageDetails | null, id: string) => {
    unread.current = null;
    api.guestMessage(event.id, id).then(
      (found) => {
        if (readAsStopped(found)) stopped(message, id);
        else setNewMessages((was) => confirmNewMessage(was, found));
      },
      (error: unknown) => {
        if (readAsStopped(error)) stopped(message, id);
        else unread.current = { message, id };
      },
    );
  };

  const readWentAgain = useEffectEvent(() => {
    const was = unread.current;
    if (was == null) return;
    if (missed?.id === was.id && missed.line === 'went') readWent(was.message, was.id);
    else unread.current = null;
  });

  useEffect(() => {
    if (list.kind === 'loaded') readWentAgain();
  }, [list]);

  const wentLine = (id: string) =>
    missed?.id === id ? <NotCancelledLine id={id} line="went" tries={missed.tries} /> : null;

  /** Send now on a Scheduled message: its check, worked out from the message as it stands, then the ten seconds. */
  const checkNow = (id: string) => {
    if (refusesAtOnce(stop?.stoppedAt)) {
      refuseForStop();
      again();

      return;
    }
    setSendNow({ id, check: null });
    api.scheduledGuestMessageCheck(event.id, id).then(
      (found) => setSendNow((was) => (was?.id === id ? { id, check: found } : was)),
      () => {
        setSendNow(null);
        again();
      },
    );
  };

  const goNow = (id: string, without: GuestMessageChannel[] = []) => {
    setMissed(null);
    if (sendNow?.id !== id || answering(sendNow.going)) return;
    const goingNow = (next: Going) =>
      setSendNow((was) => (was?.id === id ? { ...was, going: next } : was));

    goingNow(WAITING);
    setCancelOut((was) => dropped(was, id));
    answeredWithin(
      api.sendGuestMessageNow(event.id, id, without, sendNow.check?.rates),
      () => new NotReached(),
    ).then(
      () => {
        setSendNow(null);
        again();
        setTimeout(() => moveScreenReaderFocus(cancelRefOf(id).current), SETTLED_MS);
      },
      (error: unknown) => {
        if (refusedByStop(error)) {
          setSendNow(null);
          refuseForStop();
          again();

          return;
        }
        const failed = sendFailed(sendProblem(error), t);

        if (failed.kind === 'notSent') {
          goingNow({ notSent: failed.words });

          return;
        }
        setSendNow(null);
        again();
      },
    );
  };

  /** Edit on a Scheduled message: its words in the box below, the row dimmed above them. */
  const editScheduled = (one: GuestMessageDetails) => {
    setSendNow(null);
    setPreviewing(null);
    setEditing({
      id: one.id,
      version: one.version,
      was: one,
      written: writtenOf(one),
      refused: null,
      wrong: null,
      busy: false,
    });
    setTimeout(() => bodyRef.current?.focus(), SETTLED_MS);
  };

  /** Cancelled, or found to have ended already: the page reads it again. */
  const scheduledChanged = (said: string | null) => {
    if (said != null) readOut(said);
    setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
    again();
  };

  const keepScheduled = (id: string) => {
    const failedBefore = sendNow?.going?.notSent != null;

    setSendNow(null);
    if (!failedBefore) {
      setNowFocus(id);
      return;
    }
    again();
    setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
  };

  /** Resend to the {n} not reached went: back to the receipt, the toast says how many it is going to (sc-3966). */
  const resent = (id: string, people: number) => {
    setOpen({ kind: 'message', id });
    tell(t('eventMessages.queued', { count: people }));
    again();
    setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
  };

  const endsAt = event.concludedAt ?? event.endsAt;
  const edited =
    editing == null || open?.kind !== 'message'
      ? null
      : opened?.id === editing.id
        ? opened
        : (followUps.find((one) => one.id === editing.id) ?? null);
  const editingOpen = editing != null && edited != null;
  /** A message as the page shows it: while open in the box, as Edit opened it once it has gone or ended. */
  const asShown = (one: GuestMessageDetails) =>
    editing?.id === one.id && one.state !== 'scheduled' ? editing.was : one;
  const shown = conversation == null ? null : asShown(conversation);

  const openLater = (forWhat: 'new' | 'edit', at: string | null) => {
    if (
      forWhat === 'new' &&
      draft != null &&
      (takenDraft.current === draft || beingScheduled(draft))
    )
      return;
    setLater({
      for: forWhat,
      at: at ?? laterFirst(endsAt, serverClock.now().getTime()),
      refused: null,
      busy: false,
    });
  };

  const laterRefused = (error: unknown): boolean => {
    const said =
      error instanceof ApiError && error.status === 422 ? error.fieldErrors().at : undefined;

    if (said == null) return false;
    setLater((was) => (was == null ? was : { ...was, refused: said, busy: false }));

    return true;
  };

  /** Later on a new message: saved at once as Scheduled, with no countdown (sc-3963). */
  const scheduleNew = (at: string) => {
    if (draft == null) return;
    const { written } = draft;
    const follows = draft.follows?.id ?? null;
    if (follows != null && followRecipients === 0) return;

    if (follows == null && refusedTo(written.to)) {
      setLater(null);

      return;
    }
    if (beingScheduled(draft) || !takesPress(takenDraft, draft)) return;
    const beforeSend = cancelledChecks.current.get(follows ?? '') ?? 0;
    key.current = sendKey(
      draft.request ?? (follows == null ? null : key.current),
      written,
      randomUUID,
      at,
      follows,
    );
    const requestKey = key.current;
    const input: GuestMessageInput = { ...inputOf(written, follows), goes: 'later', at };
    const request = messageRequest(api, event.id, input, requestKey.key);
    change((was) => ({ ...was, request: requestKey, scheduling: true }));
    setMissed(null);
    setLater((was) => (was == null ? was : { ...was, refused: null, busy: true }));
    schedulesOut.current.add(requestKey.key);
    answeredWithin(request.attempt(), () => new NotReached())
      .then(
        (answer) => {
          if (key.current === requestKey) key.current = null;
          if (follows == null) setReminder((was) => reminderWent(was, answer.id));
          if (follows == null)
            setWaitingNews((was) => was.filter((one) => one.draft.request !== requestKey));
          if (
            (cancelledChecks.current.get(follows ?? '') ?? 0) === beforeSend &&
            currentDraft.current?.request === requestKey
          ) {
            if (follows != null) restored.current.delete(follows);
            setLater(null);
            setDraft((was) => (was?.request === requestKey ? null : was));
            if (follows == null && visible.current?.kind === 'new')
              setOpen({ kind: 'message', id: answer.id });
          }
          readOut(
            t('eventMessages.scheduledSaid', laterParts(answer.goesAt ?? at, event.timeZone)),
            {
              afterMs: SAID_AFTER_FOCUS_MS,
            },
          );
          again();
        },
        (error: unknown) => {
          if (refuseFollowUp(error, follows, written.message)) {
            setLater(null);
            return;
          }
          if ((cancelledChecks.current.get(follows ?? '') ?? 0) !== beforeSend) {
            if (follows != null) keepFailed(request, written, error);
            return;
          }
          if (currentDraft.current?.request !== requestKey) return;
          change((was) => ({ ...was, scheduling: false }));
          if (laterRefused(error)) return;
          setLater(null);
          if (refusedByStop(error)) {
            change((was) => ({ ...was, step: { kind: 'write' }, line: null, cancelled: false }));
            refuseForStop();
            again();

            return;
          }
          const problem = sendProblem(error);

          if (problem.kind === 'lost')
            refuseSend({
              step: { kind: 'write' },
              line: { words: t('eventMessages.lost') },
              cancelled: false,
            });
          else if (problem.kind === 'nobody') nobody(written.to);
          else refuse(problem);
        },
      )
      .finally(() => schedulesOut.current.delete(requestKey.key));
  };

  const editWrite = (next: Partial<Written>) =>
    setEditing((was) =>
      was == null ? was : { ...was, written: { ...was.written, ...next }, wrong: null },
    );

  const editRefused = (error: unknown) => {
    const refusal = saveRefusalOf(error);

    editAgain();

    if (refusal != null) {
      setEditing((was) => (was == null ? was : { ...was, refused: refusal, busy: false }));
      putKeysAway();
      setTimeout(() => moveScreenReaderFocus(alertRef.current), SETTLED_MS);

      return;
    }
    const said =
      error instanceof ApiError && error.status === 422
        ? (error.fieldErrors().message ?? error.fieldErrors().subject ?? error.problem.title)
        : t('eventMessages.failRefused');

    setEditing((was) => (was == null ? was : { ...was, wrong: said, busy: false }));
  };

  /** Save on a Scheduled message: refused after a colleague's save or once it has ended, the typed words kept until Reload. */
  const saveEdit = () => {
    if (editing == null || editing.busy) return;
    if (editing.refused != null) {
      putKeysAway();
      moveScreenReaderFocus(alertRef.current);

      return;
    }
    const { subject, message: words } = editing.written;

    setEditing({ ...editing, busy: true, wrong: null });
    api
      .editGuestMessage(event.id, editing.id, editing.version, {
        subject: subject.trim() === '' ? null : subject,
        message: words,
      })
      .then(() => {
        setEditing(null);
        setPreviewing(null);
        readOut(t('eventMessages.editSaved'));
        setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
        again();
      }, editRefused);
  };

  /** Change when on a Scheduled message: the new time is saved at once, the words as they were saved. */
  const moveEdit = (at: string) => {
    if (editing == null || edited == null) return;
    setLater((was) => (was == null ? was : { ...was, refused: null, busy: true }));
    api
      .editGuestMessage(event.id, editing.id, editing.version, {
        subject: edited.subject,
        message: edited.message,
        at,
      })
      .then(
        () => {
          setLater(null);
          setEditing((was) => (was == null ? was : { ...was, version: was.version + 1 }));
          readOut(t('eventMessages.scheduledSaid', laterParts(at, event.timeZone)));
          again();
        },
        (error: unknown) => {
          if (laterRefused(error)) return;
          setLater(null);
          editRefused(error);
        },
      );
  };

  const reloadEdit = () => {
    setEditing(null);
    setPreviewing(null);
    again();
    setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
  };

  const startNew = (choosing = false) => {
    if (!writes || (open?.kind === 'new' && unsureOf(draft) == null)) return;
    const waiting = latestWaitingNew(waitingNews.filter((row) => unsureOf(row.draft) == null));
    if (waiting != null) {
      openWaitingNew(waiting);
      return;
    }

    leaveWriting();
    setPicks(choosing);
    setDraft(NEW_DRAFT);
    if (!choosing) toSubject();
    setOpen({ kind: 'new' });
  };

  const before = useRef<Draft | null>(null);
  const draftWaiting = useMessageDraftShared(event.id).waiting;
  /** Beside the tablet's panel New message takes focus; under the sheet the card's own line does (sc-3994). */
  const beside = useEventAssistant()?.form === 'panel';

  /** Beside the panel a used draft ends on Subject, so the arrival effect stands down (sc-3994, lead's #4911863530). */
  const toSubject = () => {
    subjectPending.current = true;
    setTimeout(() => {
      subjectPending.current = false;
      moveScreenReaderFocus(subjectRef.current);
    }, SETTLED_MS);
  };

  /** The assistant's draft in New message (sc-3994): its To, Subject and Message, the rest as New message had it. */
  const fill = (filled: Composed, keep: Draft | null) => {
    if (!writes) return;
    if (keep == null) leaveWriting();
    setPicks(false);
    setDraft({
      ...NEW_DRAFT,
      written: {
        ...BLANK,
        ...(keep == null ? {} : { channels: keep.written.channels }),
        to: filled.who,
        subject: filled.subject,
        message: filled.message,
      },
    });
    setOpen({ kind: 'new' });
    if (beside) toSubject();
  };
  const fillFrom = useEffectEvent(fill);

  const newOpen = open?.kind === 'new' && draft != null && draft.follows == null;
  useUnconfirmedSend({
    message: newOpen ? (draft.request?.key ?? null) : null,
    shown: newOpen,
    unsure: newOpen ? unsureOf(draft) : undefined,
    toStatus: () => moveScreenReaderFocus(statusRef.current),
    toSend: () => moveScreenReaderFocus(confirmRef.current),
  });
  const heldNow = newOpen && !waits(draft.step) ? draft : null;
  const link = useMemo(
    () => ({
      held:
        heldNow == null
          ? null
          : {
              who: heldNow.written.to,
              subject: heldNow.written.subject,
              message: heldNow.written.message,
            },
      open: (filled: Composed) => {
        before.current = null;
        waitInMessages(event.id, filled);
      },
      replace: (filled: Composed) => {
        before.current = heldNow;
        waitInMessages(event.id, filled);
      },
      undo: () => {
        const back = before.current;
        if (back == null) return;
        before.current = null;
        setDraft(back);
        setOpen({ kind: 'new' });
        if (beside) toSubject();
      },
    }),
    [event.id, heldNow, beside],
  );

  useEffect(() => {
    if (writes) shareComposer(event.id, link);
  }, [event.id, link, writes]);
  useEffect(() => () => shareComposer(event.id, null), [event.id]);

  useEffect(() => {
    if (draftWaiting == null) return;
    const filled = takeWaiting(event.id);
    if (filled != null) fillFrom(filled, before.current);
  }, [event.id, draftWaiting]);

  /** Write a follow-up: the box opens under the conversation, To locked to whom its first message went. */
  const startFollow = () => {
    if (!writes || openId == null || followRecipients == null || followRecipients === 0) return;
    if (draft?.follows?.id !== openId) {
      setDraft({ ...NEW_DRAFT, follows: { id: openId, people: followRecipients } });
    }
    setTimeout(() => bodyRef.current?.focus(), SETTLED_MS);
  };

  const editedId = editingOpen ? editing.id : null;
  const editedAudience = editedId == null || edited == null ? null : audienceOf(edited);
  const [matched, setMatched] = useState<{ id: string; ids: readonly string[] } | null>(null);

  useEffect(() => {
    if (editedId == null || edited == null) return undefined;
    const audience = audienceOf(edited);
    if (audience.kind !== 'conditions') return undefined;
    let current = true;
    api.audienceMatch(event.id, audience.conditions).then(
      (match) => current && setMatched({ id: editedId, ids: match.guests.map((g) => g.id) }),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [event.id, editedId, edited]);

  const editedIds =
    editedAudience == null || editedAudience.kind === 'all'
      ? guests?.map((guest) => guest.id)
      : editedAudience.kind === 'chosen'
        ? editedAudience.ids
        : matched?.id === editedId
          ? matched.ids
          : undefined;

  const to = (editingOpen ? editing.written.to : draft?.written.to) ?? ALL_GUESTS;
  const people = editingOpen
    ? editedIds == null
      ? null
      : peopleAmong(guests, editedIds, gone, currentLocale())
    : followingOpen
      ? opened == null
        ? null
        : peopleAmong(
            guests,
            [
              ...byGuest(opened.deliveries).map((told) => told[0]?.guestId ?? ''),
              ...(opened.untold ?? []).map((one) => one.guestId),
            ],
            gone,
            currentLocale(),
          )
      : peopleInTo(guests, reach, to, gone, currentLocale());
  const previewOff =
    !editingOpen && !followingOpen && countOf(to, counts) === 0
      ? { quiet: true as const }
      : nobodyLeft?.to === whoKey(to)
        ? { line: t('eventMessages.nobodyLeft', { name: nobodyLeft.name }) }
        : people == null || people.length === 0
          ? { quiet: true as const }
          : null;

  const openPreview = () => {
    if (previewOff != null || people == null) return;
    setPreviewing(previewOpens(previewedLast.current, people));
  };

  const retryPreview = () => setPreviewing((was) => (was == null ? was : previewRetried(was)));
  const bandUp = offline != null;
  const bandWasUp = useRef(bandUp);

  useEffect(() => {
    if (bandWasUp.current && !bandUp)
      setPreviewing((was) => (was == null ? was : previewBandGone(was)));
    bandWasUp.current = bandUp;
  }, [bandUp]);

  const answered = useRef<(who: string, answer: PreviewAnswer) => void>(() => undefined);

  useEffect(() => {
    answered.current = (who, answer) => {
      if (previewing == null || previewing.who !== who || people == null) return;
      const after = previewAnswered(previewing, people, answer);
      const left = after.gone;

      if (left != null) setGone((was) => [...was, left]);
      if (after.kind === 'shown') {
        setPreviewing(after.previewing);

        return;
      }
      setNobodyLeft({ name: after.name, to: whoKey(to) });
      previewedLast.current = null;
      setPreviewing(null);
      readOut(t('eventMessages.nobodyLeft', { name: after.name }));
    };
  });

  const onAnswer = useCallback(
    (who: string, answer: PreviewAnswer) => answered.current(who, answer),
    [],
  );

  const openInsert = () => {
    setInserting(true);
    if (!phone) setTimeout(() => anchorUnder(insertRef, setInsertAt), 300);
  };

  const closeInsert = () => {
    setInsertAt(null);
    setInserting(false);
  };

  const insert = (token: MessageToken) => {
    const into = editingOpen ? editing.written.message : draft?.written.message;
    if (into == null) return;
    const text = fieldOfWire(into, names);
    const at = outsideToken(text, Math.min(caret.current ?? text.length, text.length), names);
    const put = inserted(text, { start: at, end: at }, token, names);

    if (editingOpen) editWrite({ message: fieldWire(put.text, names) });
    else write({ message: fieldWire(put.text, names) });
    caret.current = put.caret;
    closeInsert();
    setTimeout(() => {
      focusMessage();
      bodyRef.current?.setSelection(put.caret, put.caret);
    }, SETTLED_MS);
  };

  const lit = open?.kind === 'reached' ? open.of : openId;
  const lineOf = (one: Draft) => {
    const unsure = unsureOf(one);
    return unsure == null ? draftLine(t, chip(one.written.to)) : unsureLine(unsure, t);
  };
  const draftRows = waitingNews.map((row) => {
    const tag: RowTag | undefined =
      row.cancelledAt != null
        ? { kind: 'ended', word: t('eventMessages.cancelledTag') }
        : row.draft.step.kind === 'check' && row.draft.step.going?.notSent != null
          ? { kind: 'notyet', word: t('eventMessages.stateNotSent') }
          : undefined;
    return {
      key: row.id,
      inset: 52,
      selected: false,
      row: (
        <MessageListRow
          lead={<GroupLead eventId={event.id} side={40} />}
          id={row.id}
          title={
            (row.cancelledAt != null && row.draft.written.subject.trim()) ||
            t('eventMessages.newMessage')
          }
          line={lineOf(row.draft)}
          when={
            row.cancelledAt == null ? undefined : laterParts(row.cancelledAt, event.timeZone).time
          }
          tag={tag}
          selected={false}
          onPress={() => openWaitingNew(row)}
        />
      ),
    };
  });
  if (
    newOpen &&
    (!phone ||
      draft.step.kind !== 'write' ||
      hasMessageWords(draft.written.subject, draft.written.message))
  ) {
    const id = draft.rowId ?? 'draft';
    draftRows.unshift({
      key: id,
      inset: 52,
      selected: !phone,
      row: (
        <MessageListRow
          lead={<GroupLead eventId={event.id} side={40} />}
          id={id}
          title={t('eventMessages.newMessage')}
          line={lineOf(draft)}
          when={undefined}
          tag={
            draft.step.kind === 'check' && draft.step.going?.notSent != null
              ? { kind: 'notyet', word: t('eventMessages.stateNotSent') }
              : undefined
          }
          selected={!phone}
          onPress={
            unsureOf(draft) == null
              ? focusDraftBody
              : () => moveScreenReaderFocus(statusRef.current)
          }
        />
      ),
    });
  }
  const automatic = list.kind === 'loaded' ? list.automatic : [];
  const sentItem = (row: AutomaticSendRow) => {
    const id = `automatic.${row.id}`;
    const selected = !phone && sentDay === row.id;
    const line = [
      sentChannels(t, row.channels),
      row.sending
        ? t('eventMessages.reachedSoFar', { count: row.reached, total: row.deliveries })
        : t('eventMessages.reached', { count: row.reached, total: row.deliveries }),
    ].join(' · ');
    return {
      key: id,
      inset: 52,
      selected,
      row: (
        <MessageListRow
          lead={<AutomaticTile eventId={event.id} />}
          id={id}
          nativeID={messageRowFocusId(id)}
          title={sentTitle(t, row.name)}
          line={line}
          when={rowWhen(row.sentAt, now, currentLocale(), event.timeZone)}
          tag={undefined}
          selected={selected}
          onPress={() => {
            lowerKeysBeside();
            leaveWriting();
            setOpen({ kind: 'sent', row });
          }}
          titleLines={2}
        />
      ),
    };
  };
  const bulkStates = messageConversationRows(inbox);
  const listed = [
    ...conversations.map((conversation) => ({
      kind: 'message' as const,
      at:
        (conversation.newest.state === 'scheduled'
          ? null
          : bulkStates.get(`message:${conversation.id}`)?.done?.at) ??
        rowMoment(conversation.newest),
      row: conversation.newest,
      first: conversation.first,
      busy: followUpBusy(conversation),
    })),
    ...automatic.map((send) => ({ kind: 'automatic' as const, at: send.sentAt, send })),
  ].sort((one, other) => Date.parse(other.at) - Date.parse(one.at));
  const zone = event.timeZone;
  const locale = currentLocale();
  // A conversation's row: its first message's title and audience, where its newest stands.
  const messageItem = (row: GuestMessageRow, first: GuestMessageRow, followUp: boolean) => {
    const missed =
      row.kind === 'change' && !row.sending
        ? Math.max(0, row.deliveries - row.reached)
        : (bulkStates.get(`message:${first.id}`)?.notReached ?? 0);
    const audience = toWords(t, first);
    const busy = followUp ? `${t('eventMessages.followUp')} · ` : '';
    const goes = row.goesAt == null ? '' : formatEventMoment(row.goesAt, zone, locale);
    const ended = row.endedAt == null ? '' : formatEventClock(row.endedAt, zone, locale);
    const selected = !phone && lit === first.id;
    const uncertain = [...unconfirmed.values()].find((one) => one.snapshot.follows === first.id);
    const unconfirmedPreview =
      uncertain == null
        ? null
        : {
            line: t('eventMessages.followUpStatus', {
              followUp: t('eventMessages.followUp'),
              status: unconfirmedWords,
            }),
            when: rowWhen(uncertain.snapshot.sentAt, now, locale, zone),
            tag: undefined,
          };
    const shownAt = (counting: CountdownNow | null, heard: number | null) =>
      row.state === 'scheduled'
        ? {
            line: `${audience} · ${goes}`,
            when: undefined,
            tag: { kind: 'notyet', word: t('eventMessages.scheduled') } as RowTag,
          }
        : row.state === 'too_late'
          ? {
              line: `${audience} · ${goes}`,
              when: undefined,
              tag: { kind: 'ended', word: t('eventMessages.notSentTooLate') } as RowTag,
            }
          : row.state === 'cancelled'
            ? {
                line: t('eventMessages.cancelledByRow', {
                  name: row.cancelledBy ?? t('eventMessages.soirely'),
                  time: ended,
                }),
                when: ended,
                tag: {
                  kind: 'ended',
                  word:
                    row.reason === 'messages_stopped'
                      ? t('messagesStop.rowStatus')
                      : t('eventMessages.cancelledTag'),
                } as RowTag,
              }
            : row.state === 'nobody_matched'
              ? {
                  line: `${t('eventMessages.nobodyDueRow', { time: ended })} · ${t('eventMessages.sentNothing')}`,
                  when:
                    row.goesAt == null
                      ? undefined
                      : formatEventDate(row.goesAt, zone, locale, false),
                  tag: undefined,
                }
              : {
                  line: `${busy}${
                    counting == null
                      ? rowLine(t, row, first, locale)
                      : counting.sending
                        ? `${audience} · ${t('eventMessages.sending')}`
                        : t('eventMessages.sendingIn', { count: counting.count })
                  }`,
                  heardLine:
                    heard == null
                      ? undefined
                      : `${busy}${t('eventMessages.sendingIn', { count: heard })}`,
                  when: rowWhen(row.sentAt, now, locale, event.timeZone),
                  tag:
                    missed > 0
                      ? ({
                          kind: 'waiting',
                          word: t('eventMessages.notReached', { count: missed }),
                        } as RowTag)
                      : undefined,
                };

    return {
      key: first.id,
      inset: 52,
      selected,
      row: (
        <CountedRow message={row} beside={selected && open?.kind === 'message'}>
          {(counting, heard, ref) => (
            <MessageListRow
              lead={<GroupLead eventId={event.id} side={40} />}
              {...{
                id: first.id,
                nativeID: messageRowFocusId(row.id),
                title: messageTitle(t, first),
                titleLines: first.kind === 'change' || first.state === 'sent' ? 0 : 1,
                ...(unconfirmedPreview ?? shownAt(counting, heard)),
                ref,
                selected,
                onPress: () => {
                  const cached =
                    first.state === 'sent' && stopping.current.size > 0
                      ? sentDetails.current.get(first.id)
                      : null;
                  if (cached != null) setDetail(cached);
                  if (row.state === 'countdown' && newMessages.some((one) => one.id === row.id))
                    countdownShows(row);
                  lowerKeysBeside();
                  if (open?.kind !== 'message' || openId !== first.id) leaveWriting();
                  restoreFollowUp(first.id);
                  setOpen((was) => ({
                    kind: 'message',
                    id: first.id,
                    openedOnCancel:
                      row.state === 'countdown' &&
                      was?.kind === 'message' &&
                      was.id === first.id &&
                      was.openedOnCancel === true,
                    countdownFocus:
                      was?.kind === 'message' && was.id === first.id
                        ? was.countdownFocus
                        : undefined,
                    newCountdown:
                      was?.kind === 'message' && was.id === first.id ? was.newCountdown : undefined,
                  }));
                },
              }}
            />
          )}
        </CountedRow>
      ),
    };
  };
  const openBulk =
    open?.kind === 'message' && openId != null ? bulkStates.get(`message:${openId}`) : null;
  const bulkAction =
    !manages ||
    followingOpen ||
    openBulk == null ||
    (openBulk.section !== 'needsYou' && openBulk.done == null) ? null : (
      <TextAction
        label={t(
          openBulk.done == null ? 'eventMessages.markAsDone' : 'eventMessages.markAsWaiting',
        )}
        {...(openBulk.done == null ? { glyph: 'tick' } : {})}
        onPress={() => {
          void api
            .markConversationDone(event.id, openBulk.key, openBulk.done == null)
            .then(again, again);
        }}
        testID="messages.bulk.done"
      />
    );
  const personRows = inbox.filter((row) => row.kind !== 'message');
  const personItem = (row: (typeof personRows)[number]) => {
    const { title, line, tag } = personRowWords(row, t);
    const selected = !phone && open?.kind === 'person' && open.key === row.key;
    return {
      key: row.key,
      inset: 52,
      selected,
      row: (
        <ConversationListRow
          title={title}
          titleMayBeAddress={composerInList && row.kind === 'sender'}
          stacked={composerInList}
          weight={row.section === 'needsYou' ? 'semibold' : 'medium'}
          line={line}
          lead={
            <Avatar
              initials={row.kind === 'sender' ? '?' : conversationInitials(row.name)}
              side={40}
              tone={row.section === 'done' ? 4 : 0}
            />
          }
          time={rowWhen(row.at, now, locale, zone)}
          tag={tag == null ? undefined : { kind: 'notyet', word: tag, wraps: true }}
          selected={selected}
          gutter={10}
          onPress={() => {
            lowerKeysBeside();
            leaveWriting();
            setOpen({ kind: 'person', key: row.key });
          }}
          accessibilityRole="link"
          nativeID={messageRowFocusId(row.key)}
          testID={`messages.row.${row.key}`}
        />
      ),
    };
  };
  const sectionOf = (one: (typeof listed)[number]) => {
    if (one.kind === 'automatic') return one.send.sending ? 'sending' : 'done';

    return messageSection(
      one.row,
      bulkStates.get(`message:${one.first.id}`)?.section === 'needsYou' ? 'needsYou' : undefined,
    );
  };
  const itemOf = (one: (typeof listed)[number]) =>
    one.kind === 'automatic' ? sentItem(one.send) : messageItem(one.row, one.first, one.busy);
  const scheduledItems = listed
    .filter((one) => sectionOf(one) === 'scheduled')
    .sort((one, other) => Date.parse(one.at) - Date.parse(other.at))
    .map(itemOf);
  const items =
    list.kind === 'loaded'
      ? [...draftRows, ...listed.filter((one) => sectionOf(one) === 'sending').map(itemOf)]
      : listed.map(itemOf);
  const sectionItems = (section: 'needsYou' | 'done') =>
    [
      ...listed
        .filter((one) => sectionOf(one) === section)
        .map((one) => ({ at: one.at, item: itemOf(one) })),
      ...personRows
        .filter((one) => one.section === section)
        .map((one) => ({ at: one.at, item: personItem(one) })),
    ]
      .sort((one, other) => Date.parse(other.at) - Date.parse(one.at))
      .map((one) => one.item);
  const needsItems = sectionItems('needsYou');
  const doneItems = sectionItems('done');
  const showListRows = list.kind === 'loaded' || rows.length > 0;
  const empty =
    list.kind === 'loaded' &&
    conversations.length === 0 &&
    personRows.length === 0 &&
    automatic.length === 0 &&
    draftRows.length === 0;
  const autoLine = entryLineOf(t, auto);
  const autoLit = kind === 'tabletLandscape' && open?.kind === 'automatic';
  const heldLit = kind === 'tabletLandscape' && open?.kind === 'held' && open.from == null;
  const heldLine = heldListLine(held, t);

  const titleSize = phone ? 30 : 26;
  const newName =
    closedWords == null ? t('eventMessages.new') : `${t('eventMessages.new')}, ${closedWords}`;
  // sc-51444's rule reaching Messages (sc-107762): + New keeps its label only where Messages at its size and it both fit beside the bell.
  const newLabel = usePrimaryLabel({
    title: t('eventNav.messages'),
    size: titleSize,
    style: pageTitle,
    label: manages ? t('eventMessages.new') : undefined,
    gap: tokens.spaceMd,
    labelled: !phone,
  });
  const besideBell = kind === 'tabletLandscape' && notice != null;
  // With the assistant on, an iPad on its side: Assistant counts in the row's fit, and where Messages, the round +, Assistant and the bell cannot share a line, the + and Assistant go under the title, the bell staying at its end; while Now working in shows, the bell stands alone beside it and the row fits without it (sc-3983, Decided 13 Dec).
  const pane = usePaneAssistant();
  const [titleRoom, setTitleRoom] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const [assistantWidth, setAssistantWidth] = useState(0);
  const bellInRow = !besideBell;
  const newUnder =
    pane != null &&
    actionsUnder({
      room: titleRoom,
      title: titleWidth,
      extra: 0,
      plus: manages ? tokens.sizeHit : 0,
      bell: bellInRow ? tokens.sizeHit + tokens.spaceSm + assistantWidth : assistantWidth,
      gap: tokens.spaceMd,
    });
  const newWide = newLabel.wide && !newUnder;
  const titleSlot = (
    <View style={styles.grow} onLayout={newLabel.onSlot}>
      {newLabel.measure}
      <BodyTitle
        size={titleSize}
        accessibilityRole="header"
        nativeID={Platform.OS === 'android' ? MESSAGE_TITLE_ID : undefined}
        ref={titleRef}
        style={pageTitle}
      >
        {t('eventNav.messages')}
      </BodyTitle>
    </View>
  );
  const newAction = (
    <>
      {!phone && manages && newWide && (
        <Pill
          label={t('eventMessages.new')}
          glyph="plus"
          height={tokens.sizeHit}
          full={false}
          kind={closed == null ? 'primary' : 'off'}
          accessibilityLabel={newName}
          onPress={() => startNew()}
          testID="messages.new"
        />
      )}
      {!phone && manages && !newWide && (
        <TopPrimary
          label={t('eventMessages.new')}
          wide={false}
          off={closed != null}
          accessibilityLabel={newName}
          onPress={() => startNew()}
          testID="messages.new"
        />
      )}
    </>
  );
  const assistant = pane != null && (
    <View onLayout={(event) => setAssistantWidth(Math.ceil(event.nativeEvent.layout.width))}>
      {pane.assistant}
    </View>
  );
  const creditsBanners = (
    <CreditsBanners
      state={credits}
      billing={organisation != null && roleHolds(organisation, 'billing.manage')}
    />
  );
  const titleRow =
    pane == null ? (
      <HeaderRow style={styles.titleRow}>
        {titleSlot}
        {newAction}
        {!besideBell && <PaneBell />}
      </HeaderRow>
    ) : (
      <HeaderRow
        style={newUnder ? styles.titleStack : styles.titleRow}
        onLayout={(event) => setTitleRoom(Math.ceil(event.nativeEvent.layout.width))}
        testID="messages.titleRow"
      >
        <MeasuredWords
          words={[t('eventNav.messages')]}
          size={titleSize}
          weight="bold"
          style={pageTitle}
          maxFontSizeMultiplier={drawnSize(titleSize, fontScale) / titleSize}
          onWidth={(_, width) => setTitleWidth(Math.ceil(width))}
        />
        {newUnder ? (
          <>
            <View style={styles.titleRow}>
              {titleSlot}
              {bellInRow && pane.bell}
            </View>
            <View style={styles.underTitle} testID="messages.actionsRow">
              {newAction}
              {assistant}
            </View>
          </>
        ) : (
          <>
            {titleSlot}
            {newAction}
            <View style={styles.ends}>
              {assistant}
              {bellInRow && pane.bell}
            </View>
          </>
        )}
      </HeaderRow>
    );
  const listColumn = (
    <View
      ref={Platform.OS === 'android' ? watchMessageListFocus : undefined}
      collapsable={Platform.OS !== 'android'}
      style={styles.list}
    >
      {besideBell ? (
        <View style={styles.bellBeside}>
          <View style={styles.besideBell}>
            {notice}
            {titleRow}
          </View>
          {pane == null ? <PaneBell /> : pane.bell}
        </View>
      ) : (
        titleRow
      )}
      {!phone && manages && closedWords != null && <WhyNot words={closedWords} />}
      {phone && (
        <HeldAbove style={styles.heldAbove}>
          {credits.shown.length > 0 && <View style={styles.aboveRows}>{creditsBanners}</View>}
          {notice != null && <View style={styles.aboveRows}>{notice}</View>}
          {untold != null && <View style={styles.aboveRows}>{untold}</View>}
        </HeldAbove>
      )}
      {!phone && untold}
      <View style={styles.bleed}>
        <RowList
          gutter={10}
          items={[
            {
              key: 'automatic',
              inset: 52,
              selected: autoLit,
              row: (
                <Row
                  ref={autoRowRef}
                  title={t('eventMessages.automatic.heading')}
                  line={autoLine}
                  lead={<AutomaticTile eventId={event.id} />}
                  selected={autoLit}
                  gutter={10}
                  onPress={() => {
                    lowerKeysBeside();
                    leaveWriting();
                    setOpen({ kind: 'automatic' });
                  }}
                  accessibilityRole="link"
                  accessibilityLabel={[t('eventMessages.automatic.heading'), autoLine]
                    .filter(Boolean)
                    .join(', ')}
                  accessibilityState={{ selected: autoLit }}
                  testID="messages.row.automatic"
                />
              ),
            },
            ...(held.length === 0
              ? []
              : [
                  {
                    key: 'held',
                    inset: 52,
                    selected: heldLit,
                    row: (
                      <Row
                        ref={heldRowRef}
                        title={t('eventMessages.held.waitingForCredits')}
                        line={heldLine}
                        lead={<AutomaticTile eventId={event.id} />}
                        selected={heldLit}
                        gutter={10}
                        onPress={() => {
                          lowerKeysBeside();
                          leaveWriting();
                          setOpen({ kind: 'held' });
                        }}
                        accessibilityRole="link"
                        accessibilityLabel={`${t('eventMessages.held.waitingForCredits')}, ${heldLine}`}
                        accessibilityState={{ selected: heldLit }}
                        testID="messages.row.held"
                      />
                    ),
                  },
                ]),
          ]}
        />
      </View>
      {!showListRows && list.kind === 'loading' ? (
        <>
          <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
            {t('eventMessages.loading')}
          </Text>
          <RowShapes words={t('eventMessages.loading')} />
        </>
      ) : empty ? (
        <View style={styles.empty} testID="messages.first">
          <Text size={17} weight="bold" style={styles.middle}>
            {t('eventMessages.noneYet')}
          </Text>
          <Text size={14.5} weight="medium" style={[styles.secondary, styles.middle]}>
            {t('eventMessages.noneLine')}
          </Text>
        </View>
      ) : null}
      {showListRows && (
        <>
          {items.length > 0 && (
            <View
              nativeID={Platform.OS === 'android' ? SENDING_ROWS_ID : undefined}
              style={styles.bleed}
            >
              <RowList items={items} gutter={10} />
            </View>
          )}
          {needsItems.length > 0 && (
            <View>
              <SectionTitle word={t('eventMessages.needsYou')} count={needsItems.length} />
              <View
                nativeID={Platform.OS === 'android' ? NEEDS_ROWS_ID : undefined}
                style={styles.bleed}
              >
                <RowList items={needsItems} gutter={10} />
              </View>
            </View>
          )}
          {scheduledItems.length > 0 && (
            <View>
              <SectionTitle word={t('eventMessages.scheduled')} count={scheduledItems.length} />
              <View
                nativeID={Platform.OS === 'android' ? SCHEDULED_ROWS_ID : undefined}
                style={styles.bleed}
              >
                <RowList items={scheduledItems} gutter={10} />
              </View>
            </View>
          )}
          {list.kind === 'loaded' && doneItems.length > 0 && (
            <View>
              <SectionTitle word={t('eventMessages.doneHeading')} />
              <View
                nativeID={Platform.OS === 'android' ? DONE_ROWS_ID : undefined}
                style={styles.bleed}
              >
                <RowList items={doneItems} gutter={10} />
              </View>
            </View>
          )}
        </>
      )}
      {list.kind === 'failed' && (
        <Failed
          heading={!phone}
          onRetry={() => {
            if (!showListRows) setList({ kind: 'loading' });
            again();
          }}
        />
      )}
    </View>
  );

  const mini = manages ? (
    <MiniComposer
      to={chip(draft?.written.to ?? ALL_GUESTS)}
      reason={closedWords}
      onOpen={startNew}
    />
  ) : (
    <OnlySendCard />
  );

  if (forbidden) {
    const footRoom = Math.max(underTabs, kind === 'tabletPortrait' ? insets.bottom : 0);

    return (
      <Screen
        edges={bodyEdges(kind).filter((edge) => edge !== 'bottom')}
        scroll={false}
        contentStyle={styles.bare}
      >
        <View style={[styles.fill, kind === 'tabletPortrait' && styles.panesUp]}>
          {notice != null && <View style={styles.across}>{notice}</View>}
          <View style={[styles.refusalRoom, { height: footRoom }]} />
          <View style={styles.refusal} testID="messages.forbidden">
            <Text size={22} weight="bold" accessibilityRole="header" style={styles.refusalTitle}>
              {t('forbidden.title')}
            </Text>
            <Text size={15} weight="medium" style={[styles.secondary, styles.refusalBody]}>
              {t('forbidden.body')}
            </Text>
          </View>
          <View style={[styles.refusalRoom, { height: footRoom, minHeight: footRoom }]} />
        </View>
      </Screen>
    );
  }

  const pendingNew = sent != null && sent.id === openId && open?.kind === 'message' ? sent : null;
  const waiting = messageFailed ? (
    <Failed
      onRetry={() => {
        setFailedId(null);
        again();
      }}
    />
  ) : pendingNew != null ? (
    <>
      <HostMessage
        id={pendingNew.id}
        key={pendingNew.id}
        countdownFocus={countdownFocus}
        subject={pendingNew.written.subject}
        message={pendingNew.written.message}
        line={
          pendingNew.sendsAt == null
            ? undefined
            : laterParts(pendingNew.sentAt, event.timeZone).time
        }
      >
        {pendingNew.sendsAt == null ? (
          <SendingLine words={t('eventMessages.sending')} />
        ) : (
          <CountingOn
            message={pendingNew}
            missed={missed}
            cancelOut={cancelOut.has(pendingNew.id)}
            eventId={event.id}
            cancelRef={cancelRefOf(pendingNew.id)}
            countdownFocus={countdownFocus}
            phone={phone}
            onCancel={() => stopCountdown(null, pendingNew)}
            onOver={() => overAfterMissed(null, pendingNew.id)}
          />
        )}
      </HostMessage>
    </>
  ) : (
    <RowShapes words={t('eventMessages.loading')} />
  );

  const insertMenu = (
    <InsertMenu
      open={inserting && (phone || insertAt != null)}
      phone={phone}
      at={inserting ? insertAt : null}
      opener={insertRef}
      onInsert={insert}
      onClose={closeInsert}
    />
  );

  const newPage =
    newDraft == null ? null : (
      <NewPage
        key={newDraft.rowId}
        phone={phone}
        landscape={kind === 'tabletLandscape'}
        paneSide={phone ? null : paneSide}
        offline={offline}
        onBack={() => latestBack.current?.()}
        backLabel={backLabel}
        onNavBottom={givingWay == null ? setNavBottom : ignoreNavBottom}
        draft={newDraft}
        picks={picks}
        onPicks={setPicks}
        counts={counts}
        limits={limits}
        headRef={givingWay == null ? headRef : givingWayHeadRef}
        checkRef={checkRef}
        confirmRef={confirmRef}
        chipRef={chipRef}
        sendRef={sendRef}
        subjectRef={subjectRef}
        bodyRef={bodyRef}
        focusMessageRef={focusMessageRef}
        insertRef={insertRef}
        previewOff={previewOff}
        preview={
          previewing == null || people == null ? null : (
            <MessagePreview
              event={event}
              people={people}
              previewing={previewing}
              subject={newDraft.written.subject}
              wire={newDraft.written.message}
              now={now}
              columns={kind === 'tabletLandscape'}
              phone={phone}
              onChoose={(who) =>
                setPreviewing((was) => (was == null ? was : previewChosen(was, who)))
              }
              onRetry={offline == null ? retryPreview : null}
              onAnswer={onAnswer}
            />
          )
        }
        onEdit={editAgain}
        onWrite={write}
        onCaret={(at) => {
          caret.current = at;
        }}
        onInsert={openInsert}
        onPreview={openPreview}
        onSend={check}
        stopped={stopLine}
        onSendPreviewed={() => {
          editAgain();
          check();
        }}
        onGo={(without) => send(newDraft.written, without)}
        onChannels={tick}
        reach={textsReach}
        billing={organisation != null && roleHolds(organisation, 'billing.manage')}
        event={event}
        onLater={() => openLater('new', null)}
        laterRef={laterRef}
        onCheckStatus={checkStatus}
        statusRef={statusRef}
        onChangeIt={changeIt}
        miniTo={chip(newDraft.written.to)}
        refusals={composerRefusals}
        sendRefusals={sendRefusals}
        to={{
          chip: chip(newDraft.written.to),
          refused: toRefused,
          refusals: toRefusals,
          picker: {
            eventId: event.id,
            book,
            groups,
            guests,
            counted,
            unloaded,
            trying,
            addresses: roleHolds(event, 'guests.manage'),
            onBook: setBook,
            onChooseNone: chooseNone,
            onRetry: tryAgain,
          },
        }}
      />
    );

  let page = null;

  if (open?.kind === 'automatic')
    page = (
      <ScrollView
        style={styles.fill}
        contentContainerStyle={
          phone ? styles.phonePage : pushes ? styles.portraitPage : styles.page
        }
      >
        <AutomaticCard
          eventId={event.id}
          eventName={event.name}
          phase={event.phase}
          load={auto}
          manages={manages}
          pushed={pushes}
          wide={!pushes}
          headRef={headRef}
          onCard={(card) => setAuto({ kind: 'loaded', card })}
          onReplyBy={onReplyBy}
          failed={
            <Failed
              onRetry={() => {
                setAuto({ kind: 'loading' });
                again();
              }}
            />
          }
        />
      </ScrollView>
    );
  else if (open?.kind === 'held')
    page = (
      <ScrollView
        style={styles.fill}
        contentContainerStyle={
          phone ? styles.phonePage : pushes ? styles.portraitPage : styles.page
        }
      >
        <HeldPage
          event={event}
          held={held}
          billing={organisation != null && roleHolds(organisation, 'billing.manage')}
          pushed={pushes}
          headRef={headRef}
          back={
            queueFrom == null || pushes ? null : (
              <View style={styles.start}>
                <Back
                  label={shown == null ? t('eventNav.messages') : messageTitle(t, shown)}
                  onPress={() => latestBack.current?.()}
                  testID="messages.held.back"
                />
              </View>
            )
          }
          titleOf={(one) => heldTitle(t, one, rows, (name) => automaticName(name, t))}
        />
      </ScrollView>
    );
  else if (open?.kind === 'sent') {
    const sentHeader = (
      <>
        <View style={styles.sentHead}>
          <AutomaticTile eventId={event.id} side={44} />
          <View style={styles.grow}>
            <Text ref={headRef} size={phone ? 26 : 18} weight="bold" accessibilityRole="header">
              {sentTitle(t, open.row.name)}
            </Text>
            <Text size={14} weight="medium" style={styles.secondary}>
              {`${sentChannels(t, open.row.channels)} · ${sentWhen(open.row.sentAt, event.timeZone)}`}
            </Text>
          </View>
        </View>
        <AutomaticSent
          send={sentSend?.id === open.row.id ? sentSend : null}
          timeZone={event.timeZone}
          name={open.row.name}
          failed={
            sentFailed === open.row.id ? (
              <Failed
                onRetry={() => {
                  setSentFailed(null);
                  again();
                }}
              />
            ) : null
          }
        />
      </>
    );
    const header = beforeOpen ? (
      <View style={styles.reachedPhone}>
        {phone && (
          <View style={styles.reachedTop}>
            <Back
              label={backLabel}
              onPress={() => latestBack.current?.()}
              testID="messages.reached.back"
            />
          </View>
        )}
        <View style={styles.beforeHead}>{sentHeader}</View>
      </View>
    ) : (
      sentHeader
    );
    const before =
      beforeOpen && sentSend?.id === open.row.id && sentFailed !== open.row.id ? sentSend : null;
    const billing = organisation != null && roleHolds(organisation, 'billing.manage');
    const closeResend = () => setOpen({ kind: 'sent', row: open.row });
    page =
      before && (!open.resend || now.getTime() >= Date.parse(event.startsAt)) ? (
        <WhoReachedPane
          key={open.row.id}
          event={event}
          message={{
            ...before,
            textable: before.textable ?? [],
            updated: before.updated ?? {},
            told: before.told ?? {},
          }}
          phone={phone}
          manages={manages}
          addresses={roleHolds(event, 'guests.manage')}
          billing={billing}
          closed={closedWords}
          head={header}
          bottom={phone ? Math.max(insets.bottom, tokens.spaceLg) : 0}
          gutter={phone ? tokens.spaceXxl : 0}
          onChanged={again}
          onResend={(channels) => setOpen({ ...open, resend: channels })}
        />
      ) : (
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[
            phone ? styles.phonePage : styles.page,
            beforeOpen && {
              gap: tokens.spaceXl,
              paddingBottom: phone ? Math.max(insets.bottom, tokens.spaceLg) : 0,
            },
          ]}
        >
          {header}
          {before && open.resend && (
            <ResendCard
              event={event}
              billing={billing}
              messageId={open.row.id}
              ticked={open.resend}
              headRef={checkRef}
              onChange={closeResend}
              onBack={closeResend}
              onConflict={() => {
                closeResend();
                again();
                setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
              }}
              onSent={(people) => {
                closeResend();
                tell(t('eventMessages.queued', { count: people }));
                again();
                setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);
              }}
            />
          )}
        </ScrollView>
      );
    if (beforeOpen && phone)
      page = (
        <View style={[styles.fill, { marginTop: insets.top }, sideInsets('phone', insets)]}>
          {page}
        </View>
      );
  } else if (open?.kind === 'new' && newPage != null) page = newPage;
  else if (open?.kind === 'person')
    page = (
      <PersonConversation
        key={open.key}
        conversationKey={open.key}
        event={event}
        version={ask}
        waiting={personRows.some((row) => row.key === open.key && row.section === 'needsYou')}
        phone={phone}
        manages={manages}
        billing={organisation != null && roleHolds(organisation, 'billing.manage')}
        closed={closedWords}
        guests={guests ?? []}
        headRef={headRef}
        onBack={() => latestBack.current?.()}
        onChanged={again}
        onMatched={(key) => {
          setOpen({ kind: 'person', key });
          again();
        }}
      />
    );
  else if (open != null && open.kind !== 'new') {
    const title = shown == null ? '' : messageTitle(t, shown);
    const line = shown == null ? null : headLine(t, shown, currentLocale());
    // Sent from here, its ten seconds run before the message is read: Write a follow-up stands off under it at once.
    const justSent =
      shown == null &&
      sent != null &&
      sent.id === openId &&
      sent.follows == null &&
      sent.sendsAt != null
        ? sent
        : null;
    const followCount = followRecipients ?? draft?.follows?.people ?? followPeople;
    const audience = shown == null ? null : followAudience(t, shown, followCount, currentLocale());
    const followTo = audience?.chip ?? (justSent != null ? chip(justSent.written.to) : '');
    const toWho = (id: string) => setOpen({ kind: 'reached', id, of: openId ?? id });
    const resending = open.kind === 'message' ? open.resend : undefined;
    const resendCard =
      resending == null ? null : (
        <ResendCard
          key={resending.id}
          event={event}
          billing={organisation != null && roleHolds(organisation, 'billing.manage')}
          messageId={resending.id}
          ticked={resending.channels}
          headRef={checkRef}
          onSent={(people) => resent(open.id, people)}
          onChange={() => setOpen({ kind: 'message', id: open.id })}
          onBack={() => setOpen({ kind: 'reached', id: resending.id, of: open.id })}
        />
      );
    const resendOf = (one: GuestMessageDetails) =>
      resending?.id === one.id && !one.sending ? resendCard : null;
    const withAcceptedSendTime = (one: GuestMessageDetails) =>
      one.state === 'countdown' && sent?.id === one.id ? { ...one, sentAt: sent.sentAt } : one;
    const first = shown == null ? null : withAcceptedSendTime(shown);
    const firstDayAt = first == null ? pendingNew?.sentAt : messageDayAt(first);
    const shownFollowUps = followUps.map(asShown);
    const datedFollowUps = [
      ...shownFollowUps.map(withAcceptedSendTime),
      ...(pendingFollow == null
        ? []
        : [
            {
              state: 'countdown' as const,
              sentAt: pendingFollow.sentAt,
              goesAt: null,
              wentAt: null,
            },
          ]),
    ];
    const dayOpeners = opensDay(
      first == null ? datedFollowUps : [first, ...datedFollowUps],
      event.timeZone,
    ).slice(first == null ? 0 : 1);
    const dayRuleBefore = (index: number) => {
      const one = datedFollowUps[index];
      return one != null && dayOpeners[index] === true ? (
        <DayRule at={messageDayAt(one)} now={now} timeZone={event.timeZone} />
      ) : null;
    };
    const unsentKit: UnsentKit = {
      held: {
        eventId: event.id,
        timeZone: event.timeZone,
        phone,
        alertRef,
        onFocused: nowFocused,
        onReload: reloadEdit,
        onChanged: scheduledChanged,
      },
      writes,
      editing: editingOpen ? { id: editing.id, refused: editing.refused } : null,
      nowFocus,
      sendNow,
      checkRef,
      event,
      billing: organisation != null && roleHolds(organisation, 'billing.manage'),
      onEdit: editScheduled,
      onSendNow: checkNow,
      onGo: goNow,
      onKeep: keepScheduled,
    };
    const countingDown = (one: GuestMessageDetails) =>
      one.state === 'countdown' && one.sendsAt != null;
    const linesOf = (one: GuestMessageDetails) =>
      unconfirmed.has(one.id) || countingDown(one)
        ? {
            line: laterParts(unconfirmed.get(one.id)?.snapshot.sentAt ?? one.sentAt, event.timeZone)
              .time,
          }
        : { line: sentLine(one, now, event.timeZone), onPage: true };
    const confirmFollowUp = () => confirmCheckedFollowUp(draft, send);
    const followStream = (
      <>
        {[
          ...shownFollowUps.map((one, index) => (
            <Fragment key={one.id}>
              {dayRuleBefore(index)}
              <FollowLine count={one.people ?? followPeople} />
              {!unconfirmed.has(one.id) && unsent(one.state) ? (
                <UnsentHere message={one} kit={unsentKit} />
              ) : (
                <HostMessage
                  id={one.id}
                  subject={one.subject}
                  message={one.message}
                  {...linesOf(one)}
                >
                  {unconfirmed.has(one.id) ? (
                    <UnconfirmedCancelLine words={unconfirmedWords} />
                  ) : countingDown(one) ? (
                    <CountingOn
                      message={one}
                      missed={missed}
                      followUp
                      cancelOut={cancelOut.has(one.id)}
                      eventId={event.id}
                      cancelRef={cancelRefOf(one.id)}
                      onCancel={() => stopCountdown(one, one)}
                      onOver={() => overAfterMissed(one, one.id)}
                    />
                  ) : (
                    (resendOf(one) ?? (
                      <SentMessage
                        message={one}
                        notCancelled={wentLine(one.id)}
                        onWho={() => toWho(one.id)}
                        queueRef={heldWayRefOf(one.id)}
                        onQueue={held.length === 0 ? null : () => openQueueFrom(one.id)}
                        wide={!phone}
                      />
                    ))
                  )}
                </HostMessage>
              )}
            </Fragment>
          )),
          followsFailed && (
            <Failed
              key="followsFailed"
              onRetry={() => {
                setFollowFailed(null);
                again();
              }}
            />
          ),
          pendingFollow != null && (
            <Fragment key={pendingFollow.id}>
              {dayRuleBefore(shownFollowUps.length)}
              <FollowLine count={followPeople} />
              <HostMessage
                id={pendingFollow.id}
                subject={pendingFollow.written.subject}
                message={pendingFollow.written.message}
                line={
                  pendingFollow.sendsAt == null
                    ? undefined
                    : laterParts(pendingFollow.sentAt, event.timeZone).time
                }
              >
                {unconfirmed.has(pendingFollow.id) ? (
                  <UnconfirmedCancelLine words={unconfirmedWords} />
                ) : pendingFollow.sendsAt == null ? (
                  <SendingLine words={t('eventMessages.sending')} />
                ) : (
                  <CountingOn
                    message={pendingFollow}
                    missed={missed}
                    followUp
                    cancelOut={cancelOut.has(pendingFollow.id)}
                    eventId={event.id}
                    cancelRef={cancelRefOf(pendingFollow.id)}
                    onCancel={() => stopCountdown(null, pendingFollow)}
                    onOver={() => overAfterMissed(null, pendingFollow.id)}
                  />
                )}
              </HostMessage>
            </Fragment>
          ),
        ]}
        {failedFollowUps
          .filter((one) => one.input.follows === openId)
          .map((failed) => (
            <HostMessage
              key={failed.key}
              id={failed.key}
              subject={failed.input.subject ?? null}
              message={failed.input.message}
              faded
            >
              <FailedMessageLine
                label={t('eventMessages.tryAgain')}
                text={
                  failed.input.goes === 'later' && failed.input.at != null
                    ? t(
                        failed.offline
                          ? 'eventMessages.scheduleOffline'
                          : 'eventMessages.scheduleRefused',
                        laterParts(failed.input.at, event.timeZone),
                      )
                    : t(failed.offline ? 'eventMessages.sendOffline' : 'eventMessages.failRefused')
                }
                waiting={failed.waiting}
                onRetry={() => retryFollowUp(failed)}
              />
            </HostMessage>
          ))}
        {followingOpen && draft != null && (
          <>
            <FollowLine count={followCount} />
            {draft.cancelled === true && draft.step.kind === 'write' && (
              <StatusLine words={t('eventMessages.cancelledBack')} />
            )}
            {draft.step.kind === 'check' && (
              <FollowUpCheckPosition>
                <CheckCard
                  check={draft.step.check}
                  channels={draft.step.channels}
                  ticked={draft.written.channels}
                  onChannels={phone ? tick : undefined}
                  busy={!countedFor(draft.step.channels, draft.written.channels)}
                  going={draft.step.going}
                  headRef={checkRef}
                  onGo={phone ? confirmFollowUp : () => send(draft.written)}
                  onChange={changeIt}
                  onLater={() => openLater('new', null)}
                  laterRef={laterRef}
                />
              </FollowUpCheckPosition>
            )}
          </>
        )}
      </>
    );
    const newest =
      unconfirmedFollow != null || pendingFollow != null || followCounting != null
        ? ({ state: 'countdown' } as const)
        : (newestFollow ?? shown);
    const footing =
      open.kind !== 'message' || editingOpen || resending != null
        ? 'none'
        : justSent != null
          ? followFoot({ state: 'countdown' }, { state: 'countdown' }, manages)
          : shown == null || newest == null
            ? 'none'
            : followFoot(shown, newest, manages);
    const followRefused: FieldWords = { ...draft?.refused };
    const followBusy = draft?.step.kind === 'checking';

    for (const field of draft?.over ?? []) followRefused[field] = limits[field];
    // Upright, the stop notice leaves a phone no room for Send above the keys, nor for the refusal once they go (sc-199878).
    const stopOnPage = phone && !phoneLandscape && stop != null && followingOpen && !followToFolded;
    const sendOnPage =
      (phoneLandscape || stopOnPage) && !keysUp && followingOpen && !followToFolded;
    const miniOnPage =
      phoneLandscape && !keysUp && !followingOpen && (footing === 'on' || footing === 'off');
    // In the held layout, the foot must give up room to the stream (sc-172033).
    const footShrinks = phone && !keysUp && !sendOnPage && !miniOnPage;
    const composerFoot =
      footing === 'none' ? null : footing === 'readOnly' ? (
        <OnlySendCard />
      ) : followingOpen && draft != null ? (
        <>
          {draft.line != null && <DraftRefusalLine line={draft.line} />}
          <NewComposer
            written={draft.written}
            refused={followRefused}
            refusalAttempt={sendRefusals}
            tight={phone && keysUp}
            shrinks={footShrinks}
            busy={followBusy}
            tools={draft.step.kind !== 'check'}
            held={waits(draft.step)}
            autoFocus={false}
            subjectRef={subjectRef}
            bodyRef={bodyRef}
            sendRef={sendRef}
            insertRef={insertRef}
            previewOff={previewOff}
            onWrite={write}
            onCaret={(at) => {
              caret.current = at;
            }}
            onInsert={openInsert}
            onPreview={openPreview}
            onSend={check}
            onConfirm={phone && draft.step.kind === 'check' ? confirmFollowUp : undefined}
          />
        </>
      ) : (
        <MiniComposer
          to={followTo}
          placeholder={t('eventMessages.writeFollowUp')}
          locked
          off={footing === 'off'}
          reason={closedWords}
          followRecipients={
            footing === 'off' && followRefusal == null ? undefined : followRecipients
          }
          kept={
            followRefusal?.body ??
            (draft?.follows?.id === openId ? draft.written.message : undefined)
          }
          refusal={followRefusal?.words}
          onOpen={startFollow}
        />
      );
    const foot =
      composerFoot != null && footing !== 'readOnly' && stop != null ? (
        <>
          <View style={styles.stopAbove}>
            <MessagesStopNotice timeZone={event.timeZone} testID="messages.stop.notice" />
          </View>
          {composerFoot}
        </>
      ) : (
        composerFoot
      );
    // The scroll clips its foot, so the room under the box is inside it, for the box's shadow.
    const footRoom =
      phone && !keysUp && foot != null && (previewing == null || people == null)
        ? insets.bottom + tokens.spaceXs
        : 0;
    const lockedTo = followingOpen ? (
      <ToHead
        chip=""
        nobody={false}
        picking={false}
        chipRef={chipRef}
        onPicking={() => undefined}
        channels={BLANK.channels}
        onChannels={() => undefined}
        reach={null}
        locked={followTo}
      />
    ) : null;
    const scrollsWithComposer =
      lockedTo != null && !followToFolded && onItsSideTyping({ phone, ...frame, keysUp });
    const checkOnPage = followToFolded && phoneLandscape;
    const composerOnPage =
      scrollsWithComposer ||
      (stopOnPage && keysUp) ||
      (Platform.OS === 'android' && phone && keysUp && followingOpen && !followToFolded);
    const toOnPage = scrollsWithComposer || sendOnPage || stopOnPage;
    const shownProgress =
      shown == null ? null : countingDown(shown) ? (
        <CountingOn
          message={shown}
          missed={missed}
          cancelOut={cancelOut.has(shown.id)}
          eventId={event.id}
          cancelRef={cancelRefOf(shown.id)}
          countdownFocus={countdownFocus}
          phone={phone}
          onCancel={() => stopCountdown(shown, shown)}
          onOver={() => overAfterMissed(shown, shown.id)}
        />
      ) : (
        (resendOf(shown) ?? (
          <SentMessage
            message={shown}
            notCancelled={wentLine(shown.id)}
            onWho={() => setOpen({ kind: 'reached', id: shown.id, of: shown.id })}
            queueRef={heldWayRefOf(shown.id)}
            onQueue={held.length === 0 ? null : () => openQueueFrom(shown.id)}
            wide={!phone}
          />
        ))
      );
    const conversation =
      shown == null ? (
        waiting
      ) : open.kind === 'message' && unsent(shown.state) ? (
        <>
          <UnsentHere message={shown} kit={unsentKit} />
          {stopLine}
          {footing === 'none' && (
            <MessagesStopNotice timeZone={event.timeZone} testID="messages.stop.notice" />
          )}
        </>
      ) : open.kind === 'message' && shown.kind === 'invitation' ? (
        <>
          <InvitationSaid
            key={shown.id}
            message={shown}
            eventId={event.id}
            offline={offline != null}
            hosts={event.hosts}
            line={linesOf(shown)}
          >
            {shownProgress}
          </InvitationSaid>
          {!countingDown(shown) && followStream}
          {stopLine}
        </>
      ) : open.kind === 'message' ? (
        <>
          {shown.changePreview != null && (
            <View style={styles.changeReceipt}>
              <View style={styles.changePreview}>
                <View style={styles.changeMark}>
                  <Glyph name="mail" size={16} ink={tokens.colorInkSecondary} />
                </View>
                <View style={styles.changeWords}>
                  <Text size={15} weight="semibold" style={styles.changeTitle}>
                    {shown.changePreview.title}
                  </Text>
                  <ChangeReceiptLines
                    preview={shown.changePreview}
                    audience={shown.changeAudience}
                  />
                </View>
              </View>
              <Text size={13} weight="medium" style={styles.changeCaption}>
                {t('eventMessages.invite.soirelysOwn')}
              </Text>
            </View>
          )}
          {shown.kind === 'change' && shown.message.trim() === '' ? (
            shownProgress
          ) : (
            <HostMessage
              id={shown.id}
              key={shown.id}
              countdownFocus={countdownFocus}
              subject={shown.subject}
              message={shown.message}
              {...linesOf(shown)}
            >
              {shownProgress}
            </HostMessage>
          )}
          {!countingDown(shown) && followStream}
          {stopLine}
        </>
      ) : null;

    const noRecipientsLeft = shown?.noRecipientsLeft === true;
    const reachedLine =
      open.kind === 'reached' && shown != null ? reachedHeaderLine(t, shown, zone, locale) : line;
    const reachedHead = phone ? (
      <View style={styles.reachedPhone}>
        <View style={styles.reachedTop}>
          <Back
            label={backLabel}
            onPress={() => latestBack.current?.()}
            testID="messages.reached.back"
          />
        </View>
        <View style={styles.reachedTitle}>
          <Text
            ref={noRecipientsLeft ? undefined : headRef}
            size={26}
            weight="bold"
            accessibilityRole="header"
            style={styles.reachedName}
          >
            {title}
          </Text>
          {reachedLine != null && (
            <Text size={15} weight="medium" style={styles.secondary}>
              {reachedLine}
            </Text>
          )}
        </View>
      </View>
    ) : (
      <View style={styles.reachedPane}>
        <View style={styles.start}>
          <Back
            label={title === '' ? t('eventNav.messages') : title}
            onPress={() => latestBack.current?.()}
            testID="messages.back"
          />
        </View>
        {reachedLine != null && (
          <Text size={15} weight="medium" style={styles.secondary}>
            {reachedLine}
          </Text>
        )}
      </View>
    );

    page =
      open.kind === 'reached' ? (
        <View
          style={[
            styles.fill,
            phone && { marginTop: insets.top },
            phone && sideInsets('phone', insets),
          ]}
        >
          {shown == null ? (
            <ScrollView
              style={styles.fill}
              contentContainerStyle={phone ? styles.phonePage : styles.page}
            >
              {reachedHead}
              {waiting}
            </ScrollView>
          ) : (
            <WhoReachedPane
              event={event}
              message={shown}
              phone={phone}
              manages={manages}
              addresses={roleHolds(event, 'guests.manage')}
              billing={organisation != null && roleHolds(organisation, 'billing.manage')}
              closed={closedWords}
              head={reachedHead}
              headRef={phone && !noRecipientsLeft ? undefined : headRef}
              bottom={phone ? Math.max(insets.bottom, tokens.spaceLg) : 0}
              gutter={phone ? tokens.spaceXxl : 0}
              onChanged={again}
              onResend={(channels) =>
                setOpen({ kind: 'message', id: open.of, resend: { id: open.id, channels } })
              }
            />
          )}
        </View>
      ) : (
        <FootStream
          phone={phone}
          least={phone && !keysUp ? CHECK_FOOT : 0}
          sideways={composerOnPage || checkOnPage || sendOnPage || miniOnPage}
          nested={Platform.OS === 'android' && phoneLandscape}
          to={toOnPage ? lockedTo : null}
          revealCheck={followToFolded && !checkOnPage}
          revealCountdown={
            Platform.OS === 'android' &&
            phone &&
            !miniOnPage &&
            !followingOpen &&
            unconfirmedFollow == null &&
            (pendingFollow?.sendsAt != null || shownFollowUps.at(-1)?.state === 'countdown')
          }
          going={draft?.step.kind === 'check' ? draft.step.going : undefined}
        >
          {firstDayAt != null && <DayRule at={firstDayAt} now={now} timeZone={event.timeZone} />}
          <ConversationOnScreen key={openId ?? ''}>
            {conversation}
            {shown != null && openBulk?.done != null && (
              <SystemLine
                glyph="tick"
                text={t('eventMessages.doneByMany', {
                  name: openBulk.done.by,
                  time: formatEventClock(openBulk.done.at, zone, locale),
                })}
              />
            )}
          </ConversationOnScreen>
        </FootStream>
      );
    const barScrolls =
      scrollsWithComposer &&
      footing !== 'none' &&
      footing !== 'readOnly' &&
      draft != null &&
      (previewing == null || people == null);
    const conversationBar =
      open.kind === 'message' && phone ? (
        <PhoneBar
          title={title}
          onBack={() => latestBack.current?.()}
          backLabel={backLabel}
          headRef={headRef}
          headFirst
          {...(barScrolls ? {} : { onBottom: setNavBottom })}
          backId={countdownFocus == null ? CONVERSATION_BACK_ID : `${countdownFocus}.back`}
          testID="messages.conversation.back"
          action={bulkAction}
          below={
            <>
              <OfflineBandBounds onBounds={conversationGuard.onBounds}>
                <OfflineBand stale={offline} inFront={inFront} />
              </OfflineBandBounds>
              {followCheck != null && (
                <CheckToBand
                  to={audience?.to ?? t('eventMessages.toAudience', { audience: followTo })}
                  channels={followCheck.written.channels}
                />
              )}
            </>
          }
          detail={
            followCheck != null || toOnPage
              ? null
              : (lockedTo ??
                (line == null ? null : (
                  <Text size={14} weight="semibold" style={[styles.secondary, styles.headLine]}>
                    {line}
                  </Text>
                )))
          }
        />
      ) : null;
    if (editingOpen && previewing != null && people != null)
      page = (
        <View style={styles.fill}>
          <ScrollView
            style={styles.fill}
            contentContainerStyle={[styles.previewed, phone && styles.phoneStream]}
          >
            <MessagePreview
              event={event}
              people={people}
              previewing={previewing}
              subject={editing.written.subject}
              wire={editing.written.message}
              now={now}
              columns={kind === 'tabletLandscape'}
              phone={phone}
              onChoose={(who) =>
                setPreviewing((was) => (was == null ? was : previewChosen(was, who)))
              }
              onRetry={offline == null ? retryPreview : null}
              onAnswer={onAnswer}
            />
          </ScrollView>
          <View style={phone && styles.phonePad}>
            {editing.wrong != null && <RefusedLine words={editing.wrong} />}
            <PreviewBar
              onEdit={editAgain}
              send={
                <Pill
                  label={t('eventMessages.save')}
                  height={tokens.sizeHit}
                  full={false}
                  kind={editing.busy ? 'off' : 'primary'}
                  onPress={saveEdit}
                  testID="messages.preview.saveScheduled"
                />
              }
            />
          </View>
        </View>
      );
    else if (editingOpen)
      page = (
        <KeysClear style={[styles.fill, phone && styles.phonePad]}>
          {page}
          {editing.wrong != null && <RefusedLine words={editing.wrong} />}
          {phone && editing.refused == null && edited != null && (
            <EditingLine message={asShown(edited)} timeZone={event.timeZone} overBox />
          )}
          <NewComposer
            written={editing.written}
            refused={{}}
            tight={phone && keysUp}
            busy={editing.busy}
            tools
            autoFocus={false}
            subjectRef={subjectRef}
            bodyRef={bodyRef}
            sendRef={sendRef}
            insertRef={insertRef}
            previewOff={previewOff}
            onWrite={editWrite}
            onCaret={(at) => {
              caret.current = at;
            }}
            onInsert={openInsert}
            onPreview={openPreview}
            onSend={saveEdit}
            editing={{
              onChangeWhen: () => openLater('edit', edited?.goesAt ?? null),
              onSave: saveEdit,
            }}
          />
        </KeysClear>
      );
    else if (followingOpen && draft != null && previewing != null && people != null)
      page = (
        <View style={styles.fill}>
          <ScrollView
            style={styles.fill}
            contentContainerStyle={[styles.previewed, phone && styles.phoneStream]}
          >
            <MessagePreview
              event={event}
              people={people}
              previewing={previewing}
              subject={draft.written.subject}
              wire={draft.written.message}
              now={now}
              columns={kind === 'tabletLandscape'}
              phone={phone}
              onChoose={(who) =>
                setPreviewing((was) => (was == null ? was : previewChosen(was, who)))
              }
              onRetry={offline == null ? retryPreview : null}
              onAnswer={onAnswer}
            />
          </ScrollView>
          <View style={phone && styles.phonePad}>
            <PreviewBar
              onEdit={editAgain}
              send={
                <SendButton
                  ref={sendRef}
                  on
                  onPress={() => {
                    editAgain();
                    check();
                  }}
                  testID="messages.preview.send"
                />
              }
            />
          </View>
        </View>
      );
    else
      // The same wrapper with or without a foot: a reader's foot comes as the message is sent, and a remount there would end its queued line's claim (sc-165308).
      page = (
        <KeysClear style={styles.fill}>
          <FollowUpScroll
            conversationId={openId}
            landscape={open.kind === 'message' && phoneLandscape}
            sideways={composerOnPage}
            sendOnPage={sendOnPage}
            stopOnPage={stopOnPage}
            keysUp={keysUp}
            stopRefused={stop != null && stopLine != null}
            miniOnPage={miniOnPage}
            refusals={composerRefusals}
            subjectRefused={followRefused.subject != null}
            checking={followToFolded}
            going={followCheck?.step.kind === 'check' ? followCheck.step.going : undefined}
            subjectRef={subjectRef}
            written={draft?.written}
            bar={barScrolls ? conversationBar : null}
            send={
              barScrolls && draft != null ? (
                <ComposerSend
                  written={draft.written}
                  busy={followBusy}
                  sendRef={sendRef}
                  onSend={check}
                />
              ) : null
            }
            foot={foot}
            footStyle={[phone && styles.phonePad, footShrinks && styles.shrink]}
            footRoom={footRoom}
            paneSide={phone ? null : paneSide}
          >
            {page}
          </FollowUpScroll>
        </KeysClear>
      );
    if (open.kind === 'message' && phone)
      page = (
        <View
          style={[
            styles.fill,
            { paddingTop: insets.top, paddingBottom: keysUp || footRoom > 0 ? 0 : insets.bottom },
            phoneLandscape && sideInsets('phone', insets),
          ]}
        >
          {!barScrolls && conversationBar}
          {page}
          {conversationGuard.layer}
        </View>
      );
    else if (open.kind === 'message')
      page = (
        <View style={styles.fill}>
          <View style={styles.paneHead}>
            <GroupLead eventId={event.id} side={44} />
            <View style={styles.grow}>
              <Text
                key={focusConversationHeading ? openId : undefined}
                ref={headRef}
                size={18}
                weight="bold"
                numberOfLines={1}
                accessibilityRole="header"
                style={styles.paneTitle}
              >
                {title}
              </Text>
              {lockedTo ??
                (line != null && (
                  <Text size={13.5} weight="medium" style={[styles.secondary, styles.headLine]}>
                    {line}
                  </Text>
                ))}
            </View>
            {bulkAction}
          </View>
          {page}
        </View>
      );
  }

  const whenItGoes = (
    <WhenItGoes
      key={later?.at ?? ''}
      open={later != null}
      phone={phone}
      at={later?.at ?? endsAt}
      timeZone={event.timeZone}
      endsAt={endsAt}
      refused={later?.refused ?? null}
      busy={later?.busy ?? false}
      opener={laterRef}
      onSchedule={(at) => (later?.for === 'edit' ? moveEdit(at) : scheduleNew(at))}
      onNow={() => {
        setLater(null);
        setTimeout(() => moveScreenReaderFocus(checkRef.current), SETTLED_MS);
      }}
      onClose={() => setLater(null)}
    />
  );

  // An opened message and Who it reached are pushed over the list, which stays where it was left under it (sc-125896, sc-3966): over the whole frame, its header and tab bar as they were, as the demo's EventFrame overlay.
  const pushedOpen =
    phone &&
    page != null &&
    (open?.kind === 'message' || open?.kind === 'reached' || open?.kind === 'person' || beforeOpen);
  const underPushed = pushedOpen ? (givingWay == null ? null : newPage) : page;
  const newBoxAtRest = newDraft != null && !keysUp && (previewing == null || people == null);
  const pageFoot = newBoxAtRest ? tokens.spaceXs : tokens.spaceMd;
  const checkGaveWay = () =>
    setOpen((was) =>
      was?.kind === 'message' && was.check != null ? { ...was, check: undefined } : was,
    );
  const toast =
    told != null ? (
      <View
        style={[
          styles.topToast,
          {
            top:
              (navBottom == null ? insets.top : navBottom + (pushedOpen ? 0 : bodyTop)) +
              tokens.spaceXxs,
          },
        ]}
        pointerEvents="box-none"
        testID="messages.topToast"
      >
        <Toast
          key={told.n}
          words={told.words}
          since={told.at}
          resumed={told.shown}
          onShown={() => setTold((was) => (was?.n === told.n ? { ...was, shown: true } : was))}
          onClose={() => setTold(null)}
        />
      </View>
    ) : null;
  const pushed = pushedOpen ? (
    <Pushed
      key={openId ?? sentDay}
      drag={swipe.taking ? swipe.shift : undefined}
      inPlace={givingWay != null}
      onDrawn={checkGaveWay}
    >
      {page}
      {focusPushedHeading && arrived !== '' && (
        <PushedConversationFocus key={arrived} move={focusOnArrival} />
      )}
      {countdownFocus != null && (
        <PushedConversationFocus key={countdownFocus} move={focusCountdownOnArrival} />
      )}
    </Pushed>
  ) : null;

  if (phone)
    return (
      <Screen edges={bodyEdges(kind)} scroll={false} contentStyle={styles.bare}>
        {insertMenu}
        {whenItGoes}
        {underPushed != null ? (
          <View style={[styles.fill, { paddingBottom: underTabs + pageFoot }]}>{underPushed}</View>
        ) : (
          <View
            style={styles.fill}
            accessibilityElementsHidden={pushedOpen}
            importantForAccessibility={pushedOpen ? 'no-hide-descendants' : 'auto'}
          >
            <ScrollView
              style={styles.fill}
              contentContainerStyle={[
                styles.phoneList,
                { paddingBottom: listEndRoom(underTabs, pinsComposer ? pinnedHeight : null) },
              ]}
              ref={listScroll}
              onScroll={listHold.onScroll}
              scrollEventThrottle={16}
              onLayout={listHold.onFrame}
              onContentSizeChange={listHold.onContentSize}
            >
              <HoldsAbove value={listHold.onAbove}>{listColumn}</HoldsAbove>
              {composerInList && !followToFolded && (
                <View style={styles.composerInList}>{mini}</View>
              )}
            </ScrollView>
            {pinsComposer && (
              <View
                style={[styles.phoneFoot, { bottom: underTabs + tokens.spaceXl }]}
                onLayout={(event) => setPinnedHeight(event.nativeEvent.layout.height)}
                testID="messages.composer.pinned"
              >
                {mini}
              </View>
            )}
          </View>
        )}
        {pushedOpen ? (
          <OverFrame>
            {pushed}
            {toast}
          </OverFrame>
        ) : (
          <OverTabs>{toast}</OverTabs>
        )}
      </Screen>
    );

  const landscape = kind === 'tabletLandscape';

  if (pushes)
    return (
      <Screen edges={bodyEdges(kind)} scroll={false} contentStyle={styles.bare}>
        {whenItGoes}
        {page}
      </Screen>
    );

  return (
    <Screen edges={bodyEdges(kind)} scroll={false} contentStyle={styles.bare}>
      {insertMenu}
      {whenItGoes}
      {kind === 'tabletPortrait' && notice != null && <View style={styles.across}>{notice}</View>}
      {credits.shown.length > 0 && <View style={styles.across}>{creditsBanners}</View>}
      <View style={[styles.panes, !landscape && styles.panesUp]}>
        <ScrollView
          style={[styles.listPane, { width: landscape ? 330 : 320 }]}
          contentContainerStyle={styles.listBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {listColumn}
        </ScrollView>
        <View style={[styles.pane, { paddingHorizontal: paneSide }]}>
          {page ??
            (list.kind === 'loaded' ? (
              <View style={styles.fill}>
                <View style={styles.centred}>
                  <Text size={14.5} weight="medium" style={[styles.secondary, styles.middle]}>
                    {empty
                      ? t('eventMessages.noneLine')
                      : writes
                        ? t('eventMessages.pickOne')
                        : t('eventMessages.pickOneClosed')}
                  </Text>
                </View>
                {mini}
              </View>
            ) : null)}
        </View>
      </View>
    </Screen>
  );
}

interface UnsentKit {
  held: Pick<
    Held,
    'eventId' | 'timeZone' | 'phone' | 'alertRef' | 'onFocused' | 'onReload' | 'onChanged'
  >;
  writes: boolean;
  editing: { id: string; refused: SaveRefusal | null } | null;
  nowFocus: string | null;
  sendNow: { id: string; check: GuestMessageCheck | null; going?: Going } | null;
  checkRef: RefObject<TextHandle | null>;
  event: { id: string; organisationId: string };
  billing: boolean;
  onEdit: (message: GuestMessageDetails) => void;
  onSendNow: (id: string) => void;
  onGo: (id: string, without?: GuestMessageChannel[]) => void;
  onKeep: (id: string) => void;
}

/** A message that has not gone, first or a follow-up, with its own Edit, Send now and Cancel… and its own check (sc-3963). */
function UnsentHere({ message, kit }: { message: GuestMessageDetails; kit: UnsentKit }) {
  const { t } = useTranslation();
  const { sendNow } = kit;

  return (
    <>
      <Unsent
        message={message}
        title={messageTitle(t, message)}
        held={{
          ...kit.held,
          manage: kit.writes && sendNow?.id !== message.id,
          editing: kit.editing?.id === message.id ? { refused: kit.editing.refused } : null,
          focusNow: kit.nowFocus === message.id,
          onEdit: () => kit.onEdit(message),
          onSendNow: () => kit.onSendNow(message.id),
        }}
      />
      {sendNow?.id === message.id &&
        (sendNow.check == null ? (
          <RowShapes words={t('eventMessages.loading')} />
        ) : (
          <CheckCard
            check={sendNow.check}
            headRef={kit.checkRef}
            instead={t(
              'eventMessages.goesNowInstead',
              laterParts(message.goesAt ?? message.sentAt, kit.held.timeZone),
            )}
            going={sendNow.going}
            onGo={() => kit.onGo(message.id)}
            onChange={() => kit.onKeep(message.id)}
            changeLabel={t('eventMessages.keepScheduled')}
            channels={message.channels}
            waysPast={{
              event: kit.event,
              billing: kit.billing,
              onWithout: (without) => kit.onGo(message.id, without),
            }}
          />
        ))}
    </>
  );
}

function SectionTitle({ word, count }: { word: string; count?: number }) {
  const shown = count == null ? null : numberFormat(currentLocale()).format(count);

  return (
    <View
      style={styles.sectionHead}
      accessible
      accessibilityRole="header"
      accessibilityLabel={shown == null ? word : `${word} · ${shown}`}
    >
      <Text size={15} weight="bold" accessible={false}>
        {word}
      </Text>
      {shown != null && (
        <Text size={15} weight="semibold" accessible={false} style={styles.secondary}>
          {` · ${shown}`}
        </Text>
      )}
    </View>
  );
}

function Failed({ onRetry, heading = false }: { onRetry: () => void; heading?: boolean }) {
  const { t } = useTranslation();

  return (
    <View style={styles.empty} accessibilityRole="alert">
      <Text size={heading ? 17 : 15} weight={heading ? 'bold' : 'medium'} style={styles.middle}>
        {t('eventMessages.loadFailed')}
      </Text>
      <TextAction label={t('eventMessages.tryAgain')} onPress={onRetry} testID="messages.reload" />
    </View>
  );
}

/** A message to guests' tile: the event's own picture under the group mark, in the list's rows and before an opened message's title on a tablet. */
function GroupLead({ eventId, side }: { eventId: string; side: number }) {
  return (
    <View style={{ width: side, height: side }}>
      <EventThumb
        event={{ id: eventId, mesh: meshFor(eventId), photo: null }}
        side={side}
        radius={12}
      />
      <View
        style={styles.tileMark}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <MessageGlyph
          name="group"
          size={Math.round(side * 0.5)}
          ink={tokens.colorInkOnDark}
          weight={2.1}
        />
      </View>
    </View>
  );
}

const FollowUpCheckLayout = createContext<((event: LayoutChangeEvent) => void) | undefined>(
  undefined,
);

function FollowUpCheckPosition({ children }: { children: ReactNode }) {
  const onLayout = useContext(FollowUpCheckLayout);

  return onLayout == null ? children : <View onLayout={onLayout}>{children}</View>;
}

const StopRefusalLayout = createContext<((event: LayoutChangeEvent) => void) | undefined>(
  undefined,
);

function StopRefusalPosition({ children }: { children: ReactNode }) {
  return <View onLayout={useContext(StopRefusalLayout)}>{children}</View>;
}

function FollowUpScroll({
  conversationId,
  landscape,
  sideways,
  sendOnPage,
  stopOnPage,
  keysUp,
  stopRefused,
  miniOnPage,
  refusals,
  subjectRefused,
  checking,
  going,
  subjectRef,
  written,
  bar,
  send,
  foot,
  footStyle,
  footRoom,
  paneSide,
  children,
}: {
  conversationId: string | null;
  landscape: boolean;
  sideways: boolean;
  sendOnPage: boolean;
  /** Upright under Soirely's stop notice, the keys up or down. */
  stopOnPage: boolean;
  keysUp: boolean;
  /** Soirely's stop refused the last Send here, so with the keys down the page opens at its line, once. */
  stopRefused: boolean;
  miniOnPage: boolean;
  refusals: number;
  subjectRefused: boolean;
  checking: boolean;
  going: Going | undefined;
  subjectRef: RefObject<TextInputInstance | null>;
  written: Written | undefined;
  bar: ReactNode;
  send: ReactNode;
  foot: ReactNode;
  footStyle: StyleProp<ViewStyle>;
  footRoom: number;
  /** The tablet pane's side padding, which the scroll covers so that it does not clip the box's shadow; null on a phone. */
  paneSide: number | null;
  children: ReactNode;
}) {
  const page = useRef<ScrollViewInstance>(null);
  const checkOnPage = landscape && checking;
  const sendBeside = send != null;
  const composerOnPage = sideways || sendOnPage;
  const onePage = composerOnPage || checkOnPage || miniOnPage;
  const composerMeasured = sendBeside || sendOnPage || stopOnPage;
  const refusalLeft = useRefusalLeft(stopRefused ? refusals : null, keysUp);
  const refusalFirst = sendOnPage && stopRefused && !refusalLeft;
  const staysNow = useRef(false);
  const typedOnPage = useRef(false);
  const hold = useRef<Hold>(HOLD_STARTS);
  const view = useRef({
    content: 0,
    height: 0,
    footAt: 0,
    footHeight: 0,
    composerHeight: null as number | null,
    checkAt: null as number | null,
    refusalAt: null as number | null,
    underMessage: null as number | null,
  });
  const pending = useRef<(() => void) | null>(null);
  const cancelSettle = useCallback(() => {
    pending.current?.();
    pending.current = null;
  }, []);
  const settle = useCallback(() => {
    if (!onePage || hold.current.dragged || pending.current != null) return;
    pending.current = afterMount(() => {
      pending.current = null;
      const { content, height, footAt, footHeight, composerHeight, checkAt } = view.current;
      const { refusalAt, underMessage } = view.current;
      const measured = checkAt != null && height > 0;
      if (checkOnPage && !measured) return;
      const to = settleTo({
        heldAtTop: checkOnPage,
        hold: hold.current,
        measured,
        sideways: composerOnPage
          ? { footFirst: sendOnPage ? subjectRefused : subjectRef.current?.isFocused() === true }
          : undefined,
      });
      if (to === 'end' && checkOnPage)
        page.current?.scrollTo({ y: Math.max(0, footAt - height), animated: false });
      else if (to === 'end' && sendBeside && underMessage != null)
        page.current?.scrollTo({
          y: messageFootScrollTop(content, height, underMessage),
          animated: false,
        });
      else if (to === 'end') page.current?.scrollToEnd({ animated: false });
      else if (to === 'footTop')
        page.current?.scrollTo({
          y: scrollTopAt({
            top: composerMeasured ? subjectTopAt(footAt, footHeight, composerHeight) : footAt,
            content,
            height,
          }),
          animated: false,
        });
      else if (to === 'refusalTop' && refusalAt != null)
        page.current?.scrollTo({
          y: scrollTopAt({ top: refusalAt, content, height }),
          animated: false,
        });
      else if (to === 'checkTop' && checkAt != null)
        page.current?.scrollTo({
          y: scrollTopAt({ top: checkAt, content, height }),
          animated: false,
        });
    });
  }, [
    checkOnPage,
    composerMeasured,
    composerOnPage,
    onePage,
    sendBeside,
    sendOnPage,
    subjectRef,
    subjectRefused,
  ]);

  const landscapeComposer = useMemo(
    () =>
      composerMeasured
        ? {
            beside: sendBeside,
            onFieldFocus: () => {
              if (sendOnPage) return;
              hold.current = HOLD_STARTS;
              settle();
            },
            onComposerLayout: (height: number, underMessage: number | null) => {
              view.current.composerHeight = height;
              view.current.underMessage = underMessage;
              settle();
            },
          }
        : null,
    [composerMeasured, sendBeside, sendOnPage, settle],
  );

  const onCheckLayout = useCallback(
    (event: LayoutChangeEvent) => {
      view.current.checkAt = event.nativeEvent.layout.y;
      settle();
    },
    [settle],
  );
  const onRefusalLayout = useCallback(
    (event: LayoutChangeEvent) => {
      view.current.refusalAt = event.nativeEvent.layout.y;
      settle();
    },
    [settle],
  );

  useLayoutEffect(() => {
    hold.current = holdAfter(hold.current, { kind: 'written' });
  }, [written]);

  const startHold = useCallback(() => {
    hold.current = refusalFirst
      ? holdAfter(HOLD_STARTS, { kind: 'refused', at: 'stop' })
      : HOLD_STARTS;
  }, [refusalFirst]);
  useLayoutEffect(() => {
    staysNow.current = stopOnPage && refusalLeft;
  }, [stopOnPage, refusalLeft]);
  useLayoutEffect(() => {
    const keysWentDown = typedOnPage.current && sendOnPage;
    typedOnPage.current = sideways;
    startHold();
    if (keysWentDown && staysNow.current) hold.current = holdAfter(hold.current, { kind: 'stays' });
    if (!checkOnPage) view.current.checkAt = null;
    if (!onePage) page.current?.scrollTo({ y: 0, animated: false });
  }, [checkOnPage, conversationId, miniOnPage, onePage, sideways, sendOnPage, startHold]);

  useLayoutEffect(() => cancelSettle, [cancelSettle, settle]);

  const refusalsSeen = useRef(refusals);
  useLayoutEffect(() => {
    if (refusalsSeen.current === refusals) return;
    refusalsSeen.current = refusals;
    if (!sendOnPage) return;
    startHold();
    settle();
  }, [refusals, sendOnPage, settle, startHold]);

  useLayoutEffect(() => {
    if (!checkOnPage) settle();
  }, [checkOnPage, conversationId, miniOnPage, refusalFirst, settle, written]);
  useLayoutEffect(() => {
    if (!checkOnPage || going == null) return;
    const failed = going.notSent != null;
    hold.current = holdAfter(hold.current, { kind: failed ? 'pressFailed' : 'pressAgain' });
    if (failed) settle();
  }, [checkOnPage, going, settle]);

  const composer =
    foot == null ? null : (
      <View
        style={[footStyle, footRoom > 0 && { paddingTop: tokens.spaceXs, paddingBottom: footRoom }]}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          view.current.footAt = y;
          view.current.footHeight = height - footRoom;
          settle();
        }}
      >
        <LandscapeComposer.Provider value={landscapeComposer}>{foot}</LandscapeComposer.Provider>
      </View>
    );
  return (
    <>
      <ScrollView
        ref={page}
        style={[
          styles.fill,
          sendBeside && pageBesideSend,
          paneSide != null && { marginHorizontal: -paneSide, marginBottom: -PANE_FOOT },
        ]}
        contentContainerStyle={[
          onePage ? styles.wholePage : styles.pageHeld,
          paneSide != null && { paddingHorizontal: paneSide, paddingBottom: PANE_FOOT },
        ]}
        scrollEnabled={onePage || Platform.OS === 'android'}
        scrollsChildToFocus={landscape && !onePage && !checking}
        disableScrollViewPanResponder={!onePage}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => {
          hold.current = holdAfter(hold.current, { kind: 'drag', kept: true });
          cancelSettle();
        }}
        onLayout={(event) => {
          view.current.height = event.nativeEvent.layout.height;
          settle();
        }}
        onContentSizeChange={(_, height) => {
          view.current.content = height;
          settle();
        }}
      >
        {bar}
        <FollowUpCheckLayout.Provider value={checkOnPage ? onCheckLayout : undefined}>
          <StopRefusalLayout.Provider value={onRefusalLayout}>
            {children}
          </StopRefusalLayout.Provider>
        </FollowUpCheckLayout.Provider>
        {composer}
      </ScrollView>
      {sendBeside && <ComposerBesideSend>{send}</ComposerBesideSend>}
    </>
  );
}

/** An opened message's stream, held to the foot and opened at its last message, as a chat reads (sc-125896). */
function FootStream({
  phone,
  least = 0,
  sideways,
  nested,
  to,
  revealCheck,
  revealCountdown,
  going,
  children,
}: {
  phone: boolean;
  /** The height a composer that shrinks leaves the stream at the least. */
  least?: number;
  sideways: boolean;
  nested: boolean;
  to: ReactNode;
  revealCheck: boolean;
  revealCountdown: boolean;
  going: Going | undefined;
  children: ReactNode;
}) {
  const stream = useRef<ScrollViewInstance>(null);
  const view = useRef<{ content: number; height: number; checkAt: number | null }>({
    content: 0,
    height: 0,
    checkAt: null,
  });
  const pendingScroll = useRef<(() => void) | null>(null);
  const hold = useRef<Hold>(HOLD_STARTS);
  const scrollToEnd = useCallback(() => stream.current?.scrollToEnd({ animated: false }), []);
  const scrollToStart = useCallback(() => stream.current?.scrollTo({ y: 0, animated: false }), []);
  useLayoutEffect(() => {
    if (sideways) scrollToStart();
  }, [scrollToStart, sideways]);
  const cancelScroll = useCallback(() => {
    pendingScroll.current?.();
    pendingScroll.current = null;
  }, []);
  const outerCheck = useContext(FollowUpCheckLayout);
  const holdCheck = revealCheck;
  const revealAfterMount = useCallback(() => {
    if (hold.current.dragged || pendingScroll.current != null) return;
    // Android can dispatch scroll commands before the same frame's native mount items (sc-172033).
    pendingScroll.current = afterMount(() => {
      pendingScroll.current = null;
      const { checkAt, content, height } = view.current;
      const to = settleTo({
        heldAtTop: holdCheck,
        hold: hold.current,
        measured: checkAt != null && height > 0,
      });
      if (to === 'end') scrollToEnd();
      else if (to === 'checkTop' && checkAt != null)
        stream.current?.scrollTo({
          y: scrollTopAt({ top: checkAt, content, height }),
          animated: false,
        });
    });
  }, [holdCheck, scrollToEnd]);

  const reveal = revealCheck || revealCountdown;
  const settle = reveal ? revealAfterMount : scrollToEnd;
  const onCheckLayout = useCallback(
    (event: LayoutChangeEvent) => {
      view.current.checkAt = event.nativeEvent.layout.y;
      revealAfterMount();
    },
    [revealAfterMount],
  );

  useLayoutEffect(() => {
    hold.current = holdAfter(hold.current, { kind: 'holdChanged' });
    if (!holdCheck) view.current.checkAt = null;
  }, [holdCheck, revealCheck, revealCountdown]);

  useLayoutEffect(() => {
    if (revealCheck || revealCountdown) revealAfterMount();
    return cancelScroll;
  }, [cancelScroll, revealAfterMount, revealCheck, revealCountdown]);

  useLayoutEffect(() => {
    if (!revealCheck || going == null) return;
    const failed = going.notSent != null;
    hold.current = holdAfter(hold.current, { kind: failed ? 'pressFailed' : 'pressAgain' });
    if (failed) {
      cancelScroll();
      revealAfterMount();
    }
  }, [cancelScroll, going, revealAfterMount, revealCheck]);

  return (
    <ScrollView
      ref={stream}
      style={sideways ? styles.wholeStream : [styles.fill, { minHeight: least }]}
      // Android drops TalkBack hover events inside a disabled scroll view (sc-199322).
      scrollEnabled={!sideways || Platform.OS === 'android'}
      scrollsChildToFocus={!sideways}
      disableScrollViewPanResponder={sideways}
      nestedScrollEnabled={nested && !sideways}
      contentContainerStyle={[styles.stream, phone ? styles.phoneStream : styles.paneStream]}
      keyboardShouldPersistTaps="handled"
      onLayout={(event) => {
        view.current.height = event.nativeEvent.layout.height;
        if (sideways) scrollToStart();
        else settle();
      }}
      onContentSizeChange={(_, height) => {
        view.current.content = height;
        if (!sideways) settle();
      }}
      onScrollBeginDrag={
        revealCheck
          ? () => {
              hold.current = holdAfter(hold.current, { kind: 'drag', kept: true });
              cancelScroll();
            }
          : undefined
      }
    >
      <FollowUpCheckLayout.Provider value={holdCheck ? onCheckLayout : outerCheck}>
        {children}
      </FollowUpCheckLayout.Provider>
      {to}
    </ScrollView>
  );
}

function CheckToBand({ to, channels }: { to: string; channels: readonly GuestMessageChannel[] }) {
  const { t } = useTranslation();

  return (
    <View style={styles.phoneHead}>
      <Text
        accessible
        testID="messages.check.to"
        size={14}
        weight="semibold"
        wholeLines={1.4}
        style={styles.secondary}
      >
        {checkLine(t, to, channels, currentLocale())}
      </Text>
    </View>
  );
}

function DraftRefusalLine({ line }: { line: DraftRefusal }) {
  return (
    <View style={styles.lineAboveComposer}>
      <RefusedLine words={line.words} />
    </View>
  );
}

function NewPage({
  phone,
  landscape,
  paneSide,
  offline,
  onBack,
  backLabel,
  onNavBottom,
  picks,
  onPicks,
  draft,
  counts,
  limits,
  miniTo,
  refusals,
  sendRefusals,
  headRef,
  checkRef,
  confirmRef,
  chipRef,
  sendRef,
  subjectRef,
  bodyRef,
  focusMessageRef,
  insertRef,
  previewOff,
  preview,
  onEdit,
  onWrite,
  onCaret,
  onInsert,
  onPreview,
  onSend,
  stopped,
  onSendPreviewed,
  onGo,
  onChannels,
  reach,
  billing,
  event,
  onChangeIt,
  onLater,
  laterRef,
  onCheckStatus,
  statusRef,
  to,
}: {
  phone: boolean;
  landscape: boolean;
  /** As FollowUpScroll's. */
  paneSide: number | null;
  offline: Stale | null;
  onBack: () => void;
  backLabel: string;
  onNavBottom: (bottom: number | null) => void;
  picks: boolean;
  onPicks: (picks: boolean) => void;
  draft: Draft;
  counts: Counts;
  limits: Record<'subject' | 'message', string>;
  miniTo: string;
  /** How many times the composer has refused Send, so the same refusal twice still shows its line. */
  refusals: number;
  sendRefusals: number;
  headRef: RefObject<TextHandle | null>;
  checkRef: RefObject<TextHandle | null>;
  confirmRef: RefObject<ViewInstance | null>;
  chipRef: RefObject<ViewInstance | null>;
  sendRef: RefObject<ViewInstance | null>;
  subjectRef: RefObject<TextInputInstance | null>;
  bodyRef: RefObject<TextInputInstance | null>;
  focusMessageRef: RefObject<(() => void) | null>;
  insertRef: RefObject<ViewInstance | null>;
  previewOff: { quiet: true } | { line: string } | null;
  /** The preview, while it is open: it takes the words' place, and To is not shown under it. */
  preview: ReactNode;
  onEdit: () => void;
  onWrite: (next: Partial<Written>) => void;
  onCaret: (at: number) => void;
  onInsert: () => void;
  onPreview: () => void;
  onSend: () => void;
  /** Soirely's stop refused the last Send here, where the sent message would have shown (sc-156159). */
  stopped: ReactNode;
  onSendPreviewed: () => void;
  onGo: (without?: GuestMessageChannel[]) => void;
  onChannels: (next: GuestMessageChannel[]) => void;
  /** The figures under the chips while writing; none until they load. */
  reach: GuestMessageCheck | null;
  billing: boolean;
  event: { id: string; organisationId: string; timeZone: string };
  onChangeIt: () => void;
  onLater: () => void;
  laterRef: RefObject<ViewInstance | null>;
  onCheckStatus: () => void;
  statusRef: RefObject<ViewInstance | null>;
  /** To's chip and its picker: saved audiences, Choose guests and Guests who… (sc-31556). */
  to: {
    chip: string;
    refused: string | null;
    /** How many times To has been refused, so a press refused again for the same reason still shows its line. */
    refusals: number;
    picker: Omit<
      Parameters<typeof ToAudience>[0],
      'open' | 'to' | 'counts' | 'offline' | 'phone' | 'opener' | 'onTo' | 'onClose'
    >;
  };
}) {
  const { t } = useTranslation();
  const keysUp = useKeysUp();
  const stop = useMessagesStop();
  const insets = useSafeAreaInsets();
  const inFront = useContext(ReadsAloud);
  const composeGuard = useOfflineBandGuard(offline != null, { enabled: inFront && phone });
  const frame = useWindowFrame();
  const phoneLandscape = phoneOnItsSide({ phone, ...frame });
  const { fontScale } = useWindowDimensions();
  const checking = draft.step.kind === 'check';
  // Upright, the stop notice leaves a phone no room for Send above the keys, nor for the refusal once they go (sc-199878).
  const stopOnPage = phone && !phoneLandscape && stop != null && !checking && preview == null;
  const hasPageScroller = !phone || Platform.OS !== 'android' || phoneLandscape || stopOnPage;
  const androidPageScroller = Platform.OS === 'android' && hasPageScroller;
  // Keep the composer mounted as the keys come and go on a phone on its side (sc-31556).
  const sideways = hasPageScroller && onItsSideTyping({ phone, ...frame, keysUp });
  const typingOnPage = sideways || (stopOnPage && keysUp);
  const page = useRef<ScrollViewInstance>(null);
  const pageView = useRef({
    content: 0,
    height: 0,
    streamAt: 0,
    footAt: 0,
    footHeight: 0,
    composerHeight: null as number | null,
    toAt: 0,
    lineFoot: 0,
    refusalAt: null as number | null,
    underMessage: null as number | null,
  });
  const reduced = useReducedMotion();
  const stream = useRef<ScrollViewInstance>(null);
  const view = useRef({
    content: 0,
    height: 0,
    checkAt: null as number | null,
  });
  const { step, written } = draft;
  const refused: FieldWords = { ...draft.refused };

  for (const field of draft.over) refused[field] = limits[field];

  // With the keys up a phone has no room for To over the composer, so it scrolls with the conversation, just above it,
  // while the title stays put (sc-31370, sc-32077).
  const sendOnPage = (phoneLandscape || stopOnPage) && !keysUp && !checking && preview == null;
  const checkOnPage = checkScrollsWhole(landscape, checking, fontScale);
  const onePage = typingOnPage || sendOnPage || checkOnPage;
  const toFixed = !sendOnPage && !(phone && keysUp);
  const sendBeside = sideways && !checking && preview == null;
  // On a phone the check has the chips itself, so To folds into one line over it (sc-126757, qa3's #131502).
  const toFolded = phone && checking;
  useEffect(() => {
    if (toFolded && keysUp) keepFieldFocusFrom(subjectRef.current, NEW_BACK_ID);
  }, [toFolded, keysUp, subjectRef]);
  const notSent = step.kind === 'check' ? (step.going?.notSent ?? null) : null;
  const lineAtEnd = notSent ?? (unsureOf(draft) == null ? null : 'unsure');
  // Once the check has been dragged it stays where it was left, as the keys go down or the figures land (sc-137714).
  const hold = useRef<Hold>(HOLD_STARTS);
  const subjectFocused = useCallback(() => subjectRef.current?.isFocused() === true, [subjectRef]);
  const checkPage = useCheckPage(page, { checking, on: checkOnPage }, lineAtEnd, subjectFocused);
  const nobodyMatches = written.to.kind !== 'chosen' && countOf(written.to, counts) === 0;
  const toBlocked = to.refused != null || nobodyMatches;
  const subjectRefused = refused.subject != null;
  const refusedField = refused.message != null ? 'end' : null;
  const fieldRefusedAt: RefusedAt | null =
    subjectRefused || (draft.line != null && !sendOnPage) ? 'head' : refusedField;
  const stopRefused = stop != null && stopped != null;
  const refusalLeft = useRefusalLeft(stopRefused ? refusals : null, keysUp);
  const refusedAt: RefusedAt | null = stopRefused && !refusalLeft ? 'stop' : fieldRefusedAt;
  const refusedNow = useRef(refusedAt);
  const staysNow = useRef(false);
  const typedOnPage = useRef(false);
  const settleNow = useCallback(() => {
    const { content, height } = onePage ? pageView.current : view.current;
    const { streamAt, footAt, footHeight, composerHeight, toAt, lineFoot } = pageView.current;
    const { refusalAt, underMessage } = pageView.current;
    if (checkOnPage) {
      stream.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    const checkAt =
      view.current.checkAt == null ? null : view.current.checkAt + (onePage ? streamAt : 0);
    const scroller = onePage ? page : stream;
    const still = onePage ? stream : page;
    const to = settleTo({
      heldAtTop: checking,
      hold: hold.current,
      measured: checkAt != null && height > 0,
      sideways: onePage
        ? { footFirst: typingOnPage && subjectRef.current?.isFocused() === true }
        : undefined,
    });
    still.current?.scrollTo({ y: 0, animated: false });
    // A failed press's line is the check's last, over a composer that scrolls too.
    if (to === 'end' && sideways && checking)
      page.current?.scrollTo({ y: Math.max(footAt - height, 0), animated: false });
    else if (to === 'end' && sendBeside && underMessage != null && hold.current.refusedAt == null)
      page.current?.scrollTo({
        y: messageFootScrollTop(content, height, underMessage),
        animated: false,
      });
    else if (to === 'end') scroller.current?.scrollToEnd({ animated: false });
    else if (to === 'toHead')
      page.current?.scrollTo({
        y: toHeadAt({ top: streamAt + toAt, lineFoot, content, height }),
        animated: !reduced,
      });
    else if (to === 'refusalTop' && refusalAt != null)
      page.current?.scrollTo({
        y: scrollTopAt({ top: streamAt + refusalAt, content, height }),
        animated: false,
      });
    else if (to === 'footTop')
      scroller.current?.scrollTo({
        y: scrollTopAt({
          top:
            (typingOnPage && hold.current.refusedAt == null) || sendOnPage
              ? subjectTopAt(footAt, footHeight, composerHeight)
              : footAt,
          content,
          height,
        }),
        animated: false,
      });
    else if (to === 'checkTop' && checkAt != null)
      scroller.current?.scrollTo({
        y: scrollTopAt({ top: checkAt, content, height }),
        animated: false,
      });
  }, [
    checking,
    checkOnPage,
    onePage,
    sideways,
    typingOnPage,
    sendBeside,
    sendOnPage,
    reduced,
    subjectRef,
  ]);

  const pendingSettle = useRef<(() => void) | null>(null);
  const settle = useCallback(() => {
    if (checking) {
      // Android scrolls before a taller check is mounted, and stops at its old end (sc-216731).
      pendingSettle.current?.();
      if (!onePage || Platform.OS !== 'android') settleNow();
      pendingSettle.current = afterMount(() => {
        pendingSettle.current = null;
        settleNow();
      });
    } else if (!onePage || Platform.OS !== 'android') {
      settleNow();
    } else if (pendingSettle.current == null) {
      pendingSettle.current = afterMount(() => {
        pendingSettle.current = null;
        settleNow();
      });
    }
  }, [settleNow, checking, onePage]);

  useLayoutEffect(
    () => () => {
      pendingSettle.current?.();
      pendingSettle.current = null;
    },
    [settle],
  );

  useLayoutEffect(() => {
    if (landscape && checking) return afterMount(settle);
    return undefined;
  }, [checking, settle, landscape]);

  useLayoutEffect(() => {
    hold.current = holdAfter(hold.current, { kind: 'holdChanged' });
  }, [checking]);

  const writtenSeen = useRef(written);
  useLayoutEffect(() => {
    const was = writtenSeen.current;
    if (was === written) return;
    writtenSeen.current = written;
    const sameWords = was.subject === written.subject && was.message === written.message;
    hold.current = holdAfter(hold.current, {
      kind: sendOnPage && sameWords ? 'audienceChanged' : 'written',
    });
    if (sendOnPage || (typingOnPage && Platform.OS === 'android')) settle();
  }, [settle, sendOnPage, typingOnPage, written]);

  useLayoutEffect(() => {
    refusedNow.current = refusedAt;
    staysNow.current = stopOnPage && refusalLeft;
  }, [refusedAt, refusalLeft, stopOnPage]);

  useLayoutEffect(() => {
    const keysWentDown = typedOnPage.current && sendOnPage;
    typedOnPage.current = typingOnPage;
    if (sendOnPage && hold.current.refusedAt === 'to') {
      settle();
      return;
    }
    hold.current = holdAfter(
      hold.current,
      keysWentDown && staysNow.current
        ? { kind: 'stays' }
        : { kind: 'settleAfresh', refusedAt: typingOnPage ? null : refusedNow.current },
    );
    if (onePage) settle();
  }, [settle, onePage, sendOnPage, typingOnPage]);

  useLayoutEffect(() => {
    if (!sendOnPage || toBlocked || hold.current.refusedAt !== 'to') return;
    hold.current = holdAfter(hold.current, { kind: 'settleAfresh', refusedAt: refusedNow.current });
    settle();
  }, [sendOnPage, settle, toBlocked]);

  useLayoutEffect(() => {
    hold.current = holdAfter(hold.current, {
      kind: lineAtEnd != null ? 'pressFailed' : 'pressAgain',
    });
    if (lineAtEnd != null) settle();
  }, [lineAtEnd, settle]);

  // After the others, as a refusal that closes the check starts the hold afresh in the same commit.
  const refusalsSeen = useRef(to.refusals);
  useLayoutEffect(() => {
    if (refusalsSeen.current === to.refusals) return;
    refusalsSeen.current = to.refusals;
    hold.current = holdAfter(hold.current, { kind: 'refused', at: 'to' });
    settle();
  }, [to.refusals, settle]);

  const sendRefusalsSeen = useRef(refusals);
  useLayoutEffect(() => {
    if (sendRefusalsSeen.current === refusals) return;
    sendRefusalsSeen.current = refusals;
    if (refusedNow.current != null)
      hold.current = holdAfter(hold.current, { kind: 'refused', at: refusedNow.current });
    else if (sendOnPage) hold.current = HOLD_STARTS;
    else return;
    settle();
  }, [refusals, sendOnPage, settle]);

  const landscapeComposer = useMemo(
    () =>
      sendBeside || sendOnPage || stopOnPage
        ? {
            beside: sendBeside,
            onFieldFocus: () => {
              if (sendOnPage) return;
              hold.current = holdAfter(hold.current, { kind: 'settleAfresh', refusedAt: null });
              settle();
            },
            onComposerLayout: (height: number, underMessage: number | null) => {
              pageView.current.composerHeight = height;
              pageView.current.underMessage = underMessage;
              settle();
            },
          }
        : null,
    [sendBeside, sendOnPage, stopOnPage, settle],
  );
  const onRefusalLayout = useCallback(
    (event: LayoutChangeEvent) => {
      pageView.current.refusalAt = event.nativeEvent.layout.y;
      settle();
    },
    [settle],
  );
  const send = () => {
    hold.current = holdAfter(hold.current, { kind: 'sendPressed' });
    onSend();
  };

  const toHead = (
    <View
      onLayout={(event) => {
        pageView.current.toAt = event.nativeEvent.layout.y;
        settle();
      }}
    >
      <ToHead
        chip={to.chip}
        nobody={nobodyMatches}
        refused={to.refused}
        picking={picks}
        chipRef={chipRef}
        onPicking={onPicks}
        channels={written.channels}
        channelsOff={waits(step)}
        onChannels={onChannels}
        reach={reach}
        showingCheck={checking}
        onLineFoot={(foot) => {
          pageView.current.lineFoot = foot;
          settle();
        }}
      />
    </View>
  );

  // The check's last row scrolls whole above whatever reaches into the conversation from below, the keys as well as
  // the composer (ux, #137461 on sc-126757; sc-137714).
  const origin = useWindowOrigin();
  const composer = useRef<ViewInstance>(null);
  const keysTop = useRef<number | null>(null);
  const [underFoot, setUnderFoot] = useState(0);
  const measureFoot = useCallback(() => {
    const scroll = stream.current;
    const below = composer.current;
    if (!phone || !checking || sideways || scroll == null || below == null) {
      setUnderFoot(0);
      return;
    }
    scroll.measureInWindow((_x, y, _width, height) => {
      below.measureInWindow((_belowX, composerTop) => {
        const hidden = hiddenAtFoot({ y, height }, [composerTop, keysTop.current]);
        setUnderFoot(hidden < 1 ? 0 : Math.ceil(hidden));
      });
    });
  }, [phone, checking, sideways]);

  useEffect(() => {
    keysTop.current = keyboardTopNow(origin);
    measureFoot();

    return watchKeyboardTop(
      () => origin,
      (top) => {
        keysTop.current = top;
        measureFoot();
      },
    );
  }, [origin, measureFoot]);

  const heading = t('eventMessages.newMessage');
  const bar = phone ? (
    <PhoneBar
      title={heading}
      onBack={onBack}
      backLabel={backLabel}
      {...(sendBeside ? {} : { onBottom: onNavBottom })}
      headRef={headRef}
      backId={NEW_BACK_ID}
      testID={NEW_BACK_ID}
    />
  ) : null;
  const phoneHead = (
    <>
      {bar}
      <OfflineBandBounds onBounds={composeGuard.onBounds}>
        <OfflineBand stale={offline} inFront={inFront} />
      </OfflineBandBounds>
    </>
  );
  const whole = (page: ReactNode) =>
    phone ? (
      <View
        style={[styles.fill, { paddingTop: insets.top, paddingBottom: keysUp ? 0 : insets.bottom }]}
      >
        {!sendBeside && phoneHead}
        {preview == null && toFolded && (
          <CheckToBand
            to={t('eventMessages.toAudience', { audience: miniTo })}
            channels={written.channels}
          />
        )}
        {page}
        {composeGuard.layer}
      </View>
    ) : (
      page
    );

  if (preview != null)
    return whole(
      <View style={styles.fill}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.previewed, phone && styles.phoneStream]}
        >
          {preview}
        </ScrollView>
        <View style={phone && styles.phonePad}>
          <PreviewBar
            onEdit={onEdit}
            send={
              <SendButton
                ref={sendRef}
                on
                onPress={onSendPreviewed}
                testID="messages.preview.send"
              />
            }
          />
        </View>
      </View>,
    );

  const underCheck = phone ? UNDER_CHECK.phone : UNDER_CHECK.tablet;
  const streamFoot = checking ? underCheck : tokens.spaceLg;
  const compose = (
    <>
      {!toFolded && toFixed && (
        <View style={phone ? [styles.underBar, styles.phonePad] : styles.toRuled}>{toHead}</View>
      )}
      <ScrollView
        ref={stream}
        style={onePage ? styles.wholeStream : styles.fill}
        // Android drops TalkBack hover events inside a disabled scroll view (sc-199322).
        scrollEnabled={!onePage || ((checkOnPage || stopOnPage) && Platform.OS === 'android')}
        scrollsChildToFocus={!onePage}
        nestedScrollEnabled={androidPageScroller && !onePage}
        disableScrollViewPanResponder={onePage}
        contentContainerStyle={[
          styles.stream,
          phone && (checking ? styles.phoneStream : styles.phonePad),
          { paddingBottom: streamFoot + underFoot },
        ]}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => {
          hold.current = holdAfter(hold.current, { kind: 'drag', kept: checking });
        }}
        onLayout={(event) => {
          view.current.height = event.nativeEvent.layout.height;
          pageView.current.streamAt = event.nativeEvent.layout.y;
          checkPage.onStream(event);
          settle();
          measureFoot();
        }}
        onContentSizeChange={(_, height) => {
          view.current.content = height;
          settle();
        }}
      >
        {!phone && draft.cancelled === true && step.kind === 'write' && (
          <StatusLine words={t('eventMessages.cancelledBack')} />
        )}
        {step.kind === 'check' && (
          <View
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              view.current.checkAt = y;
              checkPage.box({ top: y, foot: y + height });
              settle();
            }}
          >
            <CheckCard
              check={step.check}
              channels={step.channels}
              ticked={written.channels}
              onChannels={onChannels}
              busy={!countedFor(step.channels, written.channels)}
              going={step.going}
              waysPast={{
                event,
                billing,
                onWithout: (without) => onGo(without),
              }}
              headRef={checkRef}
              goRef={confirmRef}
              onGo={() => onGo()}
              onChange={onChangeIt}
              onLater={onLater}
              laterRef={laterRef}
              onCheckStatus={onCheckStatus}
              statusRef={statusRef}
            />
          </View>
        )}
        <StopRefusalLayout.Provider value={onRefusalLayout}>{stopped}</StopRefusalLayout.Provider>
        {!toFixed && !toFolded && toHead}
      </ScrollView>
      <View
        style={phone && styles.phonePad}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          pageView.current.footAt = y;
          pageView.current.footHeight = height;
          checkPage.onFoot(event);
          settle();
        }}
        onFocus={checkPage.onFootFocus}
        onBlur={checkPage.onFootBlur}
      >
        {stop != null && (
          <View style={styles.stopAbove}>
            <MessagesStopNotice timeZone={event.timeZone} testID="messages.stop.notice" />
          </View>
        )}
        {draft.line != null && <DraftRefusalLine line={draft.line} />}
        <View ref={composer} collapsable={false} onLayout={measureFoot}>
          <LandscapeComposer.Provider value={landscapeComposer}>
            <NewComposer
              written={written}
              refused={refused}
              refusalAttempt={sendRefusals}
              tight={phone && keysUp}
              messageKeysUp={phone && keysUp}
              busy={step.kind === 'checking'}
              tools={step.kind !== 'check'}
              held={waits(step)}
              autoFocus={false}
              subjectRef={subjectRef}
              bodyRef={bodyRef}
              focusMessageRef={focusMessageRef}
              sendRef={sendRef}
              insertRef={insertRef}
              previewOff={previewOff}
              onWrite={onWrite}
              onCaret={onCaret}
              onInsert={onInsert}
              onPreview={onPreview}
              onSend={send}
            />
          </LandscapeComposer.Provider>
        </View>
      </View>
    </>
  );

  return whole(
    <KeysClear style={styles.fill}>
      {hasPageScroller ? (
        <ScrollView
          ref={page}
          style={[
            styles.fill,
            sendBeside && pageBesideSend,
            paneSide != null && { marginHorizontal: -paneSide, marginBottom: -PANE_FOOT },
          ]}
          contentContainerStyle={[
            onePage ? styles.wholePage : styles.pageHeld,
            paneSide != null && { paddingHorizontal: paneSide, paddingBottom: PANE_FOOT },
          ]}
          // A disabled Android scroll view swallows hover events, even when its content fits (sc-199322).
          scrollEnabled={onePage || androidPageScroller}
          scrollsChildToFocus={!onePage}
          // Upright, a drag on the conversation inside would make this page, which never scrolls, the responder, and
          // React Native blurs the composer when a responder lets go without having scrolled itself (sc-137714).
          disableScrollViewPanResponder={!onePage}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => {
            checkPage.keep();
            hold.current = holdAfter(hold.current, { kind: 'drag', kept: true });
          }}
          onLayout={(event) => {
            pageView.current.height = event.nativeEvent.layout.height;
            checkPage.onLayout(event);
            settle();
          }}
          onContentSizeChange={(width, height) => {
            pageView.current.content = height;
            checkPage.onContentSizeChange(width, height);
            settle();
          }}
        >
          {sendBeside && phoneHead}
          {compose}
        </ScrollView>
      ) : (
        compose
      )}
      {sendBeside && (
        <ComposerBesideSend>
          <ComposerSend
            written={written}
            busy={step.kind === 'checking'}
            sendRef={sendRef}
            onSend={send}
          />
        </ComposerBesideSend>
      )}
      <ToAudience
        {...to.picker}
        open={picks}
        to={written.to}
        counts={counts}
        offline={offline}
        phone={phone}
        opener={chipRef}
        onTo={(next) => onWrite({ to: next })}
        onClose={() => onPicks(false)}
      />
    </KeysClear>,
  );
}

/** Between a tablet's message box and the foot of its pane. */
const PANE_FOOT = 22;

/** Between a new message's check and the message box under it. */
const UNDER_CHECK = { phone: tokens.spaceLg + tokens.spaceXs, tablet: 28 };

const styles = StyleSheet.create({
  changeReceipt: { alignItems: 'flex-end', gap: 5 },
  changePreview: {
    flexDirection: 'row',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    maxWidth: '86%',
  },
  changeMark: { paddingTop: tokens.spaceHair },
  changeWords: { flex: 1, minWidth: 0, gap: 3 },
  changeTitle: { lineHeight: 15 * 1.35 },
  changeCaption: { color: tokens.colorInkSecondary, textAlign: 'left' },
  topToast: {
    position: 'absolute',
    left: tokens.spaceXl,
    right: tokens.spaceXl,
    alignItems: 'center',
  },
  sectionHead: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingBottom: tokens.spaceXxs,
  },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  wholePage: { flexGrow: 1 },
  // React Native can keep the scrolling page's height as its flex basis when the keyboard closes.
  pageHeld: { flex: 1, flexShrink: 1 },
  wholeStream: { flexGrow: 1, flexShrink: 0 },
  grow: { flex: 1, minWidth: 0 },
  sentHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  gap: { gap: tokens.spaceMd },
  start: { alignSelf: 'flex-start' },
  reachedPhone: { gap: tokens.spaceXl },
  beforeHead: { gap: tokens.spaceMd, paddingBottom: tokens.spaceMd },
  reachedTop: { minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  reachedTitle: { gap: tokens.spaceXxs },
  reachedName: { letterSpacing: -0.5, lineHeight: 26 * 1.15 },
  reachedPane: { gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  middle: { textAlign: 'center' },
  bare: { padding: 0, gap: 0 },
  heldAbove: { marginTop: -tokens.spaceLg },
  aboveRows: { marginTop: tokens.spaceLg },
  list: { gap: tokens.spaceLg },
  titleRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  bleed: { marginHorizontal: -10 },
  empty: { alignItems: 'center', gap: tokens.spaceXs, paddingTop: tokens.space5xl },
  tileMark: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimSheet,
  },
  across: { paddingHorizontal: tokens.spaceXxl, paddingTop: tokens.spaceLg },
  bellBeside: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg },
  titleStack: { gap: tokens.spaceSm },
  underTitle: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  besideBell: { flex: 1, minWidth: 0, gap: tokens.spaceMd },
  underBar: { paddingTop: tokens.spaceLg },
  refusal: {
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.space3xl,
  },
  // Both sides start as tall as what covers the foot: centred on the whole page, clear of the tabs on a short one.
  // Its height, never a flexBasis: leaving New brings the tabs back, and React Native keeps the basis from before.
  refusalRoom: { flexGrow: 1, flexShrink: 1 },
  refusalTitle: { textAlign: 'center', lineHeight: 22 * 1.25 },
  refusalBody: { textAlign: 'center', lineHeight: 15 * 1.45, maxWidth: 420 },
  phoneList: { paddingHorizontal: tokens.spaceXxl, paddingTop: 14 },
  phoneFoot: { position: 'absolute', left: 14, right: 14 },
  composerInList: {
    marginHorizontal: 14 - tokens.spaceXxl,
    marginTop: tokens.spaceLg,
    paddingTop: tokens.spaceSm,
  },
  phonePage: {
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space3xl,
  },
  page: { gap: tokens.spaceLg, paddingBottom: tokens.space3xl },
  portraitPage: {
    gap: tokens.spaceLg,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.space5xl,
    paddingBottom: tokens.space6xl,
  },
  phonePad: { paddingHorizontal: 14 },
  stopAbove: { marginBottom: tokens.spaceSm },
  lineAboveComposer: { paddingBottom: tokens.spaceSm },
  phoneStream: { paddingHorizontal: tokens.spaceXxl },
  stream: { flexGrow: 1, justifyContent: 'flex-end', gap: 14, paddingVertical: tokens.spaceLg },
  paneStream: { paddingVertical: 14 },
  phoneHead: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  headLine: { lineHeight: 14 * 1.4 },
  paneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingBottom: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  paneTitle: { lineHeight: 18 * 1.25 },
  toRuled: {
    paddingBottom: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  previewed: { paddingVertical: tokens.spaceLg },
  panes: { flex: 1, flexDirection: 'row' },
  panesUp: { borderTopWidth: 1, borderTopColor: tokens.colorBorder, marginTop: tokens.spaceSm },
  listPane: {
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: 1,
    borderRightColor: tokens.colorBorder,
  },
  listBody: { paddingTop: 22, paddingHorizontal: tokens.spaceXxl, paddingBottom: 14 },
  pane: { flex: 1, minWidth: 0, paddingTop: 22, paddingBottom: PANE_FOOT },
  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXxl,
  },
});

function dropped(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (!ids.has(id)) return ids;
  const left = new Set(ids);
  left.delete(id);

  return left;
}
