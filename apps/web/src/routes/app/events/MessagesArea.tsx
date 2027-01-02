import {
  ApiError,
  type AudienceBook,
  type AutomaticMessageRow,
  type AutomaticSendDetails,
  type AutomaticSendRow,
  type BeforeYouComeRow,
  type ChangeKind,
  type ConversationList,
  type ConversationRow,
  type MessageConversationRow,
  type DeliveryState,
  type GuestCondition,
  type GuestMessageChannel,
  type GuestMessageCheck,
  type GuestMessageSent,
  type GuestMessageDelivery,
  type GuestMessageDetails,
  type GuestMessageState,
  type GuestMessageInput,
  type GuestMessageRow,
  type GuestMessageSummary,
  type HeldMessage,
  type NotSentReason,
  type OrganisationEvent,
  type PickableGuest,
  cancelAnswered,
  cancelRefusal,
  followUpRefusalOf,
  guestMessageTitle,
  realtimeTopic,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  DELIVERY_STATE_KEY,
  hostsLine,
  MESSAGE_MAXIMUM,
  RECEIPT_GROUP_KEY,
  type MessageConversation,
  type BeforeLineKind,
  type ReceiptGroup,
  beforeInsetOf,
  beforeAddressFixesAllowed,
  beforeLineOf,
  changeAudienceWords,
  changeAudienceCountWords,
  changeFollowUpChip,
  changeItemAudience,
  beforeLines,
  SUBJECT_MAXIMUM,
  bounceKey,
  byGuest,
  closedOf,
  conversationsOf,
  dayLineWords,
  rowWhen,
  followUpBusy,
  clearRestoredFollowUp,
  followUpRecipientCount,
  type FollowUpRefusal,
  listFormat,
  messageDayAt,
  notSentKey,
  notSentOnKey,
  legendOrder,
  latestLines,
  formatEventClock,
  messageConversationRows,
  formatEventDate,
  formatEventMoment,
  heldCountsOf,
  heldListLine,
  heldSentLines,
  invitationGuest,
  numberFormat,
  opensDay,
  receiptGroupOf,
  receiptGroups,
  type Show,
  type WhoItReached,
  showAfter,
  addressFixesOf,
  emailFailed,
  onlyEmailLackedPhone,
  showsMissingEmail,
  againChannelsOf,
  type AddressFix,
  showItems,
  shownGroups,
  suppressedOf,
  whoItReached,
  countdownDeadline,
  countdownReads,
  holdCountdown,
  countdownRunOut,
  serverClock,
  shortTitle,
  smsDestinationLine,
  smsDestinationOutcomeId,
  smsDestinationOutcomes,
  smsFailed,
  smsFailureLine,
  tellItemKey,
  sortedGroups,
  untoldLines,
  wallDay,
  whatsAppFailed,
  readFewAtATime,
  type Picked,
  type Quick,
  type Who,
  changedFrom,
  QUICKS,
  asCondition,
  audienceRefusal,
  audienceRefusalOf,
  matching,
  type Groups,
  deletedGroups,
  groupsOf,
  listSection,
  sameConditions,
} from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useMatch, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { useReadOnlyRefusal } from '../../../components/useReadOnlyRefusal.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { STOPPED_FOCUS, StoppedNotice, StoppedSlot } from '../../../components/MessagesStopped.tsx';
import { SearchField } from '../../../components/SearchField.tsx';
import { Menu, Tag } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import {
  refusalWords as stoppedRefusalWords,
  stoppedAtOf,
  stoppedWhen,
  useMessagesStop,
} from '../../../messagesStopped.ts';
import { meshFor } from '../../../mesh.ts';
import { newestMarkedInView } from '../../../newestInView.ts';
import { offButton } from '../../../offButton.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { useOnePane } from './messagesOnePane.ts';
import { useServerNow } from '../../../serverNow.ts';
import { can, canOn, useSessionState } from '../../../session.ts';
import { useFreshPress } from '../../../useFreshPress.ts';
import { AutomaticCard, AutomaticRow } from './AutomaticMessages.tsx';
import { CreditsBanners } from './CreditsBanners.tsx';
import { BellRow, PaneBell } from './MessagesBellRow.tsx';
import { Bones, ListBones } from './MessagesBones.tsx';
import {
  INVITE_LIST_FILL_MS,
  InviteGuestListBones,
  InviteGuestListFailure,
} from './InviteGuestListFailure.tsx';
import { MessagesFrame } from './MessagesFrame.tsx';
import { AskOwner } from './MessagesWaysPast.tsx';
import { TellLink, TellQuestion } from './MessagesTellWhatsApp.tsx';
import { TrySmsCard } from './MessagesTrySms.tsx';
import { AgainOffer, FixForm, UpdatedLine } from './MessagesFix.tsx';
import { ResendCard } from './MessagesResend.tsx';
import {
  type Asking,
  type CardLoad,
  automaticLine,
  beforeOf,
  remindersOf,
  shownOn,
  whatsAppCanTurnOn,
  whatsAppFigure,
} from './automaticMessages.ts';
import {
  type Field,
  type Refusals,
  NOT_REPLIED,
  fieldOfPath,
  firstRefused,
  invitationTo,
  invitesChosen,
  writesToGuests,
  type FromPicks,
  backToPicks,
  fromPicks,
  leftOutOf,
  leftOutWords,
  sameIds,
  type LeftOut,
  type ListItem,
  newestFirst,
  noteTooLong,
  peopleOf,
  refusalsOf,
  type MessageRead,
  unsent,
  withStream,
  writesToNotReplied,
  withMessages,
} from './messagesArea.ts';
import { opensMessage } from './makeLiveOffer.ts';
import {
  type Counted,
  SavedRow,
  WhoBlock,
  conditionsChip,
  conditionsWords,
  refusalLine,
  useAudienceMatch,
  useFocusLater,
} from './MessagesTo.tsx';
import { DeliveryMark, type Mark } from './DeliveryMark.tsx';
import { useDeskFocus } from './useDeskFocus.ts';
import { useAtMostEvery } from './useAtMostEvery.ts';
import { useHubTopics } from './useHubTopics.ts';
import { SendCheckStatus } from './MessagesSendCheck.tsx';
import { useLatestCheck } from './useLatestCheck.ts';
import { nobodyToPreview, useToCount } from './useToCount.ts';
import {
  type FieldHandle,
  InsertMenu,
  MessageField,
  MessagePreview,
  MessageWords,
} from './MessagesWriteItOnce.tsx';
import { plainWords } from './messageWords.ts';
import {
  LetThemKnowBy,
  SendCredits,
  InsteadOfSms,
  SendPills,
  morningTime,
  SmsReach,
  SmsWait,
  WhatsAppReach,
} from './MessagesChannels.tsx';
import { Countdown, useNow } from './MessagesCountdown.tsx';
import { WaysPast } from './MessagesWaysPast.tsx';
import { LaterDialog } from './MessagesLater.tsx';
import { FailedMessageLine } from './FailedMessageLine.tsx';
import { type Editing, type Held, EditBox, NotSentLine, Unsent } from './MessagesScheduled.tsx';
import { ChangeReceiptItems } from './ChangeNoticeItems.tsx';
import {
  InvitationCard,
  InviteCard,
  InviteInset,
  inviteRemindersOffer,
  inviteRemindersWhatsApp,
  NoteBox,
} from './MessagesInvite.tsx';
import { TellSheet, UntoldBanner } from './TellGuests.tsx';
import { focusLost, stillHeld, useHandOver } from '../../../layers.ts';
import { HANDLED_FOCUS } from '../../../pageArrival.ts';
import { useAskedTell, useTellTexts } from './useTellWhatsApp.ts';
import { useUntold } from './useUntold.ts';
import { WholeWords } from './WholeWords.tsx';
import {
  INVITE_CHANNELS,
  type Included,
  type InviteStep,
  UNCOUNTED,
  audienceCountOf,
  includedOf,
  refusedReach,
  unreachableOf,
} from './messagesInvite.ts';
import type { Composed } from '@soirely/api-client';
import {
  backInTheBox,
  hasMessageWords,
  keepWaitingNew,
  latestWaitingNew,
  type LeaveMessages,
  waitingNewId,
  type WaitingNewMessage,
} from '@soirely/domain';
import { newsLeft } from './messagesLeft.ts';
import {
  shareComposer,
  takeWaiting,
  useMessageDraftShared,
  waitInMessages,
} from './messageDraftStore.ts';
import {
  cancelRanOut,
  cancelRead,
  cancelSaid,
  cancelWent,
  certainOutcome,
  closeCancel,
  isUnconfirmed,
  type OpenCancel,
  openCancel,
  type OpenCancels,
  pastCountdown,
  settleCancel,
  useOpenCancels,
} from './messagesOpenCancels.ts';
import { gate } from './messagesGate.ts';
import { ToRow } from './MessagesToRow.tsx';
import { MessagesActionFailure } from './MessagesActionFailure.tsx';
import { NotLoaded } from './MessagesNotLoaded.tsx';
import { useConversationMark } from './useConversationMark.ts';
import { ConversationHeader } from './ConversationHeader.tsx';
import { ConversationPane } from './MessagesConversation.tsx';
import { WhyNot } from './MessagesWhyNot.tsx';
import {
  failureWords,
  initialsOf,
  isPersonKey,
  personRowWords,
  personRows,
  setSingleKeysOn,
  singleKeyOf,
  singleKeysOn,
  stepRow,
} from './messagesConversations.ts';
import './messages.css';
import './automaticMessages.css';

const CHIPS_SHOWN = 6;
const NO_BOOK: AudienceBook = { audiences: [], groups: [] };
const CANT_SHOWN = 2;

type Draft = {
  who: Who;
  openTo: boolean;
  body: string;
  follows: { id: string; count: number } | null;
  subject?: string;
  channels?: GuestMessageChannel[];
  fromFollowUpRefusal?: true;
  /** Back in the box after Cancel in its ten seconds, with nothing sent. */
  cancelled?: boolean;
  failure?: string | null;
  /** Soirely's invitation, `body` being the hosts' note (sc-3971). */
  invite?: boolean;
  /** Opened from the selection bar (sc-166734): one chosen guest reads "Choose guests · 1" with their chip, as Send reminder's composer does. */
  listed?: boolean;
  /** Who Send reminder left out of the guests it chose (sc-3981), said while To still holds exactly them. */
  leftOut?: LeftOut & { ids: readonly string[] };
  /** Opened by Write to them on Who hasn't picked (sc-216604), so ‹ See picks above To goes back to that list. */
  picks?: FromPicks;
  /** A new New message each time the assistant's draft fills it or Undo puts it back (sc-3994). */
  seed?: number;
  rowId?: string;
};

/** What was in the box when Send was pressed, which Cancel in the ten seconds puts back. */
type Sent = Omit<Draft, 'openTo' | 'cancelled' | 'failure'> & {
  id: string;
  /** On an invitation, the guest whose words the composer showed, kept for its card in the ten seconds. */
  greets?: string | null;
  /** The message as it stood once sent, so its conversation and its row show it before the list does (sc-131925). */
  known?: MessageRead | undefined;
};

type FailedFollowUp = {
  input: GuestMessageInput;
  key: string;
  offline: boolean;
  waiting: boolean;
};

type KeptNew = { pane: Extract<Pane, { kind: 'compose' }>; key: string; who: Who; failed: boolean };

type ComposerWords = Composed & {
  follows: string | null;
  sending: boolean;
  channels: GuestMessageChannel[];
  cancelled: boolean;
  failure: string | null;
};
export type NewPane = Extract<Pane, { kind: 'compose' }>;

type Pane =
  | { kind: 'idle' }
  | ({ kind: 'compose' } & Draft)
  | {
      kind: 'message';
      id: string;
      greets?: string | null;
      sent?: string;
      /** Resend to the {n} not reached's check, for this message, in place of the composer (sc-3966). */
      resend?: { id: string; channels: GuestMessageChannel[] };
    }
  | {
      kind: 'reached';
      id: string;
      of: string;
      /** Its Resend's check was refused because the organisation's messages are stopped (sc-156159). */
      stopped?: true;
    }
  | { kind: 'sent'; row: AutomaticSendRow }
  | { kind: 'held' }
  /** A guest's or a sender's conversation (sc-3976), by its key. */
  | { kind: 'conversation'; key: string };

interface MessagesFound {
  messages: GuestMessageRow[];
  automatic: AutomaticSendRow[];
  /** When the read that found them started, so a message a conversation read later stands in for its row. */
  readAt: number;
}

/** One of the list's two reads. Try again waits for a new answer and keeps what was found, so an open pane keeps it too. */
interface ListRead<T> {
  kind: 'loading' | 'failed' | 'loaded';
  found: T | null;
}

const UNREAD = { kind: 'loading', found: null } as const;

function readFailed<T>(was: ListRead<T>): ListRead<T> {
  return was.kind === 'loaded' ? was : { ...was, kind: 'failed' };
}

function askedAgain<T>(was: ListRead<T>): ListRead<T> {
  return { ...was, kind: 'loading' };
}

/** The list is one list to the host: in once both reads are, and failed if either did (sc-214964). */
function listOf(
  messages: ListRead<unknown>,
  conversations: ListRead<unknown>,
): ListRead<unknown>['kind'] {
  const kinds = [messages.kind, conversations.kind];

  if (kinds.includes('failed')) return 'failed';

  return kinds.includes('loading') ? 'loading' : 'loaded';
}

interface Desk {
  event: OrganisationEvent;
  manage: boolean;
  addresses: boolean;
  guests: PickableGuest[] | null;
  guestReadFailed: boolean;
  guestListFailed: boolean;
  guestRetry: { attempt: number; pending: boolean };
  retryGuests: (onSettled?: () => void) => void;
  whyOff: string | undefined;
  whyOffWords: string | undefined;
  focus: (key: string, options?: { stay?: boolean }) => void;
  /** A part a pane loads by itself has come in, so a focus waiting for it lands now. */
  shown: () => void;
  /** Says the words in the page's status region; `then` runs as they are put there, in the same render. */
  say: (words: string, then?: () => void) => void;
  /** The Cancels that did not stop their message, by its id, each said with it until the next send (sc-134174). */
  missed: ReadonlyMap<string, Missed>;
  miss: (one: Missed) => void;
  unmiss: (ids: readonly string[]) => void;
  cancels: OpenCancels;
  /** A follow-up's Cancel that ended with no certain answer, and how many have failed on it. */
  unanswered: (message: GuestMessageDetails, tries: number) => void;
  /** A follow-up's Cancel is on its way, and its row stays until the answer or the end of the wait. */
  asked: (message: GuestMessageDetails) => void;
  answered: (id: string) => void;
}

/** Which message, its line, and how many Cancels have failed on it, so a repeat with the same words is said again. */
type Missed = { id: string; line: 'offline' | 'retry' | 'went'; tries: number };

function paneStart(pane: Pane): string | null {
  if (pane.kind === 'message' || pane.kind === 'conversation') return 'heading';
  if (pane.kind !== 'compose') return null;

  return pane.invite === true ? 'to-chip' : 'subject';
}

/** An event's Messages at a desk (sc-3942), as the web demo's B · Conversations draws it: the list, and the pane with the composer, a message, or who it reached. */
export function MessagesArea({
  event,
  moved = null,
}: {
  event: OrganisationEvent;
  /** Now working in ‹name›. when a link from another organisation moved the account here, until the person moves on (sc-133431). */
  moved?: ReactNode;
}) {
  const { t } = useTranslation();
  const now = useServerNow();
  const closed = closedOf(event, now);
  const manage = canOn(event, 'messages.manage');
  const addresses = canOn(event, 'guests.manage');
  const tellButton = useRef<HTMLButtonElement>(null);
  const told = useUntold(event.id, manage);
  const [telling, setTelling] = useState(false);
  const sessionState = useSessionState();
  const billing =
    sessionState.status === 'signedIn' &&
    sessionState.session.organisation?.id === event.organisationId &&
    can(sessionState.session, 'billing.manage');
  const { state: arriving, search } = useLocation();
  const [messagesRead, setMessagesRead] = useState<ListRead<MessagesFound>>(UNREAD);
  const [peopleRead, setPeopleRead] = useState<ListRead<ConversationList>>(UNREAD);
  const list = listOf(messagesRead, peopleRead);
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const [missed, setMissed] = useState<ReadonlyMap<string, Missed>>(() => new Map());
  const cancels = useOpenCancels<Sent>(event.id);
  const [asked, setAsked] = useState<ReadonlyMap<string, GuestMessageDetails>>(() => new Map());
  const [{ ask, refusedFollowUps }, setFollowUpReads] = useState<{
    ask: number;
    refusedFollowUps: ReadonlyMap<string, FollowUpRefusal>;
  }>(() => ({ ask: 0, refusedFollowUps: new Map() }));
  /** A message's pane goes while New is open, so the late yes and a reread that both confirm one Cancel are told apart here. */
  const backInTheBoxOnce = useRef(new Set<string>());
  const [held, setHeld] = useState<HeldMessage[]>([]);
  const [keys, setKeys] = useState(singleKeysOn);
  const [keysSaid, setKeysSaid] = useState('');
  const [stream, setStream] = useState<ReadonlyMap<string, MessageRead>>(() => new Map());
  const latestStream = useRef(stream);
  const [pane, setPane] = useState<Pane>(() => {
    const guest = new URLSearchParams(search).get('guest');
    if (guest) return { kind: 'conversation', key: `guest:${guest}` };
    const opens = opensMessage(arriving);

    if (opens != null) return { kind: 'message', id: opens };
    if (!manage || closed != null) return { kind: 'idle' };

    const inviting = invitationTo(arriving);

    if (inviting != null)
      return {
        kind: 'compose',
        who: inviting,
        openTo: false,
        body: '',
        follows: null,
        invite: true,
        ...(invitesChosen(arriving) ? { listed: true } : {}),
      };

    const writing = writesToGuests(arriving);

    if (writing != null) {
      const left = leftOutOf(arriving);
      const picks = fromPicks(arriving);

      return {
        kind: 'compose',
        who: writing,
        openTo: false,
        body: '',
        follows: null,
        ...(left != null && writing.kind === 'chosen'
          ? { leftOut: { ...left, ids: writing.ids } }
          : {}),
        ...(picks == null ? {} : { picks }),
      };
    }

    return writesToNotReplied(arriving)
      ? { kind: 'compose', who: NOT_REPLIED, openTo: false, body: '', follows: null }
      : { kind: 'idle' };
  });
  const [draftTo, setDraftTo] = useState<Who>({ kind: 'all' });
  const [draftBook, setDraftBook] = useState<AudienceBook>(NO_BOOK);
  const [guestRead, setGuestRead] = useState<{ loaded: PickableGuest[] | null; failed: boolean }>({
    loaded: null,
    failed: false,
  });
  const [guestRetry, setGuestRetry] = useState({ attempt: 0, pending: false });
  const guestRetrySettled = useRef<(() => void) | null>(null);
  const retryGuests = (onSettled?: () => void) => {
    if (guestRetry.pending) return;
    guestRetrySettled.current = onSettled ?? null;
    setGuestRetry((retry) =>
      retry.pending ? retry : { attempt: retry.attempt + 1, pending: true },
    );
  };
  const [said, setSaid] = useState('');
  const handOver = useHandOver();
  const whyId = useId();
  const cardWhyId = useId();
  const messagesAt = `/app/events/${encodeURIComponent(event.id)}/messages`;
  const automatic = useMatch('/app/events/:eventId/messages/automatic') != null;
  const navigate = useNavigate();
  const [card, setCard] = useState<CardLoad>({ kind: 'loading' });
  const cardRetried = useRef(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const switching = useRef(false);
  const [whatsAppWorking, setWhatsAppWorking] = useState(false);
  const sent = useRef<Sent | null>(null);
  const [lastFollowUp, setLastFollowUp] = useState<Sent | null>(null);
  const sentNew = useRef(new Map<string, Sent>());
  const onePane = useOnePane();
  const activeNew = pane.kind === 'compose' && pane.follows == null && !automatic ? pane : null;
  const composerPane =
    activeNew != null && activeNew.invite !== true ? String(activeNew.seed ?? 0) : undefined;
  const { root, focus, shown } = useDeskFocus<HTMLDivElement>(composerPane);
  const open = automatic || pane.kind !== 'idle';
  const showing = automatic ? 'automatic' : pane.kind;
  const [landedOn] = useState(showing);
  const [movedOn, setMovedOn] = useState(false);
  if (moved != null && showing !== landedOn && !movedOn) setMovedOn(true);
  const opened = useRef('title');
  const listBody = useRef<HTMLDivElement>(null);
  const listAt = useRef(0);
  const backFromCard = useRef(false);
  const arrivedOn = useRef(paneStart(pane));

  usePageTitle(pageTitle(t, [t('eventNav.messages'), event.name]));

  useEffect(() => {
    let current = true;

    gate(
      (signal) => {
        const readAt = Date.now();

        return api.guestMessages(event.id, { signal }).then((found) => ({ ...found, readAt }));
      },
      () => !current,
    ).then(
      (found) => current && setMessagesRead({ kind: 'loaded', found }),
      () => current && setMessagesRead(readFailed),
    );

    return () => {
      current = false;
    };
  }, [event.id, ask]);

  useEffect(() => {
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
  }, [event.id, ask]);

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.conversations(event.id, { signal }),
      () => !current,
    ).then(
      (found) => current && setPeopleRead({ kind: 'loaded', found }),
      () => current && setPeopleRead(readFailed),
    );

    return () => {
      current = false;
    };
  }, [event.id, ask]);

  // With nothing waiting there is no list to stay on.
  if (pane.kind === 'held' && held.length === 0 && messagesRead.kind === 'loaded')
    setPane({ kind: 'idle' });

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.automaticMessages(event.id, { signal }),
      () => !current,
    ).then(
      (shown) => {
        if (!current) return;
        const named = (key: string) =>
          root.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`) ?? null;
        const button = named('automatic-again');
        const retried = cardRetried.current;
        cardRetried.current = false;
        if (button != null && (document.activeElement === button || (retried && focusLost())))
          handOver(() => named('automatic'));
        setCard({ kind: 'loaded', card: shown });
      },
      () => current && setCard((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, ask, handOver, root]);

  useEffect(() => {
    if (!manage) return;
    let current = true;

    gate(
      (signal) => api.guestMessageGuests(event.id, { signal }),
      () => !current,
    ).then(
      (all) => {
        if (!current) return;
        finishRetry();
        setGuestRead({ loaded: all, failed: false });
      },
      () => {
        if (!current) return;
        finishRetry();
        setGuestRead((was) => (was.failed ? was : { ...was, failed: true }));
      },
    );

    function finishRetry(): void {
      guestRetrySettled.current?.();
      guestRetrySettled.current = null;
      setGuestRetry((retry) => (retry.pending ? { ...retry, pending: false } : retry));
    }

    return () => {
      current = false;
    };
  }, [manage, event.id, ask, guestRetry.attempt]);

  const topics = useMemo(
    () => [realtimeTopic('EventMessages', event.id), realtimeTopic('EventReplies', event.id)],
    [event.id],
  );
  const again = useCallback(() => setFollowUpReads((was) => ({ ...was, ask: was.ask + 1 })), []);
  const reload = useCallback(() => {
    setMessagesRead(askedAgain);
    setPeopleRead(askedAgain);
    again();
  }, [again]);
  const hubbed = useAtMostEvery(again, HUB_READS_APART);
  useHubTopics(topics, () => api.guestMessagesSubscription(event.id), hubbed, hubbed);

  const say = useCallback((words: string, then?: () => void) => {
    setSaid('');
    window.setTimeout(() => {
      setSaid(words);
      then?.();
    }, 60);
  }, []);

  const miss = (one: Missed) => setMissed((was) => new Map(was).set(one.id, one));

  const desk: Desk = {
    event,
    manage,
    addresses,
    guests: guestRead.loaded ?? (guestRead.failed ? [] : null),
    guestReadFailed: guestRead.failed,
    guestListFailed: guestRead.loaded == null && guestRead.failed,
    guestRetry,
    retryGuests,
    whyOff: closed == null ? undefined : whyId,
    whyOffWords: closed == null ? undefined : t(`eventMessages.${closed}`),
    focus,
    shown,
    say,
    missed,
    miss,
    unmiss: (ids) => setMissed((was) => new Map([...was].filter(([id]) => !ids.includes(id)))),
    cancels,
    unanswered: (message, tries) => {
      if (backInTheBoxOnce.current.has(message.id)) return;
      const draft = sent.current?.id === message.id ? sent.current : undefined;
      openCancel({ eventId: event.id, message, draft, tries });
      const read = latestStream.current.get(message.id)?.message;
      if (read != null) cancelRead(read);
    },
    asked: (message) => setAsked((was) => new Map(was).set(message.id, message)),
    answered: (id) => setAsked((was) => new Map([...was].filter(([one]) => one !== id))),
  };

  function leaveCard(state?: typeof HANDLED_FOCUS): void {
    if (automatic) navigate(messagesAt, { state });
  }

  /** What ‹ Messages comes back to: the list where it was, focus on what was opened (WCAG 2.2 SC 2.4.3). */
  function remember(key: string): void {
    opened.current = key;
    if (!(onePane && open)) listAt.current = listBody.current?.scrollTop ?? 0;
  }

  function backToList(): void {
    leaveWriting();
    setAsking(null);
    setPane({ kind: 'idle' });
    if (automatic) {
      backFromCard.current = true;
      navigate(messagesAt);
    } else focusOpened();
  }

  function focusOpened(): void {
    const key = opened.current;
    focus(root.current?.querySelector(`[data-focus="${key}"]`) == null ? 'title' : key);
  }

  // Leaving the card changes the address, and the page's arrival takes focus to its title then, so the row's focus waits for it.
  useEffect(() => {
    if (automatic || !backFromCard.current) return;
    backFromCard.current = false;
    focusOpened();
  });

  // Under 1024 the page's arrival finds the hidden list's title, so the pane Guests opened takes focus itself, as Write to them's does at any width (sc-216604).
  const picksArrived = fromPicks(arriving) != null;
  useEffect(() => {
    const key = arrivedOn.current;
    arrivedOn.current = null;
    if (key != null && (onePane || picksArrived)) focus(key);
  }, [focus, onePane, picksArrived]);

  useLayoutEffect(() => {
    if (onePane && !open && listBody.current != null) listBody.current.scrollTop = listAt.current;
  }, [onePane, open]);

  function switchRow(
    key: Asking | 'remindersTexts' | 'remindersWhatsApp' | 'beforeYouComeTexts',
    on: boolean,
  ): void {
    switching.current = true;
    if (key === 'remindersWhatsApp') setWhatsAppWorking(true);
    const call =
      key === 'reminders'
        ? api.switchAnswerReminders(event.id, on)
        : key === 'remindersTexts'
          ? api.switchAnswerReminderTexts(event.id, on)
          : key === 'remindersWhatsApp'
            ? api.switchAnswerReminderWhatsApp(event.id, on)
            : key === 'beforeYouCome'
              ? api.switchBeforeYouCome(event.id, on)
              : api.switchBeforeYouComeTexts(event.id, on);
    call
      .then(
        (shown) => {
          setCard({ kind: 'loaded', card: shown });
          const before = beforeOf(shown);
          const reminders = remindersOf(shown);
          const [name, nowOn] =
            key === 'reminders'
              ? [t('eventMessages.automatic.reminders'), reminders != null && shownOn(reminders)]
              : key === 'remindersTexts'
                ? [t('eventMessages.automatic.remindersTexts'), reminders?.texts === true]
                : key === 'remindersWhatsApp'
                  ? [t('eventMessages.automatic.remindersWhatsApp'), reminders?.whatsApp === true]
                  : key === 'beforeYouCome'
                    ? [t('eventMessages.automatic.before'), before != null && shownOn(before)]
                    : [t('eventMessages.automatic.beforeTexts'), before?.texts === true];
          say(
            nowOn
              ? t('eventMessages.automatic.isOn', { name })
              : t('eventMessages.automatic.isOff', { name }),
          );
        },
        () => undefined,
      )
      .finally(() => {
        switching.current = false;
        setWhatsAppWorking(false);
        focus(`switch:${key}`);
      });
  }

  function pressWhatsApp(row: AutomaticMessageRow): void {
    if (!manage || switching.current) return;
    if (row.whatsApp !== true && !whatsAppCanTurnOn(whatsAppFigure(row, whatsAppWorking))) return;
    switchRow('remindersWhatsApp', row.whatsApp !== true);
  }

  function pressRow(row: AutomaticMessageRow | BeforeYouComeRow): void {
    if (!manage || !row.available || switching.current) return;
    if (!shownOn(row)) switchRow(row.key, true);
    else if (row.waiting > 0) setAsking(row.key);
    else switchRow(row.key, false);
  }

  function pressTexts(row: AutomaticMessageRow | BeforeYouComeRow): void {
    if (!manage || !row.available || switching.current) return;
    switchRow(row.key === 'reminders' ? 'remindersTexts' : 'beforeYouComeTexts', !row.texts);
  }

  const [words, setWords] = useState<ComposerWords | null>(null);
  const inTheBox = useRef<ComposerWords | null>(null);
  const rememberWords = useCallback((words: ComposerWords | null) => {
    inTheBox.current = words?.sending ? null : words;
    setWords(words);
  }, []);
  const seed = useRef(0);
  const waitingNewFocus = useRef<number | null>(null);
  const [waitingNews, setWaitingNews] = useState<readonly WaitingNewMessage<NewPane>[]>(() =>
    newsLeft.of(event.id),
  );
  const leaveNews = useRef<LeaveMessages<NewPane> | null>(null);
  useEffect(() => {
    leaveNews.current = newsLeft.taken(event.id);
  }, [event.id]);
  const [keptNews, setKeptNews] = useState<readonly KeptNew[]>([]);
  const [failedFollowUps, setFailedFollowUps] = useState<FailedFollowUp[]>([]);
  const [retriedFollowUps, setRetriedFollowUps] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const retrying = useRef(new Set<string>());
  const cancelledChecks = useRef(new Map<string, number>());
  const restored = useRef(new Map<string, Extract<Pane, { kind: 'compose' }>>());
  const visible = useRef<Pane | null>(pane);
  useLayoutEffect(() => {
    visible.current = automatic ? null : pane;
  }, [automatic, pane]);

  const heard = useCallback(
    (read: MessageRead | undefined, generation?: number) => {
      if (read == null) return;
      cancelRead(read.message);
      const was = latestStream.current;
      const previous = was.get(read.message.id);
      if (previous != null && previous.at > read.at) return;
      if (generation != null) {
        const active = document.activeElement;
        const current = visible.current;
        if (
          current?.kind === 'compose' &&
          current.follows?.id === read.message.id &&
          active != null &&
          active === root.current?.querySelector('[data-focus="follow-refused"]') &&
          clearRestoredFollowUp(refusedFollowUps, read.message, generation) !== refusedFollowUps
        )
          focus('body', { stay: true });

        setFollowUpReads((current) => {
          const remaining = clearRestoredFollowUp(
            current.refusedFollowUps,
            read.message,
            generation,
          );
          return remaining === current.refusedFollowUps
            ? current
            : { ...current, refusedFollowUps: remaining };
        });
      }
      if (previous?.at === read.at) return;
      const next = new Map(was).set(read.message.id, read);
      latestStream.current = next;
      setStream(next);
    },
    [focus, refusedFollowUps, root, visible],
  );

  const rereadCancel = useEffectEvent((id: string, left: () => boolean): Promise<void> => {
    const at = Date.now();

    return gate((signal) => api.guestMessage(event.id, id, { signal }), left).then(
      (message) => {
        if (!left()) heard({ message, at });
      },
      (error: unknown) => {
        if (!left() && error instanceof ApiError && error.status === 404)
          settleCancel(id, 'cancelled');
      },
    );
  });
  const unsettled = [...cancels]
    .filter(([, one]) => one.stage === 'went' || (one.stage === 'unconfirmed' && !one.outcome))
    .map(([id]) => id)
    .join(' ');

  useEffect(() => {
    if (unsettled === '') return;
    let left = false;
    let timer = 0;
    const reread = (tries: number) => {
      void Promise.all(unsettled.split(' ').map((id) => rereadCancel(id, () => left))).then(() => {
        if (left) return;
        timer = window.setTimeout(
          () => reread(tries + 1),
          READS_WHILE_SENDING[Math.min(tries, READS_WHILE_SENDING.length - 1)],
        );
      });
    };
    reread(0);

    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [unsettled, event.id, ask]);

  /** Nothing went: the words go back in the box once. `late` is a Cancel confirmed after its status showed, which moves focus only if it was lost and keeps a box being written in. */
  function putBack(message: GuestMessageDetails, late?: OpenCancel<Sent>): void {
    closeCancel(message.id);
    if (backInTheBoxOnce.current.has(message.id)) return;
    backInTheBoxOnce.current.add(message.id);
    const draft =
      sent.current?.id === message.id
        ? sent.current
        : (sentNew.current.get(message.id) ?? late?.draft);
    const invite = draft?.invite ?? message.kind === 'invitation';
    const first =
      message.follows == null ? undefined : latestStream.current.get(message.follows)?.message;
    const follows =
      message.follows == null
        ? (draft?.follows ?? null)
        : {
            id: message.follows,
            count:
              first == null
                ? (draft?.follows?.count ?? message.people ?? peopleOf(message))
                : followUpRecipientCount(first, first.people ?? peopleOf(first)),
          };
    const current = visible.current;
    const openConversation =
      current?.kind === 'message'
        ? current.id
        : current?.kind === 'compose'
          ? current.follows?.id
          : undefined;
    const returnToBox =
      follows != null
        ? openConversation === follows.id
        : invite
          ? openConversation === conversation ||
            (current?.kind === 'compose' && current.follows == null && keptNews.length === 0)
          : current?.kind === 'message' && current.id === message.id;
    const openWords = inTheBox.current;
    let held = '';
    let failure: string | null = null;
    if (follows != null) {
      held = returnToBox
        ? openWords?.follows === follows.id
          ? openWords.message
          : ''
        : (restored.current.get(follows.id)?.body ?? '');
      if (returnToBox && openWords?.follows === follows.id) failure = openWords.failure;
    }
    if (sent.current?.id === message.id) sent.current = null;
    setLastFollowUp((was) => (was?.id === message.id ? null : was));
    sentNew.current.delete(message.id);
    setGone((was) => new Set(was).add(message.id));
    const keepEditor =
      returnToBox && current?.kind === 'compose' && (failure != null || late != null);
    const restoredSeed = keepEditor ? current.seed : returnToBox ? ++seed.current : undefined;
    const returned: Extract<Pane, { kind: 'compose' }> = {
      kind: 'compose',
      who: draft?.who ?? (first == null ? whoOf(message) : followWho(first)),
      openTo: false,
      body: backInTheBox(draft?.body ?? message.message, held),
      subject: draft?.subject ?? message.subject ?? '',
      channels: draft?.channels ?? message.channels,
      follows,
      cancelled: true,
      failure,
      invite,
      ...(!invite && follows == null ? { rowId: message.id } : {}),
      ...(draft?.listed === true ? { listed: true } : {}),
      ...(restoredSeed == null ? {} : { seed: restoredSeed }),
    };
    if (follows != null) {
      cancelledChecks.current.set(follows.id, (cancelledChecks.current.get(follows.id) ?? 0) + 1);
      restored.current.set(follows.id, returned);
    }
    if (returnToBox) {
      visible.current = returned;
      inTheBox.current = {
        who: returned.who,
        message: returned.body,
        subject: returned.subject ?? '',
        follows: follows?.id ?? null,
        sending: false,
        channels: returned.channels ?? [],
        cancelled: true,
        failure,
      };
      setPane(returned);
      focus(follows?.count === 0 ? 'heading' : 'body', { onlyIfBodyFocused: late != null });
      if (late != null) setSaid('');
    } else if (!invite && follows == null) {
      setWaitingNews((was) =>
        keepWaitingNew(was, {
          id: message.id,
          draft: returned,
          cancelledAt: message.sentAt,
        }),
      );
      say(t('eventMessages.cancelledSaid'));
    } else if (follows != null) say(t('eventMessages.cancelledSaid'));
    again();
  }

  const settleCancels = useEffectEvent(() => {
    if (words?.sending === true) return;
    for (const [id, one] of cancels) {
      if (one.outcome == null || one.stage === 'went') continue;
      if (one.outcome === 'cancelled') {
        putBack(one.message, one);
        continue;
      }
      const { follows } = one.message;
      if (latestStream.current.get(id)?.message.state === 'sent') closeCancel(id);
      else cancelWent(id);
      if (follows != null) setRetriedFollowUps((was) => new Map(was).set(id, follows));
      miss({ id, line: 'went', tries: one.tries });
      setSaid('');
      again();
    }
  });

  // After the commit, so the Cancel of a follow-up that has just been sent takes focus before an earlier one's words come back.
  useEffect(() => {
    const timer = window.setTimeout(() => settleCancels(), 0);

    return () => window.clearTimeout(timer);
  }, [cancels, words?.sending]);

  function retryFollowUp(failed: FailedFollowUp): void {
    if (retrying.current.has(failed.key)) return;
    retrying.current.add(failed.key);
    const at = Date.now();
    const changeFailure = (next: (was: FailedFollowUp) => FailedFollowUp) =>
      setFailedFollowUps((was) => was.map((one) => (one.key === failed.key ? next(one) : one)));
    changeFailure((was) => ({ ...was, waiting: true }));
    gate
      .write(() => api.sendGuestMessage(event.id, failed.input, failed.key))
      .then(
        async (answer) => {
          if (failed.input.goes === 'later' && failed.input.at != null) {
            const scheduledFor = answer.goesAt ?? failed.input.at;
            heard(await knownOf(event.id, answer.id));
            say(
              t('eventMessages.scheduledSaid', {
                date: formatEventDate(scheduledFor, event.timeZone, currentLocale(), false),
                time: formatEventClock(scheduledFor, event.timeZone, currentLocale()),
              }),
            );
          } else {
            const follows = failed.input.follows;
            if (follows != null) setRetriedFollowUps((was) => new Map(was).set(answer.id, follows));
            heard(answered(answer, at));
            say(t('eventMessages.sendingIn', { count: 10 }));
          }
          setFailedFollowUps((was) => was.filter((one) => one.key !== failed.key));
          again();
        },
        (error: unknown) =>
          changeFailure((was) => ({
            ...was,
            offline: !(error instanceof ApiError),
            waiting: false,
          })),
      )
      .finally(() => retrying.current.delete(failed.key));
  }
  const before = useRef<Pane | null>(null);
  const waiting = useMessageDraftShared(event.id).waiting;

  /** The assistant's draft in New message: its To, Subject and Message, the rest as New message had it. */
  function fill(filled: Composed, keep: Pane | null): void {
    if (closed != null || !manage) return;
    seed.current += 1;
    remember('new');
    leaveCard();
    setPane({
      kind: 'compose',
      who: filled.who,
      openTo: false,
      body: filled.message,
      subject: filled.subject,
      follows: null,
      ...(keep?.kind === 'compose' && keep.channels != null ? { channels: keep.channels } : {}),
      seed: seed.current,
    });
    focus('subject', { pane: String(seed.current), caretAtEnd: true });
  }

  const fillFrom = useEffectEvent(fill);
  const heldNow = pane.kind === 'compose' && words != null && !words.sending ? words : null;
  const link = useMemo(
    () => ({
      held:
        heldNow == null
          ? null
          : { who: heldNow.who, subject: heldNow.subject, message: heldNow.message },
      open: (filled: Composed) => {
        before.current = null;
        waitInMessages(event.id, filled);
      },
      replace: (filled: Composed) => {
        before.current =
          pane.kind === 'compose' && words != null
            ? { ...pane, who: words.who, subject: words.subject, body: words.message }
            : null;
        waitInMessages(event.id, filled);
      },
      undo: () => {
        const back = before.current;
        if (back?.kind !== 'compose') return;
        before.current = null;
        seed.current += 1;
        setPane({ ...back, seed: seed.current });
        focus('subject', { pane: String(seed.current), caretAtEnd: true });
      },
      keep: () => {
        if (composerPane == null) return false;
        const subject = root.current?.querySelector<HTMLInputElement>(
          `[data-focus-pane="${composerPane}"] input[data-focus="subject"]:not([readonly]):enabled`,
        );
        if (subject == null || subject.closest('[hidden], [inert]') != null) return false;
        focus('subject', { pane: composerPane, caretAtEnd: true });
        return true;
      },
    }),
    [composerPane, event.id, focus, heldNow, pane, root, words],
  );

  useEffect(() => {
    if (!manage || closed != null) return;
    shareComposer(event.id, link);
  }, [event.id, link, manage, closed]);
  useEffect(() => () => shareComposer(event.id, null), [event.id]);

  useEffect(() => {
    if (waiting == null) return;
    const filled = takeWaiting(event.id);
    if (filled != null) fillFrom(filled, before.current);
  }, [event.id, waiting]);

  function leaveWriting(): void {
    if (
      automatic ||
      pane.kind !== 'compose' ||
      pane.invite === true ||
      keptNews.some((one) => one.pane === pane)
    )
      return;
    const current = inTheBox.current;
    const follows = pane.follows?.id ?? null;
    if (current == null || current.follows !== follows) return;

    const saved = {
      ...pane,
      who: current.who,
      subject: current.subject,
      body: current.message,
      channels: current.channels,
      cancelled: current.cancelled,
      failure: null,
      openTo: false,
    };
    if (follows != null) {
      if (hasMessageWords('', saved.body)) restored.current.set(follows, saved);
      else restored.current.delete(follows);
    } else if (hasMessageWords(current.subject, current.message)) {
      const id = pane.rowId ?? waitingNewId();
      setWaitingNews((was) => keepWaitingNew(was, { id, draft: saved }));
    }
  }

  /** ‹ See picks: back to the list Write to them was pressed on. An untouched message goes; anything written waits in Messages. */
  function leaveForPicks(first: NewPane, from: FromPicks): void {
    const now = inTheBox.current;
    const written =
      now != null && now.follows == null && hasMessageWords(now.subject, now.message)
        ? {
            ...first,
            who: now.who,
            subject: now.subject,
            body: now.message,
            channels: now.channels,
            cancelled: now.cancelled,
            failure: null,
            openTo: false,
          }
        : null;
    const id = first.rowId ?? waitingNewId();

    leaveNews.current?.(
      written == null ? waitingNews : keepWaitingNew(waitingNews, { id, draft: written }),
    );
    const { to, state } = backToPicks(event.id, from);
    void navigate(to, { state });
  }

  function openWaitingNew(row: WaitingNewMessage<NewPane>): void {
    leaveWriting();
    remember(`draft:${row.id}`);
    setWaitingNews((was) => was.filter((one) => one.id !== row.id));
    const draftSeed = ++seed.current;
    waitingNewFocus.current = draftSeed;
    setPane({ ...row.draft, rowId: row.id, seed: draftSeed });
    leaveCard(HANDLED_FOCUS);
  }

  function startNew(): void {
    if (closed != null || !manage) return;
    if (!automatic && pane.kind === 'compose' && pane.follows == null) return;
    const waiting = latestWaitingNew(waitingNews);
    if (waiting != null) {
      openWaitingNew(waiting);
      return;
    }
    const pending = keptNews[0];
    if (pending != null) {
      openKeptNew(pending);
      return;
    }
    leaveWriting();
    remember('new');
    leaveCard();
    setPane({
      kind: 'compose',
      who: { kind: 'all' },
      openTo: false,
      body: '',
      follows: null,
      seed: ++seed.current,
    });
    focus('subject');
  }

  function openKeptNew(keptNew: KeptNew): void {
    leaveWriting();
    remember(`pending:${keptNew.key}`);
    leaveCard();
    setPane(keptNew.pane);
    focus(keptNew.failed ? 'check-not-sent' : 'check');
  }

  const conversation =
    pane.kind === 'message' ? pane.id : pane.kind === 'compose' ? (pane.follows?.id ?? null) : null;
  const lit = automatic
    ? null
    : conversation != null
      ? conversation
      : pane.kind === 'reached'
        ? pane.of
        : pane.kind === 'sent'
          ? sentKey(pane.row)
          : pane.kind === 'held'
            ? 'held'
            : pane.kind === 'conversation'
              ? pane.key
              : null;
  const rows =
    messagesRead.found == null
      ? []
      : withCancels(
          withStream(messagesRead.found.messages, messagesRead.found.readAt, stream),
          cancels,
          asked,
        ).filter((one) => !gone.has(one.id));
  const automaticSends = messagesRead.found?.automatic ?? [];
  const conversations = conversationsOf(rows);
  const inboxRows = peopleRead.found?.conversations ?? [];
  const personList = personRows(inboxRows);
  const manyRows = messageConversationRows(inboxRows);
  const order = rowOrder(conversations, automaticSends, personList, manyRows);
  const nothing =
    list === 'loaded' &&
    rows.length === 0 &&
    automaticSends.length === 0 &&
    personList.length === 0;
  useLayoutEffect(() => {
    const draftSeed = waitingNewFocus.current;
    if (automatic || draftSeed == null) return;

    waitingNewFocus.current = null;
    if (activeNew?.seed !== draftSeed) return;

    handOver(
      () =>
        root.current?.querySelector<HTMLElement>(
          `.mg-new-pane[data-focus-pane="${draftSeed}"] [data-focus="body"]`,
        ) ?? null,
      { committed: true },
    );
  }, [activeNew, automatic, handOver, root]);
  const newPanes = [
    ...new Set([activeNew?.invite === true ? null : activeNew, ...keptNews.map((one) => one.pane)]),
  ].filter((one): one is NewPane => one != null);
  const draftLine = (who: Who) =>
    `${
      who.kind === 'conditions'
        ? t('eventMessages.toAudience', {
            audience: `${t('eventMessages.guestsWho')} ${conditionsWords(who.conditions, groupsOf(draftBook, []), t)}`,
          })
        : audienceWords({ audience: who.kind, conditions: null }, t)
    } · ${t('eventMessages.notSentYet')}`;
  const drafts: DraftRow[] = [];
  if (activeNew != null) {
    const pending = keptNews.find((one) => one.pane === activeNew);
    drafts.push({
      id:
        pending != null
          ? `pending:${pending.key}`
          : activeNew.rowId == null
            ? 'draft'
            : `draft:${activeNew.rowId}`,
      title: activeNew.invite ? t('eventMessages.invite.title') : t('eventMessages.newMessage'),
      active: true,
      line: draftLine(draftTo),
      when: rowWhen(now.toISOString(), now, currentLocale(), event.timeZone),
      tag:
        pending?.failed === true ? { kind: 'ended', word: t('eventMessages.stateNotSent') } : null,
    });
  }
  for (const keptNew of keptNews) {
    if (activeNew === keptNew.pane) continue;
    drafts.push({
      id: `pending:${keptNew.key}`,
      title: t('eventMessages.newMessage'),
      active: false,
      line: draftLine(keptNew.who),
      when: rowWhen(now.toISOString(), now, currentLocale(), event.timeZone),
      tag: keptNew.failed ? { kind: 'ended', word: t('eventMessages.stateNotSent') } : null,
    });
  }
  for (const row of waitingNews) {
    const tagged = row.cancelledAt != null;
    drafts.push({
      id: `draft:${row.id}`,
      title: (tagged && row.draft.subject?.trim()) || t('eventMessages.newMessage'),
      active: false,
      line: draftLine(row.draft.who),
      when:
        row.cancelledAt == null
          ? rowWhen(now.toISOString(), now, currentLocale(), event.timeZone)
          : timeWords(row.cancelledAt, event.timeZone),
      tag: tagged ? { kind: 'ended', word: t('eventMessages.cancelledTag') } : null,
    });
  }
  const composerSeed = seed.current;

  function openPerson(key: string, toHeading = true): void {
    leaveWriting();
    remember(`row:${key}`);
    leaveCard();
    setPane({ kind: 'conversation', key });
    if (toHeading) focus('heading');
  }

  /** A conversation with the follow-up waiting in its box, if it has one. */
  function conversationPane(id: string): Pane {
    return restored.current.get(id) ?? { kind: 'message', id };
  }

  function openMessage(id: string, toHeading = true): void {
    leaveWriting();
    remember(`row:${id}`);
    leaveCard();
    setPane(conversationPane(id));
    if (toHeading) focus('heading');
  }

  function openAutomaticSend(row: AutomaticSendRow, toHeading = true): void {
    leaveWriting();
    remember(`row:${sentKey(row)}`);
    leaveCard();
    setPane({ kind: 'sent', row });
    if (toHeading) focus('heading');
  }

  /** Mark as done, then on to the next conversation in Needs you, or the list's title with none left. */
  function markedDone(key: string): void {
    const needs = order.filter((id) =>
      isPersonKey(id)
        ? personList.some((row) => row.key === id && row.section === 'needsYou')
        : manyRows.get(`message:${id}`)?.section === 'needsYou',
    );
    const rowId = key.startsWith('message:') ? key.slice('message:'.length) : key;
    const at = needs.indexOf(rowId);
    const rest = needs.filter((one) => one !== rowId);
    const next = rest[at] ?? rest[at - 1] ?? null;

    say(t('eventMessages.doneSaid'));
    again();
    focus(next == null ? 'title' : `row:${next}`);
  }

  const onKey = useEffectEvent((key: globalThis.KeyboardEvent) => {
    if (key.defaultPrevented) return;
    const overlay =
      document.querySelector(
        '.desk-layers > *, [role="menu"], [role="listbox"], [role="dialog"]',
      ) != null;
    const asked = singleKeyOf(key, { on: keys, overlay, manage });

    if (asked == null) return;
    const active = document.activeElement;
    const inList = listBody.current?.contains(active) === true;
    const inMessages = root.current?.contains(active) === true;

    if (asked === 'next' || asked === 'previous') {
      if (!inList || list !== 'loaded') return;
      key.preventDefault();
      const here =
        active instanceof HTMLElement
          ? (active.closest<HTMLElement>('[data-row]')?.dataset.row ?? null)
          : null;
      const next = stepRow(order, here, asked);

      if (next == null) return;
      if (isPersonKey(next)) openPerson(next, false);
      else if (next.startsWith('automatic:')) {
        const row = automaticSends.find((one) => sentKey(one) === next);
        if (row) openAutomaticSend(row, false);
      } else {
        openMessage(next, false);
      }
      focus(`row:${next}`);
    } else if (asked === 'done' && (inList || inMessages)) {
      const action = root.current?.querySelector<HTMLButtonElement>(
        '.mg-pane button[aria-keyshortcuts="E"]:enabled',
      );

      if (action != null) {
        key.preventDefault();
        action.click();
      }
    } else if (asked === 'reply' && closed == null && pane.kind === 'conversation') {
      if (pane.key.startsWith('sender:')) return;
      key.preventDefault();
      focus('answer');
    } else if (asked === 'new' && closed == null) {
      key.preventDefault();
      startNew();
    }
  });

  useEffect(() => {
    const listen = (key: globalThis.KeyboardEvent) => onKey(key);

    document.addEventListener('keydown', listen);

    return () => document.removeEventListener('keydown', listen);
  }, []);

  function turnKeys(on: boolean): void {
    setSingleKeysOn(on);
    setKeys(on);
    setKeysSaid(on ? '' : t('eventMessages.keysOff'));
    focus(on ? 'keys-off' : 'keys-on');
  }

  function composer(
    first: Extract<Pane, { kind: 'compose' }>,
    end?: HTMLElement | null,
    onCover?: (covered: boolean) => void,
    followCount?: number,
    cancelHeld?: () => boolean,
    followChip?: string,
  ): ReactNode {
    const follows = first.follows?.id;
    const isOpen = () => visible.current === first;

    return (
      <ComposePane
        key={`compose${first.seed ?? ''}`}
        desk={desk}
        first={first}
        followCount={followCount}
        followChip={followChip}
        onWords={first === pane && !automatic ? rememberWords : undefined}
        cancelHeld={cancelHeld}
        end={end}
        onCover={onCover}
        onWho={first === activeNew ? setDraftTo : undefined}
        onPicks={
          first.kind === 'compose' && first.picks != null
            ? leaveForPicks.bind(null, first, first.picks)
            : undefined
        }
        onBook={first === activeNew ? setDraftBook : undefined}
        onRequest={(input, key, who) => {
          if (follows == null && input.goes === 'countdown') {
            setKeptNews((was) => [
              { pane: first, key, who, failed: false },
              ...was.filter((one) => one.pane !== first),
            ]);
          }
          return cancelledChecks.current.get(follows ?? '') ?? 0;
        }}
        onFollowRefused={(body, words, channels) => {
          if (follows == null) return;
          const kept = { ...first, body, channels, fromFollowUpRefusal: true } as const;
          restored.current.set(follows, kept);
          setFollowUpReads((was) => ({
            ask: was.ask + 1,
            refusedFollowUps: new Map(was.refusedFollowUps).set(follows, {
              body,
              words,
              readAfter: was.ask,
            }),
          }));
          if (isOpen()) {
            setPane((was) => (was === first ? kept : was));
            focus('follow-refused');
          }
        }}
        onFailure={(input, key, version, error) => {
          if (follows == null && input.goes === 'countdown') {
            setKeptNews((was) =>
              was.map((one) => (one.key === key ? { ...one, failed: true } : one)),
            );
            return false;
          }
          if (follows != null && (cancelledChecks.current.get(follows) ?? 0) !== version) {
            setFailedFollowUps((was) => [
              ...was,
              {
                input,
                key,
                offline: !(error instanceof ApiError),
                waiting: false,
              },
            ]);
            return true;
          }
          return !isOpen();
        }}
        onSent={(draft, key) => {
          if (follows == null) setKeptNews((was) => was.filter((one) => one.key !== key));
          if (follows == null) sentNew.current.set(draft.id, draft);
          else {
            sent.current = draft;
            setLastFollowUp(draft);
          }
          say(t('eventMessages.sendingIn', { count: 10 }));
          heard(draft.known);
          if (follows != null && (isOpen() || restored.current.get(follows) === first))
            restored.current.delete(follows);
          if (isOpen()) {
            setPane(
              follows == null
                ? { kind: 'message', id: draft.id }
                : { kind: 'message', id: follows, sent: draft.id },
            );
            focus('cancel');
          }
          again();
        }}
        onScheduled={(id, at, known) => {
          if (follows == null) setKeptNews((was) => was.filter((one) => one.pane !== first));
          setMissed(new Map());
          say(
            t('eventMessages.scheduledSaid', {
              date: formatEventDate(at, event.timeZone, currentLocale(), false),
              time: formatEventClock(at, event.timeZone, currentLocale()),
            }),
          );
          heard(known);
          if (follows != null && (isOpen() || restored.current.get(follows) === first))
            restored.current.delete(follows);
          if (isOpen()) {
            setPane(
              follows == null
                ? { kind: 'message', id }
                : { kind: 'message', id: follows, sent: id },
            );
            focus('heading');
          }
          again();
        }}
      />
    );
  }

  return (
    <MessagesFrame
      root={root}
      listBody={listBody}
      open={open}
      onBack={automatic || pane.kind !== 'reached' ? backToList : undefined}
      actions={
        manage && (
          <button
            type="button"
            className="mg-new"
            aria-keyshortcuts={keys && closed == null ? 'C' : undefined}
            aria-describedby={desk.whyOff}
            onClick={startNew}
            data-focus="new"
            {...offButton(closed != null)}
          >
            <Glyph name="plus" size={18} weight={2.4} />
            {t('eventMessages.new')}
          </button>
        )
      }
      notice={desk.whyOffWords != null && <WhyNot id={whyId} words={desk.whyOffWords} />}
      moved={movedOn ? null : moved}
      banners={
        <CreditsBanners
          warnings={card.kind === 'loaded' ? (card.card.creditsWarnings ?? []) : []}
          loaded={card.kind === 'loaded'}
          event={event}
          billing={billing}
        />
      }
      list={
        <>
          <UntoldBanner
            untold={told.untold}
            tellRef={tellButton}
            onTell={() => setTelling(true)}
            onDismiss={() =>
              void api.dismissChanges(event.id).then(() => {
                told.clear();
                say(t('tellGuests.dismissed'));
                focus('title');
              })
            }
          />
          {telling && (
            <TellSheet
              eventId={event.id}
              timeZone={event.timeZone}
              onClose={(said, submitted, sent) => {
                const opener = tellButton.current;
                setTelling(false);
                void told.reload().then((next) => {
                  if (submitted && !sent && next?.items.length === 0 && stillHeld(opener))
                    focus('title');
                });
                if (said != null) {
                  say(said, sent ? () => focus('title') : undefined);
                  again();
                }
              }}
            />
          )}
          <AutomaticRow
            eventId={event.id}
            line={automaticLine(card, t)}
            on={automatic}
            onOpen={() => {
              leaveWriting();
              setPane({ kind: 'idle' });
              remember('row:automatic');
              setAsking(null);
              focus('automatic');
            }}
          />
          {held.length > 0 && (
            <HeldRow
              eventId={event.id}
              held={held}
              on={lit === 'held'}
              onOpen={() => {
                leaveWriting();
                remember('row:held');
                leaveCard();
                setPane({ kind: 'held' });
                focus('heading');
              }}
            />
          )}
          {list === 'loading' ? (
            <ListBones words={t('eventMessages.loading')} />
          ) : list === 'failed' ? (
            <NotLoaded
              focus="list-again"
              onAgain={() => {
                handOver(
                  () => root.current?.querySelector<HTMLElement>('[data-focus="title"]') ?? null,
                );
                reload();
              }}
            />
          ) : nothing && drafts.length === 0 ? (
            <div className="mg-empty">
              <h2>{t('eventMessages.noneYet')}</h2>
              <p>{t('eventMessages.noneLine')}</p>
            </div>
          ) : (
            <Rows
              eventId={event.id}
              timeZone={event.timeZone}
              focus={focus}
              conversations={conversations}
              people={personList}
              manyRows={manyRows}
              onPerson={openPerson}
              automatic={automaticSends}
              cancels={cancels}
              drafts={drafts}
              onDraft={(id) => {
                if (drafts.find((row) => row.id === id)?.active) {
                  focus('body');
                  return;
                }
                const pending = keptNews.find((one) => `pending:${one.key}` === id);
                if (pending != null) openKeptNew(pending);
                else {
                  const waiting = waitingNews.find((one) => `draft:${one.id}` === id);
                  if (waiting != null) openWaitingNew(waiting);
                }
              }}
              lit={lit}
              onOpen={openMessage}
              onSent={openAutomaticSend}
            />
          )}
        </>
      }
      foot={<KeysFoot on={keys} manage={manage} said={keysSaid} onTurn={turnKeys} />}
      pane={
        <>
          {newPanes.map((first) => (
            <div
              key={first.seed ?? 0}
              data-focus-pane={String(first.seed ?? 0)}
              hidden={first !== activeNew}
              className={first === activeNew ? 'mg-new-pane' : undefined}
            >
              {composer(first)}
            </div>
          ))}
          {automatic ? (
            <AutomaticCard
              eventId={event.id}
              load={card}
              manage={manage}
              whyId={cardWhyId}
              asking={asking}
              onPress={pressRow}
              onPressTexts={pressTexts}
              onPressWhatsApp={pressWhatsApp}
              whatsAppWorking={whatsAppWorking}
              onKeep={() => {
                if (asking != null) focus(`switch:${asking}`);
                setAsking(null);
              }}
              onTurnOff={() => {
                if (asking != null) switchRow(asking, false);
                setAsking(null);
              }}
              onAgain={() => {
                cardRetried.current = true;
                again();
              }}
            />
          ) : pane.kind === 'compose' && pane.invite === true ? (
            <InviteCompose
              key="invite"
              desk={desk}
              first={pane}
              onWho={setDraftTo}
              onSent={(draft) => {
                sent.current = draft;
                heard(draft.known);
                say(t('eventMessages.sendingIn', { count: 10 }));
                if (seed.current === composerSeed) {
                  setPane({ kind: 'message', id: draft.id, greets: draft.greets ?? null });
                  focus('cancel');
                }
                again();
              }}
            />
          ) : pane.kind === 'conversation' ? (
            <ConversationPane
              key={pane.key}
              desk={{
                eventId: event.id,
                organisationId: event.organisationId,
                timeZone: event.timeZone,
                manage,
                whyOffWords: desk.whyOffWords,
                keys,
                guests: desk.guests,
                focus,
                say,
              }}
              conversationKey={pane.key}
              waiting={personList.some((row) => row.key === pane.key && row.section === 'needsYou')}
              ask={ask}
              onChanged={again}
              onDone={markedDone}
              onMatched={(key) => {
                again();
                setPane({ kind: 'conversation', key });
                focus('heading');
              }}
            />
          ) : activeNew != null ? null : conversation != null ? (
            <MessagePane
              key={conversation}
              desk={desk}
              ids={idsOf(
                conversations
                  .find((one) => one.id === conversation)
                  ?.messages.map((one) => one.id) ?? [conversation],
                pane.kind === 'message'
                  ? pane.sent
                  : lastFollowUp?.follows?.id === conversation
                    ? lastFollowUp.id
                    : undefined,
                [
                  ...[...cancels].map(([id, one]) => [id, one.message.follows] as const),
                  ...retriedFollowUps,
                ].flatMap(([id, follows]) =>
                  follows === conversation && !gone.has(id) ? [id] : [],
                ),
              )}
              mark={manyRows.get(`message:${conversation}`)}
              keys={keys}
              onMarked={(row, done) => {
                if (done) markedDone(row.key);
                else {
                  again();
                  focus('heading');
                }
              }}
              ask={ask}
              stream={stream}
              failed={failedFollowUps.filter((one) => one.input.follows === conversation)}
              onRetry={retryFollowUp}
              onRead={heard}
              greets={pane.kind === 'message' ? (pane.greets ?? null) : null}
              onWho={(id) => {
                leaveWriting();
                setPane({ kind: 'reached', id, of: conversation });
                focus('heading');
              }}
              onCancelled={(message) => putBack(message)}
              onFollow={(who, body, count) => {
                setPane({
                  kind: 'compose',
                  who,
                  openTo: false,
                  body,
                  follows: { id: conversation, count },
                });
                focus('body');
              }}
              kept={
                pane.kind === 'compose' && pane.follows?.id === conversation ? pane.body : undefined
              }
              followRefusal={refusedFollowUps.get(conversation)}
              follow={
                pane.kind === 'compose'
                  ? (end, onCover, count, cancelHeld, followChip) =>
                      composer(pane, end, onCover, count, cancelHeld, followChip)
                  : undefined
              }
              resend={
                pane.kind === 'message' && pane.resend != null ? (
                  <ResendCard
                    event={event}
                    messageId={pane.resend.id}
                    ticked={pane.resend.channels}
                    whyOff={desk.whyOff}
                    focus={focus}
                    onBack={() => {
                      setPane({
                        kind: 'reached',
                        id: pane.resend?.id ?? conversation,
                        of: conversation,
                      });
                      focus('resend');
                    }}
                    onSent={(people) => {
                      say(t('eventMessages.queued', { count: people }));
                      again();
                      if (visible.current !== pane) return;
                      setPane(conversationPane(conversation));
                      focus('heading');
                    }}
                    onStopped={() => {
                      setPane({
                        kind: 'reached',
                        id: pane.resend?.id ?? conversation,
                        of: conversation,
                        stopped: true,
                      });
                      focus(STOPPED_FOCUS);
                    }}
                  />
                ) : undefined
              }
            />
          ) : pane.kind === 'sent' ? (
            <AutomaticSentPane
              key={pane.row.id}
              desk={desk}
              event={event}
              row={pane.row}
              ask={ask}
            />
          ) : pane.kind === 'held' ? (
            <HeldPane
              event={event}
              held={held}
              titleOf={(one) => heldTitle(one, messagesRead.found?.messages ?? [], t)}
            />
          ) : pane.kind === 'reached' ? (
            <ReachedPane
              key={pane.id}
              desk={desk}
              id={pane.id}
              ask={ask}
              stopped={pane.stopped === true}
              onBack={() => {
                setPane(conversationPane(pane.of));
                focus('heading');
              }}
              onResend={(channels) => {
                setPane({ kind: 'message', id: pane.of, resend: { id: pane.id, channels } });
                focus('check');
              }}
            />
          ) : list === 'loading' ? (
            <Bones bubbles={4} />
          ) : (
            <Idle
              desk={desk}
              empty={nothing}
              onWrite={(openTo, body) => {
                setPane({
                  kind: 'compose',
                  who: { kind: 'all' },
                  openTo,
                  body,
                  follows: null,
                  seed: ++seed.current,
                });
                if (!openTo) focus('body');
              }}
            />
          )}
        </>
      }
    >
      <p className="desk-unseen" role="status">
        {said}
      </p>
    </MessagesFrame>
  );
}

function GroupMark({ size = 40 }: { size?: 40 | 44 }) {
  return (
    <span className={`mg-group today-cover is-${size}`} aria-hidden="true">
      <Glyph name="group" size={size / 2} weight={2.1} />
    </span>
  );
}

/** Automatic messages' lead: the group tile on the event's cover, with a clock where the group mark sits (sc-3974). */
function ClockMark({ eventId, size = 40 }: { eventId: string; size?: 40 | 44 }) {
  return (
    <span className={`mg-group today-cover is-${meshFor(eventId)} is-${size}`} aria-hidden="true">
      <Glyph name="clock" size={size / 2} weight={2.1} />
    </span>
  );
}

function sentKey(send: Pick<AutomaticSendRow, 'name' | 'id'>): string {
  return `automatic:${send.name}:${send.id}`;
}

function automaticName(name: AutomaticSendRow['name'], t: TFunction): string {
  return name === 'beforeYouCome'
    ? t('eventMessages.automatic.before')
    : t('eventMessages.automatic.reminders');
}

function sentTitle(name: AutomaticSendRow['name'], t: TFunction): string {
  return t('eventMessages.automatic.sentTitle', { name: automaticName(name, t) });
}

/** When an automatic send went, in the event's own time, as its time on the card is. */
function sentWhen(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));
}

/** A message's day and time in the event's zone, as the day line above it is (sc-125897). */
function whenWords(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));
}

/** A time on Who it reached: alone today, with its day and date on an earlier day, in the event's zone. */
function reachWhen(at: string, now: Date, timeZone: string): string {
  return wallDay(at, timeZone) === wallDay(now, timeZone)
    ? timeWords(at, timeZone)
    : sentWhen(at, timeZone);
}

function timeWords(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));
}

function audienceWords(
  message: Pick<GuestMessageSummary, 'audience' | 'conditions'> &
    Partial<Pick<GuestMessageSummary, 'kind' | 'changeAudience'>>,
  t: TFunction,
): string {
  if (message.kind === 'change') return changeAudienceWords(message.changeAudience, t);
  if (message.audience === 'all') return t('eventMessages.toAll');

  if (message.audience !== 'conditions') return t('eventMessages.toChosen');

  const conditions = message.conditions ?? [];

  return t('eventMessages.toAudience', {
    audience: `${t('eventMessages.guestsWho')} ${conditionsWords(conditions.map(asCondition), groupsOf(null, conditions), t)}`,
  });
}

function titleOf(
  message: Pick<GuestMessageSummary, 'subject' | 'firstLine' | 'kind' | 'changes'>,
  t: TFunction,
): string {
  if (message.kind === 'invitation') return t('eventMessages.invite.title');
  if (message.kind === 'change') return changeTitle(message.changes ?? [], t);

  return message.subject?.trim()
    ? guestMessageTitle(message)
    : shortTitle(plainWords(t, message.firstLine));
}

/** Change · {what}, or Change · {n} changes for several (sc-4330). */
function changeTitle(changes: readonly ChangeKind[], t: TFunction): string {
  const [only] = changes;

  return changes.length === 1 && only != null
    ? t('tellGuests.changeOne', { what: t(tellItemKey(only)) })
    : t('tellGuests.changeMany', { count: changes.length });
}

type Conversation = MessageConversation<GuestMessageRow>;

/** A message whose Cancel is on its way or open keeps its row, whatever the list's own read holds: counting down when the list has dropped it, then as it was sent, until a read has it as sent. */
function withCancels(
  rows: GuestMessageRow[],
  cancels: OpenCancels,
  asked: ReadonlyMap<string, GuestMessageDetails>,
): GuestMessageRow[] {
  const listed = new Map(rows.map((row) => [row.id, row.state]));
  const open = [...cancels].flatMap(([id, one]) => {
    const past = pastCountdown(one);
    if (past == null) return listed.has(id) ? [] : [one.message];

    return !isUnconfirmed(one) && listed.get(id) === 'sent' ? [] : [past];
  });
  const waiting = [...asked.values()].filter(({ id }) => !listed.has(id) && !cancels.has(id));

  return withMessages(rows, [...waiting, ...open]);
}

type PersonRow = Exclude<ConversationRow, { kind: 'message' }>;

function conversationSection(conversation: Conversation, row: MessageConversationRow | undefined) {
  const section = listSection(conversation.messages.at(-1));

  return section === 'done' &&
    (row?.section === 'needsYou' || changeNotReached(conversation, row) > 0)
    ? 'needs'
    : section;
}

function changeNotReached(
  { messages: [first] }: Conversation,
  row: MessageConversationRow | undefined,
): number {
  return first?.kind === 'change' && first.state === 'sent' && row?.done == null
    ? (row?.notReached ?? first.deliveries - first.reached)
    : 0;
}

/** Every row's key in the order the list shows them, for J and K: what is sending, Needs you, Scheduled, then Done. */
function rowOrder(
  conversations: readonly Conversation[],
  automatic: readonly AutomaticSendRow[],
  people: readonly PersonRow[],
  manyRows: ReadonlyMap<string, MessageConversationRow>,
): string[] {
  const latest = (one: Conversation) => one.messages[one.messages.length - 1] ?? one.messages[0];
  const sectionOf = (one: Conversation) =>
    conversationSection(one, manyRows.get(`message:${one.id}`));
  const keyOf = (item: ListItem<Conversation>) =>
    item.kind === 'automatic' ? sentKey(item.row) : item.conversation.id;
  const byTime = (items: { at: string; key: string }[]) =>
    items.sort((one, other) => Date.parse(other.at) - Date.parse(one.at)).map((one) => one.key);
  const sending = newestFirst(
    conversations.filter((one) => sectionOf(one) === 'sending'),
    automatic.filter((one) => one.sending),
  ).map(keyOf);
  const needs = byTime([
    ...people
      .filter((one) => one.section === 'needsYou')
      .map((one) => ({ at: one.at, key: one.key })),
    ...conversations
      .filter((one) => sectionOf(one) === 'needs')
      .map((one) => ({ at: latest(one)?.sentAt ?? '', key: one.id })),
  ]);
  const scheduled = conversations
    .filter((one) => sectionOf(one) === 'scheduled')
    .sort((one, other) => (latest(other)?.goesAt ?? '').localeCompare(latest(one)?.goesAt ?? ''))
    .map((one) => one.id);
  const done = byTime([
    ...newestFirst(
      conversations.filter((one) => sectionOf(one) === 'done'),
      automatic.filter((one) => !one.sending),
    ).map((item) => ({
      at: manyRows.get(`message:${keyOf(item)}`)?.done?.at ?? item.at,
      key: keyOf(item),
    })),
    ...people.filter((one) => one.section === 'done').map((one) => ({ at: one.at, key: one.key })),
  ]);

  return [...sending, ...needs, ...scheduled, ...done];
}

/** The list's foot: the single-key shortcuts, and Turn off, or with them off the sentence and Turn on (WCAG 2.2 SC 2.1.4). */
function KeysFoot({
  on,
  manage,
  said,
  onTurn,
}: {
  on: boolean;
  manage: boolean;
  said: string;
  onTurn: (on: boolean) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="mg-keys">
      {on ? (
        <>
          <p className="mg-keys-list" aria-hidden="true">
            <span>
              <kbd>J</kbd>
              <kbd>K</kbd>
              {t('eventMessages.keysMove')}
            </span>
            {manage && (
              <>
                <span>
                  <kbd>E</kbd>
                  {t('eventMessages.markAsDone')}
                </span>
                <span>
                  <kbd>R</kbd>
                  {t('eventMessages.keysReply')}
                </span>
                <span>
                  <kbd>C</kbd>
                  {t('eventMessages.new')}
                </span>
              </>
            )}
          </p>
          <button
            type="button"
            className="desk-text mg-keys-turn"
            aria-label={t('eventMessages.keysTurnOffName')}
            data-focus="keys-off"
            onClick={() => onTurn(false)}
          >
            {t('eventMessages.keysTurnOff')}
          </button>
        </>
      ) : (
        <>
          <p className="mg-keys-list">{t('eventMessages.keysOff')}</p>
          <button
            type="button"
            className="desk-text mg-keys-turn"
            aria-label={t('eventMessages.keysTurnOnName')}
            data-focus="keys-on"
            onClick={() => onTurn(true)}
          >
            {t('eventMessages.keysTurnOn')}
          </button>
        </>
      )}
      <p className="desk-unseen" role="status">
        {said}
      </p>
    </div>
  );
}

type EndedTag = { kind: 'notyet' | 'ended'; word: string };

/** "Thu, Nov 5, 09:00": a scheduled message's time, in the event's zone. */
function goesWords(at: string, timeZone: string): string {
  return formatEventMoment(at, timeZone, currentLocale());
}

/** A row for a message that is Scheduled, or ended without going (sc-3963), as the demo's schedRow and nobodyDue have it; null for a sent one. */
function endedRow(
  message: GuestMessageSummary,
  audience: string,
  timeZone: string,
  t: TFunction,
): { line: string; when: string; tag: EndedTag | null } | null {
  const goes = message.goesAt == null ? '' : goesWords(message.goesAt, timeZone);
  const ended =
    message.endedAt == null ? '' : formatEventClock(message.endedAt, timeZone, currentLocale());

  switch (message.state) {
    case 'scheduled':
      return {
        line: `${audience} · ${goes}`,
        when: '',
        tag: { kind: 'notyet', word: t('eventMessages.scheduled') },
      };
    case 'too_late':
      return {
        line: `${audience} · ${goes}`,
        when: '',
        tag: { kind: 'ended', word: t('eventMessages.notSentTooLate') },
      };
    case 'cancelled':
      if (message.reason === 'messages_stopped')
        return {
          line: `${audience} · ${goes}`,
          when: '',
          tag: { kind: 'ended', word: t('messagesStopped.rowStatus') },
        };
      return {
        line: t('eventMessages.cancelledByRow', {
          name: message.cancelledBy ?? t('eventMessages.soirely'),
          time: ended,
        }),
        when: ended,
        tag: { kind: 'ended', word: t('eventMessages.cancelledTag') },
      };
    case 'nobody_matched':
      return {
        line: `${t('eventMessages.nobodyDueRow', { time: ended })} · ${t('eventMessages.sentNothing')}`,
        when:
          message.goesAt == null
            ? ''
            : formatEventDate(message.goesAt, timeZone, currentLocale(), false),
        tag: null,
      };
    default:
      return null;
  }
}

function RowTag({ tag }: { tag: EndedTag }) {
  return tag.kind === 'ended' ? (
    <Tag kind="ended" word={tag.word} />
  ) : (
    <span className="desk-tag mg-tag">
      <span className="mg-tag-ring" aria-hidden="true" />
      {tag.word}
    </span>
  );
}

/** The new message being written, at the top of the list and lit, as the demo has it until it is sent. */
type DraftRow = {
  id: string;
  title: string;
  line: string;
  when: string;
  active: boolean;
  tag: EndedTag | null;
};

function Rows({
  eventId,
  timeZone,
  focus,
  conversations,
  people,
  manyRows,
  onPerson,
  automatic,
  cancels,
  drafts,
  onDraft,
  lit,
  onOpen,
  onSent,
}: {
  eventId: string;
  timeZone: string;
  focus: ReturnType<typeof useDeskFocus>['focus'];
  conversations: readonly Conversation[];
  people: readonly PersonRow[];
  manyRows: ReadonlyMap<string, MessageConversationRow>;
  onPerson: (key: string) => void;
  automatic: readonly AutomaticSendRow[];
  cancels: OpenCancels;
  drafts: readonly DraftRow[];
  onDraft: (id: string) => void;
  lit: string | null;
  onOpen: (id: string) => void;
  onSent: (row: AutomaticSendRow) => void;
}) {
  const { t } = useTranslation();
  const now = useServerNow();
  const removedFocus = useRef<string | null>(null);
  const trackRow = useCallback((button: HTMLButtonElement | null) => {
    if (button == null) return;
    return () => {
      if (button === document.activeElement) removedFocus.current = button.dataset.focus ?? null;
    };
  }, []);

  useLayoutEffect(() => {
    const key = removedFocus.current;
    removedFocus.current = null;
    if (key != null && document.activeElement === document.body)
      focus(key, { stay: true, onlyIfBodyFocused: true });
  });

  const latest = (one: Conversation) => one.messages[one.messages.length - 1] ?? one.messages[0];
  const sectionOf = (one: Conversation) =>
    conversationSection(one, manyRows.get(`message:${one.id}`));
  useNow(conversations.some((one) => latest(one)?.state === 'countdown'));
  const sending = newestFirst(
    conversations.filter((one) => sectionOf(one) === 'sending'),
    automatic.filter((one) => one.sending),
  );
  const scheduled = conversations
    .filter((one) => sectionOf(one) === 'scheduled')
    .sort((one, other) => (latest(other)?.goesAt ?? '').localeCompare(latest(one)?.goesAt ?? ''));
  const done = newestFirst(
    conversations.filter((one) => sectionOf(one) === 'done'),
    automatic.filter((one) => !one.sending),
  );
  const needs = [
    ...people
      .filter((one) => one.section === 'needsYou')
      .map((one) => ({ at: one.at, node: () => personRow(one) })),
    ...conversations
      .filter((one) => sectionOf(one) === 'needs')
      .map((one) => ({ at: latest(one)?.sentAt ?? '', node: () => row(one) })),
  ].sort((one, other) => Date.parse(other.at) - Date.parse(one.at));
  const doneItems = [
    ...done.map((item) => ({
      at:
        item.kind === 'conversation'
          ? (manyRows.get(`message:${item.conversation.id}`)?.done?.at ?? item.at)
          : item.at,
      node: () => (item.kind === 'automatic' ? sentRow(item.row) : row(item.conversation)),
    })),
    ...people
      .filter((one) => one.section === 'done')
      .map((one) => ({ at: one.at, node: () => personRow(one) })),
  ].sort((one, other) => Date.parse(other.at) - Date.parse(one.at));

  const personRow = (person: PersonRow) => {
    const on = person.key === lit;
    const { title, line, tag } = personRowWords(person, t);
    const when = rowWhen(person.at, now, currentLocale(), timeZone);
    const unread = person.section === 'needsYou';
    const initials = person.kind === 'guest' ? initialsOf(person.name) : '?';

    return (
      <li key={person.key}>
        <button
          type="button"
          className={on ? 'mg-row is-on' : 'mg-row'}
          aria-label={[title, line, when, tag]
            .filter((part) => part != null && part !== '')
            .join(', ')}
          aria-current={on ? 'true' : undefined}
          data-row={person.key}
          data-focus={`row:${person.key}`}
          onClick={() => onPerson(person.key)}
        >
          <span
            className={unread ? 'mg-avatar is-40 is-unread' : 'mg-avatar is-40'}
            aria-hidden="true"
          >
            {initials || <Glyph name="user" size={20} weight={2.1} />}
          </span>
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className={unread ? 'desk-row-name is-unread' : 'desk-row-name'}>{title}</span>
              {tag != null && <RowTag tag={{ kind: 'notyet', word: tag }} />}
            </span>
            <span className="desk-row-line">{line}</span>
          </span>
          <span className="mg-when">{when}</span>
        </button>
      </li>
    );
  };

  const row = (conversation: Conversation) => {
    const first = conversation.messages[0];
    const message = latest(conversation);
    if (first == null || message == null) return null;
    const on = conversation.id === lit;
    const title = titleOf(first, t);
    const ended = endedRow(message, audienceWords(first, t), timeZone, t);
    const followUp = followUpBusy(conversation) ? [t('eventMessages.followUp')] : [];
    const channels =
      first.kind === 'change'
        ? channelsWords(first.channels, t, HEAD_CHANNEL_KEY).map((channels) =>
            t('eventMessages.rowToldBy', { count: first.people ?? first.deliveries, channels }),
          )
        : channelsWords(message.channels, t);
    const line =
      ended?.line ??
      (isUnconfirmed(cancels.get(message.id))
        ? [...followUp, t('eventMessages.cancelUnconfirmed')].join(' · ')
        : null) ??
      (message.state === 'countdown' && message.sendsAt != null && countdownReads(message) > 0
        ? [...followUp, t('eventMessages.sendingIn', { count: countdownReads(message) })].join(
            ' · ',
          )
        : null) ??
      [
        ...followUp,
        audienceWords(first, t),
        message.sentBy,
        ...channels,
        message.state === 'countdown' || (message.sending && message.deliveries === 0)
          ? t('eventMessages.sending')
          : message.noRecipientsLeft
            ? t('eventMessages.noRecipientsLeft')
            : t(message.sending ? 'eventMessages.reachedSoFar' : 'eventMessages.reached', {
                count: message.reached,
                total: message.deliveries,
              }),
      ]
        .filter(Boolean)
        .join(' · ');
    const when = ended?.when ?? rowWhen(message.sentAt, now, currentLocale(), timeZone);
    const inboxRow = manyRows.get(`message:${conversation.id}`);
    const missedChange =
      sectionOf(conversation) === 'needs' ? changeNotReached(conversation, inboxRow) : 0;
    const missed = inboxRow?.notReached ?? 0;
    const reachTag =
      missedChange > 0
        ? t('eventMessages.who.notReached', { count: missedChange })
        : ended?.tag == null && missed > 0
          ? t('eventMessages.notReachedTag', { count: missed })
          : null;
    const tag = ended?.tag;

    return (
      <li key={conversation.id}>
        <button
          ref={trackRow}
          type="button"
          className={on ? 'mg-row is-on' : 'mg-row'}
          aria-label={[title, line, when, tag?.word, reachTag]
            .filter((part) => part != null && part !== '')
            .join(', ')}
          aria-current={on ? 'true' : undefined}
          data-row={conversation.id}
          data-focus={`row:${conversation.id}`}
          onClick={() => onOpen(conversation.id)}
        >
          <GroupMark />
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className="desk-row-name">{title}</span>
              {tag != null && <RowTag tag={tag} />}
              {reachTag != null && <Tag kind="waiting" word={reachTag} />}
            </span>
            <span className="desk-row-line">{line}</span>
          </span>
          {when !== '' && <span className="mg-when">{when}</span>}
        </button>
      </li>
    );
  };

  const sentRow = (send: AutomaticSendRow) => {
    const key = sentKey(send);
    const on = key === lit;
    const title = sentTitle(send.name, t);
    const line = [
      ...channelsWords(send.channels, t),
      send.sending
        ? t('eventMessages.sending')
        : t('eventMessages.reached', { count: send.reached, total: send.deliveries }),
    ].join(' · ');
    const when = rowWhen(send.sentAt, now, currentLocale(), timeZone);

    return (
      <li key={key}>
        <button
          type="button"
          className={on ? 'mg-row is-on' : 'mg-row'}
          aria-label={[title, line, when].join(', ')}
          aria-current={on ? 'true' : undefined}
          data-row={key}
          data-focus={`row:${key}`}
          onClick={() => onSent(send)}
        >
          <ClockMark eventId={eventId} />
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className="desk-row-name">{title}</span>
            </span>
            <span className="desk-row-line">{line}</span>
          </span>
          <span className="mg-when">{when}</span>
        </button>
      </li>
    );
  };

  return (
    <>
      {drafts.length > 0 && (
        <ul className="mg-rows">
          {drafts.map((draft) => (
            <li key={draft.id}>
              <button
                type="button"
                className={draft.active ? 'mg-row is-on' : 'mg-row'}
                aria-label={[draft.title, draft.line, draft.when, draft.tag?.word]
                  .filter(Boolean)
                  .join(', ')}
                aria-current={draft.active ? 'true' : undefined}
                data-focus={draft.id}
                onClick={() => onDraft(draft.id)}
              >
                <GroupMark />
                <span className="desk-row-words">
                  <span className="desk-row-title">
                    <span className="desk-row-name">{draft.title}</span>
                    {draft.tag != null && <RowTag tag={draft.tag} />}
                  </span>
                  <span className="desk-row-line">{draft.line}</span>
                </span>
                <span className="mg-when">{draft.when}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sending.length > 0 && (
        <ul className="mg-rows">
          {sending.map((item) =>
            item.kind === 'automatic' ? sentRow(item.row) : row(item.conversation),
          )}
        </ul>
      )}
      {needs.length > 0 && (
        <section className="mg-section" aria-label={t('eventMessages.needsYou')}>
          <h2 className="mg-section-head">
            {t('eventMessages.needsYou')}
            <span className="mg-section-count">
              {' '}
              · {numberFormat(currentLocale()).format(needs.length)}
            </span>
          </h2>
          <ul className="mg-rows">{needs.map((item) => item.node())}</ul>
        </section>
      )}
      {scheduled.length > 0 && (
        <section className="mg-section" aria-label={t('eventMessages.scheduled')}>
          <h2 className="mg-section-head">
            {t('eventMessages.scheduled')}
            <span className="mg-section-count">
              {' '}
              · {numberFormat(currentLocale()).format(scheduled.length)}
            </span>
          </h2>
          <ul className="mg-rows">{scheduled.map(row)}</ul>
        </section>
      )}
      {doneItems.length > 0 && (
        <section className="mg-section" aria-label={t('eventMessages.doneHeading')}>
          <h2 className="mg-section-head">{t('eventMessages.doneHeading')}</h2>
          <ul className="mg-rows">{doneItems.map((item) => item.node())}</ul>
        </section>
      )}
    </>
  );
}

function Idle({
  desk,
  empty,
  onWrite,
}: {
  desk: Desk;
  empty: boolean;
  onWrite: (openTo: boolean, body: string) => void;
}) {
  const { t } = useTranslation();
  const line = empty
    ? t('eventMessages.noneLine')
    : desk.whyOff == null
      ? t('eventMessages.pickOne')
      : t('eventMessages.pickOneClosed');

  return (
    <div className="mg-in is-idle">
      <BellRow>
        <h2 className="desk-unseen">{t('eventMessages.newMessage')}</h2>
      </BellRow>
      <p className="mg-idle-line">{line}</p>
      <MiniComposer
        desk={desk}
        chip={allGuestsChip(t, desk.guestReadFailed ? null : desk.guests)}
        placeholder={t('eventMessages.writeToGuests')}
        onWrite={onWrite}
      />
    </div>
  );
}

function allGuestsChip(t: TFunction, guests: readonly PickableGuest[] | null): string {
  return guests == null
    ? t('eventMessages.allGuests')
    : `${t('eventMessages.allGuests')} · ${numberFormat(currentLocale()).format(guests.length)}`;
}

/** The composer waiting at the foot, or without messages.manage the reason nobody can write: its To, or for a follow-up the line saying who it goes to (ux, #93147), and a field that opens the full composer on the first key and keeps it. */
function MiniComposer({
  desk,
  chip,
  lockedChip,
  placeholder,
  follows,
  kept,
  refusal,
  onWrite,
}: {
  desk: Desk;
  chip: string;
  lockedChip?: string | undefined;
  placeholder: string;
  follows?: number;
  kept?: string | undefined;
  refusal?: string | undefined;
  onWrite: (openTo: boolean, body: string) => void;
}) {
  const { t } = useTranslation();
  const nobodyId = useId();
  const nobody = follows === 0;
  const describedBy = nobody ? [desk.whyOff, nobodyId].filter(Boolean).join(' ') : desk.whyOff;
  const off = describedBy != null;

  if (!desk.manage) {
    return (
      <p className="mg-manage">
        <Glyph name="info" size={16} weight={2.2} />
        <span>{t('eventMessages.onlyManage', { area: t('eventNav.messages') })}</span>
      </p>
    );
  }

  return (
    <div className="mg-mini">
      {refusal != null && (
        <p
          className="desk-error mg-follow-refused"
          role="alert"
          tabIndex={-1}
          data-focus="follow-refused"
        >
          <Glyph name="alert" size={15} weight={2.2} />
          {refusal}
        </p>
      )}
      {lockedChip != null && <LockedTo chip={lockedChip} />}
      {follows == null && (
        <div className="mg-mini-to">
          <span>{t('eventMessages.to')}</span>
          <button
            type="button"
            className="mg-to-chip"
            aria-haspopup="dialog"
            aria-expanded="false"
            aria-describedby={describedBy}
            onClick={() => onWrite(true, '')}
            {...offButton(off)}
          >
            {chip}
            <Glyph name="chevdown" size={14} weight={2.6} />
          </button>
        </div>
      )}
      <div className="mg-mini-row">
        {refusal == null ? (
          <input
            className="mg-mini-field"
            placeholder={placeholder}
            aria-label={placeholder}
            aria-describedby={describedBy}
            data-focus="follow"
            disabled={off}
            value={kept ?? ''}
            onChange={(event) => onWrite(false, event.target.value)}
          />
        ) : (
          <textarea
            className="mg-mini-field is-kept"
            aria-label={placeholder}
            aria-describedby={describedBy}
            disabled
            readOnly
            value={kept}
          />
        )}
        <button
          type="button"
          className="mg-send is-off"
          aria-label={t('eventMessages.send')}
          aria-describedby={describedBy}
          {...offButton(true, { dim: false })}
        >
          <Glyph name="send" size={20} weight={2.4} />
        </button>
      </div>
      {follows != null && <FollowLine count={follows} nobodyId={nobody ? nobodyId : undefined} />}
    </div>
  );
}

function LockedTo({ chip }: { chip: string }) {
  const { t } = useTranslation();

  return (
    <div className="mg-mini-to">
      <span>{t('eventMessages.to')}</span>
      <span className="mg-to-chip is-locked">{chip}</span>
    </div>
  );
}

function FollowLine({
  count,
  id,
  nobodyId,
}: {
  count: number;
  id?: string | undefined;
  nobodyId?: string | undefined;
}) {
  const { t } = useTranslation();

  return (
    <p className="mg-follow-line" id={nobodyId ?? id}>
      <Glyph name="group" size={15} weight={2.1} />
      {nobodyId == null
        ? t('eventMessages.followLine', { count })
        : t('eventMessages.noRecipientsLeft')}
    </p>
  );
}

type Step =
  | { kind: 'write' }
  | { kind: 'checking' }
  | { kind: 'check'; check: GuestMessageCheck; seeAll: boolean; notSent?: string }
  /** An open check asked again (sc-204340): `people` is what the last one counted, null once To changed, and nothing it said of its channels is kept. */
  | { kind: 'recheck'; at: 'checking' | 'failed'; id: number; people: number | null }
  | { kind: 'sending'; check: GuestMessageCheck };

function refusalWords(refusals: Refusals, t: TFunction): Partial<Record<Field, string>> {
  const words: Partial<Record<Field, string>> = {};

  for (const [field, refusal] of Object.entries(refusals) as [Field, string][]) {
    words[field] =
      refusal === 'subjectTooLong'
        ? t('eventMessages.subjectTooLong', { count: SUBJECT_MAXIMUM })
        : refusal === 'messageTooLong'
          ? t('eventMessages.messageTooLong', { count: MESSAGE_MAXIMUM })
          : t(`eventMessages.${refusal}`);
  }

  return words;
}

function followUpFailureWords(
  offline: boolean,
  at: string | null | undefined,
  event: Pick<OrganisationEvent, 'timeZone'>,
  t: TFunction,
): string {
  if (at == null) return t(offline ? 'eventMessages.failOffline' : 'eventMessages.failRefused');

  return t(offline ? 'eventMessages.scheduleOffline' : 'eventMessages.scheduleRefused', {
    date: formatEventDate(at, event.timeZone, currentLocale(), false),
    time: formatEventClock(at, event.timeZone, currentLocale()),
  });
}

function useMessageRequestKey() {
  const lastRequest = useRef<{ input: string; key: string } | null>(null);

  function requestKey({ rates: _rates, ...input }: GuestMessageInput) {
    const serialized = JSON.stringify(input);
    const previous = lastRequest.current;
    const request =
      previous?.input === serialized ? previous : { input: serialized, key: crypto.randomUUID() };
    lastRequest.current = request;
    return request;
  }

  function clearRequest(request: ReturnType<typeof requestKey>) {
    if (lastRequest.current === request) lastRequest.current = null;
  }

  return { requestKey, clearRequest };
}

/** Writing to many: To at the head, the check as a card, the composer at the foot. Send stays lit with a blank Message, and a press says why (Messaging-B-Web-More-6, state 19). */
function ComposePane({
  desk,
  first,
  followCount,
  followChip,
  end,
  onCover,
  onWho,
  onPicks,
  onBook,
  onSent,
  onScheduled,
  onWords,
  onRequest,
  onFailure,
  onFollowRefused,
  cancelHeld,
}: {
  desk: Desk;
  first: Draft;
  followCount?: number | undefined;
  followChip?: string | undefined;
  /** A follow-up's place at the end of its conversation, where its check goes (sc-131925). */
  end?: HTMLElement | null | undefined;
  onCover?: ((covered: boolean) => void) | undefined;
  onWho?: ((who: Who) => void) | undefined;
  onPicks?: (() => void) | undefined;
  onBook?: ((book: AudienceBook) => void) | undefined;
  onSent: (sent: Sent, key: string) => void;
  onRequest: (input: GuestMessageInput, key: string, who: Who) => number;
  onFailure: (input: GuestMessageInput, key: string, version: number, error: unknown) => boolean;
  onFollowRefused: (body: string, words: string, channels: GuestMessageChannel[]) => void;
  onScheduled: (id: string, at: string, known: MessageRead | undefined) => void;
  onWords?: ((words: ComposerWords | null) => void) | undefined;
  cancelHeld?: (() => boolean) | undefined;
}) {
  const { t } = useTranslation();
  const readOnly = useReadOnlyRefusal('message', () => desk.focus('send'));
  const [openedDraft, setOpenedDraft] = useState(first);
  const [who, setWho] = useState<Who>(first.who);
  useEffect(() => onWho?.(who), [who, onWho]);
  const [subject, setSubject] = useState(first.subject ?? '');
  const [message, setMessage] = useState(first.body);
  const [toOpen, setToOpen] = useState(first.openTo);
  const [choosing, setChoosing] = useState(false);
  const [wrong, setWrong] = useState<Partial<Record<Field, string>>>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'write' });
  const [channels, setChannels] = useState<GuestMessageChannel[]>(first.channels ?? ['email']);
  const [cancelled, setCancelled] = useState(first.cancelled === true);
  const [failure, setFailure] = useState(first.failure ?? null);
  const [later, setLater] = useState<{ refused: string | null; busy: boolean } | null>(null);
  const halt = useMessagesStop();
  const [stopRefusals, setStopRefusals] = useState(0);
  const latest = useLatestCheck();
  const { drop } = latest;
  const { requestKey, clearRequest } = useMessageRequestKey();
  const { guests, guestRetry, retryGuests, focus } = desk;
  const listFailed = first.follows == null && desk.guestListFailed;
  const retryButton = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const restoreRetryFocus = useRef(false);
  const [book, setBook] = useState<AudienceBook>(NO_BOOK);
  useEffect(() => onBook?.(book), [book, onBook]);
  const counted = useToCount(desk.event.id, who, emptied);
  const groups = groupsOf(book, counted.match?.conditions ?? []);
  const textsReach = useTextsReach(desk.event.id, who, first.follows != null, channels);
  const reach =
    step.kind === 'check' || step.kind === 'sending'
      ? step.check
      : step.kind === 'recheck' || counted.unknown || counted.count === 0
        ? null
        : textsReach;
  const [previewing, setPreviewing] = useState(false);
  useEffect(() => onCover?.(previewing), [previewing, onCover]);
  const [gone, setGone] = useState<readonly string[]>([]);
  const [nobodyLeft, setNobodyLeft] = useState<{ name: string; who: Who } | null>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const field = useRef<FieldHandle>(null);
  const ids = useId();
  const followCountId = first.fromFollowUpRefusal === true ? `${ids}-follow-count` : undefined;
  const off = desk.whyOff != null;
  const now = useServerNow();
  const sending = step.kind === 'sending' || later?.busy === true;
  const followsId = first.follows?.id ?? null;

  if (openedDraft !== first) {
    setOpenedDraft(first);
    setWho(first.who);
    setSubject(first.subject ?? '');
    setMessage(first.body);
    setChannels(first.channels ?? ['email']);
    setCancelled(first.cancelled === true);
    setFailure(first.failure ?? null);
    setStep({ kind: 'write' });
    setLater(null);
    setWrong({});
    setRefused(null);
    setStopRefusals(0);
  }

  useLayoutEffect(() => void drop(), [first, drop]);

  useLayoutEffect(() => {
    onWords?.({ who, subject, message, follows: followsId, sending, channels, cancelled, failure });
  }, [onWords, who, subject, message, followsId, sending, channels, cancelled, failure]);
  useLayoutEffect(() => () => onWords?.(null), [onWords]);

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.audienceBook(desk.event.id, { signal }),
      () => !current,
    ).then(
      (found) => current && setBook(found),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [desk.event.id]);

  function refuse(words: Partial<Record<Field, string>>): void {
    setWrong(words);
    const field = (['who', 'subject', 'message'] as const).find((one) => words[one] != null);
    if (field != null)
      desk.focus(field === 'who' ? 'to-chip' : field === 'subject' ? 'subject' : 'body');
  }

  function stopRefused(): void {
    setStep({ kind: 'write' });
    setStopRefusals((n) => n + 1);
    desk.focus(STOPPED_FOCUS);
  }

  function followRefused(error: unknown): boolean {
    const words = first.follows == null ? undefined : followUpRefusalOf(error);
    if (words == null) return false;
    latest.drop();
    onFollowRefused(message, words, channels);
    return true;
  }

  /** `lost` is where a recheck that says nothing of the message itself ends up, in place of the box. */
  function fromApi(error: unknown, lost?: () => void, to = who): void {
    if (followRefused(error)) return;
    if (readOnly.refuse(error)) {
      setStep({ kind: 'write' });
      return;
    }
    if (halt.learn(error)) {
      stopRefused();
      return;
    }

    const audience = audienceRefusalOf(error);

    if (audience != null) {
      if (audience.kind === 'nobody') counted.learn(0, to);
      setStep({ kind: 'write' });
      setRefused(refusalLine(audience, t));
      desk.focus('refused');
      return;
    }
    if (error instanceof ApiError && error.status === 422) {
      const words: Partial<Record<Field, string>> = {};

      for (const [path, said] of Object.entries(error.fieldErrors())) {
        const field = fieldOfPath(path);
        if (field != null) words[field] ??= said;
      }
      if (lost != null && Object.keys(words).length === 0) return lost();
      setStep({ kind: 'write' });
      refuse(words);
      return;
    }
    if (lost != null) return lost();
    setStep({ kind: 'write' });
    setRefused(failureWords(error, t));
    desk.focus('refused');
  }

  function send(): void {
    if (off) return;
    if (step.kind !== 'write') return desk.focus('check');
    setFailure(null);

    const refusals = refusalsOf(who, subject, message);
    const why = audienceRefusal(who, deletedGroups(who, groups), counted.count);

    setRefused(why == null ? null : refusalLine(why, t));
    if (firstRefused(refusals) != null) {
      refuse(refusalWords(refusals, t));
      return;
    }
    setWrong({});
    if (why != null) {
      desk.focus('refused');
      return;
    }
    if (halt.stop != null) {
      stopRefused();
      return;
    }
    setStopRefusals(0);
    if (first.follows == null) setCancelled(false);
    setStep({ kind: 'checking' });
    desk.focus('check');
    count(channels, { shown: () => desk.focus('check') });
  }

  function count(
    ticked: GuestMessageChannel[],
    { shown, again, to = who }: { shown?: () => void; again?: number | null; to?: Who } = {},
  ): void {
    const lost =
      again === undefined
        ? undefined
        : () => setStep((was) => (was.kind === 'recheck' ? { ...was, at: 'failed' } : was));
    const id = latest.ask(
      () =>
        api.guestMessageCheck(desk.event.id, {
          ...audienceOf(to),
          follows: followsId,
          channels: ticked,
        }),
      {
        answered: (check) => {
          counted.learn(check.people, to);
          setStep({ kind: 'check', check, seeAll: false });
          shown?.();
        },
        failed: (error) => fromApi(error, lost, to),
        lost,
      },
    );

    if (again !== undefined) setStep({ kind: 'recheck', at: 'checking', id, people: again });
  }

  /** Counts an open check again for `ticked`: nothing the last one said shows meanwhile, and nothing can be sent. */
  function recount(ticked: GuestMessageChannel[]): void {
    if (step.kind === 'checking') count(ticked, { shown: () => desk.focus('check') });
    if (step.kind === 'check') count(ticked, { again: step.check.people });
    if (step.kind === 'recheck') count(ticked, { again: step.people });
  }

  /** An open check was for the guests To had before, so it is asked again for these. */
  function pickWho(next: Who): void {
    if (sending) return;
    setWho(next);
    if (step.kind === 'write' || sameAudience(who, next)) return;
    if (nobodyIn(next)) {
      latest.drop();
      setStep({ kind: 'write' });
      return;
    }
    count(channels, step.kind === 'checking' ? { to: next } : { to: next, again: null });
  }

  /** Send, or a Send without that leaves `without` out and moves nobody to another channel (sc-114844). */
  function go(check: GuestMessageCheck, without: GuestMessageChannel[] = []): void {
    setFailure(null);
    setToOpen(false);
    setStep({ kind: 'sending', check });
    const at = Date.now();
    const input: GuestMessageInput = {
      ...audienceOf(who),
      subject: subject.trim() === '' ? null : subject,
      message,
      follows: first.follows?.id ?? null,
      channels,
      ...(without.length > 0 ? { without } : {}),
      ...(check.rates == null ? {} : { rates: check.rates }),
      goes: 'countdown',
    };
    const request = requestKey(input);
    const version = onRequest(input, request.key, who);
    gate
      .write(() => api.sendGuestMessage(desk.event.id, input, request.key))
      .then((sent) => {
        clearRequest(request);
        onSent(
          {
            id: sent.id,
            who,
            subject,
            body: message,
            channels,
            follows: first.follows,
            known: answered(sent, at),
          },
          request.key,
        );
      })
      .catch((error: unknown) => {
        if (followRefused(error)) return;
        if (!onFailure(input, request.key, version, error)) notSent(error, check);
      });
  }

  /** A press that did not reach Soirely, or that it refused, keeps the check with its line under the buttons (sc-134137); what the message itself got wrong goes back to the box. */
  function notSent(error: unknown, check: GuestMessageCheck): void {
    if (
      readOnly.refuse(error) ||
      stoppedAtOf(error) != null ||
      audienceRefusalOf(error) != null ||
      (error instanceof ApiError && error.status === 422)
    ) {
      fromApi(error);
      return;
    }
    showNotSent(check, failureWords(error, t));
  }

  function showNotSent(check: GuestMessageCheck, line: string): void {
    if (cancelHeld?.()) {
      setFailure(line);
      onWords?.({
        who,
        subject,
        message,
        follows: followsId,
        sending: false,
        channels,
        cancelled,
        failure: line,
      });
    }
    setStep({ kind: 'check', check, seeAll: false, notSent: line });
  }

  function schedule(at: string): void {
    setToOpen(false);
    setLater({ refused: null, busy: true });
    const input: GuestMessageInput = {
      ...audienceOf(who),
      subject: subject.trim() === '' ? null : subject,
      message,
      follows: first.follows?.id ?? null,
      channels,
      goes: 'later',
      at,
    };
    const request = requestKey(input);
    const version = onRequest(input, request.key, who);
    api
      .sendGuestMessage(desk.event.id, input, request.key)
      .then((sent) => {
        clearRequest(request);
        return knownOf(desk.event.id, sent.id).then((known) => {
          setLater(null);
          onScheduled(sent.id, sent.goesAt ?? at, known);
        });
      })
      .catch((error: unknown) => {
        if (followRefused(error)) return;
        if (onFailure(input, request.key, version, error)) return;
        const said =
          error instanceof ApiError && error.status === 422 ? error.fieldErrors().at : undefined;

        if (said != null) {
          setLater({ refused: said, busy: false });
          return;
        }
        setLater(null);
        if (
          cancelHeld?.() &&
          step.kind === 'check' &&
          stoppedAtOf(error) == null &&
          audienceRefusalOf(error) == null &&
          (!(error instanceof ApiError) || error.status >= 500)
        ) {
          showNotSent(
            step.check,
            followUpFailureWords(!(error instanceof ApiError), at, desk.event, t),
          );
          return;
        }
        fromApi(error);
      });
  }

  function fixed(field: Field, next: { who?: Who; subject?: string; message?: string }): void {
    const now = refusalsOf(next.who ?? who, next.subject ?? subject, next.message ?? message);
    if (now[field] != null) return;
    setWrong(({ [field]: _gone, ...left }) => left);
  }

  /** Ticking, in the composer or in the check, counts an open check again at once. */
  function tick(next: GuestMessageChannel[]): void {
    setChannels(next);
    recount(next);
  }

  function back(): void {
    latest.drop();
    setStep({ kind: 'write' });
    desk.focus('send');
  }

  /** A count that finds nobody closes an open check, unless its Send is confirmed: then the send's own answer decides. */
  function emptied(): void {
    if (first.follows != null || sending || step.kind === 'write') return;

    const why = audienceRefusal(who, deletedGroups(who, groups), 0);

    latest.drop();
    setStep({ kind: 'write' });
    setLater(null);
    setRefused(why == null ? null : refusalLine(why, t));
    desk.focus('refused');
  }

  const chosen = who.kind === 'chosen' ? who.ids : [];
  const inTo =
    who.kind === 'chosen'
      ? who.ids.length
      : who.kind === 'all'
        ? (guests?.length ?? null)
        : counted.count;
  const matched = counted.count === 0 ? [] : (counted.match?.guests ?? []).map((guest) => guest.id);
  const people = (guests ?? [])
    .filter(
      (guest) =>
        who.kind === 'all' || (who.kind === 'conditions' ? matched : chosen).includes(guest.id),
    )
    .filter((guest) => !gone.includes(guest.id))
    .sort((a, b) => a.name.localeCompare(b.name, currentLocale()));
  const nobody = nobodyToPreview(counted, guests, people, gone);
  const previewOff =
    nobodyLeft?.who === who
      ? t('eventMessages.nobodyLeft', { name: nobodyLeft.name })
      : nobody
        ? t('eventMessages.nobodyToPreview')
        : null;
  const previewUnavailable = listFailed || people.length === 0;

  useLayoutEffect(() => {
    if (guestRetry.pending || !restoreRetryFocus.current) return;
    restoreRetryFocus.current = false;
    if (step.kind !== 'write' || off || previewing) return;
    if (listFailed) retryButton.current?.focus();
    else focus(previewOff == null ? 'preview' : 'to-chip');
  }, [focus, guestRetry.pending, listFailed, off, previewOff, previewing, step.kind]);

  function preview(on: boolean): void {
    setPreviewing(on);
    desk.focus(on ? 'preview-heading' : 'preview');
  }

  const follows = first.follows != null;
  const root = follows ? 'mg-follow' : 'mg-in is-compose';

  if (previewing)
    return (
      <div className={root}>
        <h2 className="desk-unseen">{t('eventMessages.newMessage')}</h2>
        <BellRow />
        <div className="mg-compose-body is-top">
          <MessagePreview
            event={desk.event}
            people={people}
            subject={subject}
            wire={message}
            channels={channels}
            now={now}
            onGone={(id, asked) => {
              setGone((was) => [...was, id]);
              if (people.every((one) => one.id === id)) {
                setNobodyLeft({ name: asked, who });
                preview(false);
              }
            }}
          />
        </div>
        <div className="mg-preview-bar">
          <button type="button" className="desk-text" onClick={() => preview(false)}>
            <Glyph name="pen" size={17} weight={2.2} />
            {t('eventMessages.edit')}
          </button>
          <button
            type="button"
            className="desk-text"
            aria-pressed="true"
            data-focus="preview-on"
            onClick={() => preview(false)}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {t('eventMessages.previewOn')}
          </button>
          <button
            type="button"
            className="mg-send"
            aria-label={t('eventMessages.send')}
            onClick={() => {
              setPreviewing(false);
              send();
            }}
          >
            <Glyph name="send" size={20} weight={2.4} />
          </button>
        </div>
      </div>
    );

  const chipWords =
    who.kind === 'conditions'
      ? conditionsChip(who, book.audiences, counted, t)
      : who.kind === 'all'
        ? allGuestsChip(t, desk.guestReadFailed ? null : guests)
        : chosen.length === 0
          ? t('eventMessages.chooseGuests')
          : `${t('eventMessages.chooseGuests')} · ${numberFormat(currentLocale()).format(chosen.length)}`;

  const said =
    step.kind !== 'write' ? null : stopRefusals > 0 && halt.stop != null ? (
      <StoppedSlot
        refusals={stopRefusals}
        words={stoppedRefusalWords('message', halt.stop.organisation, t)}
      />
    ) : (
      <>
        {cancelled && (
          <p className="mg-status" role="status">
            <Glyph name="info" size={15} weight={2.2} />
            {t('eventMessages.cancelledBack')}
          </p>
        )}
        {cancelled && failure != null && (
          <p className="mg-status is-not-sent">
            <Glyph name="alert" size={15} weight={2.2} />
            {failure}
          </p>
        )}
      </>
    );
  const check = step.kind !== 'write' && (
    <CheckCard
      step={step}
      inTo={inTo}
      onSeeAll={(seeAll) => {
        if (step.kind === 'check') setStep({ ...step, seeAll });
        desk.focus(seeAll ? 'see-all' : 'see-all-open');
      }}
      onGo={go}
      onLater={() => {
        setFailure(null);
        if (step.kind === 'check' && step.notSent != null)
          setStep({ kind: 'check', check: step.check, seeAll: step.seeAll });
        setLater({ refused: null, busy: false });
      }}
      onChange={back}
      onRetry={(focused) => {
        recount(channels);
        if (focused) desk.focus('check');
      }}
      channels={channels}
      onChannels={tick}
      event={desk.event}
    />
  );
  const laterDialog = later != null && (
    <LaterDialog
      at={laterFirst(desk.event.concludedAt ?? desk.event.endsAt)}
      timeZone={desk.event.timeZone}
      endsAt={desk.event.concludedAt ?? desk.event.endsAt}
      refused={later.refused}
      busy={later.busy}
      onSchedule={schedule}
      onNow={() => {
        setLater(null);
        desk.focus('go');
      }}
      onCancel={() => {
        setLater(null);
        desk.focus('later');
      }}
    />
  );

  return (
    <div className={root}>
      {!follows && <h2 className="desk-unseen">{t('eventMessages.newMessage')}</h2>}
      {followChip != null && (
        <header className="mg-to-head">
          <LockedTo chip={followChip} />
        </header>
      )}
      {first.follows == null && (
        <header className="mg-to-head">
          {onPicks != null && (
            <button type="button" className="desk-back mg-back-picks" onClick={onPicks}>
              <Glyph name="back" size={17} weight={2.4} />
              {t('seePicks.title')}
            </button>
          )}
          <ToRow pill={chipWords}>
            <button
              ref={chip}
              type="button"
              className={wrong.who == null ? 'mg-to-chip' : 'mg-to-chip is-wrong'}
              aria-haspopup="dialog"
              aria-expanded={toOpen}
              aria-describedby={wrong.who == null ? desk.whyOff : `${ids}-who`}
              data-focus="to-chip"
              onClick={() => {
                setChoosing(false);
                setToOpen((open) => !open);
              }}
              {...offButton(off || sending)}
            >
              <span className="mg-to-words">{chipWords}</span>
              <Glyph name="chevdown" size={14} weight={2.6} />
            </button>
            {toOpen && (
              <ToPopover
                who={who}
                guests={guests}
                addresses={desk.addresses}
                chip={chip}
                choosingFirst={choosing}
                eventId={desk.event.id}
                book={book}
                setBook={setBook}
                counted={counted}
                groups={groups}
                say={desk.say}
                onPick={(next) => {
                  pickWho(next);
                  setRefused(null);
                  fixed('who', { who: next });
                }}
                onClose={(toChip) => {
                  setToOpen(false);
                  if (toChip) desk.focus('to-chip');
                }}
                onNobody={() => {
                  setToOpen(false);
                  setWrong((was) => ({ ...was, who: t('eventMessages.chooseOne') }));
                  desk.focus('to-chip');
                }}
              />
            )}
          </ToRow>
          <ChosenChips
            ids={chosen}
            guests={guests}
            off={sending}
            onPick={(next) => pickWho({ kind: 'chosen', ids: next })}
            onMore={() => {
              setChoosing(true);
              setToOpen(true);
            }}
          />
          <LeftOutLine
            who={who}
            leftOut={first.leftOut}
            off={sending}
            onChange={() => {
              setChoosing(true);
              setToOpen(true);
            }}
          />
          {wrong.who != null && (
            <p id={`${ids}-who`} className="desk-error mg-field-error">
              <Glyph name="alert" size={15} weight={2.2} />
              {wrong.who}
            </p>
          )}
          <LetThemKnowBy
            channels={channels}
            onChange={tick}
            disabled={off || step.kind === 'sending'}
            labelled
          />
          <SmsReach
            check={channels.includes('sms') ? reach : null}
            names={step.kind === 'write' ? 'all' : 'none'}
          />
          {reach != null && channels.includes('whatsapp') && <WhatsAppReach check={reach} />}
          {reach != null && channels.includes('sms') && channels.includes('whatsapp') && (
            <InsteadOfSms check={reach} />
          )}
        </header>
      )}
      {follows ? (
        <>
          {end != null &&
            createPortal(
              <>
                {said}
                {check !== false && (
                  <div className="mg-said is-host" data-newest="check">
                    {check}
                  </div>
                )}
              </>,
              end,
            )}
          {laterDialog}
        </>
      ) : (
        <div className="mg-compose-body">
          {said}
          {check}
          {laterDialog}
        </div>
      )}
      {halt.stop != null && (
        <StoppedNotice
          organisation={halt.stop.organisation}
          when={stoppedWhen(halt.stop.stoppedAt, desk.event.timeZone, t)}
        />
      )}
      <form
        className={[
          'mg-composer',
          step.kind === 'write' ? '' : 'is-held',
          wrong.subject == null && wrong.message == null ? '' : 'is-wrong',
        ]
          .filter(Boolean)
          .join(' ')}
        onSubmit={(submitted) => {
          submitted.preventDefault();
          send();
        }}
      >
        {first.follows == null && (
          <div className="mg-subject-row">
            <input
              className="mg-subject"
              value={subject}
              aria-label={t('eventMessages.subject')}
              aria-invalid={wrong.subject == null ? undefined : true}
              aria-describedby={
                wrong.subject == null ? `${ids}-optional` : `${ids}-subject ${ids}-optional`
              }
              readOnly={step.kind !== 'write' || off}
              data-focus="subject"
              onChange={(typed) => {
                setSubject(typed.target.value);
                fixed('subject', { subject: typed.target.value });
              }}
              onKeyDown={(key) => commandEnter(key, send)}
            />
            <span className={subject === '' ? 'mg-subject-hint' : 'desk-unseen'} aria-hidden>
              {subject === '' && t('eventMessages.subject')}
              <span id={`${ids}-optional`} className="mg-optional">
                {t('eventMessages.optional')}
              </span>
            </span>
          </div>
        )}
        {wrong.subject != null && (
          <p id={`${ids}-subject`} className="desk-error mg-field-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {wrong.subject}
          </p>
        )}
        <MessageField
          fieldRef={field}
          wire={message}
          editable={step.kind === 'write' && !off}
          invalid={wrong.message != null}
          describedBy={
            [wrong.message == null ? desk.whyOff : `${ids}-message`, followCountId]
              .filter(Boolean)
              .join(' ') || undefined
          }
          onChange={(wire) => {
            setMessage(wire);
            if (!hasMessageWords('', wire)) setFailure(null);
            fixed('message', { message: wire });
          }}
          onKeyDown={(key) => commandEnter(key, send)}
        />
        {wrong.message != null && (
          <p id={`${ids}-message`} className="desk-error mg-field-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {wrong.message}
          </p>
        )}
        {refused != null && (
          <p
            id={`${ids}-refused`}
            className="desk-error"
            role="alert"
            tabIndex={-1}
            data-focus="refused"
          >
            <Glyph name="alert" size={15} weight={2.2} />
            {refused}
          </p>
        )}
        {step.kind === 'write' && (
          <div className="mg-tools">
            {!off && <InsertMenu onPick={(token) => field.current?.insert(token)} />}
            {!off && (
              <button
                type="button"
                ref={previewButton}
                className="desk-text mg-preview-tool"
                aria-describedby={
                  listFailed || previewOff == null ? undefined : `${ids}-preview-off`
                }
                data-focus="preview"
                {...offButton(previewUnavailable)}
                onClick={() => !previewUnavailable && preview(true)}
              >
                <Glyph name="eye" size={17} weight={2.2} />
                {t('eventMessages.preview')}
              </button>
            )}
            <span className="mg-goes-page">
              <WholeWords text={t('eventMessages.goesOnTheirPage')} />
            </span>
            <button
              type="submit"
              className="mg-send"
              aria-label={t('eventMessages.send')}
              aria-keyshortcuts="Meta+Enter Control+Enter"
              aria-describedby={refused == null ? desk.whyOff : `${ids}-refused`}
              data-focus="send"
              {...offButton(off)}
            >
              <Glyph name="send" size={20} weight={2.4} />
            </button>
          </div>
        )}
        {step.kind === 'write' && !off && listFailed && (
          <InviteGuestListFailure
            key={guestRetry.pending ? guestRetry.attempt - 1 : guestRetry.attempt}
            retryRef={retryButton}
            checking={guestRetry.pending}
            message={t('eventMessages.guestListFailed')}
            retryLabel={t('eventMessages.tryAgain')}
            onRetry={() =>
              retryGuests(() => {
                restoreRetryFocus.current =
                  retryButton.current != null && document.activeElement === retryButton.current;
              })
            }
          />
        )}
        {step.kind === 'write' && !off && !listFailed && (counted.failed || counted.namesLost) && (
          <InviteGuestListFailure
            checking={false}
            message={t(
              counted.namesLost ? 'eventMessages.guestListFailed' : 'eventMessages.countFailed',
            )}
            retryLabel={t('eventMessages.tryAgain')}
            onRetry={() => {
              previewButton.current?.focus();
              counted.again();
            }}
          />
        )}
        {step.kind === 'write' && !off && !listFailed && previewOff != null && (
          <p id={`${ids}-preview-off`} className="mg-why">
            <Glyph name="info" size={16} weight={2.2} />
            <span>{previewOff}</span>
          </p>
        )}
        {first.follows != null && (
          <FollowLine count={followCount ?? first.follows.count} id={followCountId} />
        )}
      </form>
      {readOnly.dialog}
    </div>
  );
}

/** Send invitations and Send invitation open New message on the invitation (sc-3971, Messaging-B-Web-Invite): To and Let them know by, Email and SMS only, at the head, Soirely's words for the first guest, the check as a card, and the hosts' note at the foot. */
function InviteCompose({
  desk,
  first,
  onWho,
  onSent,
}: {
  desk: Desk;
  first: Draft;
  onWho: (who: Who) => void;
  onSent: (sent: Sent) => void;
}) {
  const { t } = useTranslation();
  const readOnly = useReadOnlyRefusal('message', () => desk.focus('send'));
  const [who, setWho] = useState<Who>(first.who);
  useEffect(() => onWho(who), [who, onWho]);
  const [note, setNote] = useState(first.body);
  const [noteWrong, setNoteWrong] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const [again, setAgain] = useState(false);
  const [remindersTicked, setRemindersTicked] = useState(false);
  const [whatsAppTicked, setWhatsAppTicked] = useState(false);
  const [toOpen, setToOpen] = useState(first.openTo);
  const [choosing, setChoosing] = useState(false);
  const [whoWrong, setWhoWrong] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [step, setStep] = useState<InviteStep | null>(null);
  const [channels, setChannels] = useState<GuestMessageChannel[]>([
    ...(first.channels ?? INVITE_CHANNELS),
  ]);
  const [cancelled, setCancelled] = useState(first.cancelled === true);
  const [view, setView] = useState<'note' | 'preview' | 'guests-failed' | 'failed-list-preview'>(
    'note',
  );
  const requestedGuestRetry = useRef(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [book, setBook] = useState<AudienceBook>(NO_BOOK);
  const halt = useMessagesStop();
  const [stopRefusals, setStopRefusals] = useState(0);
  const latest = useLatestCheck();
  const { requestKey, clearRequest } = useMessageRequestKey();
  const chip = useRef<HTMLButtonElement>(null);
  const ids = useId();
  const { guests, guestListFailed, guestRetry, retryGuests, focus } = desk;
  const off = desk.whyOff != null;
  const sending = step?.kind === 'sending';
  const now = useServerNow();
  const counted = useToCount(desk.event.id, who, emptied);
  const textsReach = useTextsReach(desk.event.id, who, false, channels, 'invitation');
  const countedReach = counted.unknown || counted.count === 0 ? null : textsReach;
  const reach =
    step?.kind === 'check' || step?.kind === 'sending'
      ? step.check
      : step?.kind === 'refused'
        ? refusedReach(step.refusal)
        : step?.kind === 'recheck'
          ? null
          : countedReach;
  const groups = groupsOf(book, counted.match?.conditions ?? []);
  const tooLong = t('eventMessages.invite.noteTooLong', { count: MESSAGE_MAXIMUM });

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.audienceBook(desk.event.id, { signal }),
      () => !current,
    ).then(
      (found) => current && setBook(found),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [desk.event.id]);

  const chosen = who.kind === 'chosen' ? who.ids : [];
  const matched = counted.count === 0 ? [] : (counted.match?.guests ?? []).map((guest) => guest.id);
  const people = (guests ?? [])
    .filter(
      (guest) =>
        who.kind === 'all' || (who.kind === 'conditions' ? matched : chosen).includes(guest.id),
    )
    .filter((guest) => !gone.includes(guest.id))
    .sort((a, b) => a.name.localeCompare(b.name, currentLocale()));
  const firstGuest = people[0] ?? null;
  const nobody = nobodyToPreview(counted, guests, people, gone);
  const waitingForGuests = people.length === 0 && !nobody;
  const previewOff = !guestListFailed && nobody ? t('eventMessages.nobodyToPreview') : null;
  const matchesUnknown =
    who.kind === 'conditions' && who.conditions.length > 0 && counted.match == null;
  const countLost = counted.failed || counted.namesLost;

  if (view === 'preview' && (guestListFailed || countLost)) setView('guests-failed');
  if (view === 'failed-list-preview' && !guestListFailed) setView('preview');

  useEffect(() => {
    if (view !== 'failed-list-preview') return;
    const timer = window.setTimeout(() => setView('guests-failed'), INVITE_LIST_FILL_MS);

    return () => window.clearTimeout(timer);
  }, [view]);

  useEffect(() => {
    if (guestRetry.pending || !requestedGuestRetry.current) return;
    requestedGuestRetry.current = false;
    if (view === 'preview' || view === 'failed-list-preview' || step != null) return;
    if (guestListFailed) retryButton.current?.focus();
    else focus('preview');
  }, [focus, guestListFailed, guestRetry.pending, step, view]);

  useEffect(() => {
    if (view === 'guests-failed') focus('preview');
  }, [view, focus]);

  function stopRefused(): void {
    setStep(null);
    setStopRefusals((n) => n + 1);
    desk.focus(STOPPED_FOCUS);
  }

  function fromApi(error: unknown, lost?: () => void, to = who): void {
    if (readOnly.refuse(error)) {
      setStep(null);
      return;
    }
    if (halt.learn(error)) {
      stopRefused();
      return;
    }

    const unreachable = unreachableOf(error);

    if (unreachable != null) {
      setStep((was) => ({
        kind: 'refused',
        refusal: unreachable,
        seeAll: false,
        included: { ...includedOf(was), people: unreachable.count },
        said: lost != null,
      }));
      if (lost == null) desk.focus('check');
      return;
    }

    const audience = audienceRefusalOf(error);

    if (audience != null) {
      if (audience.kind === 'nobody') counted.learn(0, to);
      setStep(null);
      setRefused(refusalLine(audience, t));
      desk.focus('refused');
      return;
    }
    if (error instanceof ApiError && error.status === 422) {
      const said = error.fieldErrors();

      if (lost == null) setStep(null);
      if (said.note != null) {
        setStep(null);
        setNoteWrong(said.note);
        desk.focus('body');
        return;
      }
      if (said.guestIds != null || said.audience != null) {
        setStep(null);
        setWhoWrong(said.guestIds ?? said.audience ?? null);
        desk.focus('to-chip');
        return;
      }
    }
    if (lost != null) return lost();
    setStep(null);
    setRefused(failureWords(error, t));
    desk.focus('refused');
  }

  function count(
    ticked: GuestMessageChannel[],
    {
      shown,
      recheck,
      sendAgain = again,
      to = who,
    }: {
      shown?: () => void;
      recheck?: Included;
      sendAgain?: boolean;
      to?: Who;
    } = {},
  ): void {
    const lost =
      recheck == null
        ? undefined
        : () => setStep((was) => (was?.kind === 'recheck' ? { ...was, at: 'failed' } : was));
    const id = latest.ask(
      () =>
        api.guestMessageCheck(desk.event.id, {
          ...audienceOf(to),
          channels: ticked,
          kind: 'invitation',
          again: sendAgain,
        }),
      {
        answered: (check) => {
          counted.learn(audienceCountOf(check, sendAgain), to);
          setStep((was) => ({
            kind: 'check',
            check,
            seeAll: was?.kind === 'recheck' && was.seeAll ? 'already' : null,
          }));
          shown?.();
        },
        failed: (error) => fromApi(error, lost, to),
        lost,
      },
    );

    if (recheck != null)
      setStep((was) => ({
        kind: 'recheck',
        at: 'checking',
        id,
        included: recheck,
        seeAll:
          recheck.people != null && was?.kind === 'recheck' && was.at === 'failed' && was.seeAll,
      }));
  }

  /** An open check was for the guests To had before, and only its answer says which of these are already invited. */
  function pickWho(next: Who): void {
    if (sending) return;
    setWho(next);
    if (step == null || sameAudience(who, next)) return;
    if (step.kind === 'checking' && !nobodyIn(next)) return count(channels, { to: next });
    setAgain(false);
    if (nobodyIn(next)) {
      latest.drop();
      setStep(null);
      return;
    }
    count(channels, { to: next, sendAgain: false, recheck: UNCOUNTED });
  }

  function send(): void {
    if (off) return;
    if (step != null) return desk.focus('check');

    const why = audienceRefusal(who, deletedGroups(who, groups), counted.count);

    setPressed(true);
    if (who.kind === 'chosen' && who.ids.length === 0) {
      setWhoWrong(t('eventMessages.chooseOne'));
      desk.focus('to-chip');
      return;
    }
    setRefused(why == null ? null : refusalLine(why, t));
    if (why != null) {
      desk.focus('refused');
      return;
    }
    if (noteTooLong(note)) {
      setNoteWrong(tooLong);
      desk.focus('body');
      return;
    }
    setNoteWrong(null);
    if (halt.stop != null) {
      stopRefused();
      return;
    }
    setStopRefusals(0);
    setCancelled(false);
    setRemindersTicked(false);
    setWhatsAppTicked(false);
    setStep({ kind: 'checking' });
    desk.focus('check');
    count(channels, { shown: () => desk.focus('check') });
  }

  function go(check: GuestMessageCheck, without: GuestMessageChannel[] = []): void {
    setToOpen(false);
    setStep({ kind: 'sending', check });
    const at = Date.now();
    const input: GuestMessageInput = {
      ...audienceOf(who),
      message: '',
      note: note.trim() === '' ? null : note,
      channels,
      goes: 'countdown',
      kind: 'invitation',
      again,
      ...(without.length > 0 ? { without } : {}),
      ...(check.rates == null ? {} : { rates: check.rates }),
      ...(remindersTicked && inviteRemindersOffer(check, channels) != null
        ? { remindersBySms: true }
        : {}),
      ...(whatsAppTicked && inviteRemindersWhatsApp(check, channels)?.on === false
        ? { remindersByWhatsApp: true }
        : {}),
    };
    const request = requestKey(input);
    gate
      .write(() => api.sendGuestMessage(desk.event.id, input, request.key))
      .then((sent) => {
        clearRequest(request);
        onSent({
          id: sent.id,
          who,
          body: note,
          channels,
          follows: null,
          invite: true,
          ...(first.listed === true ? { listed: true } : {}),
          greets: firstGuest?.id ?? null,
          known: answered(sent, at),
        });
      })
      .catch(fromApi);
  }

  function tick(next: GuestMessageChannel[]): void {
    setChannels(next);
    if (step == null || step.kind === 'sending') return;
    if (step.kind === 'checking') return count(next, { shown: () => desk.focus('check') });
    count(next, { recheck: includedOf(step) });
  }

  /** A count that finds nobody closes an open check, unless its Send is confirmed: then the send's own answer decides. */
  function emptied(): void {
    if (step == null || step.kind === 'sending') return;

    const why = audienceRefusal(who, deletedGroups(who, groups), 0);

    latest.drop();
    setStep(null);
    setRefused(why == null ? null : refusalLine(why, t));
    desk.focus('refused');
  }

  function back(): void {
    latest.drop();
    setStep(null);
    desk.focus('send');
  }

  function preview(on: boolean): void {
    setView(on ? (guestListFailed ? 'failed-list-preview' : 'preview') : 'note');
    focus(on ? (firstGuest == null ? 'preview-edit' : 'preview-heading') : 'preview');
  }

  if (view === 'preview' || view === 'failed-list-preview')
    return (
      <div className="mg-in is-compose">
        <h2 className="desk-unseen">{t('eventMessages.invite.title')}</h2>
        <BellRow />
        <div className="mg-compose-body is-top">
          {view === 'failed-list-preview' ? (
            <InviteGuestListBones />
          ) : previewOff != null ? (
            <p className="mg-why" role="status">
              <Glyph name="info" size={16} weight={2.2} />
              <span>{previewOff}</span>
            </p>
          ) : (
            <MessagePreview
              event={desk.event}
              people={people}
              subject=""
              wire=""
              channels={channels}
              now={now}
              invitation={{ note }}
              waitingForGuests={waitingForGuests}
              onGone={(id) => {
                setGone((was) => [...was, id]);
                if (people.length === 1) desk.focus('preview-edit');
              }}
            />
          )}
        </div>
        <div className="mg-preview-bar">
          <button
            type="button"
            className="desk-text"
            data-focus="preview-edit"
            onClick={() => preview(false)}
          >
            <Glyph name="pen" size={17} weight={2.2} />
            {t('eventMessages.edit')}
          </button>
          <button
            type="button"
            className="desk-text"
            aria-pressed="true"
            data-focus="preview-on"
            onClick={() => preview(false)}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {t('eventMessages.previewOn')}
          </button>
          <button
            type="button"
            className="mg-send"
            aria-label={t('eventMessages.send')}
            onClick={() => {
              setView('note');
              send();
            }}
          >
            <Glyph name="send" size={20} weight={2.4} />
          </button>
        </div>
      </div>
    );

  const chipWords =
    who.kind === 'conditions'
      ? conditionsChip(who, book.audiences, counted, t)
      : who.kind === 'all'
        ? allGuestsChip(t, desk.guestReadFailed ? null : guests)
        : chosen.length === 0
          ? t('eventMessages.chooseGuests')
          : chosen.length === 1 && first.listed !== true
            ? (guests?.find((one) => one.id === chosen[0])?.name ?? t('eventMessages.chooseGuests'))
            : `${t('eventMessages.chooseGuests')} · ${numberFormat(currentLocale()).format(chosen.length)}`;

  return (
    <div className="mg-in is-compose">
      <h2 className="desk-unseen">{t('eventMessages.invite.title')}</h2>
      <header className="mg-to-head">
        <ToRow pill={chipWords}>
          <button
            ref={chip}
            type="button"
            className={whoWrong == null ? 'mg-to-chip' : 'mg-to-chip is-wrong'}
            aria-haspopup="dialog"
            aria-expanded={toOpen}
            aria-describedby={whoWrong == null ? desk.whyOff : `${ids}-who`}
            data-focus="to-chip"
            onClick={() => {
              setChoosing(false);
              setToOpen((open) => !open);
            }}
            {...offButton(off || sending)}
          >
            <span className="mg-to-words">{chipWords}</span>
            <Glyph name="chevdown" size={14} weight={2.6} />
          </button>
          {toOpen && (
            <ToPopover
              who={who}
              guests={guests}
              addresses={desk.addresses}
              chip={chip}
              choosingFirst={choosing}
              eventId={desk.event.id}
              book={book}
              setBook={setBook}
              counted={counted}
              groups={groups}
              say={desk.say}
              invite
              onPick={(next) => {
                pickWho(next);
                setRefused(null);
                setWhoWrong(null);
              }}
              onClose={(toChip) => {
                setToOpen(false);
                if (toChip) desk.focus('to-chip');
              }}
              onNobody={() => {
                setToOpen(false);
                setWhoWrong(t('eventMessages.chooseOne'));
                desk.focus('to-chip');
              }}
            />
          )}
        </ToRow>
        {(chosen.length > 1 || (first.listed === true && chosen.length > 0)) && (
          <ChosenChips
            ids={chosen}
            guests={guests}
            off={sending}
            onPick={(next) => pickWho({ kind: 'chosen', ids: next })}
            onMore={() => {
              setChoosing(true);
              setToOpen(true);
            }}
          />
        )}
        {whoWrong != null && (
          <p id={`${ids}-who`} className="desk-error mg-field-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {whoWrong}
          </p>
        )}
        <LetThemKnowBy channels={channels} onChange={tick} disabled={off || sending} labelled />
        <SmsReach
          check={channels.includes('sms') ? reach : null}
          names={step == null ? 'all' : 'none'}
          onlyWithClosed
        />
        {step == null && countedReach != null && channels.includes('whatsapp') && (
          <WhatsAppReach check={countedReach} />
        )}
        {step == null && countedReach != null && channels.includes('sms') && (
          <InsteadOfSms check={countedReach} />
        )}
      </header>
      <div className="mg-compose-body">
        <InviteInset eventId={desk.event.id} guest={firstGuest} />
        {step == null && halt.stop != null && (
          <StoppedSlot
            refusals={stopRefusals}
            words={stoppedRefusalWords('invitations', halt.stop.organisation, t)}
          />
        )}
        {step == null && stopRefusals === 0 && cancelled && (
          <p className="mg-status" role="status">
            <Glyph name="info" size={15} weight={2.2} />
            {t('eventMessages.invite.cancelled')}
          </p>
        )}
        {step != null && (
          <InviteCard
            step={step}
            again={again}
            channels={channels}
            event={desk.event}
            untold={(one) => untoldWords(one, t)}
            ticked={remindersTicked}
            onTick={setRemindersTicked}
            whatsAppTicked={whatsAppTicked}
            onWhatsAppTick={setWhatsAppTicked}
            onAgain={(next) => {
              const { people, already, choice } = includedOf(step);

              setAgain(next);
              count(channels, {
                sendAgain: next,
                recheck: {
                  people:
                    people == null || next === again
                      ? people
                      : people + (next ? 1 : -1) * already.length,
                  already,
                  choice,
                },
              });
            }}
            onSendGone={() => desk.focus('check')}
            onRetry={(focused) => {
              count(channels, { recheck: includedOf(step) });
              if (focused) desk.focus('check');
            }}
            onSeeAll={(open) => {
              if (step.kind === 'check') setStep({ ...step, seeAll: open });
              if (step.kind === 'refused' || step.kind === 'recheck')
                setStep({ ...step, seeAll: open != null });
              desk.focus(
                open == null
                  ? `see-all-${step.kind === 'check' ? (step.seeAll ?? 'already') : step.kind === 'refused' ? 'cant' : 'already'}`
                  : 'see-all',
              );
            }}
            onChannels={tick}
            onGo={go}
            onChange={back}
          />
        )}
      </div>
      {halt.stop != null && (
        <StoppedNotice
          organisation={halt.stop.organisation}
          when={stoppedWhen(halt.stop.stoppedAt, desk.event.timeZone, t)}
        />
      )}
      <NoteBox
        note={note}
        wrong={noteWrong}
        held={step != null}
        off={desk.whyOff}
        refused={refused}
        previewRef={previewButton}
        previewOff={previewOff}
        previewWaits={
          !guestListFailed && (matchesUnknown || (guests != null && people.length === 0))
        }
        listFailure={
          guestListFailed ? (
            <InviteGuestListFailure
              key={guestRetry.pending ? guestRetry.attempt - 1 : guestRetry.attempt}
              retryRef={retryButton}
              checking={guestRetry.pending}
              message={t('eventMessages.guestListFailed')}
              retryLabel={t('eventMessages.tryAgain')}
              onRetry={() => {
                if (guestRetry.pending) return;
                requestedGuestRetry.current = true;
                retryGuests();
              }}
            />
          ) : !off && countLost ? (
            <InviteGuestListFailure
              checking={false}
              message={t(
                counted.namesLost ? 'eventMessages.guestListFailed' : 'eventMessages.countFailed',
              )}
              retryLabel={t('eventMessages.tryAgain')}
              onRetry={() => {
                previewButton.current?.focus();
                counted.again();
              }}
            />
          ) : null
        }
        onNote={(typed) => {
          setNote(typed);
          if (noteWrong != null && !noteTooLong(typed)) setNoteWrong(null);
        }}
        onBlur={() => {
          if (pressed && step == null) setNoteWrong(noteTooLong(note) ? tooLong : null);
        }}
        onSend={send}
        onPreview={() => preview(true)}
      />
      {readOnly.dialog}
    </div>
  );
}

/** What SMS and WhatsApp reach for the audience as it stands, asked again a moment after it or the ticks change; nothing unless one is ticked on a first message with someone in To. */
const COUNT_WAIT_MS = 300;

function useTextsReach(
  eventId: string,
  who: Who,
  follows: boolean,
  channels: readonly GuestMessageChannel[],
  kind?: 'invitation',
): GuestMessageCheck | null {
  const asks =
    (channels.includes('sms') || channels.includes('whatsapp')) && !follows && !nobodyIn(who);
  const key = asks ? JSON.stringify([audienceOf(who), channels, kind]) : null;
  const [got, setGot] = useState<{ key: string; check: GuestMessageCheck } | null>(null);

  useEffect(() => {
    if (key == null) return;

    let current = true;
    const timer = window.setTimeout(() => {
      const [audience, ticked, invitation] = JSON.parse(key) as [
        ReturnType<typeof audienceOf>,
        GuestMessageChannel[],
        'invitation' | null,
      ];

      api
        .guestMessageCheck(eventId, {
          ...audience,
          channels: ticked,
          ...(invitation == null ? {} : { kind: invitation }),
        })
        .then(
          (check) => current && setGot({ key, check }),
          () => current && setGot(null),
        );
    }, COUNT_WAIT_MS);

    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [eventId, key]);

  return key != null && got?.key === key ? got.check : null;
}

/** Later's first time: the next whole hour at least an hour away, or ten minutes ahead when the event ends sooner. */
function laterFirst(endsAt: string): string {
  const now = serverClock.now().getTime();
  const hour = 3_600_000;
  const next = Math.ceil((now + hour) / hour) * hour;

  return new Date(next < Date.parse(endsAt) ? next : now + 10 * 60_000).toISOString();
}

/** Who a message went to, for the box after Cancel when the page no longer holds what was typed: a list of guests is chosen again. */
function whoOf(message: GuestMessageDetails): Who {
  return message.audience === 'all' ? { kind: 'all' } : { kind: 'chosen', ids: [] };
}

function followWho(first: GuestMessageDetails): Who {
  return first.audience === 'all'
    ? { kind: 'all' }
    : {
        kind: 'chosen',
        ids: [
          ...byGuest(first.deliveries).map(([delivery]) => delivery?.guestId ?? ''),
          ...(first.untold ?? []).map((one) => one.guestId),
        ],
      };
}

function audienceOf(who: Who): Pick<GuestMessageInput, 'audience' | 'guestIds' | 'conditions'> {
  if (who.kind === 'conditions') return { audience: 'conditions', conditions: [...who.conditions] };

  return who.kind === 'all' ? { audience: 'all' } : { audience: 'chosen', guestIds: [...who.ids] };
}

function nobodyIn(who: Who): boolean {
  return (
    (who.kind === 'chosen' && who.ids.length === 0) ||
    (who.kind === 'conditions' && who.conditions.length === 0)
  );
}

/** The same guests, however To names them: a saved audience renamed is still the audience the check was for. */
function sameAudience(one: Who, other: Who): boolean {
  if (one.kind === 'conditions' && other.kind === 'conditions')
    return sameConditions(one.conditions, other.conditions);
  if (one.kind === 'chosen' && other.kind === 'chosen')
    return [...one.ids].sort().join() === [...other.ids].sort().join();

  return one.kind === 'all' && other.kind === 'all';
}

function commandEnter(event: KeyboardEvent, then: () => void): void {
  if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;

  event.preventDefault();
  then();
}

/** "Email and SMS", the ways a message went; nothing when nothing was ticked. */
function channelsWords(
  channels: readonly GuestMessageChannel[],
  t: TFunction,
  keys: Record<GuestMessageChannel, string> = CHANNEL_KEY,
): string[] {
  const words = channels.map((channel) => t(`eventMessages.${keys[channel]}`));

  return words.length === 0
    ? []
    : [listFormat(currentLocale(), { type: 'conjunction' }).format(words)];
}

function reasonWords(reason: NotSentReason | null, t: TFunction): string {
  return t(`eventMessages.${notSentKey(reason)}`);
}

function notSentWords(
  channel: GuestMessageChannel,
  reason: NotSentReason | null,
  t: TFunction,
): string {
  return t(`eventMessages.${notSentOnKey(channel, reason)}`);
}

function untoldWords(one: GuestMessageCheck['cantBeTold'][number], t: TFunction): string {
  return untoldLines(one, currentLocale())
    .map(({ key, ...values }) => t(`eventMessages.${key}`, values))
    .join(' · ');
}

/** See all's list, A to Z in the reader's language. */
function byName<T extends { name: string }>(people: readonly T[]): T[] {
  const order = new Intl.Collator(currentLocale());

  return [...people].sort((one, other) => order.compare(one.name, other.name));
}

function smsDestinationWords(delivery: GuestMessageDelivery, t: TFunction): string {
  const { key, ...values } = smsDestinationLine(delivery.country, delivery.code, currentLocale());

  return t(`eventMessages.${key}`, values);
}

function smsFailureWords(reason: NotSentReason | null, code: string | null, t: TFunction): string {
  const line = smsFailureLine(reason, code);

  return t(`eventMessages.${line.key}`, { code: line.code });
}

/** The receiving server's reason in plain words, its enhanced status code (RFC 3463) after it. */
function providerWords(state: DeliveryState, code: string | null, t: TFunction): string | null {
  if (code == null) return null;

  const key = bounceKey(state, code);

  return key == null ? `(${code})` : `${t(`eventMessages.${key}`)} (${code})`;
}

function CheckCard({
  step,
  inTo,
  onSeeAll,
  onGo,
  onLater,
  onChange,
  onRetry,
  channels,
  onChannels,
  event,
}: {
  step: Exclude<Step, { kind: 'write' }>;
  /** How many To itself says it is, null while that is not known. */
  inTo: number | null;
  onRetry: (focused: boolean) => void;
  onSeeAll: (open: boolean) => void;
  onGo: (check: GuestMessageCheck, without?: GuestMessageChannel[]) => void;
  onLater: () => void;
  onChange: () => void;
  channels: readonly GuestMessageChannel[];
  onChannels: (next: GuestMessageChannel[]) => void;
  event: { id: string; organisationId: string };
}) {
  const { t } = useTranslation();
  const sentenceId = useId();
  const recheckId = useId();
  const check = step.kind === 'check' || step.kind === 'sending' ? step.check : null;
  const listing = step.kind === 'check' && step.seeAll;
  const waiting = step.kind === 'sending';
  const freshPress = useFreshPress(waiting ? null : check);
  const notSent = step.kind === 'check' ? (step.notSent ?? null) : null;

  useEffect(() => {
    const keys = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape' || key.defaultPrevented) return;
      if (document.querySelector('.mg-to-pop') != null) return;

      key.preventDefault();
      if (waiting) return;
      if (listing) onSeeAll(false);
      else onChange();
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [waiting, listing, onSeeAll, onChange]);

  if (step.kind === 'checking')
    return (
      <div className="mg-check" role="status" aria-busy="true">
        <p className="mg-check-sentence" tabIndex={-1} data-focus="check">
          {t('eventMessages.loadingNumbers')}
        </p>
      </div>
    );

  const people = step.kind === 'recheck' ? (step.people ?? inTo) : step.check.people;
  const off = check == null || waiting;
  const described = check == null ? recheckId : undefined;
  const cant = check?.cantBeTold ?? [];
  const smsOff = cant.filter((one) => one.smsOff).length;
  const email = channels.includes('email');
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');
  const onlyPages =
    check != null &&
    cant.length === check.people &&
    check.cantBeToldByTexts.some((guest) => guest.reason === 'sms_destination_unavailable');
  const told = onlyPages
    ? []
    : [
        email ? t('eventMessages.byEmail') : null,
        sms ? t('eventMessages.bySms') : null,
        whatsApp ? t('eventMessages.byWhatsApp') : null,
      ].filter((one) => one != null);

  return (
    <div
      className="mg-check"
      role="alertdialog"
      aria-label={t('eventMessages.checkName')}
      aria-describedby={sentenceId}
    >
      <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
        {people == null
          ? t('eventMessages.cannotUndoUncounted')
          : t('eventMessages.cannotUndo', { count: people })}
      </p>
      {listing ? (
        <div className="mg-all">
          <button type="button" className="desk-text mg-all-back" onClick={() => onSeeAll(false)}>
            <Glyph name="back" size={17} weight={2.2} />
            {t('eventMessages.backToCheck')}
          </button>
          <p className="mg-cant-head" tabIndex={-1} data-focus="see-all">
            {t('eventMessages.cantBeTold', { count: cant.length })}
          </p>
          <ul className="mg-all-list">
            {byName(cant).map((one) => (
              <li key={one.guestId} className="mg-all-row">
                <span className="mg-all-name">{one.name}</span>
                <span>{untoldWords(one, t)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <p className="mg-check-line">
            {[
              t('eventMessages.goesOnPage'),
              check != null && told.length === 0 ? t('eventMessages.nobodyTold') : null,
              check != null && told.length > 0
                ? t('eventMessages.toldThere', {
                    channels: listFormat(currentLocale(), { type: 'conjunction' }).format(told),
                  })
                : null,
            ]
              .filter((line) => line != null)
              .join(' ')}
          </p>
          <LetThemKnowBy channels={channels} onChange={onChannels} disabled={waiting} />
        </>
      )}
      <SendCheckStatus
        id={recheckId}
        check={step.kind === 'recheck' ? step : { at: 'known', id: 0 }}
        onRetry={onRetry}
      />
      {!listing && (
        <>
          {check != null && <SendPills check={check} channels={channels} />}
          {sms && <SmsReach check={check} names="outsideCant" />}
          {check != null && whatsApp && <WhatsAppReach check={check} />}
          {check != null && sms && whatsApp && <InsteadOfSms check={check} />}
          {email && !sms && smsOff > 0 && (
            <p className="mg-cant-head">{t('eventMessages.smsOff', { count: smsOff })}</p>
          )}
          {cant.length > 0 && (
            <div className="mg-cant" role={onlyPages ? 'status' : undefined}>
              <p className="mg-cant-head">
                {t('eventMessages.cantBeTold', { count: cant.length })}
              </p>
              {cant.slice(0, CANT_SHOWN).map((one) => (
                <p key={one.guestId}>{`${one.name} · ${untoldWords(one, t)}`}</p>
              ))}
              {cant.length > CANT_SHOWN && (
                <button
                  type="button"
                  className="desk-text"
                  data-focus="see-all-open"
                  onClick={() => onSeeAll(true)}
                >
                  {t('eventMessages.seeAll', { count: cant.length })}
                </button>
              )}
            </div>
          )}
          {check != null && !onlyPages && (
            <SendCredits
              check={check}
              email={email}
              sms={sms}
              whatsApp={whatsApp}
              wait={<SmsWait check={check} sms={sms} whatsApp={whatsApp} />}
            />
          )}
          {check != null && (
            <WaysPast
              check={check}
              channels={channels}
              event={event}
              sending={waiting}
              onWithout={(without) => onGo(check, without)}
            />
          )}
        </>
      )}
      <div className="mg-check-acts">
        <button
          type="button"
          className="button button-primary mg-go"
          data-focus="go"
          aria-describedby={described}
          {...freshPress}
          onClick={() => check != null && onGo(check)}
        >
          {people == null ? t('eventMessages.send') : t('eventMessages.sendTo', { count: people })}
        </button>
        <button
          type="button"
          className="desk-text"
          data-focus="later"
          aria-describedby={described}
          {...offButton(off)}
          onClick={onLater}
        >
          {t('eventMessages.later')}
        </button>
        <button type="button" className="desk-text" {...offButton(waiting)} onClick={onChange}>
          {t('eventMessages.changeIt')}
        </button>
      </div>
      {notSent != null && <NotSentLine words={notSent} />}
    </div>
  );
}

function ToPopover({
  who,
  guests,
  addresses,
  chip,
  choosingFirst,
  eventId,
  book,
  setBook,
  counted,
  groups,
  say,
  onPick,
  onClose,
  onNobody,
  invite = false,
}: {
  who: Who;
  guests: PickableGuest[] | null;
  addresses: boolean;
  chip: RefObject<HTMLButtonElement | null>;
  choosingFirst: boolean;
  eventId: string;
  book: AudienceBook;
  setBook: (change: (book: AudienceBook) => AudienceBook) => void;
  counted: Counted;
  groups: Groups;
  say: (words: string) => void;
  onPick: (who: Who) => void;
  onClose: (toChip: boolean) => void;
  onNobody: () => void;
  /** On an invitation, Not yet invited is a quick pick after All guests (sc-3971). */
  invite?: boolean;
}) {
  const { t } = useTranslation();
  const notInvited = useAudienceMatch(eventId, invite ? NOT_INVITED : null);
  const [choosing, setChoosing] = useState(
    choosingFirst || (who.kind === 'chosen' && who.ids.length === 0),
  );
  const [kept, setKept] = useState(who.kind === 'conditions' ? who.conditions : []);
  const box = useRef<HTMLDivElement>(null);
  const focusLater = useFocusLater(box);
  const titleId = useId();
  const name = useId();
  const chosen = who.kind === 'chosen' ? who.ids : [];
  const number = numberFormat(currentLocale());
  const coming = useAudienceMatch(eventId, QUICK_CONDITIONS.coming);
  const notReplied = useAudienceMatch(eventId, QUICK_CONDITIONS.notReplied);
  const quickCounts = { notInvited, coming, notReplied };
  const pick: Picked | 'all' | 'chosen' =
    who.kind !== 'conditions'
      ? who.kind
      : who.pick.startsWith('saved:') &&
          !book.audiences.some((one) => `saved:${one.id}` === who.pick)
        ? 'who'
        : who.pick;
  const shared = { eventId, book, setBook, focusLater, say };
  /** The chosen pick shows the composer's own count, so its number is absent while that is not known. */
  const quickCount = (quick: keyof typeof quickCounts): number | null =>
    who.kind === 'conditions' &&
    pick === quick &&
    (counted.count == null || !changedFrom(who, book.audiences))
      ? counted.count
      : quickCounts[quick].count;
  const notInvitedCount = quickCount('notInvited');

  useEffect(() => {
    if (!choosing) box.current?.querySelector<HTMLElement>('input:checked')?.focus();
  }, [choosing]);

  useEffect(() => {
    const keys = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape' || key.defaultPrevented) return;

      key.preventDefault();
      onClose(true);
    };
    const outside = (pointer: PointerEvent) => {
      const target = pointer.target as Node;

      if (!box.current?.contains(target) && !chip.current?.contains(target)) onClose(false);
    };

    document.addEventListener('keydown', keys);
    document.addEventListener('pointerdown', outside);

    return () => {
      document.removeEventListener('keydown', keys);
      document.removeEventListener('pointerdown', outside);
    };
  }, [chip, onClose]);

  function conditions(next: readonly GuestCondition[], picked: Picked): void {
    setKept(next);
    onPick({ kind: 'conditions', conditions: next, pick: picked });
  }

  if (choosing)
    return (
      <div
        ref={box}
        className="mg-pop mg-to-pop mgt-pop mgc-pop"
        role="dialog"
        aria-labelledby={titleId}
      >
        <ChoosePanel
          chosen={chosen}
          guests={guests}
          addresses={addresses}
          titleId={titleId}
          onPick={(ids) => onPick({ kind: 'chosen', ids })}
          onBack={() => setChoosing(false)}
          onClose={() => onClose(true)}
          onDoneNone={onNobody}
        />
      </div>
    );

  return (
    <div ref={box} className="mg-pop mg-to-pop mgt-pop" role="dialog" aria-labelledby={titleId}>
      <div className="mg-pop-head">
        <h3 id={titleId} className="mg-to-title">
          {t('eventMessages.to')}
        </h3>
        <button
          type="button"
          className="mg-close"
          aria-label={t('eventMessages.closeTo')}
          onClick={() => onClose(true)}
        >
          <Glyph name="clear" size={18} weight={2.4} />
        </button>
      </div>
      <div className="mgt-scroll">
        <fieldset className="mg-radios">
          <legend className="desk-unseen">{t('eventMessages.to')}</legend>
          {sortedGroups(book.audiences).map((one) => (
            <SavedRow
              key={one.id}
              shared={shared}
              audience={one}
              radio={{ name, checked: pick === `saved:${one.id}` }}
              groups={groups}
              onChoose={() => conditions(one.conditions.map(asCondition), `saved:${one.id}`)}
              onGone={() => {
                if (who.kind === 'conditions' && who.pick === `saved:${one.id}`)
                  onPick({ ...who, pick: 'who' });
                focusLater('input:checked');
              }}
            />
          ))}
          <label className="mg-radio-row">
            <input
              type="radio"
              name={name}
              className="desk-radio"
              checked={pick === 'all'}
              onChange={() => onPick({ kind: 'all' })}
            />
            <span className="today-grow">{t('eventMessages.allGuests')}</span>
            {guests != null && (
              <span className="mg-radio-count">{number.format(guests.length)}</span>
            )}
          </label>
          {invite && (
            <label className="mg-radio-row">
              <input
                type="radio"
                name={name}
                className="desk-radio"
                checked={pick === 'notInvited'}
                onChange={() => conditions(NOT_INVITED, 'notInvited')}
              />
              <span className="today-grow">{t('eventMessages.notYetInvited')}</span>
              {notInvitedCount != null && (
                <span className="mg-radio-count">{number.format(notInvitedCount)}</span>
              )}
            </label>
          )}
          {QUICKS.map((quick) => {
            const count = quickCount(quick);

            return (
              <label key={quick} className="mg-radio-row">
                <input
                  type="radio"
                  name={name}
                  className="desk-radio"
                  checked={pick === quick}
                  onChange={() => conditions(QUICK_CONDITIONS[quick], quick)}
                />
                <span className="today-grow">
                  {t(`eventMessages.${quick === 'coming' ? 'coming' : 'hasntReplied'}`)}
                </span>
                {count != null && <span className="mg-radio-count">{number.format(count)}</span>}
              </label>
            );
          })}
          <label className="mg-radio-row">
            <input
              type="radio"
              name={name}
              className="desk-radio"
              checked={pick === 'chosen'}
              onChange={() => {
                onPick({ kind: 'chosen', ids: chosen });
                setChoosing(true);
              }}
            />
            <span className="today-grow">{t('eventMessages.chooseGuests')}</span>
            {who.kind === 'chosen' && (
              <span className="mg-radio-count">{number.format(chosen.length)}</span>
            )}
          </label>
          {who.kind === 'chosen' && (
            <div className="mg-who-block">
              <button type="button" className="desk-text" onClick={() => setChoosing(true)}>
                {chosen.length === 0
                  ? t('eventMessages.chooseGuests')
                  : `${t('eventMessages.chosen', { count: chosen.length })} · ${t('eventMessages.change')}`}
              </button>
            </div>
          )}
          <label className="mg-radio-row">
            <input
              type="radio"
              name={name}
              className="desk-radio"
              checked={pick === 'who'}
              onChange={() => conditions(who.kind === 'conditions' ? who.conditions : kept, 'who')}
            />
            <span className="today-grow">{t('eventMessages.guestsWho')}</span>
          </label>
        </fieldset>
        {who.kind === 'conditions' && (
          <WhoBlock
            shared={shared}
            who={who}
            counted={counted}
            groups={groups}
            onConditions={(next) =>
              conditions(next, pick === 'all' || pick === 'chosen' ? 'who' : pick)
            }
            onSaved={(saved) => onPick({ ...who, pick: saved })}
          />
        )}
      </div>
    </div>
  );
}

const NOT_INVITED: GuestCondition[] = [{ type: 'notInvited' }];

const QUICK_CONDITIONS: Record<Quick, GuestCondition[]> = {
  coming: [{ type: 'coming' }],
  notReplied: [{ type: 'notReplied' }],
};

const SKELETON_ROWS = 7;

/** Choose guests: search by name (and address, with guests.manage), tick guests one by one, Done. Every tick is kept at once, so Escape keeps it too. */
function ChoosePanel({
  chosen,
  guests,
  addresses,
  titleId,
  onPick,
  onBack,
  onClose,
  onDoneNone,
}: {
  chosen: readonly string[];
  guests: PickableGuest[] | null;
  addresses: boolean;
  titleId: string;
  onPick: (ids: string[]) => void;
  onBack: () => void;
  onClose: () => void;
  onDoneNone: () => void;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const ids = useId();
  const loading = guests == null;
  const shown = matching(guests ?? [], typed, addresses);
  const total = guests?.length ?? 0;
  const active = shown.some((guest) => guest.id === at) ? at : (shown[0]?.id ?? null);

  useEffect(() => {
    list.current?.closest('.mgc')?.querySelector<HTMLElement>('input[type=search]')?.focus();
  }, []);

  function tick(guest: PickableGuest): void {
    setAt(guest.id);
    onPick(
      chosen.includes(guest.id) ? chosen.filter((id) => id !== guest.id) : [...chosen, guest.id],
    );
  }

  function move(key: KeyboardEvent<HTMLInputElement>): void {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key.key)) return;

    const boxes = [...(list.current?.querySelectorAll<HTMLInputElement>('[data-guest]') ?? [])];
    const now = boxes.indexOf(document.activeElement as HTMLInputElement);
    const next =
      key.key === 'Home'
        ? 0
        : key.key === 'End'
          ? boxes.length - 1
          : Math.min(boxes.length - 1, Math.max(0, now + (key.key === 'ArrowDown' ? 1 : -1)));
    const target = boxes[next];

    key.preventDefault();
    if (target == null) return;
    setAt(target.dataset.guest ?? null);
    target.focus();
  }

  const status = loading
    ? t('eventMessages.loadingGuests')
    : typed.trim() === ''
      ? t('eventMessages.guests', { count: total })
      : t('eventMessages.shown', { shown: shown.length, total });

  return (
    <div className="mgc">
      <div className="mg-pop-head">
        <button
          type="button"
          className="mg-close mgc-back"
          aria-label={t('eventMessages.backToTo')}
          onClick={onBack}
        >
          <Glyph name="back" size={18} weight={2.4} />
        </button>
        <h3 id={titleId} className="mg-to-title mgc-title">
          {t('eventMessages.chooseGuests')}
        </h3>
        <button
          type="button"
          className="mg-close"
          aria-label={t('eventMessages.closeTo')}
          onClick={onClose}
        >
          <Glyph name="clear" size={18} weight={2.4} />
        </button>
      </div>
      <SearchField
        label={t('eventMessages.find')}
        clearLabel={t('eventMessages.clearSearch')}
        value={typed}
        off={loading}
        describedBy={`${ids}-status`}
        onChange={setTyped}
        onClear={() => setTyped('')}
        onEnter={() => list.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()}
      />
      <p id={`${ids}-status`} className="mgc-status" role="status">
        {status}
      </p>
      <div className="mgc-scroll">
        {loading ? (
          <ul className="mgc-skeleton" aria-hidden="true">
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <li key={index} className="mgc-skeleton-row">
                <span className="mgc-skeleton-box" />
                <span className="mgc-skeleton-lines">
                  <span className="mgc-skeleton-bar" />
                  {addresses && <span className="mgc-skeleton-bar is-short" />}
                </span>
              </li>
            ))}
          </ul>
        ) : shown.length === 0 ? (
          <div className="mgc-none">
            <p className="mgc-none-head">{t('eventMessages.noMatch')}</p>
            <button
              type="button"
              className="desk-text"
              onClick={() => {
                setTyped('');
                list.current?.closest('.mgc')?.querySelector<HTMLElement>('input')?.focus();
              }}
            >
              {t('eventMessages.clear')}
            </button>
          </div>
        ) : null}
        <ul
          ref={list}
          className="mgc-list"
          aria-labelledby={titleId}
          hidden={loading || shown.length === 0}
        >
          {shown.map((guest) => {
            const said = [
              addresses && guest.email != null ? `${ids}-${guest.id}-at` : null,
              guest.flag == null ? null : `${ids}-${guest.id}-flag`,
            ].filter(Boolean);

            return (
              <li key={guest.id}>
                <label className={chosen.includes(guest.id) ? 'mgc-row is-on' : 'mgc-row'}>
                  <input
                    type="checkbox"
                    className="gs-box mgc-box"
                    checked={chosen.includes(guest.id)}
                    tabIndex={guest.id === active ? 0 : -1}
                    aria-labelledby={`${ids}-${guest.id}-name`}
                    aria-describedby={said.length > 0 ? said.join(' ') : undefined}
                    data-guest={guest.id}
                    onFocus={() => setAt(guest.id)}
                    onKeyDown={move}
                    onChange={() => tick(guest)}
                  />
                  <span className="mgc-words">
                    <span id={`${ids}-${guest.id}-name`} className="mgc-name">
                      {guest.name}
                    </span>
                    {addresses && guest.email != null && (
                      <span id={`${ids}-${guest.id}-at`} className="mgc-address">
                        {guest.email}
                      </span>
                    )}
                    {guest.flag != null && (
                      <span
                        id={`${ids}-${guest.id}-flag`}
                        className={guest.flag === 'no_address' ? 'mgc-flag' : 'mgc-flag is-stopped'}
                      >
                        <span
                          className={
                            guest.flag === 'no_address' ? 'mg-mark is-none' : 'mg-mark is-notsent'
                          }
                          aria-hidden="true"
                        />
                        {reasonWords(guest.flag, t)}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mgc-foot">
        <p className="mgc-chosen" aria-live="polite">
          {t('eventMessages.chosen', { count: chosen.length })}
        </p>
        <button
          type="button"
          className="button button-primary mgc-done"
          onClick={() => (chosen.length === 0 ? onDoneNone() : onClose())}
        >
          {t('eventMessages.done')}
        </button>
      </div>
    </div>
  );
}

function ChosenChips({
  ids,
  guests,
  off,
  onPick,
  onMore,
}: {
  ids: readonly string[];
  guests: PickableGuest[] | null;
  off: boolean;
  onPick: (ids: string[]) => void;
  onMore: () => void;
}) {
  const { t } = useTranslation();
  const people = ids.flatMap((id) => guests?.find((guest) => guest.id === id) ?? []);
  const left = people.length - CHIPS_SHOWN;

  if (people.length === 0) return null;

  return (
    <ul className="mgc-chips" aria-label={t('eventMessages.chosenTo')}>
      {people.slice(0, CHIPS_SHOWN).map((guest) => (
        <li key={guest.id} className="mg-cond mgc-chip">
          {guest.name}
          <button
            type="button"
            aria-label={t('eventMessages.remove', { name: guest.name })}
            {...offButton(off)}
            onClick={() => onPick(ids.filter((id) => id !== guest.id))}
          >
            <Glyph name="clear" size={13} weight={2.6} />
          </button>
        </li>
      ))}
      {left > 0 && (
        <li>
          <button type="button" className="desk-text mgc-more" {...offButton(off)} onClick={onMore}>
            {t('eventMessages.more', { count: left })}
          </button>
        </li>
      )}
    </ul>
  );
}

/** sc-3981: who Send reminder left out, while To still holds exactly the guests it chose. The region is in the page before it fills, so a screen reader hears it and focus stays where it is. */
function LeftOutLine({
  who,
  leftOut,
  off,
  onChange,
}: {
  who: Who;
  leftOut: (LeftOut & { ids: readonly string[] }) | undefined;
  off: boolean;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const line =
    leftOut != null && who.kind === 'chosen' && sameIds(who.ids, leftOut.ids)
      ? leftOutWords(t, leftOut)
      : null;
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSaid(line), 0);

    return () => window.clearTimeout(timer);
  }, [line]);

  return (
    <div role="status" className="mgc-left">
      {said != null && (
        <p className="mgc-left-line">
          <Glyph name="info" size={16} weight={2.4} />
          <span className="mgc-left-words">{said}</span>
          <button
            type="button"
            className="desk-text"
            data-focus="left-out"
            {...offButton(off)}
            onClick={onChange}
          >
            {t('eventMessages.leftOutChange')}
          </button>
        </p>
      )}
    </div>
  );
}

function useMessage(
  eventId: string,
  id: string,
  ask: number,
): GuestMessageDetails | null | 'failed' {
  const [message, setMessage] = useState<GuestMessageDetails | null | 'failed'>(null);

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.guestMessage(eventId, id, { signal }),
      () => !current,
    ).then(
      (found) => current && setMessage(found),
      () => current && setMessage((was) => (was == null || was === 'failed' ? 'failed' : was)),
    );

    return () => {
      current = false;
    };
  }, [eventId, id, ask]);

  return message;
}

/** A large send's deliveries each reach the hub, and a read started on every one cancels the last before it lands, so nothing shows until they stop (sc-144027). */
const HUB_READS_APART = 2_000;

/** How long to wait before each read of a message the server has yet to send; the hub re-reads it when it goes, so after these it waits for the hub alone. */
const READS_WHILE_SENDING = [1500, 3000, 6000, 12000, 24000];

/** Long enough for a screen reader to finish the queued line before who it reached replaces it. */
const SAID_APART = 1_500;

function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const left = new Set(ids);
  left.delete(id);

  return left;
}

/** Its ten seconds are over and the server has yet to send it: it reads as Sending, with no Cancel left to press (sc-131925). */
function going(message: GuestMessageDetails, ended: ReadonlyMap<string, string>): boolean {
  return message.state === 'countdown' && ended.get(message.id) === countdownDeadline(message);
}

/** A conversation's messages, each as it loads, in the order given, a message the stream holds standing in until its own read answers, unless its ten seconds had run out when the conversation opened (lead on #6741). They are read a few at a time, those not yet shown first and then the newest first, so a long conversation read again leaves room for a countdown's start and its Cancel, and the message counting down is read before the old ones (sc-134137). */
function useMessages(
  eventId: string,
  ids: readonly string[],
  ask: number,
  over: number,
  stream: ReadonlyMap<string, MessageRead>,
  onRead: (read: MessageRead, generation: number) => void,
  onGone: (id: string) => void,
): (GuestMessageDetails | null | 'failed')[] {
  const [loaded, setLoaded] = useState<Readonly<Record<string, MessageRead | 'failed'>>>({});
  const key = ids.join(' ');
  const gone = useEffectEvent(onGone);
  const heard = useEffectEvent(onRead);
  const shown = useRef(new Set<string>());
  const [stale] = useState(
    () =>
      new Set(
        ids.flatMap((id) => {
          const read = stream.get(id);

          return read != null &&
            (read.message.state !== 'sent' || read.message.sending) &&
            countdownRunOut(read.message)
            ? [read]
            : [];
        }),
      ),
  );

  useEffect(() => {
    let current = true;
    const all = key.split(' ');
    const order = [
      ...all.filter((id) => !shown.current.has(id)),
      ...all.filter((id) => shown.current.has(id)).reverse(),
    ];

    void readFewAtATime(
      order,
      (id) =>
        gate(
          (signal) => {
            const at = Date.now();

            return api.guestMessage(eventId, id, { signal }).then((message) => ({ message, at }));
          },
          () => !current,
        ).then(
          (found) => {
            if (!current) return;
            shown.current.add(id);
            setLoaded((was) => ({ ...was, [id]: found }));
            heard(found, ask);
          },
          (error: unknown) => {
            if (!current) return;
            if (error instanceof ApiError && error.status === 404) gone(id);
            setLoaded((was) =>
              was[id] == null || was[id] === 'failed' ? { ...was, [id]: 'failed' } : was,
            );
          },
        ),
      () => !current,
    );

    return () => {
      current = false;
    };
  }, [eventId, key, ask, over]);

  return ids.map((id) => {
    const one = loaded[id];

    const read = stream.get(id);
    const known = read == null || stale.has(read) ? undefined : read;
    if (one === 'failed') return known?.message ?? one;

    return known != null && (one == null || known.at > one.at)
      ? known.message
      : (one?.message ?? null);
  });
}

/** The day line above a day's first message in a conversation (sc-124596): Today, or the day, in the event's zone. */
function DayRule({ at, timeZone }: { at: string; timeZone: string }) {
  const { t } = useTranslation();
  const now = useServerNow();

  return (
    <li className="mg-day">
      <span>{dayLineWords(at, now, currentLocale(), timeZone) ?? t('eventMessages.dayToday')}</span>
    </li>
  );
}

/** The message in its ten seconds as Send answered it: its countdown shows from the answer, with no read in between, so a slow network costs none of the ten seconds (sc-134137). */
function answered(sent: GuestMessageSent, at: number): MessageRead | undefined {
  return sent.message == null ? undefined : { message: sent.message, at };
}

/** The message just scheduled, read before its conversation opens so the conversation shows it before its row in the list does (sc-131925). */
function knownOf(eventId: string, id: string): Promise<MessageRead | undefined> {
  const at = Date.now();

  return gate
    .write(() => api.guestMessage(eventId, id))
    .then(
      (message) => ({ message, at }),
      () => undefined,
    );
}

/** A follow-up just sent or scheduled is in its conversation from its first second, before the list has it (sc-131925). */
function idsOf(known: string[], sent: string | undefined, retried: string[]): string[] {
  return [...new Set([...known, ...retried, ...(sent == null ? [] : [sent])])];
}

function reachedOf(message: GuestMessageDetails): { reached: number; of: number } {
  return {
    reached: message.reached,
    of: peopleOf(message),
  };
}

/** Said once, when Soirely first reads it as gone after its ten seconds, and drawn under it while it sends (sc-144027). */
function queuedWords(message: GuestMessageDetails, t: TFunction): string {
  const guests = byGuest(message.deliveries);

  if (message.kind === 'invitation')
    return t('eventMessages.invite.queued', {
      count:
        guests.length === 0
          ? (message.people ?? 0)
          : guests.filter((guest) => guest.some((one) => one.state !== 'not_sent')).length,
    });

  return t('eventMessages.queued', { count: message.people ?? guests.length });
}

function MessagePane({
  desk,
  ids,
  mark,
  keys,
  onMarked,
  ask,
  stream,
  onRead,
  greets,
  onWho,
  failed,
  onRetry,
  onCancelled,
  onFollow,
  kept,
  followRefusal,
  follow,
  resend,
}: {
  desk: Desk;
  ids: readonly string[];
  mark: MessageConversationRow | undefined;
  keys: boolean;
  onMarked: (row: MessageConversationRow, done: boolean) => void;
  ask: number;
  stream: ReadonlyMap<string, MessageRead>;
  onRead: (read: MessageRead, generation?: number) => void;
  greets: string | null;
  onWho: (id: string) => void;
  failed: readonly FailedFollowUp[];
  onRetry: (failed: FailedFollowUp) => void;
  onCancelled: (message: GuestMessageDetails) => void;
  onFollow: (who: Who, body: string, count: number) => void;
  /** A returned follow-up's words, shown in the off field once nobody is left to send them to (ux, #180221). */
  kept?: string | undefined;
  followRefusal?: { body: string; words: string } | undefined;
  /** The follow-up being written, at the foot in place of Write a follow-up, its check at the end of the conversation (sc-131925). */
  follow?:
    | ((
        end: HTMLElement | null,
        onCover: (covered: boolean) => void,
        count: number,
        cancelHeld: () => boolean,
        followChip: string | undefined,
      ) => ReactNode)
    | undefined;
  resend?: ReactNode;
}) {
  const { t } = useTranslation();
  const marking = useConversationMark(desk.event.id, (done) => {
    if (mark != null) onMarked(mark, done);
  });
  const [over, setOver] = useState(0);
  const [end, setEnd] = useState<HTMLLIElement | null>(null);
  const [cover, setCover] = useState(false);
  const [ended, setEnded] = useState<ReadonlyMap<string, string>>(new Map());
  /** From its first read as counting down here until its queued line is said, a message draws no queued line and reads as sending once sent; one already done by then reads as sending, its line drawn, until who it reached is said (sc-165308). */
  const [untold, setUntold] = useState<ReadonlySet<string>>(new Set());
  const [telling, setTelling] = useState<ReadonlySet<string>>(new Set());
  const read = useMessages(desk.event.id, ids, ask, over, stream, onRead, (id) => {
    const one = read.find((it) => it != null && it !== 'failed' && it.id === id);
    if (settleCancel(id, 'cancelled')) return;
    if (desk.missed.has(id) && one != null && one !== 'failed') stopped(one);
  });
  const unseen = read.flatMap((one) =>
    one != null && one !== 'failed' && one.state === 'countdown' && !untold.has(one.id)
      ? [one.id]
      : [],
  );
  if (unseen.length > 0) setUntold((ids) => new Set([...ids, ...unseen]));
  const waiting = read.some((one) => one != null && one !== 'failed' && going(one, ended));
  const loaded = read.map((one, at) => {
    const past = pastCountdown(desk.cancels.get(ids[at] ?? ''));
    if (
      past != null &&
      (isUnconfirmed(desk.cancels.get(past.id)) ||
        one == null ||
        one === 'failed' ||
        one.state !== 'sent')
    )
      return past;

    return one != null &&
      one !== 'failed' &&
      (going(one, ended) || (one.state === 'sent' && (untold.has(one.id) || telling.has(one.id))))
      ? { ...one, state: 'sent' as const, sending: true }
      : one;
  });
  const [message = null, ...rest] = loaded;
  const counts = loaded.filter(
    (one): one is GuestMessageDetails =>
      one != null && one !== 'failed' && one.state === 'countdown' && one.sendsAt != null,
  );
  const counted = counts.at(-1)?.id ?? null;
  /** A Cancel on its way for each message, so one never blocks another's. */
  const stopping = useRef(new Set<string>());
  const goneWithFocus = useRef<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [stopRefused, setStopRefused] = useState<{ id: string; presses: number } | null>(null);
  const halt = useMessagesStop();

  /** Nothing went: a follow-up or New goes back in the box, and a Send now is Scheduled again with focus on its Send now. */
  function stopped(one: GuestMessageDetails, restored?: MessageRead): void {
    if (desk.missed.has(one.id)) desk.unmiss([one.id]);
    if (one.goes !== 'later') onCancelled(one);
    else {
      if (restored == null) setOver((n) => n + 1);
      else onRead(restored);
      if (restored == null || restored.message.state === 'scheduled')
        desk.focus(`send-now-${one.id}`);
    }
  }

  function cancel(one: GuestMessageDetails): void {
    if (stopping.current.has(one.id)) return;
    stopping.current.add(one.id);
    const followUp = one.follows != null && one.goes !== 'later';
    const tries = desk.missed.get(one.id)?.tries ?? 0;
    closeCancel(one.id);
    if (desk.missed.has(one.id)) desk.unmiss([one.id]);
    holdCountdown(one, countdownReads(one));
    if (followUp) desk.asked(one);
    const stop = () => api.stopGuestMessageCountdown(desk.event.id, one.id);
    const cancelOutsideGate = one.kind === 'message' && one.goes !== 'later';
    const answer = cancelOutsideGate ? stop() : gate.write(stop);
    const confirmed = (restored: GuestMessageDetails | undefined) => {
      if (one.goes !== 'later' || restored != null) holdCountdown(one, null);
      stopped(one, restored == null ? undefined : { message: restored, at: Date.now() });
    };
    if (followUp)
      void answer.catch((error: unknown) => {
        const outcome = certainOutcome(error);
        if (outcome != null) settleCancel(one.id, outcome);
      });
    cancelAnswered(answer, () => !followUp && countdownRunOut(one), {
      lateAfterShortWait: followUp || cancelOutsideGate,
      late: (restored) => {
        if (settleCancel(one.id, 'cancelled')) return;
        desk.unmiss([one.id]);
        confirmed(restored);
      },
    })
      .then(confirmed, (error: unknown) => {
        const over = countdownRunOut(one);
        const refusal = cancelRefusal(error, over);
        if (one.goes !== 'later' || refusal !== 'cancelled') holdCountdown(one, null);
        if (refusal === 'cancelled') return stopped(one);
        if (followUp && certainOutcome(error) == null) {
          desk.unanswered(one, tries + 1);
          if (over) return;
        }
        desk.miss({ id: one.id, line: refusal, tries: tries + 1 });
        setOver((n) => n + 1);
      })
      .finally(() => {
        stopping.current.delete(one.id);
        if (followUp) desk.answered(one.id);
      });
  }

  useEffect(() => {
    if (!waiting) return;
    let id = 0;
    const later = (tries: number) => {
      if (tries === READS_WHILE_SENDING.length) return;
      id = window.setTimeout(() => {
        setOver((n) => n + 1);
        later(tries + 1);
      }, READS_WHILE_SENDING[tries]);
    };
    later(0);

    return () => window.clearTimeout(id);
  }, [waiting]);

  const was = useRef(new Map<string, GuestMessageState>());
  const countedDown = useRef(new Set<string>());
  /** The one message whose Reached is still to be said; a later one takes its place. */
  const toSay = useRef<string | null>(null);
  const releases = useRef(new Map<string, number>());
  const states = read
    .map((one) => (one == null || one === 'failed' ? '' : `${one.id}:${one.state}:${one.sending}`))
    .join(' ');
  /** The page's status region is a send's one voice: the queued line once it goes, and who it reached once it reads as sent (sc-144027). */
  const saySending = useEffectEvent(() => {
    for (const one of read) {
      if (one == null || one === 'failed') continue;
      const queued = was.current.get(one.id) === 'countdown' && one.state === 'sent';
      if (queued) desk.say(queuedWords(one, t), () => told(one.id, !one.sending));
      if (one.state === 'countdown') countedDown.current.add(one.id);
      else if (one.state !== 'sent') {
        countedDown.current.delete(one.id);
        if (was.current.get(one.id) === 'countdown') setUntold((ids) => without(ids, one.id));
      } else if (!one.sending && countedDown.current.delete(one.id)) {
        const { reached, of } = reachedOf(one);
        const words = one.noRecipientsLeft
          ? t('eventMessages.noRecipientsLeft')
          : t('eventMessages.reached', { count: reached, total: of });
        toSay.current = queued ? one.id : null;
        if (queued) release(one.id, words);
        else desk.say(words);
      }
      was.current.set(one.id, one.state);
    }
  });

  function told(id: string, done: boolean): void {
    setUntold((ids) => without(ids, id));
    if (done) setTelling((ids) => new Set(ids).add(id));
  }

  useEffect(() => saySending(), [states]);
  /** Each message leaves `telling` on its own timer, so a later message's words never hold its receipt back. */
  function release(id: string, words: string): void {
    window.clearTimeout(releases.current.get(id));
    releases.current.set(
      id,
      window.setTimeout(() => {
        releases.current.delete(id);
        const drawn = () => setTelling((ids) => without(ids, id));
        if (toSay.current !== id) return drawn();
        toSay.current = null;
        desk.say(words, drawn);
      }, SAID_APART),
    );
  }

  useEffect(() => {
    const timers = releases.current;

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  /** Each message Soirely is still counting keeps its own countdown and Cancel; the newest takes Cmd/Ctrl+Z and the focus after Send (lead's #171748). */
  const countdownOf = (one: GuestMessageDetails): ReactNode =>
    one.state === 'countdown' && one.sendsAt != null ? (
      <Countdown
        key={one.id}
        eventId={desk.event.id}
        message={one}
        newest={one.id === counted}
        say={desk.say}
        onShown={desk.shown}
        onCancel={() => cancel(one)}
        onOver={(until, hadFocus) => {
          if (until != null) cancelRanOut(one.id);
          setEnded((ends) => {
            const now = new Map(ends);
            if (until == null) now.delete(one.id);
            else now.set(one.id, until);

            return now;
          });
          if (hadFocus) desk.focus(saidKey(one.id), { stay: true });
        }}
        onGoneWithFocus={(id) => {
          goneWithFocus.current = id;
        }}
      />
    ) : null;

  // Soirely's word that it went came before this device's 0: focus on its Cancel goes to it all the same (sc-147622).
  useLayoutEffect(() => {
    const id = goneWithFocus.current;
    if (id == null) return;
    goneWithFocus.current = null;
    const one = loaded.find((it) => it != null && it !== 'failed' && it.id === id);
    if (one != null && one !== 'failed' && one.state === 'sent') desk.focus(saidKey(id));
  });
  const missed = desk.missed;
  const settled = loaded.filter(
    (one): one is GuestMessageDetails =>
      one != null &&
      one !== 'failed' &&
      missed.has(one.id) &&
      (one.state === 'scheduled' || one.state === 'cancelled'),
  );
  const onSettled = useEffectEvent(() => {
    for (const one of settled) if (!settleCancel(one.id, 'cancelled')) stopped(one);
  });
  const settledIds = settled.map((one) => one.id).join(' ');

  useEffect(() => onSettled(), [settledIds]);

  const toSayUnconfirmed = loaded.flatMap((one) => {
    const open = one == null || one === 'failed' ? undefined : desk.cancels.get(one.id);

    return open != null && isUnconfirmed(open) && !open.said ? [open.message.id] : [];
  });
  const sayUnconfirmed = useEffectEvent(() => {
    if (toSayUnconfirmed.length === 0) return;
    toSayUnconfirmed.forEach(cancelSaid);
    desk.say(t('eventMessages.cancelUnconfirmed'));
  });
  const unsaid = toSayUnconfirmed.join(' ');

  useEffect(() => sayUnconfirmed(), [unsaid]);

  const nextSend = useEffectEvent(() => {
    if (counted == null) return;
    const over = [...missed.keys()].filter((id) => counts.every((one) => one.id !== id));
    if (over.length > 0) desk.unmiss(over);
  });

  useEffect(() => nextSend(), [counted]);

  /** Its line while it counts down, and from 0 on that it went (sc-134174). */
  const lineOf = (one: GuestMessageDetails): Missed | null => {
    const line = missed.get(one.id);
    if (line == null) return null;

    return one.state === 'countdown' ? line : { ...line, line: 'went' };
  };
  const held: Held = {
    eventId: desk.event.id,
    organisationId: desk.event.organisationId,
    timeZone: desk.event.timeZone,
    endsAt: desk.event.concludedAt ?? desk.event.endsAt,
    manage: desk.manage,
    say: desk.say,
    focus: desk.focus,
    changed: () => setOver((n) => n + 1),
    heard: onRead,
    editing,
    checking,
    onEdit: (one) => {
      setChecking(null);
      setEditing({ id: one.id, version: one.version, refused: null });
      desk.focus('body');
    },
    onSendNow: (one) => {
      setEditing(null);
      setChecking(one.id);
      desk.focus('check');
    },
    onKeep: () => {
      setEditing(null);
      setChecking(null);
    },
    stopRefused,
    onStopRefused: (id) =>
      setStopRefused((was) => ({ id, presses: was?.id === id ? was.presses + 1 : 1 })),
  };

  if (message == null) return <Bones />;
  if (message === 'failed')
    return (
      <div className="mg-in">
        <p className="mg-idle-line" role="alert">
          {t('eventMessages.loadFailed')}
        </p>
      </div>
    );

  const title = titleOf(message, t);
  const changePreview = message.changePreview;
  const people = message.people ?? reachedOf(message).of;
  const followRecipients =
    followRefusal != null || message.changeAudience?.gone === true
      ? 0
      : followUpRecipientCount(message, people);
  const followChip =
    message.kind === 'change'
      ? changeFollowUpChip(message.changeAudience, followRecipients, currentLocale(), t) ||
        undefined
      : undefined;
  const writingFollow = followRecipients === 0 ? undefined : follow;
  const covered = writingFollow != null && cover;
  const shown = [message, ...rest.filter((one) => one != null && one !== 'failed')];
  const opens = opensDay(shown, desk.event.timeZone);
  const dayRule = (one: GuestMessageDetails) =>
    opens[shown.indexOf(one)] === true ? (
      <DayRule at={messageDayAt(one)} timeZone={desk.event.timeZone} />
    ) : null;

  return (
    <div className="mg-in">
      {!covered && (
        <ConversationHeader
          lead={<GroupMark size={44} />}
          title={title}
          line={headWords(message, t)}
        >
          {desk.manage &&
            writingFollow == null &&
            mark != null &&
            (mark.section === 'needsYou' || mark.done != null) && (
              <button
                type="button"
                className="desk-text"
                aria-keyshortcuts={keys ? 'E' : undefined}
                onClick={() => void marking.mark(mark.key, mark.done == null)}
                {...offButton(marking.marking, { dim: false })}
              >
                {mark.done == null && <Glyph name="tick" size={17} weight={2.3} />}
                {t(mark.done == null ? 'eventMessages.markAsDone' : 'eventMessages.markAsWaiting')}
              </button>
            )}
          <PaneBell />
        </ConversationHeader>
      )}
      {!covered && marking.failed != null && (
        <MessagesActionFailure
          action={{ kind: marking.failed.done ? 'done' : 'waiting' }}
          failure={marking.failed.failure}
        />
      )}
      {!covered && (
        <ol
          className="mg-stream"
          role="log"
          aria-live="off"
          aria-label={title}
          ref={newestMarkedInView}
        >
          {dayRule(message)}
          {changePreview != null && (
            <li className="mg-said is-host">
              <div className="mg-soirely">
                <Glyph name="mail" size={16} />
                <div className="mg-soirely-words">
                  <p className="mg-soirely-title">{changePreview.title}</p>
                  {message.changeAudience?.mixed === true ? (
                    <ChangeReceiptItems
                      items={changePreview.items.map((item) => {
                        const audience = changeItemAudience(item, changePreview.items.length);
                        return {
                          key: item.kind,
                          line: item.line,
                          audience:
                            audience.who == null
                              ? changeAudienceCountWords(audience.count, t)
                              : t(audience.who, { name: audience.name }),
                        };
                      })}
                    />
                  ) : (
                    changePreview.items.map(({ kind, line }) => <p key={kind}>{line}</p>)
                  )}
                  <p>{changePreview.openYourPage}</p>
                </div>
              </div>
              <p className="mg-meta is-end">
                <span className="mg-bit is-prose">{t('eventMessages.invite.soirelysOwn')}</span>
              </p>
            </li>
          )}
          {message.kind === 'invitation' ? (
            <InvitationSaid
              message={message}
              eventId={desk.event.id}
              hosts={desk.event.hosts}
              greets={greets}
              timeZone={desk.event.timeZone}
              countdown={countdownOf(message)}
              missed={lineOf(message)}
              onWho={() => onWho(message.id)}
            />
          ) : (
            <Said
              message={message}
              countdown={countdownOf(message)}
              missed={lineOf(message)}
              untold={untold.has(message.id)}
              held={held}
              onWho={() => onWho(message.id)}
            />
          )}
          {rest.map((one) =>
            one == null || one === 'failed' ? null : (
              <FollowUp
                key={one.id}
                message={one}
                count={people}
                dayRule={dayRule(one)}
                countdown={countdownOf(one)}
                missed={lineOf(one)}
                unconfirmed={isUnconfirmed(desk.cancels.get(one.id))}
                untold={untold.has(one.id)}
                held={held}
                onWho={() => onWho(one.id)}
              />
            ),
          )}
          {failed.map((one) => (
            <li key={one.key} className="mg-said is-host">
              <div className="mg-bubble is-host is-faded">
                {one.input.subject != null && (
                  <p className="mg-subject-line">{one.input.subject}</p>
                )}
                <p>
                  <MessageWords wire={one.input.message} />
                </p>
              </div>
              <FailedMessageLine
                text={followUpFailureWords(
                  one.offline,
                  one.input.goes === 'later' ? one.input.at : null,
                  desk.event,
                  t,
                )}
                label={t('eventMessages.tryAgain')}
                waiting={one.waiting}
                onRetry={() => onRetry(one)}
              />
            </li>
          ))}
          {mark?.done != null && (
            <li className="mg-system" data-newest={mark.done.at}>
              <Glyph name="tick" size={15} weight={2.1} />
              <p>
                {t('eventMessages.doneByMany', {
                  name: mark.done.by,
                  time: formatEventClock(mark.done.at, desk.event.timeZone, currentLocale()),
                })}
              </p>
            </li>
          )}
          {writingFollow != null && <li ref={setEnd} className="mg-stream-end" />}
          {resend != null && (
            <li className="mg-said is-host" data-newest="resend">
              {resend}
            </li>
          )}
        </ol>
      )}
      {!covered && unsent(message.state) && halt.stop != null && (
        <StoppedNotice
          organisation={halt.stop.organisation}
          when={stoppedWhen(halt.stop.stoppedAt, desk.event.timeZone, t)}
        />
      )}
      {editing != null && message.id === editing.id && (
        <EditBox
          key={message.id}
          message={message}
          edit={editing}
          held={held}
          event={desk.event}
          guests={desk.guests}
          onRefused={(refused) => setEditing({ ...editing, refused })}
          onSaved={(version) => setEditing({ ...editing, version })}
        />
      )}
      {writingFollow?.(
        end,
        setCover,
        followRecipients,
        () =>
          rest.some(
            (one) =>
              one != null &&
              one !== 'failed' &&
              one.goes !== 'later' &&
              (stopping.current.has(one.id) || isUnconfirmed(desk.cancels.get(one.id))),
          ),
        followChip,
      )}
      {writingFollow == null && resend == null && !unsent(message.state) && (
        <MiniComposer
          desk={desk}
          chip={audienceWords(message, t)}
          lockedChip={followChip}
          placeholder={t('eventMessages.writeFollowUp')}
          follows={followRecipients}
          kept={followRefusal?.body ?? (followRecipients === 0 ? kept : undefined)}
          refusal={followRefusal?.words}
          onWrite={(_openTo, body) => onFollow(followWho(message), body, followRecipients)}
        />
      )}
    </div>
  );
}

/** "To all guests · 96 · on their page · told by Email": who it went to, how many, and how they were told; one that has not gone says only where it stands, with no count, even where the API counts who matches now (sc-117928). */
function headWords(message: GuestMessageDetails, t: TFunction): string {
  const to = audienceWords(message, t);
  const status = statusWord(message, t);

  if (status != null) return `${to} · ${status}`;
  if (message.people == null) return to;

  const count = numberFormat(currentLocale()).format(message.people);

  if (message.kind === 'invitation' && message.goes === 'now')
    return [to, count, ...channelsWords(message.channels, t)].join(' · ');

  const [channels] = channelsWords(message.channels, t, HEAD_CHANNEL_KEY);
  const page =
    channels == null
      ? t('eventMessages.headOnTheirPage', { count: message.people })
      : t('eventMessages.headToldBy', { count: message.people, channels });

  return [to, count, page].filter(Boolean).join(' · ');
}

function statusWord(message: GuestMessageDetails, t: TFunction): string | null {
  switch (message.state) {
    case 'scheduled':
      return t('eventMessages.scheduled');
    case 'cancelled':
      return message.reason === 'messages_stopped'
        ? t('messagesStopped.rowStatus')
        : t('eventMessages.cancelledTag');
    case 'too_late':
      return t('eventMessages.notSentTooLate');
    default:
      return null;
  }
}

/** A follow-up in its conversation, under the line saying who it went to (Messaging-B-Web, MessagesStream). */
function FollowUp({
  message,
  count,
  dayRule,
  countdown,
  missed,
  unconfirmed,
  untold,
  held,
  onWho,
}: {
  message: GuestMessageDetails;
  count: number;
  dayRule: ReactNode;
  countdown: ReactNode;
  missed: Missed | null;
  unconfirmed: boolean;
  untold: boolean;
  held: Held;
  onWho: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      {dayRule}
      <li className="mg-system" data-newest={message.id}>
        <Glyph name="group" size={15} weight={2.1} />
        <p>{t('eventMessages.followLine', { count: message.people ?? count })}</p>
      </li>
      <Said
        message={message}
        countdown={countdown}
        missed={missed}
        unconfirmed={unconfirmed}
        untold={untold}
        held={held}
        onWho={onWho}
      />
    </>
  );
}

function SentNoteMeta({ message, timeZone }: { message: GuestMessageDetails; timeZone: string }) {
  const { t } = useTranslation();
  const at = messageDayAt(message);

  return (
    <p className="mg-meta is-end">
      <span className="mg-bit">{t('eventMessages.onTheirPage')}</span>
      <span aria-hidden="true">·</span>
      <span className="mg-bit is-prose mg-note-sender">
        {message.sentBy} ·{' '}
        <time dateTime={at}>{formatEventClock(at, timeZone, currentLocale())}</time>
      </span>
    </p>
  );
}

/** Soirely's invitation in its conversation (Messaging-B-Web, `invited`, `inviteCountdown`, `inviteSent`): Make live's send under the line saying so, with no bubble; the composer's with the hosts' note as their own bubble, none when it had no note; then who it reached and who is now Invited. */
function InvitationSaid({
  message,
  eventId,
  hosts,
  greets,
  timeZone,
  countdown,
  missed,
  onWho,
}: {
  message: GuestMessageDetails;
  eventId: string;
  hosts: readonly string[];
  greets: string | null;
  timeZone: string;
  countdown: ReactNode;
  missed: Missed | null;
  onWho: () => void;
}) {
  const { t } = useTranslation();
  const fromMakeLive = message.goes === 'now';
  const note = message.message.trim();
  const guestId = message.noRecipientsLeft ? null : invitationGuest(message, greets);
  const counting = message.state === 'countdown';

  return (
    <>
      {fromMakeLive && (
        <li className="mg-system">
          <Glyph name="events" size={15} weight={2.1} />
          <p>{t('eventMessages.invite.sentWhenLive', { name: message.sentBy })}</p>
        </li>
      )}
      <InvitationCard eventId={eventId} guestId={guestId} />
      <li className="mg-said is-host">
        {note !== '' && (
          <div
            className={`mg-bubble is-host ${counting ? 'is-arriving' : 'is-sent'}`}
            tabIndex={-1}
            data-focus={saidKey(message.id)}
          >
            <p className="mg-subject-line">
              {t('eventMessages.invite.noteFrom', { hosts: hostsLine(hosts, currentLocale()) })}
            </p>
            <p>
              <MessageWords wire={message.message} />
            </p>
          </div>
        )}
        {note !== '' &&
          (counting ? (
            <p className="mg-meta is-end">
              <span className="mg-bit">{whenWords(message.sentAt, timeZone)}</span>
            </p>
          ) : (
            <SentNoteMeta message={message} timeZone={timeZone} />
          ))}
        {countdown}
        {!counting && message.sending && <SendingReceipt message={message} onWho={onWho} />}
        <NotCancelledLine missed={missed} />
        {!counting && !message.sending && <MessageReceipt message={message} onWho={onWho} />}
      </li>
      {!counting && !message.noRecipientsLeft && message.reached > 0 && (
        <li className="mg-system">
          <Glyph name="tick" size={15} weight={2.1} />
          <p>{t('eventMessages.invite.nowInvited', { count: message.reached })}</p>
        </li>
      )}
    </>
  );
}

/** A message's bubble, where focus goes when its countdown's Cancel had it at 0 (sc-147622). */
function saidKey(id: string): string {
  return `said:${id}`;
}

const NOT_CANCELLED_KEY = {
  offline: 'eventMessages.notCancelledOffline',
  retry: 'eventMessages.notCancelledRetry',
  went: 'eventMessages.notCancelledWent',
} as const;

/** A Cancel that did not stop it (sc-134174), under the countdown and above who it reached. Its words are set after it shows, so each change and each failed Cancel is said once; where its place differs once the message is sent, its key keeps it one live region (sc-151896). */
function NotCancelledLine({ missed }: { missed: Missed | null }) {
  const { t } = useTranslation();
  const words = missed == null ? '' : t(NOT_CANCELLED_KEY[missed.line]);
  const now = `${missed?.tries ?? 0} ${words}`;
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    if (words === '') return;
    const timer = window.setTimeout(() => setSaid(now), 60);

    return () => window.clearTimeout(timer);
  }, [now, words]);

  if (missed == null) return null;

  return (
    <p className="mg-not-cancelled" role="status">
      {said === now && <Glyph name="alert" size={15} weight={2.2} />}
      {said === now && <span>{words}</span>}
    </p>
  );
}

/** The page's status region says it: a live region here would say it again each time the conversation is reopened. */
function UnconfirmedLine() {
  const { t } = useTranslation();

  return (
    <p className="mg-not-cancelled is-unconfirmed">
      <Glyph name="clock" size={15} weight={2.2} />
      <span>{t('eventMessages.cancelUnconfirmed')}</span>
    </p>
  );
}

function MessageReceipt({ message, onWho }: { message: GuestMessageDetails; onWho: () => void }) {
  const { t } = useTranslation();
  const { reached, of } = reachedOf(message);

  return (
    <div className="mg-receipt">
      {!message.noRecipientsLeft && (
        <ReachBar parts={[{ group: 'reached', count: reached }]} of={of} />
      )}
      <p className="mg-receipt-words">
        {message.noRecipientsLeft
          ? t('eventMessages.noRecipientsLeft')
          : t('eventMessages.reached', { count: reached, total: of })}
      </p>
      <button type="button" className="desk-text mg-who" onClick={onWho}>
        {t('eventMessages.whoItReached')}
        <Glyph name="chevron" size={15} weight={2.4} />
      </button>
    </div>
  );
}

/** A message the server is sending: Sending…, and how many it has reached once it has deliveries to count; none before, as its ten seconds end (sc-131925). Who it reached opens from its first delivery (sc-3966, 19 Dec). */
function SendingReceipt({ message, onWho }: { message: GuestMessageDetails; onWho: () => void }) {
  const { t } = useTranslation();
  const { reached, of } = reachedOf(message);

  if (message.deliveries.length === 0)
    return (
      <div className="mg-receipt">
        <p className="mg-sending">
          <span className="mg-spin" aria-hidden="true" />
          {t('eventMessages.sending')}
        </p>
      </div>
    );

  return (
    <div className="mg-receipt">
      <p className="mg-sending">
        <span className="mg-spin" aria-hidden="true" />
        {t('eventMessages.sending')} ·{' '}
        {t('eventMessages.reachedSoFar', { count: reached, total: of })}
      </p>
      <button type="button" className="desk-text mg-who" onClick={onWho}>
        {t('eventMessages.whoItReached')}
        <Glyph name="chevron" size={15} weight={2.4} />
      </button>
    </div>
  );
}

/** One message in its conversation: the words on the guests' page, and who it reached. From its 0 it reads Sending…, and its queued line is drawn as it is said, once Soirely is sending it (sc-165308). */
function Said({
  message,
  countdown,
  missed,
  unconfirmed = false,
  untold,
  held,
  onWho,
}: {
  message: GuestMessageDetails;
  countdown: ReactNode;
  missed: Missed | null;
  /** Drawn in the sent message's own place, so focus on its bubble stays there once it is known to have gone (sc-203924). */
  unconfirmed?: boolean;
  untold: boolean;
  held: Held;
  onWho: () => void;
}) {
  const { t } = useTranslation();
  const { of } = reachedOf(message);
  const hasNote = message.kind !== 'change' || message.message.trim() !== '';

  if (unsent(message.state)) return <Unsent message={message} held={held} />;

  if (message.state === 'countdown')
    return (
      <li className="mg-said is-host">
        <div
          className="mg-bubble is-host is-arriving"
          tabIndex={-1}
          data-focus={saidKey(message.id)}
        >
          {message.subject != null && message.subject.trim() !== '' && (
            <p className="mg-subject-line">{message.subject}</p>
          )}
          <p>
            <MessageWords wire={message.message} />
          </p>
        </div>
        <p className="mg-meta is-end">
          <span className="mg-bit">{whenWords(message.sentAt, held.timeZone)}</span>
        </p>
        {countdown}
        <NotCancelledLine key="notCancelled" missed={missed} />
      </li>
    );

  return (
    <>
      <li className="mg-said is-host">
        {hasNote && (
          <>
            <div
              className="mg-bubble is-host is-sent"
              tabIndex={-1}
              data-focus={saidKey(message.id)}
            >
              {message.subject != null && message.subject.trim() !== '' && (
                <p className="mg-subject-line">{message.subject}</p>
              )}
              <p>
                <MessageWords wire={message.message} />
              </p>
            </div>
            {unconfirmed ? (
              <p className="mg-meta is-end">
                <span className="mg-bit">{whenWords(message.sentAt, held.timeZone)}</span>
              </p>
            ) : message.kind === 'change' ? (
              <SentNoteMeta message={message} timeZone={held.timeZone} />
            ) : (
              <p className="mg-meta is-end">
                <span className="mg-bit">{t('eventMessages.onTheirPage')}</span>
                <span aria-hidden="true">·</span>
                <span className="mg-bit">{`${message.sentBy} · ${whenWords(message.sentAt, held.timeZone)}`}</span>
              </p>
            )}
          </>
        )}
        {message.audience === 'conditions' && !message.sending && (
          <p className="mg-goes">
            {t('eventMessages.workedOut', {
              time: timeWords(message.sentAt, held.timeZone),
              guests: t('eventMessages.guests', { count: of }),
            })}
          </p>
        )}
        {unconfirmed && <UnconfirmedLine />}
        {message.sending && !unconfirmed && <SendingReceipt message={message} onWho={onWho} />}
        <NotCancelledLine key="notCancelled" missed={unconfirmed ? null : missed} />
        {!message.sending && <MessageReceipt message={message} onWho={onWho} />}
      </li>
      {message.sending && !untold && !unconfirmed && (
        <li className="mg-status">
          <Glyph name="info" size={15} weight={2.2} />
          <p>{queuedWords(message, t)}</p>
        </li>
      )}
      {heldSentLines(heldCountsOf(message.deliveries), t).map((line) => (
        <li key={line} className="mg-system">
          <Glyph name="clock" size={15} weight={2.1} />
          <p>{line}</p>
        </li>
      ))}
    </>
  );
}

/** Waiting for credits, pinned under Automatic messages while anything waits (sc-3932): not a conversation, so it never reads as one. */
function HeldRow({
  eventId,
  held,
  on,
  onOpen,
}: {
  eventId: string;
  held: readonly HeldMessage[];
  on: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const line = heldListLine(held, t);
  const title = t('eventMessages.held.waitingForCredits');

  return (
    <ul className="mg-rows">
      <li>
        <button
          type="button"
          className={on ? 'mg-row mg-held-row is-on' : 'mg-row mg-held-row'}
          aria-label={`${title}, ${line}`}
          aria-current={on ? 'true' : undefined}
          data-focus="row:held"
          onClick={onOpen}
        >
          <ClockMark eventId={eventId} />
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className="desk-row-name">{title}</span>
            </span>
            <span className="desk-row-line">{line}</span>
          </span>
        </button>
      </li>
    </ul>
  );
}

/** The queue in the order held, which is the order it is tried; no row is numbered or marked next (Decided, 6 Dec). Above it, the way past for whoever reads it. */
function HeldPane({
  event,
  held,
  titleOf,
}: {
  event: OrganisationEvent;
  held: readonly HeldMessage[];
  titleOf: (one: HeldMessage) => string;
}) {
  const { t } = useTranslation();
  const state = useSessionState();
  const session = state.status === 'signedIn' ? state.session : null;
  const adds =
    session != null &&
    session.organisation?.id === event.organisationId &&
    can(session, 'billing.manage');
  const title = t('eventMessages.held.waitingForCredits');

  return (
    <div className="mg-in is-reached">
      <ConversationHeader
        lead={<ClockMark eventId={event.id} size={44} />}
        title={title}
        line={heldListLine(held, t)}
      >
        <PaneBell />
      </ConversationHeader>
      <div className="mg-reached-body">
        <p className="mg-reached-line">{t('eventMessages.held.inOrder')}</p>
        <div className="mg-held-past">
          {adds ? (
            <Link className="button mg-held-add" to="/app/settings/plan-and-billing">
              {t('eventMessages.addCredits')}
            </Link>
          ) : (
            <AskOwner event={event} />
          )}
        </div>
        <ol className="mg-people" aria-label={title}>
          {held.map((one) => {
            const name = one.guestName ?? '';

            return (
              <li key={one.id} className="mg-person">
                <span className="mg-avatar is-40" aria-hidden="true">
                  {initials(name)}
                </span>
                <div className="mg-person-words">
                  <p className="mg-person-name">{name}</p>
                  <p className="mg-held-line">
                    <DeliveryMark kind="held" />
                    <span>
                      <strong>
                        {t(one.channel === 'sms' ? 'eventMessages.sms' : 'eventMessages.whatsApp')}
                      </strong>
                      {` · ${titleOf(one)}`}
                    </span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function heldTitle(one: HeldMessage, messages: readonly GuestMessageRow[], t: TFunction): string {
  if (one.cue != null) return one.cue;
  if (one.automatic != null)
    return t('eventMessages.held.fromAutomatic', {
      name:
        one.automatic === 'reminders' || one.automatic === 'beforeYouCome'
          ? automaticName(one.automatic, t)
          : one.automatic,
    });
  const message = messages.find((row) => row.id === one.messageId);

  return message == null ? '' : titleOf(message, t);
}

type ReachPart = { group: ReceiptGroup; count: number };

const BAR: Record<ReceiptGroup, string> = {
  inProgress: 'in-progress',
  held: 'in-progress',
  bounced: 'bounced',
  failed: 'bounced',
  notConfirmed: 'not-confirmed',
  tooLate: 'not-sent',
  stopped: 'not-sent',
  optedOut: 'opted-out',
  skipped: 'not-sent',
  noEmail: 'none',
  cant: 'none',
  cantBeTold: 'none',
  pageOnly: 'none',
  reached: 'reached',
};

/** One bar in parts, a part per group of guests, on a track for the rest of `of`. */
function ReachBar({
  parts,
  of,
  size = 'small',
}: {
  parts: readonly ReachPart[];
  of: number;
  size?: 'small' | 'big';
}) {
  const { t } = useTranslation();
  const width = 1000;
  const gap = 4;
  const shown = parts.filter((part) => part.count > 0);
  const room = width - gap * Math.max(shown.length - 1, 0);
  const widths = shown.map((part) => Math.max(8, (part.count / Math.max(of, 1)) * room));
  const starts = widths.map((_, index) =>
    widths.slice(0, index).reduce((sum, one) => sum + one + gap, 0),
  );
  const reached = parts.find((part) => part.group === 'reached')?.count ?? 0;

  return (
    <svg
      className={`mg-bar is-${size}`}
      viewBox={`0 0 ${width} 10`}
      preserveAspectRatio="none"
      role="img"
      aria-label={t('eventMessages.reached', { count: reached, total: of })}
    >
      <rect className="mg-bar-track" x={0} y={0} width={width} height={10} />
      {shown.map((part, index) => (
        <rect
          key={part.group}
          className={`mg-bar-${BAR[part.group]}`}
          x={starts[index]}
          y={0}
          width={widths[index]}
          height={10}
        />
      ))}
    </svg>
  );
}

const CHANNEL_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;
const HEAD_CHANNEL_KEY = { ...CHANNEL_KEY, email: 'headEmail' } as const;

const MARKS: Record<GuestMessageDelivery['state'], Mark> = {
  queued: 'sending',
  sent: 'sent',
  delivered: 'delivered',
  read: 'delivered',
  reported_as_spam: 'delivered',
  bounced: 'bounced',
  not_sent: 'notsent',
};

function initials(name: string): string {
  return name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => [...part][0]?.toLocaleUpperCase() ?? '')
    .join('');
}

function ReachedPane({
  desk,
  id,
  ask,
  stopped,
  onBack,
  onResend,
}: {
  desk: Desk;
  id: string;
  ask: number;
  stopped: boolean;
  onBack: () => void;
  onResend: (channels: GuestMessageChannel[]) => void;
}) {
  const { t } = useTranslation();
  const [again, setAgain] = useState(0);
  const message = useMessage(desk.event.id, id, ask + again);
  const head =
    message != null && message !== 'failed' ? (
      <div className="mg-reached-top">
        <button type="button" className="desk-back" onClick={onBack}>
          <Glyph name="back" size={17} weight={2.4} />
          {titleOf(message, t)}
        </button>
        <PaneBell top />
      </div>
    ) : null;
  return (
    <ReachedList
      desk={desk}
      id={id}
      message={message}
      head={head}
      stopped={stopped}
      refresh={() => setAgain((value) => value + 1)}
      onResend={onResend}
    />
  );
}

type ReachMessage = Pick<
  GuestMessageDetails,
  'channels' | 'deliveries' | 'untold' | 'noRecipientsLeft' | 'pageSeen'
> &
  Partial<
    Pick<
      GuestMessageDetails,
      'textable' | 'told' | 'updated' | 'whatsAppable' | 'textsStopped' | 'sending'
    >
  > &
  Pick<AutomaticSendDetails, 'noEmailGuests' | 'recoveryGuests'>;

function ReachedList({
  desk,
  id,
  message,
  head,
  renderSummary,
  refresh,
  stopped,
  onResend,
}: {
  desk: Desk;
  id: string;
  message: ReachMessage | null | 'failed';
  head: ReactNode;
  renderSummary?: (now: number) => ReactNode;
  refresh: () => void;
  stopped: boolean;
  onResend: (channels: GuestMessageChannel[]) => void;
}) {
  const { t } = useTranslation();
  const before = id === 'before-you-come';
  const [show, setShow] = useState<Show | null>(null);
  const [menu, setMenu] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [trying, setTrying] = useState<string | null>(null);
  const [destinationRefusal, setDestinationRefusal] = useState<{
    guestId: string;
    words: string;
  } | null>(null);
  const [fixing, setFixing] = useState<{ guestId: string; fix: AddressFix } | null>(null);
  const [offered, setOffered] = useState<{
    guestId: string;
    fix: AddressFix;
    address: string;
  } | null>(null);
  const [againRefused, setAgainRefused] = useState(false);
  const halt = useMessagesStop();
  /** Where a send was refused because messages are stopped: `resend`, or `person:{guestId}` for Send again and Send by SMS. Counted, so a second press reads out again. */
  const [stopRefused, setStopRefused] = useState<{ at: string; count: number } | null>(
    stopped ? { at: 'resend', count: 1 } : null,
  );
  const [suppressed, setSuppressed] = useState<{
    guestId: string;
    address: string;
    reason: NonNullable<ReturnType<typeof suppressedOf>>;
  } | null>(null);
  const now = useServerNow(before ? Date.parse(desk.event.startsAt) : undefined);
  const sends = !before || now.getTime() < Date.parse(desk.event.startsAt);
  const canSendAgain = (guestId: string) =>
    sends &&
    desk.manage &&
    message != null &&
    message !== 'failed' &&
    message.recoveryGuests?.includes(guestId) !== false;
  const who =
    message == null || message === 'failed'
      ? null
      : whoItReached(message.deliveries, {
          noEmail: message.noEmailGuests,
          now: now.getTime(),
          told: message.told,
          pageSeen: message.pageSeen,
          untold: message.untold,
        });
  const shown =
    who == null
      ? (show ?? 'notReached')
      : showAfter(who, show ?? (before ? 'everyone' : firstShow(who)));

  if (who != null && shown !== show) setShow(shown);

  const whatsAppable =
    before || message == null || message === 'failed' ? [] : (message.whatsAppable ?? []);
  const texts = useTellTexts(desk.event.id, id, whatsAppable, desk.whyOff == null, message);
  const [asked, ask] = useAskedTell(`${desk.event.id}:reached:${id}`);

  const inQuestion = useRef<string | null>(null);
  const announcedDestinations = useRef(new Set<string>());
  const [destinationAnnouncement, setDestinationAnnouncement] = useState('');

  useEffect(() => {
    if (message == null || message === 'failed') return;
    const outcomes = smsDestinationOutcomes(message.deliveries);
    const changed = outcomes.filter(
      (delivery) => !announcedDestinations.current.has(smsDestinationOutcomeId(delivery)),
    );
    announcedDestinations.current = new Set(outcomes.map(smsDestinationOutcomeId));
    if (changed.length > 0) {
      setDestinationAnnouncement(
        changed
          .map((delivery) =>
            [
              delivery.name,
              t('eventMessages.sms'),
              t(`eventMessages.${stateKey(delivery)}`),
              smsDestinationWords(delivery, t),
            ]
              .filter(Boolean)
              .join(' · '),
          )
          .join('. '),
      );
    }
  }, [message, t]);

  useEffect(() => {
    const seen = () => {
      const holder = document.activeElement?.closest('[data-focus^="told:"]');
      inQuestion.current = holder?.getAttribute('data-focus')?.slice('told:'.length) ?? null;
    };

    document.addEventListener('focusin', seen);
    return () => document.removeEventListener('focusin', seen);
  }, []);

  /** A person reached before the host answers takes their question with them; focus in it goes to their name, or to the heading once their row has left the list. The question has left the page by the time this runs, so where focus was is kept as it moves. */
  useEffect(() => {
    if (who == null || asked.size === 0) return;
    const open = new Set(
      who.groups
        .filter(({ group }) => group !== 'reached' && group !== 'told')
        .flatMap(({ guests }) => guests.map(({ guestId }) => guestId)),
    );
    const gone = [...asked].filter((guestId) => !open.has(guestId));

    if (gone.length === 0) return;
    const listed = new Set(
      shownGroups(who, shown).flatMap(({ guests }) => guests.map(({ guestId }) => guestId)),
    );
    const dropped = document.activeElement == null || document.activeElement === document.body;

    for (const guestId of gone) {
      if (dropped && inQuestion.current === guestId) {
        inQuestion.current = null;
        desk.focus(listed.has(guestId) ? `person:${guestId}` : 'not-reached');
      }
    }
    ask(gone, false);
  });

  if (message === 'failed')
    return (
      <div className="mg-in">
        <p className="mg-idle-line" role="alert">
          {t('eventMessages.loadFailed')}
        </p>
      </div>
    );
  if (message == null || who == null) return <Bones />;
  if (message.noRecipientsLeft)
    return (
      <div className="mg-in is-reached">
        {head}
        <div className="mg-reached-body">
          <h2 className="mg-reached-sum" tabIndex={-1} data-focus="heading">
            {t('eventMessages.noRecipientsLeft')}
          </h2>
        </div>
      </div>
    );

  const items = showItems(who);
  const count = numberFormat(currentLocale());
  const notReachedGroups = who.groups.filter(
    (entry): entry is typeof entry & { group: Exclude<ReceiptGroup, 'reached'> } =>
      entry.group !== 'told' && entry.group !== 'reached' && entry.guests.length > 0,
  );
  const parts: ReachPart[] = [
    { group: 'reached', count: who.reached },
    ...notReachedGroups.map(({ group, guests }) => ({
      group,
      count: guests.length,
    })),
  ];
  const sections = shownGroups(who, shown);
  const heading =
    shown === 'notReached'
      ? t('eventMessages.who.notReached', {
          count: items.find((item) => item.key === 'notReached')?.count ?? 0,
        })
      : `${showWord(shown, t)} · ${count.format(items.find((item) => item.key === shown)?.count ?? 0)}`;

  const resendable = notReachedGroups
    .filter(({ group }) => group !== 'inProgress' && group !== 'held')
    .reduce(
      (sum, { guests }) =>
        sum +
        guests.filter(({ guestId }) => message.recoveryGuests?.includes(guestId) !== false).length,
      0,
    );

  function refusedByStop(at: string): void {
    setStopRefused((was) => ({ at, count: was?.at === at ? was.count + 1 : 1 }));
    desk.focus(STOPPED_FOCUS);
  }

  function stopRefusals(at: string): number {
    return stopRefused?.at === at ? stopRefused.count : 0;
  }

  function clearStopRefused(at: string): void {
    setStopRefused((was) => (was?.at === at ? null : was));
  }

  const stopWords = stoppedRefusalWords(
    'reached',
    halt.stop?.organisation ?? halt.organisation?.name ?? '',
    t,
  );

  /** A fix saved: the row reads Updated · not sent yet from the guest as they now are, and a member who can send is offered Send to {name} again. */
  function fixed(guestId: string, fix: AddressFix, address: string): void {
    setFixing(null);
    setSuppressed(null);
    refresh();
    if (canSendAgain(guestId)) {
      setOffered({ guestId, fix, address });
      setAgainRefused(false);
      desk.focus('again');
    } else desk.focus(`person:${guestId}`);
  }

  /** Send to {name} again, on the channel the fix was for, at the prices its check gives. A fixed address Soirely can't email sends nothing: the row says why and offers Fix email address again. */
  function sendAgain(
    guestId: string,
    name: string,
    channels: GuestMessageChannel[],
    address: string,
  ): void {
    if (busy != null) return;
    setBusy(guestId);
    setAgainRefused(false);
    clearStopRefused(`person:${guestId}`);
    api
      .resendCheck(desk.event.id, id, channels, guestId)
      .then<unknown>((check) => {
        const reason = suppressedOf(check, guestId);

        if (check.people === 0 && reason != null && channels.includes('email')) {
          setOffered(null);
          setSuppressed({ guestId, address, reason });
          desk.focus(`fix:${guestId}:fixEmail`);
          return 'suppressed';
        }
        if (check.people === 0) throw new Error('nobody to send to');

        return api.resend(desk.event.id, id, channels, guestId, check.rates);
      })
      .then(
        (sent) => {
          if (sent === 'suppressed') return;
          setOffered(null);
          setStatus(t('eventMessages.who.sentToSaid', { name }));
          refresh();
          desk.focus('not-reached');
        },
        (error: unknown) => {
          if (halt.learn(error)) refusedByStop(`person:${guestId}`);
          else if (before && error instanceof ApiError && error.status === 409) {
            setOffered(null);
            refresh();
            desk.focus(`person:${guestId}`);
          } else setAgainRefused(true);
        },
      )
      .finally(() => setBusy(null));
  }

  /** The host's own action: the status line says what was done, focus goes to the list's heading, and the Filter stays unless its group is left with nobody. */
  function mark(guestId: string, name: string, told: boolean): void {
    if (busy != null) return;
    setBusy(guestId);
    clearStopRefused(`person:${guestId}`);
    (told
      ? api.markGuestMessageTold(desk.event.id, id, guestId)
      : api.undoGuestMessageTold(desk.event.id, id, guestId)
    )
      .then(
        () => {
          setStatus(
            t(told ? 'eventMessages.who.markedSaid' : 'eventMessages.who.unmarkedSaid', { name }),
          );
          refresh();
          desk.focus('not-reached');
        },
        () =>
          setStatus(
            t(told ? 'eventMessages.who.markNotSaved' : 'eventMessages.who.undoNotSaved', { name }),
          ),
      )
      .finally(() => setBusy(null));
  }

  /** Tell on WhatsApp's question answered: Mark as told is the mark itself, and a mark that fails keeps the question. */
  function answer(guestId: string, name: string, told: boolean): void {
    if (!told) {
      ask([guestId], false);
      desk.focus(`wa:${guestId}`);
      return;
    }
    if (busy != null) return;
    setBusy(guestId);
    api
      .markGuestMessageTold(desk.event.id, id, guestId)
      .then(
        () => {
          ask([guestId], false);
          setStatus(t('eventMessages.who.markedSaid', { name }));
          refresh();
          desk.focus('not-reached');
        },
        (error: unknown) => {
          if (error instanceof ApiError && error.status === 403) {
            ask([guestId], false);
            refresh();
            desk.focus(`person:${guestId}`);
          } else setStatus(t('eventMessages.who.markNotSaved', { name }));
        },
      )
      .finally(() => setBusy(null));
  }

  return (
    <div className="mg-in is-reached">
      {head}
      <div className="mg-reached-body">
        <p className="desk-unseen" role="status">
          {destinationAnnouncement}
        </p>
        <div className="mg-reached-said" role="status">
          {status != null && (
            <p className="mg-status">
              <Glyph name="info" size={15} weight={2.2} />
              {status}
            </p>
          )}
        </div>
        {renderSummary?.(now.getTime()) ?? (
          <>
            <h2 className="mg-reached-sum" tabIndex={-1} data-focus="heading">
              {t(
                message.sending === true ? 'eventMessages.reachedSoFar' : 'eventMessages.reached',
                {
                  count: who.reached,
                  total: who.of,
                },
              )}
            </h2>
            {notReachedGroups.length > 0 && (
              <p className="mg-reached-line">
                {notReachedGroups
                  .map(({ group, guests }) => receiptGroupCount(group, guests.length, count, t))
                  .join(' · ')}
              </p>
            )}
            <ReachBar parts={parts} of={who.of} size="big" />
            <ul className="mg-legend">
              {parts.map(({ group, count: people }) => (
                <li key={group} className="mg-legend-item">
                  <DeliveryMark kind={RECEIPT_MARK[group]} />
                  <strong>{count.format(people)}</strong> {showWord(group, t)}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mg-reached-head">
          <h3 className="mg-reached-of" tabIndex={-1} data-focus="not-reached">
            {heading}
          </h3>
          <Menu
            items={items.map((item) => ({ ...item, word: showWord(item.key, t) }))}
            picked={shown}
            label={t('eventMessages.who.filter')}
            open={menu}
            onOpen={() => setMenu(true)}
            onClose={() => setMenu(false)}
            onPick={(key) => {
              setShow(key as Show);
              desk.focus('not-reached');
            }}
          />
        </div>
        {sections.length === 0 && EMPTY_SHOW[shown] != null && (
          <div className="mg-told-none">
            <p>{t(`eventMessages.who.${EMPTY_SHOW[shown]}`)}</p>
            {shown !== 'notReached' && (
              <button
                type="button"
                className="desk-text"
                onClick={() => {
                  setShow('notReached');
                  desk.focus('not-reached');
                }}
              >
                {t('eventMessages.who.showNotReached')}
              </button>
            )}
          </div>
        )}
        {sections.map(({ group, guests }) => {
          const word = showWord(group, t);
          const people = count.format(guests.length);

          return (
            <section key={group} className="mg-group-of" aria-label={`${word} · ${people}`}>
              <h4 className="mg-group-head">
                {word}
                <span className="mg-section-count"> · {people}</span>
              </h4>
              <ul className="mg-people">
                {guests.map(({ guestId, name: named, lines }) => {
                  const name = named ?? '';
                  const told = message.told?.[guestId];
                  const pageSeen = message.pageSeen;
                  const seenAt = pageSeen?.[guestId];
                  const updated = message.updated?.[guestId] ?? [];
                  const notReached = group !== 'reached' && group !== 'told';
                  const suppressedHere =
                    notReached && suppressed?.guestId === guestId ? suppressed : null;
                  const canFix =
                    desk.addresses && notReached && (!before || beforeAddressFixesAllowed(group));
                  const found = canFix ? addressFixesOf(lines, updated) : [];
                  const fixes: AddressFix[] =
                    suppressedHere != null && canFix && !found.includes('fixEmail')
                      ? ['fixEmail', ...found]
                      : found;
                  const lacksBoth = onlyEmailLackedPhone(lines);
                  const email = lines.find((line) => line.channel === 'email');
                  const fixingHere = fixing?.guestId === guestId ? fixing : null;
                  const offeredHere =
                    canSendAgain(guestId) && notReached && offered?.guestId === guestId
                      ? offered
                      : null;
                  const tryingHere = sends && desk.manage && notReached && trying === guestId;
                  const askedHere = desk.manage && notReached && asked.has(guestId);
                  const tells = desk.manage && notReached && whatsAppable.includes(guestId);

                  return (
                    <li key={guestId} className="mg-person">
                      <span className="mg-avatar is-40" aria-hidden="true">
                        {initials(name)}
                      </span>
                      <div className="mg-person-words">
                        <p
                          className="mg-person-name"
                          tabIndex={-1}
                          data-focus={`person:${guestId}`}
                        >
                          {name}
                        </p>
                        <ul className="mg-person-lines">
                          {showsMissingEmail(lines) && (
                            <li>
                              <DeliveryMark kind="none" />
                              <span>
                                <strong>{t('eventMessages.noEmail')}</strong>
                              </span>
                            </li>
                          )}
                          {(before ? beforeLines(lines) : lines).map((delivery) =>
                            before && beforeLineOf(delivery) != null ? (
                              <SentLine
                                key={delivery.channel}
                                delivery={delivery}
                                timeZone={desk.event.timeZone}
                                afterRecovery={lines.some((line) => line.recovery)}
                                before
                              />
                            ) : (
                              <ReachedLine
                                key={delivery.channel}
                                delivery={delivery}
                                onlyAddress={lacksBoth}
                                timeZone={desk.event.timeZone}
                                now={now.getTime()}
                                before={before}
                              />
                            ),
                          )}
                          {lacksBoth && (
                            <li>
                              <DeliveryMark kind="none" />
                              <span>
                                <strong>{t('eventMessages.noPhone')}</strong>
                              </span>
                            </li>
                          )}
                          {notReached && message.textsStopped?.includes(guestId) === true && (
                            <li>
                              <DeliveryMark kind="none" />
                              <span>
                                <strong>{t('eventMessages.smsStoppedTexts')}</strong>
                              </span>
                            </li>
                          )}
                          {group === 'pageOnly' && (
                            <li>
                              <DeliveryMark kind="none" />
                              <span>
                                <strong>{t('eventMessages.receipt.pageOnly')}</strong>
                              </span>
                            </li>
                          )}
                          {group === 'told' && told != null && (
                            <li>
                              <DeliveryMark kind="delivered" />
                              <span>
                                <strong>
                                  {t('eventMessages.who.markedToldLine', {
                                    who: told.by,
                                    when: reachWhen(told.at, now, desk.event.timeZone),
                                  })}
                                </strong>
                              </span>
                            </li>
                          )}
                          {pageSeen != null && (
                            <li>
                              <DeliveryMark kind={seenAt == null ? 'none' : 'delivered'} />
                              <span>
                                <strong>{t('guestList.conversationTheirPage')}</strong>
                                {' · '}
                                {seenAt == null
                                  ? t('eventMessages.pageNotSeen')
                                  : t('eventMessages.pageSeenAt', {
                                      time: formatEventClock(
                                        seenAt,
                                        desk.event.timeZone,
                                        currentLocale(),
                                      ),
                                    })}
                              </span>
                            </li>
                          )}
                        </ul>
                        {notReached && updated.length > 0 && fixingHere == null && (
                          <UpdatedLine updated={updated} />
                        )}
                        {fixingHere != null && (
                          <FixForm
                            eventId={desk.event.id}
                            guestId={guestId}
                            name={name}
                            fix={fixingHere.fix}
                            was={
                              email?.address == null
                                ? null
                                : { address: email.address, bounced: email.state === 'bounced' }
                            }
                            onSaved={(address) => fixed(guestId, fixingHere.fix, address)}
                            onCancel={() => {
                              setFixing(null);
                              desk.focus(`fix:${guestId}:${fixingHere.fix}`);
                            }}
                          />
                        )}
                        {fixingHere == null && offeredHere != null && (
                          <AgainOffer
                            name={name}
                            whyOff={desk.whyOff}
                            sending={busy === guestId}
                            refused={againRefused}
                            onAgain={() =>
                              sendAgain(
                                guestId,
                                name,
                                againChannelsOf(offeredHere.fix, lines),
                                offeredHere.address,
                              )
                            }
                            onNotNow={() => {
                              setOffered(null);
                              desk.focus(`person:${guestId}`);
                            }}
                          />
                        )}
                        {suppressedHere != null && fixingHere == null && (
                          <p id={`suppressed-${guestId}`} className="desk-error">
                            <Glyph name="alert" size={15} weight={2.3} />
                            {t('eventMessages.who.textSuppressed', {
                              address: suppressedHere.address,
                              reason: t(`eventMessages.${notSentKey(suppressedHere.reason)}`),
                            })}
                          </p>
                        )}
                        {destinationRefusal?.guestId === guestId && (
                          <p
                            className="desk-error"
                            role="alert"
                            tabIndex={-1}
                            data-focus={`sms-destination:${guestId}`}
                          >
                            <Glyph name="alert" size={15} weight={2.3} />
                            {destinationRefusal.words}
                          </p>
                        )}
                        {tryingHere && (
                          <TrySmsCard
                            event={desk.event}
                            messageId={id}
                            guestId={guestId}
                            name={name}
                            whyOff={desk.whyOff}
                            focus={desk.focus}
                            onSent={() => {
                              setTrying(null);
                              clearStopRefused(`person:${guestId}`);
                              setStatus(t('eventMessages.who.sentToSaid', { name }));
                              refresh();
                              desk.focus('not-reached');
                            }}
                            onStopped={() => refusedByStop(`person:${guestId}`)}
                            onDestinationRefused={(words) => {
                              setTrying(null);
                              setDestinationRefusal({ guestId, words });
                              refresh();
                              desk.focus(`sms-destination:${guestId}`);
                            }}
                            onConflict={
                              before
                                ? () => {
                                    setTrying(null);
                                    refresh();
                                    desk.focus(`person:${guestId}`);
                                  }
                                : undefined
                            }
                            onCancel={() => {
                              setTrying(null);
                              desk.focus(`try-sms:${guestId}`);
                            }}
                          />
                        )}
                        {askedHere && !tryingHere && fixingHere == null && offeredHere == null && (
                          <TellQuestion
                            guestId={guestId}
                            name={name}
                            busy={busy === guestId}
                            onAnswer={(told) => answer(guestId, name, told)}
                          />
                        )}
                        {(desk.manage || fixes.length > 0) &&
                          group !== 'reached' &&
                          !askedHere &&
                          !tryingHere &&
                          fixingHere == null &&
                          offeredHere == null && (
                            <div className="mg-acts">
                              {sends &&
                                group !== 'told' &&
                                message.textable?.includes(guestId) === true && (
                                  <button
                                    type="button"
                                    className="desk-text"
                                    data-focus={`try-sms:${guestId}`}
                                    aria-describedby={desk.whyOff}
                                    {...offButton(desk.whyOff != null || busy != null)}
                                    onClick={() => {
                                      clearStopRefused(`person:${guestId}`);
                                      setTrying(guestId);
                                    }}
                                  >
                                    {t('eventMessages.who.trySms')}
                                  </button>
                                )}
                              {fixes.map((fix) => (
                                <button
                                  key={fix}
                                  type="button"
                                  className="desk-text"
                                  data-focus={`fix:${guestId}:${fix}`}
                                  aria-describedby={
                                    suppressedHere != null && fix === 'fixEmail'
                                      ? `suppressed-${guestId}`
                                      : undefined
                                  }
                                  onClick={() => {
                                    setOffered(null);
                                    setFixing({ guestId: guestId, fix });
                                  }}
                                >
                                  {t(`eventMessages.who.${fix}`)}
                                </button>
                              ))}
                              {tells && (
                                <TellLink
                                  guestId={guestId}
                                  name={name}
                                  told={texts?.[guestId]}
                                  whyOff={desk.whyOff}
                                  onPress={() => {
                                    setTrying(null);
                                    setOffered(null);
                                    ask([guestId], true);
                                    desk.focus(`told:${guestId}`);
                                  }}
                                />
                              )}
                              {desk.manage && (
                                <button
                                  type="button"
                                  className="desk-text"
                                  {...offButton(busy != null)}
                                  onClick={() => mark(guestId, name, group !== 'told')}
                                >
                                  {t(
                                    group === 'told'
                                      ? 'eventMessages.who.undo'
                                      : 'eventMessages.who.toldInPerson',
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        <StoppedSlot
                          refusals={stopRefusals(`person:${guestId}`)}
                          words={stopWords}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {sends && desk.manage && resendable > 0 && desk.whyOffWords != null && (
        <WhyNot words={desk.whyOffWords} />
      )}
      {sends && desk.manage && resendable > 0 && halt.stop != null && (
        <StoppedNotice
          organisation={halt.stop.organisation}
          when={stoppedWhen(halt.stop.stoppedAt, desk.event.timeZone, t)}
        />
      )}
      {sends && desk.manage && resendable > 0 && (
        <StoppedSlot refusals={stopRefusals('resend')} words={stopWords} />
      )}
      {sends && desk.manage && resendable > 0 && (
        <button
          type="button"
          className="button button-primary mg-resend"
          data-focus="resend"
          aria-describedby={desk.whyOff}
          {...offButton(desk.whyOff != null)}
          onClick={() => {
            if (halt.stop != null) refusedByStop('resend');
            else onResend(message.channels);
          }}
        >
          {t('eventMessages.who.resend', { count: resendable })}
        </button>
      )}
    </div>
  );
}

/** Who it reached opens on Not reached, or on Everyone when it reached them all. */
function firstShow<T>(who: WhoItReached<T>): Show {
  return who.reached < who.of ? 'notReached' : 'everyone';
}

const EMPTY_SHOW: Partial<Record<Show, string>> = {
  notReached: 'nobodyLeft',
  reached: 'nobodyReached',
  told: 'nobodyMarked',
};

/** A Filter choice's word, and a section's: a manual message's guests with no address read No email or phone. */
function showWord(show: Show, t: TFunction): string {
  switch (show) {
    case 'everyone':
      return t('eventMessages.who.everyone');
    case 'notReached':
      return t('eventMessages.who.notReachedWord');
    case 'told':
      return t('eventMessages.who.markedAsTold');
    case 'cant':
      return t('eventMessages.who.noEmailOrPhone');
    default:
      return t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[show]}`);
  }
}

function receiptGroupCount(
  group: Exclude<ReceiptGroup, 'reached'>,
  count: number,
  format: Intl.NumberFormat,
  t: TFunction,
): string {
  if (group === 'noEmail') return t('eventMessages.withNoEmail', { count });
  if (group === 'stopped') return `${showWord(group, t)} · ${format.format(count)}`;
  return t(`eventMessages.who.${group}Count`, { count });
}

/** A paid message Soirely stopped before it went: too late for credits (sc-3946), or its credits given back after 24 hours (sc-127811). It reads with no time after it. */
function endedWords(delivery: GuestMessageDelivery, t: TFunction): string | null {
  if (delivery.state !== 'not_sent') return null;
  if (delivery.reason === 'too_late') return t('eventMessages.notSentTooLate');
  if (delivery.reason === 'stopped_after_24h') return t('eventMessages.notSentStoppedAfterADay');
  return null;
}

function StoppedDelivery({ delivery }: { delivery: GuestMessageDelivery }) {
  const { t } = useTranslation();
  return (
    <li>
      <DeliveryMark kind="notsent" />
      <span>
        <strong>
          {t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`)} ·{' '}
          {t('eventMessages.receipt.stopped')}
        </strong>
      </span>
    </li>
  );
}

function ReachedLine({
  delivery,
  onlyAddress,
  timeZone,
  now,
  before = false,
}: {
  delivery: GuestMessageDelivery;
  onlyAddress: boolean;
  timeZone: string;
  now: number;
  before?: boolean;
}) {
  const { t } = useTranslation();

  if (receiptGroupOf(delivery) === 'stopped') return <StoppedDelivery delivery={delivery} />;

  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);
  const missingAddress = delivery.state === 'not_sent' && delivery.reason === 'no_address';
  if (missingAddress) {
    const missing = notSentWords(delivery.channel, delivery.reason, t);

    return (
      <li>
        <DeliveryMark kind="none" />
        <span>
          <strong>{onlyAddress ? missing : channel}</strong>
          {!onlyAddress && ` · ${missing}`}
        </span>
      </li>
    );
  }

  const waiting = delivery.state === 'queued' && delivery.held === 'credits';
  const morning = morningWords(delivery, t);
  const unconfirmed = receiptGroupOf(delivery, now) === 'notConfirmed';
  const ended = endedWords(delivery, t);
  const stated = waiting ? t('eventMessages.heldForCredits') : ended;
  const byWhatsApp = delivery.channel === 'whatsapp';
  const sending = delivery.state === 'queued' && !waiting && morning == null;
  const why =
    delivery.reason === 'sms_destination_unavailable'
      ? smsDestinationWords(delivery, t)
      : (morning ??
        (sending
          ? t(`eventMessages.${stateKey(delivery)}`)
          : unconfirmed
            ? t('eventMessages.deliveryNotConfirmed')
            : stated != null
              ? null
              : smsFailed(delivery)
                ? smsFailureWords(delivery.reason, delivery.code, t)
                : whatsAppFailed(delivery)
                  ? null
                  : delivery.state === 'not_sent'
                    ? notSentWords(delivery.channel, delivery.reason, t)
                    : byWhatsApp
                      ? null
                      : providerWords(delivery.state, delivery.code, t)));
  const timed = before
    ? !emailFailed(delivery) &&
      morning == null &&
      !(byWhatsApp && (delivery.state === 'bounced' || delivery.state === 'not_sent')) &&
      delivery.reason !== 'stopped_after_24h'
    : (delivery.state === 'sent' && !unconfirmed) ||
      delivery.state === 'delivered' ||
      delivery.state === 'read' ||
      delivery.state === 'reported_as_spam';
  const at = delivery.at;
  const when =
    at == null || !timed
      ? null
      : before
        ? timeWords(at, timeZone)
        : reachWhen(at, new Date(now), timeZone);
  const lines = [
    why,
    when,
    before && 'address' in delivery && !byWhatsApp
      ? (delivery.address ??
        (delivery.reason === 'no_address'
          ? null
          : t(delivery.channel === 'email' ? 'eventMessages.noEmail' : 'eventMessages.noPhone')))
      : null,
  ].filter((line): line is string => line != null && line !== '');

  return (
    <li>
      <DeliveryMark
        kind={
          morning != null
            ? 'held'
            : unconfirmed
              ? 'unconfirmed'
              : emailFailed(delivery) || smsFailed(delivery) || whatsAppFailed(delivery)
                ? 'bounced'
                : byWhatsApp && delivery.reason === 'opted_out'
                  ? 'optout'
                  : MARKS[delivery.state]
        }
      />
      <span>
        <strong>
          {morning != null || sending
            ? channel
            : `${channel} · ${stated ?? t(`eventMessages.${stateKey(delivery)}`)}`}
        </strong>
        {lines.length > 0 && ` · ${lines.join(' · ')}`}
      </span>
    </li>
  );
}

function stateKey(delivery: GuestMessageDelivery) {
  if (emailFailed(delivery) || smsFailed(delivery)) return 'receipt.failed';
  if (whatsAppFailed(delivery)) return 'stateFailed';

  return DELIVERY_STATE_KEY[delivery.state];
}

const RECEIPT_MARK: Record<ReceiptGroup, Mark> = {
  inProgress: 'sending',
  held: 'held',
  bounced: 'bounced',
  failed: 'bounced',
  notConfirmed: 'unconfirmed',
  tooLate: 'notsent',
  stopped: 'notsent',
  optedOut: 'optout',
  skipped: 'notsent',
  noEmail: 'none',
  cant: 'none',
  cantBeTold: 'none',
  pageOnly: 'none',
  reached: 'delivered',
};

/** A day's Reminders to answer, opened (sc-3974): a sent record with no body and no composer. The head shows at once from its row, and every guest in its audience follows by name within their group once the deliveries load. */
function AutomaticSentPane({
  desk,
  event,
  row,
  ask,
}: {
  desk: Desk;
  event: OrganisationEvent;
  row: AutomaticSendRow;
  ask: number;
}) {
  const { t } = useTranslation();
  const [refresh, setRefresh] = useState(0);
  const [send, setSend] = useState<AutomaticSendDetails | null | 'failed'>(null);
  const [channels, setChannels] = useState<GuestMessageChannel[] | null>(null);
  const [stopped, setStopped] = useState(false);
  const now = useServerNow(row.name === 'beforeYouCome' ? Date.parse(event.startsAt) : undefined);
  const expired = row.name === 'beforeYouCome' && now.getTime() >= Date.parse(event.startsAt);
  if (channels && expired) setChannels(null);
  const state = useSessionState();
  const session = state.status === 'signedIn' ? state.session : null;
  const adds =
    session != null &&
    session.organisation?.id === event.organisationId &&
    can(session, 'billing.manage');

  useEffect(() => {
    let current = true;

    gate(
      (signal) => api.automaticSend(event.id, row.id, { signal }),
      () => !current,
    ).then(
      (found) => current && setSend(found),
      () => current && setSend((was) => (was == null || was === 'failed' ? 'failed' : was)),
    );

    return () => {
      current = false;
    };
  }, [event.id, row.id, ask, refresh]);

  const head = (
    <ConversationHeader
      lead={<ClockMark eventId={event.id} size={44} />}
      title={sentTitle(row.name, t)}
      line={[...channelsWords(row.channels, t), sentWhen(row.sentAt, event.timeZone)].join(' · ')}
    >
      <PaneBell />
    </ConversationHeader>
  );
  const what = (
    <p className="mg-reached-line">
      {row.name === 'beforeYouCome'
        ? t('eventMessages.automatic.beforeWhen')
        : t('eventMessages.automatic.sentWhat')}
    </p>
  );
  const refreshSend = () => setRefresh((value) => value + 1);
  if (row.name === 'beforeYouCome' && send != null && send !== 'failed' && channels == null) {
    return (
      <ReachedList
        desk={desk}
        id={row.id}
        message={send}
        head={head}
        renderSummary={(receiptNow) => (
          <>
            {what}
            <SentReceipt
              send={send}
              timeZone={event.timeZone}
              before
              adds={adds}
              now={receiptNow}
            />
          </>
        )}
        refresh={refreshSend}
        stopped={stopped}
        onResend={(next) => {
          setStopped(false);
          setChannels(next);
        }}
      />
    );
  }
  return (
    <div className="mg-in is-reached">
      {head}
      <div className="mg-reached-body">
        {what}
        {send == null ? (
          <ReceiptBones />
        ) : send === 'failed' ? (
          <p className="mg-idle-line" role="alert">
            {t('eventMessages.loadFailed')}
          </p>
        ) : (
          <>
            <SentReceipt
              send={send}
              timeZone={event.timeZone}
              before={row.name === 'beforeYouCome'}
              adds={adds}
              now={now.getTime()}
            />
            {channels && (
              <ResendCard
                event={event}
                messageId={row.id}
                ticked={channels}
                whyOff={desk.whyOff}
                focus={desk.focus}
                onBack={() => {
                  setChannels(null);
                  desk.focus('resend');
                }}
                onStopped={() => {
                  setStopped(true);
                  setChannels(null);
                  desk.focus(STOPPED_FOCUS);
                }}
                onConflict={() => {
                  setChannels(null);
                  refreshSend();
                  desk.focus('heading');
                }}
                onSent={(people) => {
                  setChannels(null);
                  refreshSend();
                  desk.say(t('eventMessages.queued', { count: people }));
                  desk.focus('heading');
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SentReceipt({
  send,
  timeZone,
  before,
  adds,
  now,
}: {
  send: AutomaticSendDetails;
  timeZone: string;
  before: boolean;
  adds: boolean;
  now: number;
}) {
  const { t } = useTranslation();
  const deliveries = before ? byGuest(send.deliveries).flatMap(latestLines) : send.deliveries;
  const groups = receiptGroups(deliveries, {
    noEmail: send.noEmailGuests,
    told: send.told,
    now: before ? now : undefined,
  });
  const inset = before ? beforeInsetOf(deliveries) : null;
  const of = groups.reduce((sum, one) => sum + one.guests.length, 0);
  const count = numberFormat(currentLocale());
  const groupWord = (group: ReceiptGroup) =>
    before && group === 'cant'
      ? t('eventMessages.who.noEmailOrPhone')
      : t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`);

  return (
    <>
      <h3 className="mg-reached-sum">
        {[
          t('eventMessages.reached', { count: send.reached, total: of }),
          ...groups.flatMap(({ group, guests }) => {
            if (group === 'reached' || (!before && group !== 'noEmail')) return [];
            return [receiptGroupCount(group, guests.length, count, t)];
          }),
        ].join(' · ')}
      </h3>
      <ReachBar
        parts={legendOrder(groups).map(({ group, guests }) => ({
          group,
          count: guests.length,
        }))}
        of={of}
        size="big"
      />
      <ul className="mg-legend">
        {legendOrder(groups).map(({ group, guests }) => (
          <li key={group} className="mg-legend-item">
            <DeliveryMark kind={RECEIPT_MARK[group]} />
            <strong>{count.format(guests.length)}</strong> {groupWord(group)}
          </li>
        ))}
      </ul>
      {inset != null && <BeforeInset inset={inset} adds={adds} />}
      {!before &&
        groups.map(({ group, guests }) => {
          const word = groupWord(group);
          const people = count.format(guests.length);

          return (
            <section key={group} className="mg-group-of" aria-label={`${word} · ${people}`}>
              <h4 className="mg-group-head">
                {word}
                <span className="mg-section-count"> · {people}</span>
              </h4>
              <ul className="mg-people">
                {guests.map((lines) => (
                  <SentTo key={lines[0]?.guestId} lines={lines} timeZone={timeZone} />
                ))}
              </ul>
            </section>
          );
        })}
    </>
  );
}

/** One guest: a line for each way the send went to them, in the order it went (sc-112821). */
function SentTo({ lines, timeZone }: { lines: readonly GuestMessageDelivery[]; timeZone: string }) {
  const name = lines[0]?.name ?? '';

  return (
    <li className="mg-person">
      <span className="mg-avatar is-40" aria-hidden="true">
        {initials(name)}
      </span>
      <div className="mg-person-words">
        <p className="mg-person-name">{name}</p>
        <ul className="mg-person-lines">
          {lines.map((delivery) => (
            <SentLine
              key={delivery.channel}
              delivery={delivery}
              timeZone={timeZone}
              before={false}
            />
          ))}
        </ul>
      </div>
    </li>
  );
}

/** A channel's line: its state and why, or when it reached them; a text waiting for the morning, held for credits or too late says so as a manual text does (sc-3946). */
function SentLine({
  delivery,
  timeZone,
  before,
  afterRecovery = false,
}: {
  delivery: GuestMessageDelivery;
  timeZone: string;
  before: boolean;
  afterRecovery?: boolean;
}) {
  const { t } = useTranslation();

  if (receiptGroupOf(delivery) === 'stopped') return <StoppedDelivery delivery={delivery} />;

  const own = before ? beforeWordsOf(delivery, t) : null;
  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);
  const queued = delivery.state === 'queued';
  const waits = morningWords(delivery, t);
  const morning = waits != null;
  const ended = endedWords(delivery, t);
  const failedText = smsFailed(delivery);
  const sending = queued && !morning && delivery.held !== 'credits';
  const word =
    morning || sending
      ? channel
      : queued && delivery.held === 'credits'
        ? `${channel} · ${t('eventMessages.heldForCredits')}`
        : ended != null
          ? `${channel} · ${ended}`
          : failedText
            ? `${channel} · ${t('eventMessages.receipt.failed')}`
            : [
                channel,
                ...(delivery.state === 'not_sent' && delivery.reason === 'no_address'
                  ? []
                  : [t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`)]),
              ].join(' · ');
  const why =
    delivery.reason === 'sms_destination_unavailable'
      ? smsDestinationWords(delivery, t)
      : morning
        ? waits
        : sending
          ? t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`)
          : ended != null || (queued && delivery.held === 'credits')
            ? null
            : failedText
              ? smsFailureWords(delivery.reason, delivery.code, t)
              : delivery.state === 'not_sent'
                ? notSentWords(delivery.channel, delivery.reason, t)
                : (providerWords(delivery.state, delivery.code, t) ??
                  (delivery.at == null || queued ? null : timeWords(delivery.at, timeZone)));
  const mark: Mark = failedText
    ? 'bounced'
    : delivery.state === 'not_sent'
      ? delivery.reason === 'sms_destination_unavailable'
        ? 'notsent'
        : RECEIPT_MARK[receiptGroupOf(delivery)]
      : queued && (morning || delivery.held === 'credits')
        ? 'held'
        : MARKS[delivery.state];

  if (afterRecovery && own?.kind === 'notReached') {
    return (
      <li>
        <DeliveryMark kind="none" />
        <strong>{notSentWords(delivery.channel, delivery.reason, t)}</strong>
      </li>
    );
  }

  if (own != null) {
    return (
      <li>
        <DeliveryMark kind={own.mark} />
        <span>
          <strong>{own.word}</strong>
          {own.why != null && ` · ${own.why}`}
          {own.under != null && <span className="am-sent-under">{own.under}</span>}
        </span>
      </li>
    );
  }

  return (
    <li>
      <DeliveryMark kind={mark} />
      <span>
        <strong>{word}</strong>
        {why != null && why !== '' && ` · ${why}`}
      </span>
    </li>
  );
}

type BeforeLine = {
  kind: BeforeLineKind;
  mark: Mark;
  word: string;
  why: string | null;
  under: string | null;
};

const BEFORE_MARK = {
  held: 'held',
  tooLate: 'notsent',
  notReached: 'none',
} as const satisfies Record<BeforeLineKind, Mark>;

/** Before you come's line in its demo's words: the kind `beforeLineOf` decides, and the line under it. */
function beforeWordsOf(delivery: GuestMessageDelivery, t: TFunction): BeforeLine | null {
  const own = beforeLineOf(delivery);

  if (own == null) return null;

  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);

  return {
    kind: own.kind,
    mark: BEFORE_MARK[own.kind],
    word:
      own.kind === 'held'
        ? `${channel} · ${t('eventMessages.receipt.held')}`
        : own.kind === 'tooLate'
          ? `${channel} · ${t('eventMessages.notSentTooLate')}`
          : t('eventMessages.automatic.notReached'),
    why: own.kind === 'notReached' ? notSentWords(delivery.channel, delivery.reason, t) : null,
    under: own.under == null ? null : t(`eventMessages.automatic.${own.under}`),
  };
}

function BeforeInset({
  inset,
  adds,
}: {
  inset: NonNullable<ReturnType<typeof beforeInsetOf>>;
  adds: boolean;
}) {
  const { t } = useTranslation();
  const held = inset.kind === 'held';

  return (
    <div className="am-inset am-sent-held">
      <p className="am-sent-held-words">
        <DeliveryMark kind={held ? 'held' : 'notsent'} />
        <span>
          <strong>
            {held ? t('eventMessages.receipt.held') : t('eventMessages.notSentTooLate')}
          </strong>
          <span className="am-sent-held-line">{t(`eventMessages.automatic.${inset.line}`)}</span>
        </span>
      </p>
      {held && adds && (
        <Link className="button am-sent-add" to="/app/settings/plan-and-billing">
          {t('eventMessages.addCredits')}
        </Link>
      )}
    </div>
  );
}

function morningWords(delivery: GuestMessageDelivery, t: TFunction): string | null {
  return delivery.state === 'queued' && delivery.waitsForMorning === true
    ? t('eventMessages.waitingUntil', { time: morningTime() })
    : null;
}

/** The receipt while the deliveries load: the manual pane's quiet shapes, hidden from screen readers, no spinner. */
function ReceiptBones() {
  return (
    <div className="mg-sent-bones" aria-hidden="true">
      <span className="mg-sent-bone is-sum" />
      <span className="mg-sent-bone is-bar" />
      {[0, 1, 2, 3].map((index) => (
        <span key={index} className="mg-sent-person">
          <span className="mg-sent-bone is-avatar" />
          <span className="mg-sent-bone is-line" />
        </span>
      ))}
    </div>
  );
}
