import {
  type Guest,
  type GuestChange,
  type GuestDetails as Details,
  type GuestInvitationHow,
  type GuestList,
  type Headcount,
  type OrganisationEvent,
  type TaggedGuest,
  ApiError,
  ApiUnreachableError,
  realtimeTopic,
} from '@soirely/api-client';
import {
  REPLY_KEY,
  type Choice,
  type Counts,
  type EventPhase,
  type Person,
  type Standing,
  countsOf,
  eventAllows,
  hasAllergy,
  haventLine,
  invitationLine,
  nameKey,
  repliedRefusal,
  replyDate,
  roleHolds,
  rowWords,
  shownReply,
  viewOf,
  exportNarrowing,
  exportsGuests,
  peopleInView,
  zonedAt,
  changedRows,
  readerZoneOf,
  type PastedGuestReview,
} from '@soirely/domain';
import { router, useIsFocused } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { useTranslation } from 'react-i18next';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { api } from '../api.ts';
import { followReadingAgain } from '../followTopic.ts';
import { ExportPanel, ExportSheet } from './GuestExport.tsx';
import { dateLocale } from '../i18n/index.ts';
import type { Shown } from '../kit/eventsList.ts';
import { sidebarCardOf } from '../kit/eventTop.ts';
import {
  type PhaseCard,
  filterChoices,
  invitationOfferOf,
  markOf,
  phaseCardOf,
} from '../kit/guestRows.ts';
import { checksIn, onEventDay } from '../kit/checkIn.ts';
import { CHANGED, changeLine, filterMenuWidth } from '../kit/guestChanges.ts';
import { remindOffered } from '../kit/guestReminder.ts';
import { CAME_FROM } from '../kit/outsideEvent.ts';
import { pasteBeside, pasteShown, waiting, whoseRows } from '../kit/pasteReply.ts';
import { leaveThen } from '../leaveHeld.ts';
import { type GuestReplies, guestRepliesOf, guestReplyBy, recordOffered } from '../kit/replyBy.ts';
import { type ScreenOffline, useHandOffline, useOffline, usePullToRefresh } from '../offline.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { SearchField } from './EventsSearch.tsx';
import { Glyph } from './Glyph.tsx';
import type { HeldActions } from './GuestsHeading.tsx';
import { GuestDetails, type GuestNotice, type GuestPane } from './GuestDetails.tsx';
import { GuestRecord } from './GuestRecord.tsx';
import { AgreeWhatsApp } from './GuestWhatsApp.tsx';
import { GuestForm } from './GuestForm.tsx';
import {
  ChoosePeople,
  GuestBatchReview,
  type GuestReviewInput,
  contactsPickable,
  pickContacts,
} from './GuestsFromContacts.tsx';
import { AllergyMark } from './GuestNeeds.tsx';
import { GUESTS_CARD_HEIGHT, GuestsCard } from './GuestsCard.tsx';
import { GuestsLoading } from './GuestsLoading.tsx';
import { type MarkRefusal, MarkInvited } from './GuestInvitation.tsx';
import { DraftRow, useMakeLive } from './MakeLive.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import type { LayoutKind } from '../layout/useLayout.ts';
import { type ListAndPageSpacing, ListAndPage, useListAndPageLayout } from './ListAndPage.tsx';
import { LIST_EDGES, LIST_GAP } from './listFrame.ts';
import { useReadOut } from './ReadOut.tsx';
import {
  GroupHead,
  PasteButton,
  PasteNotice,
  PasteRow,
  WhoseReply,
  usePaste,
  usePasteHeight,
} from './PasteReply.tsx';
import { MarkSlot } from './ReplyMark.tsx';
import { Back } from './SettingsParts.tsx';
import { FailedBlock, type StepProps } from './Summary.tsx';
import {
  type Anchor,
  AnchoredMenu,
  ASK_WIDTH,
  Ask,
  anchorUnder,
  useAnchorFollowsTurn,
} from './SummaryOverlays.tsx';
import { Row, RowList, TextAction } from './SummaryRows.tsx';
import { Text, type TextHandle } from './Text.tsx';
import type { SeatingOpens } from '../kit/seatingTap.ts';
import { GuestSeat } from './seating/GuestSeat.tsx';
import type { ToastAction } from './Toast.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { useSystemBack } from './useSystemBack.ts';
import { WrittenOrder } from './WrittenOrder.tsx';

/** How often the list is read again while open with no live line to the hub: changes from others show within 10 seconds. */
const READ_AGAIN_MS = 10_000;
const FOCUS_AFTER_MS = 450;

/** sc-54450's copied message and where the host is with it; it lives here only, and goes when Guests is shown again. */
interface Pasted {
  quote: string;
  all: boolean;
  typed: string;
}

/** Which Replace link… a replace was started from, so a failure shows under it (sc-55558). */
type ReplacedFrom = 'notice' | 'replace';

/** Add guest closed with its draft while the guest its name warning found is open (sc-202199). */
interface HeldDraft {
  guestId: string;
  typed: string;
  /** The guest that was open beside the list before, back once the draft is. */
  openBefore: string | null;
  from: ScreenReaderTarget | null;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; list: GuestList; headcount: Headcount };

const ADD = { kind: 'add' } as const;

function refusesAccess(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

const CHOICE_KEY: Record<Choice, string> = {
  all: 'guestList.all',
  invited: 'guestList.invited',
  coming: REPLY_KEY.coming,
  maybe: REPLY_KEY.maybe,
  noReply: REPLY_KEY.noReply,
  held: REPLY_KEY.held,
  notComing: REPLY_KEY.notComing,
  notYetInvited: REPLY_KEY.notYetInvited,
  walkIn: REPLY_KEY.walkIn,
};

/** What Guests puts in the frame's top: Add guest at the end of the title row, and on a phone the ‹ back to the list from a guest's details. */
export interface GuestsTop {
  add: (() => void) | null;
  /** Export, once someone is on the list and the person may take a copy of it (sc-3784). */
  exports: (() => void) | null;
  back: (() => void) | null;
  toSearch: boolean;
  /** Whether the page in front is a guest's, and whether their details are on it yet: a first load and a failed one keep no room for Refreshing… (sc-215926). */
  guest: 'loaded' | 'notLoaded' | null;
  /** Add guest waits with its draft, and ‹ goes back to it (sc-202199). */
  holdsDraft: boolean;
  /** On a tablet on its side with no list to show: Export and the + keep their room, as Sunk shapes while the list is read and unseen once it is empty or failed, so Assistant does not move whichever way the read ends (sc-200735). */
  held: HeldActions;
}

/** An event's Guests in the app (sc-3785): the list to find and read a guest, and the small edits; planning at scale stays on the web. */
export function EventGuests({
  event,
  cameFrom,
  filter = 'all',
  changedSince,
  opens,
  leave,
  phase,
  now,
  heading,
  refreshLine,
  addRef,
  exportRef,
  onTop,
  onOffline,
  onEventChange,
  onEventStale,
  offerLink,
  tell,
  onMessages,
  withdrawAction,
  onSeating,
  onRemind,
  onShown,
}: {
  event: OrganisationEvent;
  cameFrom?: string | undefined;
  /** The choice it opens on: a figure elsewhere opens the guests it counts (sc-3786). */
  filter?: Choice;
  /** Changed since you looked, from the look it counts from (sc-4331). */
  changedSince?: string | undefined;
  /** The guest whose details it opens on (sc-39534). */
  opens?: string | undefined;
  /** Back from the guest it opened on leaves the event, so a phone returns to Search with its term and matches (sc-39534). */
  leave?: (() => void) | undefined;
  phase: EventPhase | null;
  now: Date;
  heading: ReactNode;
  /** Refreshing…'s own line over a loaded guest's details, where it has no room beside Back (sc-215926). */
  refreshLine: ReactNode;
  /** The frame's Add guest, where focus goes back once the form closes. */
  addRef: RefObject<ViewInstance | null>;
  /** The frame's Export, where focus goes back once the dialog closes. */
  exportRef: RefObject<ViewInstance | null>;
  onTop: (top: GuestsTop) => void;
  onOffline: (offline: ScreenOffline) => void;
  onEventChange: (event: OrganisationEvent) => void;
  /** A refusal said the event's phase moved on, so the event is read again for its line. */
  onEventStale: () => void;
  offerLink: (
    guestId: string,
    from: RefObject<ScreenReaderTarget | null>,
    afterSend: () => void,
    stillOpen: () => boolean,
  ) => Promise<void>;
  /** The event's toast: Link copied, with Mark as invited for a guest not yet invited (sc-55558). */
  tell: (words: string, action?: ToastAction | null) => void;
  /** Opens the event's Messages on one conversation: the toast's Messages after Make live's Send them (sc-3971). */
  onMessages?: ((messageId: string) => void) | undefined;
  /** Takes the toast's step away and leaves its words, once the guest it was for is no longer open. */
  withdrawAction: () => void;
  /** Opens Seating from a guest's Seat card; without it there is no Seat card. */
  onSeating?: ((opens: SeatingOpens) => void) | undefined;
  /** Send reminder on a guest's details: Messages' New message with that guest alone chosen (sc-155983). */
  onRemind: (guestId: string) => void;
  /** The guest whose details are open, or null, each time that changes. */
  onShown: (guestId: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const { account, organisation } = useSignedIn();
  const eventId = event.id;
  const manages = roleHolds(event, 'guests.manage');
  const invites = phase != null && eventAllows(phase, 'invite');
  const { kind } = useListAndPageLayout(SPACING, 'nothing');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [choice, setReplyChoice] = useState<Choice>(filter);
  const [since, setSince] = useState<string | null>(changedSince ?? null);
  const [changes, setChanges] = useState<readonly GuestChange[] | null>(null);
  const [changedFailed, setChangedFailed] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const readerZone = readerZoneOf(account?.timezone);
  const sinceNow = useRef(since);
  useEffect(() => {
    sinceNow.current = since;
  }, [since]);
  const setChoice = useCallback((next: Choice) => {
    setSince(null);
    setChangedFailed(false);
    setReplyChoice(next);
  }, []);
  const chooseChanged = () => {
    setChangedFailed(false);
    api.lookAtGuestChanges(eventId).then(
      (from) => {
        setChanges(from.rows);
        setUnseen(0);
        setReplyChoice('all');
        setSince(from.since);
      },
      () => setChangedFailed(true),
    );
  };
  const [typed, setTyped] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<Standing>>(new Set());
  const [open, setOpen] = useState<string | null>(opens ?? null);
  const [pane, setPane] = useState<GuestPane>({ kind: 'loading' });
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState<{ round: number } | null>(null);
  const [editing, setEditing] = useState<TaggedGuest | null>(null);
  const [draft, setDraft] = useState<HeldDraft | null>(null);
  const [matchesGone, setMatchesGone] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [round, setRound] = useState(0);
  const [done, setDone] = useState<Done>(null);
  const [contacts, setContacts] = useState<Contacts>(null);
  const [contactsRefused, setContactsRefused] = useState(false);
  const reviewPaste = useCallback((list: PastedGuestReview) => {
    setContacts({ step: 'review', input: { source: 'pasted', list } });
  }, []);
  const [notice, setNotice] = useState<GuestNotice>(null);
  const [marking, setMarking] = useState<{ round: number; sending: boolean; refusal: MarkRefusal }>(
    { round: 0, sending: false, refusal: null },
  );
  const [markOpen, setMarkOpen] = useState(false);
  const [recording, setRecording] = useState<TaggedGuest | null>(null);
  const [agreeing, setAgreeing] = useState<TaggedGuest | null>(null);
  const [pasted, setPasted] = useState<Pasted | null>(null);
  const [fromMessage, setFromMessage] = useState<Guest | null>(null);
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(new Set());
  const [copyFailed, setCopyFailed] = useState(false);
  const [notReplaced, setNotReplaced] = useState<ReplacedFrom | null>(null);
  const replaceFrom = useRef<ReplacedFrom>('replace');
  const [asking, setAsking] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportRound, setExportRound] = useState(0);
  const copying = useRef(false);
  const openNow = useRef(open);
  const offeredFor = useRef<string | null>(null);
  const copyButton = useRef<ViewInstance>(null);
  const replaceButton = useRef<ViewInstance>(null);
  const noticeReplace = useRef<ViewInstance>(null);
  const replaceOpener = useRef<ScreenReaderTarget | null>(null);
  const whoseTitle = useRef<TextHandle>(null);
  const recordButton = useRef<ViewInstance>(null);
  const recordNotYet = useRef<ViewInstance>(null);
  const whatsAppRow = useRef<ViewInstance>(null);
  const agreeButton = useRef<ViewInstance>(null);
  const title = useRef<TextHandle>(null);
  const guestName = useRef<TextHandle>(null);
  const emptyAdd = useRef<ViewInstance>(null);
  const editButton = useRef<ViewInstance>(null);
  const markButton = useRef<ViewInstance>(null);
  const coverMark = useRef<ViewInstance>(null);
  const unmarkButton = useRef<ViewInstance>(null);
  const reopenButton = useRef<ViewInstance>(null);
  const [reopening, setReopening] = useState({ busy: false, failed: false });
  const liveOpener = useRef<ViewInstance>(null);
  const makeLive = useMakeLive({
    event,
    onChange: onEventChange,
    onLive: tell,
    onMessages:
      onMessages == null ? undefined : (messageId) => leaveThen(() => onMessages(messageId)),
    opener: liveOpener,
  });
  const unmarking = useRef(false);
  const markOpener = useRef<ScreenReaderTarget | null>(null);
  const searchField = useRef<TextInputInstance>(null);
  const opener = useRef<ViewInstance | null>(null);
  const addOpener = useRef<ScreenReaderTarget | null>(null);
  const nobody = useRef<ScreenReaderTarget | null>(null);
  const reading = useRef<{ list: number; guest: number }>({ list: 0, guest: 0 });
  const loaded = load.kind === 'loaded';

  const readList = useCallback(
    (watch: <T>(load: Promise<T>) => Promise<T>) => {
      const mine = ++reading.current.list;

      watch(Promise.all([api.guests(eventId), api.headcount(eventId)])).then(
        ([list, headcount]) => {
          if (mine === reading.current.list) setLoad({ kind: 'loaded', list, headcount });
        },
        () => {
          if (mine === reading.current.list)
            setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' }));
        },
      );
      api.guestChanges(eventId).then(
        (from) => {
          if (mine === reading.current.list) setUnseen(from.rows.length);
        },
        () => undefined,
      );
      if (sinceNow.current != null)
        api.guestChanges(eventId, sinceNow.current).then(
          (from) => {
            if (mine === reading.current.list) setChanges(from.rows);
          },
          () => undefined,
        );
      // The wrong-person notice is read with the list, never in it: Can view reads the list (sc-1526).
      if (manages)
        api.flaggedGuests(eventId).then(
          (ids) => {
            if (mine === reading.current.list) setFlagged(new Set(ids));
          },
          () => undefined,
        );
    },
    [eventId, manages],
  );

  const reloadRef = useRef<() => void>(() => undefined);
  const tags = useRef(new Map<string, TaggedGuest>());
  const gone = useRef(new Set<string>());
  const dropDraft = useCallback(() => {
    setLeaving(false);
    setDraft(null);
    setAdding(null);
  }, []);
  const onScreen = useIsFocused();
  const leaves = useLeaveAsk(
    draft != null && onScreen,
    () => {
      setEditing(null);
      setRecording(null);
      setAgreeing(null);
      setMarkOpen(false);
      setAsking(false);
      setLeaving(true);
    },
    dropDraft,
  );
  const { release: releaseDraft } = leaves;
  const holdsDraft = useRef(false);
  useEffect(() => {
    holdsDraft.current = draft != null;
  }, [draft]);
  const offline = useOffline({
    loaded,
    reload: () => reloadRef.current(),
    focusTitle: () => title.current?.focus?.(),
  });
  const { watch, freshen, stale, refreshing } = offline;
  const pull = usePullToRefresh(refreshing, stale?.retry ?? freshen);

  const askGuest = useCallback(
    (guestId: string, quiet: boolean) => {
      const mine = ++reading.current.guest;

      watch(api.guest(eventId, guestId)).then(
        (tagged) => {
          gone.current.delete(guestId);
          if (mine === reading.current.guest) setPane({ kind: 'guest', guest: tagged.guest });
          tags.current.set(guestId, tagged);
        },
        (error: unknown) => {
          if (mine !== reading.current.guest) return;
          const checks = refusesAccess(error) && holdsDraft.current;
          const settle = () => {
            if (mine !== reading.current.guest) return;
            if (error instanceof ApiError && error.status === 404) {
              gone.current.add(guestId);
              setPane({ kind: 'notFound' });
            } else if (checks || !quiet) setPane({ kind: 'failed' });
          };
          if (!checks) {
            settle();
            return;
          }
          // The refusal may be the whole event's, whose own state a held draft would keep off the screen.
          setPane((shown) => (shown.kind === 'guest' ? { kind: 'loading' } : shown));
          api.event(eventId).then(settle, (lost: unknown) => {
            if (!refusesAccess(lost)) {
              settle();
              return;
            }
            releaseDraft();
            dropDraft();
            onEventStale();
          });
        },
      );
    },
    [eventId, watch, releaseDraft, dropDraft, onEventStale],
  );
  const readGuest = useCallback(
    (guestId: string, quiet: boolean) => {
      if (!quiet) setPane({ kind: 'loading' });
      askGuest(guestId, quiet);
    },
    [askGuest],
  );
  const reload = useCallback(() => {
    readList(watch);
    const formOver = (adding != null && draft == null) || editing != null;
    if (open != null && !formOver && recording == null && agreeing == null) readGuest(open, true);
  }, [readList, watch, open, adding, draft, editing, recording, agreeing, readGuest]);

  useEffect(() => {
    reloadRef.current = reload;
  });

  useHandOffline(onOffline, { stale, refreshing });

  useEffect(() => {
    readList(watch);
  }, [readList, watch]);

  const [opening] = useState(opens);
  useEffect(() => {
    if (opening != null) askGuest(opening, false);
  }, [opening, askGuest]);

  useEffect(
    () =>
      followReadingAgain(
        [realtimeTopic('EventGuests', eventId), realtimeTopic('EventCheckIn', eventId)],
        () => api.guestsSubscription(eventId),
        () => reloadRef.current(),
        READ_AGAIN_MS,
      ),
    [eventId],
  );

  useEffect(() => {
    openNow.current = open;
    if (offeredFor.current != null && offeredFor.current !== open) {
      offeredFor.current = null;
      withdrawAction();
    }
  }, [open, withdrawAction]);

  useEffect(() => onShown(open), [open, onShown]);

  const forgetLink = useCallback(() => {
    setCopyFailed(false);
    setNotReplaced(null);
    setAsking(false);
  }, []);
  const openGuest = (guestId: string) => {
    setPasted(null);
    setSaved(false);
    setDone(null);
    setNotice(null);
    forgetLink();
    setExporting(false);
    setOpen(guestId);
    readGuest(guestId, false);
  };
  const closeGuest = useCallback(() => {
    setOpen(null);
    setSaved(false);
    setNotice(null);
    forgetLink();
    setReopening({ busy: false, failed: false });
  }, [forgetLink]);
  const openWhose = useCallback((quote: string) => {
    setOpen(null);
    setDone(null);
    setExporting(false);
    setPasted({ quote, all: false, typed: '' });
    setTimeout(() => moveScreenReaderFocus(whoseTitle.current), FOCUS_AFTER_MS);
  }, []);
  const paste = usePaste(openWhose);
  const beside = pasteBeside(kind, useWindowDimensions().fontScale);
  const closeWhose = useCallback(() => {
    setPasted(null);
    setTimeout(() => moveScreenReaderFocus(searchField.current), FOCUS_AFTER_MS);
  }, []);
  const leaveRef = useRef(leave);
  useEffect(() => {
    leaveRef.current = leave;
  });
  const leaveGuest = useCallback(() => {
    if (leaveRef.current != null) leaveRef.current();
    else closeGuest();
  }, [closeGuest]);
  const showGuest = (tagged: TaggedGuest) => {
    tags.current.set(tagged.guest.id, tagged);
    setPane({ kind: 'guest', guest: tagged.guest });
    readList(watch);
  };
  const startMark = (from: ViewInstance | null) => {
    markOpener.current = from;
    setNotice(null);
    setSaved(false);
    setMarking((was) => ({ round: was.round + 1, sending: false, refusal: null }));
    setMarkOpen(true);
  };
  const mark = (guestId: string, how: GuestInvitationHow) => {
    setMarking((was) => ({ ...was, sending: true, refusal: null }));
    api.markInvited(eventId, guestId, how).then(
      (tagged) => {
        markOpener.current = guestName.current;
        setMarking((was) => ({ ...was, sending: false }));
        setMarkOpen(false);
        showGuest(tagged);
      },
      (error: unknown) => {
        if (error instanceof ApiError && error.is('event_state_invalid')) {
          markOpener.current = guestName.current;
          setMarking((was) => ({ ...was, sending: false }));
          setMarkOpen(false);
          onEventStale();
          return;
        }
        setMarking((was) => ({
          ...was,
          sending: false,
          refusal: error instanceof ApiUnreachableError ? 'offline' : 'notSaved',
        }));
      },
    );
  };
  const unmark = (guestId: string) => {
    if (unmarking.current) return;
    unmarking.current = true;
    setNotice(null);
    setSaved(false);
    api
      .markNotInvited(eventId, guestId)
      .finally(() => {
        unmarking.current = false;
      })
      .then(
        (tagged) => {
          setNotice({ kind: 'unmarked' });
          showGuest(tagged);
          guestName.current?.focus?.();
        },
        (error: unknown) => {
          if (error instanceof ApiUnreachableError) {
            setNotice({ kind: 'offline' });
            return;
          }
          const refused = repliedRefusal(error);
          const name = pane.kind === 'guest' ? pane.guest.fullName : '';

          if (refused != null) {
            setNotice({
              kind: 'refused',
              line: t('guestList.unmarkRefused', {
                name,
                reply: t(REPLY_KEY[refused.reply]),
                date: replyDate(refused.at, event.timeZone, dateLocale()),
              }),
            });
            readGuest(guestId, true);
          } else setNotice({ kind: 'failed' });
        },
      );
  };
  // Each press reads the guest's current link, so a replace made elsewhere is what goes on the clipboard (sc-55558).
  // An answer that lands once another guest is open is dropped, so it never speaks for that guest.
  const copy = (guest: Details) => {
    if (copying.current) return;
    copying.current = true;
    setCopyFailed(false);
    api
      .guestLink(eventId, guest.id)
      .then((url) => setStringAsync(url))
      .then((put) => {
        if (!put) throw new Error('The phone refused the clipboard.');
      })
      .finally(() => {
        copying.current = false;
      })
      .then(
        () => {
          if (openNow.current !== guest.id) return;
          const offers = manages && invites && shownReply(guest) === 'notYetInvited';
          offeredFor.current = offers ? guest.id : null;
          tell(
            t('guestList.linkCopied'),
            offers
              ? {
                  label: t('guestList.markAsInvited'),
                  onPress: () => {
                    if (openNow.current === guest.id) startMark(copyButton.current);
                  },
                }
              : null,
          );
        },
        (error: unknown) => {
          if (error instanceof ApiError && error.is('event_state_invalid')) onEventStale();
          if (openNow.current === guest.id) setCopyFailed(true);
        },
      );
  };
  const askReplace = (from: ViewInstance | null, where: ReplacedFrom) => {
    replaceOpener.current = from;
    replaceFrom.current = where;
    setNotReplaced(null);
    setAsking(true);
  };
  const replace = (guestId: string, sendingSaid: () => Promise<void>) => {
    setReplacing(true);
    api.replaceGuestLink(eventId, guestId).then(
      async () => {
        const at = new Date().toISOString();
        await sendingSaid();
        // The notice's Replace link… goes with the notice, so focus lands on Invitation's.
        replaceOpener.current = replaceButton.current;
        setReplacing(false);
        setAsking(false);
        setFlagged((was) => new Set([...was].filter((id) => id !== guestId)));
        const refreshReplacement = () => {
          if (openNow.current === guestId) readGuest(guestId, true);
        };
        if (openNow.current === guestId)
          setPane((was) =>
            was.kind === 'guest' && was.guest.id === guestId
              ? {
                  kind: 'guest',
                  guest: { ...was.guest, linkReplacement: { at, notice: 'unsent' } },
                }
              : was,
          );
        refreshReplacement();
        void offerLink(
          guestId,
          replaceButton,
          refreshReplacement,
          () => openNow.current === guestId,
        );
      },
      async () => {
        await sendingSaid();
        setReplacing(false);
        setAsking(false);
        setNotReplaced(replaceFrom.current);
      },
    );
  };
  const viewMatch = (guestId: string, typed: string) => {
    setDraft({ guestId, typed, openBefore: open, from: addOpener.current });
    addOpener.current = null;
    openGuest(guestId);
  };
  const backToDraft = useCallback(() => {
    if (draft == null) return;
    const read = tags.current.get(draft.guestId)?.guest;
    const key = nameKey(draft.typed);
    const named = [read?.fullName, ...(read?.companions ?? []).map((one) => one.fullName)];
    const stands = read == null || named.some((name) => name != null && nameKey(name) === key);
    if (gone.current.has(draft.guestId) || !stands) setMatchesGone((was) => was + 1);
    addOpener.current = draft.from;
    setLeaving(false);
    setPasted(null);
    setExporting(false);
    closeGuest();
    if (draft.openBefore != null) {
      setOpen(draft.openBefore);
      readGuest(draft.openBefore, false);
    }
    setDraft(null);
  }, [draft, closeGuest, readGuest]);
  const openAdd = useCallback(
    (from: ViewInstance | null) => {
      if (draft != null) {
        backToDraft();
        return;
      }
      addOpener.current = from;
      setAdding((was) => ({ round: (was?.round ?? 0) + 1 }));
    },
    [draft, backToDraft],
  );
  const add = useCallback(() => openAdd(addRef.current), [openAdd, addRef]);
  const viewed = draft != null && open === draft.guestId && pane.kind === 'guest';
  useEffect(() => {
    if (!viewed) return;
    const focus = setTimeout(() => moveScreenReaderFocus(guestName.current), FOCUS_AFTER_MS);

    return () => clearTimeout(focus);
  }, [viewed]);

  const counts = loaded ? countsOf(load.headcount.counts) : null;
  const empty = loaded && load.list.guests.length === 0;
  const pageOpen = open != null || pasted != null;
  const guestInFront = pageOpen && kind !== 'tabletLandscape';
  const leavesFromGuest = draft == null && leave != null && open != null && open === opening;
  const guestBack = draft != null ? backToDraft : leavesFromGuest ? leaveGuest : closeGuest;
  const back = pasted != null && draft == null ? closeWhose : guestBack;
  const guestLoaded = pane.kind === 'guest' ? 'loaded' : 'notLoaded';
  const guestShown = guestInFront && pasted == null ? guestLoaded : null;
  const listShown = loaded && !empty;
  const unlisted = load.kind === 'loading' ? 'sunk' : 'unseen';
  const held = listShown || kind !== 'tabletLandscape' ? null : unlisted;
  const listed = held != null || (listShown && !guestInFront);
  const adds = manages && listed;
  const exports = listed && exportsGuests(event);
  const openExport = useCallback(() => {
    setExportRound((was) => was + 1);
    setExporting(true);
  }, []);
  const shown = sidebarCardOf(event, phase);

  useLayoutEffect(() => {
    onTop({
      add: adds ? add : null,
      exports: exports ? openExport : null,
      back: guestInFront ? back : null,
      toSearch: guestInFront && leavesFromGuest,
      guest: guestShown,
      holdsDraft: draft != null,
      held,
    });
  }, [
    onTop,
    adds,
    add,
    exports,
    openExport,
    guestInFront,
    back,
    leavesFromGuest,
    guestShown,
    draft,
    held,
  ]);
  useLayoutEffect(
    () => () =>
      onTop({
        add: null,
        exports: null,
        back: null,
        toSearch: false,
        guest: null,
        holdsDraft: false,
        held: null,
      }),
    [onTop],
  );

  const timeZone = event.timeZone;
  const locale = dateLocale();
  const replies = guestRepliesOf(event, now);
  const reopen = (guestId: string) => {
    setReopening({ busy: true, failed: false });
    api.reopenGuestReplies(eventId, guestId).then(
      (tagged) => {
        setReopening({ busy: false, failed: false });
        showGuest(tagged);
        if (openNow.current === guestId && !recordOffered(phase, manages))
          setTimeout(() => moveScreenReaderFocus(guestName.current), FOCUS_AFTER_MS);
      },
      () => setReopening({ busy: false, failed: true }),
    );
  };

  const phaseLine =
    phase == null || loaded ? null : (
      <PhaseLine event={event} phase={phase} now={now} onChange={onEventChange} />
    );
  const phaseCard = phaseCardOf(t, event, shown, phase, now);
  const doorStep: StepProps | null =
    checksIn(event) && onEventDay(event, zonedAt(now, event.timeZone))
      ? {
          label: t('checkIn.open'),
          onPress: () =>
            leaveThen(() =>
              router.push({
                pathname: '/events/[id]/check-in',
                params: { id: event.id, [CAME_FROM]: cameFrom },
              }),
            ),
          testID: 'guests.openCheckIn',
        }
      : null;
  const liveStep: StepProps = {
    label: t('eventLive.makeLive'),
    ref: liveOpener,
    onPress: makeLive.start,
    testID: 'events.makeLive',
  };
  const rows =
    load.kind === 'loading' ? (
      <GuestsLoading cardHeight={GUESTS_CARD_HEIGHT[kind]} />
    ) : load.kind === 'failed' ? (
      <View accessibilityRole="alert">
        <FailedBlock
          title={t('guestList.loadFailed')}
          line={t('guestList.loadFailedLine')}
          onRetry={() => {
            setLoad({ kind: 'loading' });
            readList(watch);
          }}
          testID="guests.failed.retry"
        />
      </View>
    ) : empty || counts == null ? (
      <View testID="guests.empty">
        <GuestsCard
          kind={kind}
          event={shown}
          tags={phaseCard?.tags ?? []}
          says={t('guestList.noGuests')}
          heading
          line={phaseCard?.line ?? null}
          also={phaseCard?.offersMakeLive === true ? liveStep : doorStep}
          step={
            manages
              ? {
                  label: t('guestList.addGuest'),
                  ref: emptyAdd,
                  onPress: () => openAdd(emptyAdd.current),
                  testID: 'guests.add',
                }
              : null
          }
        />
      </View>
    ) : (
      <GuestRows
        list={load.list}
        counts={counts}
        choice={choice}
        onChoice={setChoice}
        changed={{
          inUse: since != null,
          count: since != null ? (changes?.length ?? 0) : unseen,
          rows: changes,
          failed: changedFailed,
          onChoose: chooseChanged,
        }}
        typed={typed}
        onTyped={setTyped}
        expanded={expanded}
        onShowAll={(standing) => setExpanded((was) => new Set([...was, standing]))}
        open={open}
        onOpen={openGuest}
        done={done}
        card={shown}
        phaseCard={phaseCard}
        phase={phase}
        makeLive={liveStep}
        door={doorStep}
        kind={kind}
        searchRef={searchField}
        timeZone={timeZone}
        readerZone={readerZone}
        locale={locale}
        manages={manages}
        replies={replies}
        pasteInRow={beside ? <PasteButton onText={paste.onText} inRow /> : null}
        pasteUnder={
          beside ? (
            paste.nothing ? (
              <PasteNotice />
            ) : null
          ) : (
            <PasteRow nothing={paste.nothing} onText={paste.onText} />
          )
        }
      />
    );
  const list = (
    <>
      {phaseLine}
      {rows}
      {loaded && makeLive.sheet}
    </>
  );

  const docked = kind === 'tabletLandscape';
  useSystemBack(draft != null && docked, backToDraft);
  const closeExport = useCallback(() => {
    setExporting(false);
    // The sheet hands focus back itself; the docked panel is not a sheet.
    if (docked) setTimeout(() => moveScreenReaderFocus(exportRef.current), FOCUS_AFTER_MS);
  }, [docked, exportRef]);
  const exportProps =
    load.kind === 'loaded'
      ? {
          event,
          now,
          inView: peopleInView(load.list.guests, choice, typed).map((one) => one.id),
          everyone: peopleInView(load.list.guests, 'all', '').map((one) => one.id),
          narrowing: exportNarrowing(t, t(CHOICE_KEY[choice]), typed, []),
          needs: manages,
          offline: stale != null,
          onShare: () => setExporting(false),
        }
      : null;

  const page =
    exporting && docked && exportProps != null ? (
      <ExportPanel key={`export.${exportRound}`} {...exportProps} onClose={closeExport} />
    ) : pasted != null && loaded ? (
      <WhoseReply
        kind={kind}
        quote={pasted.quote}
        all={pasted.all}
        onShowAll={() => setPasted({ ...pasted, all: true })}
        typed={pasted.typed}
        onTyped={(typed) => setPasted({ ...pasted, typed })}
        rows={whoseRows(load.list.guests, pasted.typed, t, timeZone, locale, i18n.language)}
        waiting={load.list.guests.filter(waiting).length}
        onPick={(guestId) => {
          const guest = load.list.guests.find((one) => one.id === guestId);
          if (guest == null) return;
          opener.current = null;
          setRound((was) => was + 1);
          setFromMessage(guest);
        }}
        onBack={closeWhose}
        titleRef={whoseTitle}
      />
    ) : open == null ? (
      <View style={styles.pick}>
        <Text size={15} weight="medium" style={styles.secondary}>
          {t('guestList.pick')}
        </Text>
      </View>
    ) : (
      <GuestDetails
        kind={kind}
        event={shown}
        pane={pane}
        manages={manages}
        timeZone={timeZone}
        replies={replies}
        reopen={{
          ...reopening,
          ref: reopenButton,
          onPress: () => {
            if (open != null) reopen(open);
          },
        }}
        saved={saved}
        notice={notice}
        invitation={invitationOfferOf(phase, manages, t)}
        link={{
          flagged: flagged.has(open),
          notReplaced: notReplaced === 'notice',
          onReplaceFromNotice: () => askReplace(noticeReplace.current, 'notice'),
          rows: {
            copyFailed,
            notReplaced: notReplaced === 'replace',
            onCopy: () => {
              if (pane.kind === 'guest') copy(pane.guest);
            },
            onReplace: () => askReplace(replaceButton.current, 'replace'),
          },
        }}
        noticeRef={noticeReplace}
        copyRef={copyButton}
        replaceRef={replaceButton}
        nameRef={guestName}
        editRef={editButton}
        markRef={markButton}
        coverMarkRef={coverMark}
        unmarkRef={unmarkButton}
        onEdit={() => {
          const tagged = tags.current.get(open);
          if (tagged == null) return;
          opener.current = editButton.current;
          setRound((was) => was + 1);
          setEditing(tagged);
        }}
        onMark={() => startMark(markButton.current)}
        onCoverMark={() => startMark(coverMark.current)}
        recordRef={recordButton}
        recordNotYetRef={recordNotYet}
        onUnmark={() => unmark(open)}
        onRecord={() => {
          const tagged = tags.current.get(open);
          if (tagged == null) return;
          setNotice(null);
          setSaved(false);
          opener.current =
            shownReply(tagged.guest) === 'notYetInvited'
              ? recordNotYet.current
              : recordButton.current;
          setRound((was) => was + 1);
          setRecording(tagged);
        }}
        conversation={
          manages && event.permissions.includes('messages.read') && onMessages != null
            ? { eventId, guestId: open, onOpen: () => leaveThen(() => onMessages(`guest:${open}`)) }
            : null
        }
        onRemind={
          pane.kind === 'guest' &&
          remindOffered(pane.guest, { ...event, phase: phase ?? event.phase }, now)
            ? () => leaveThen(() => onRemind(open))
            : null
        }
        whatsAppRowRef={whatsAppRow}
        agreeRef={agreeButton}
        onAgree={() => {
          const tagged = tags.current.get(open);
          if (tagged == null) return;
          setNotice(null);
          setSaved(false);
          opener.current = agreeButton.current;
          setRound((was) => was + 1);
          setAgreeing(tagged);
        }}
        onBack={guestBack}
        backWord={draft == null ? undefined : t('guestList.backToEditing')}
        onRetry={() => readGuest(open, false)}
        seat={
          onSeating == null ? null : (
            <GuestSeat
              eventId={eventId}
              guestId={open}
              manages={event.permissions.includes('seating.manage')}
              onSeating={(opens) => leaveThen(() => onSeating(opens))}
            />
          )
        }
      />
    );

  const formProps = {
    eventId,
    startCountry: account?.organisationCountry ?? '',
    groups: loaded
      ? load.list.groups.map((one) => ({
          id: one.id,
          name: one.name,
          people: one.counts.people,
        }))
      : [],
    onGroupsStale: () => readList(watch),
  };

  return (
    <>
      <ListAndPage
        kind={kind}
        heading={heading}
        list={list}
        // From the start: a ScrollView given one later mounts its content anew, and a press on Assistant in it is lost (sc-200735).
        listRefresh={<RefreshControl {...pull} />}
        page={
          draft != null && docked && !exporting ? (
            <>
              <View style={styles.backToDraft}>
                <Back
                  label={t('guestList.addGuest')}
                  onPress={backToDraft}
                  testID="guest.backToDraft"
                />
              </View>
              {page}
            </>
          ) : (
            <>
              {guestShown === 'loaded' && refreshLine}
              {page}
            </>
          )
        }
        pageKey={exporting && docked ? 'export' : pasted != null ? 'paste' : (open ?? '')}
        pageInFront={pageOpen}
        back={{
          label:
            draft != null
              ? t('guestList.addGuest')
              : leavesFromGuest
                ? t('todayScreen.search')
                : t('guestList.backToGuests'),
          onPress: back,
          testID: 'guest.back',
          revealsList: draft == null,
        }}
        backInFrame
        headingInList
        spacing={stale != null ? OFFLINE_SPACING : SPACING}
        pageFills={exporting && docked}
      />
      {!docked && exportProps != null && (
        <ExportSheet
          key={`export.${exportRound}`}
          open={exporting}
          opener={exportRef}
          {...exportProps}
          onClose={closeExport}
        />
      )}
      {open != null && (
        <MarkInvited
          key={`mark.${marking.round}`}
          open={markOpen}
          sending={marking.sending}
          refusal={marking.refusal}
          opener={markOpener}
          onClose={() => setMarkOpen(false)}
          onMark={(how) => mark(open, how)}
        />
      )}
      {open != null && manages && (
        <Ask
          open={asking}
          opener={replaceOpener}
          title={t('guestList.replaceTitle', {
            name: pane.kind === 'guest' ? pane.guest.fullName : '',
          })}
          line={t('guestList.replaceLine')}
          keep={{ label: t('guestList.keepIt'), testID: 'guest.replace.keep', off: replacing }}
          confirm={{
            label: t('guestList.replace'),
            testID: 'guest.replace.do',
            busy: replacing ? t('guestList.replace') : undefined,
            busyWords: t('guestList.replace'),
          }}
          onKeep={() => {
            if (!replacing) setAsking(false);
          }}
          onConfirm={(sendingSaid) => {
            if (!replacing) replace(open, sendingSaid);
          }}
        />
      )}
      {pasted != null && fromMessage != null && (
        <GuestRecord
          key={`whose.${round}`}
          open
          guest={fromMessage}
          message={{ quote: pasted.quote }}
          eventId={eventId}
          timeZone={event.timeZone}
          opener={whoseTitle}
          onClose={() => setFromMessage(null)}
          onGone={() => {
            setFromMessage(null);
            readList(watch);
          }}
          onSaved={() => {
            setFromMessage(null);
            setPasted(null);
            setDone({ kind: 'recorded' });
            readList(watch);
          }}
        />
      )}
      {recording != null && (
        <GuestRecord
          key={`record.${round}`}
          open
          guest={recording.guest}
          eventId={eventId}
          timeZone={event.timeZone}
          opener={opener}
          onClose={() => setRecording(null)}
          onGone={() => {
            setRecording(null);
            readGuest(recording.guest.id, false);
            readList(watch);
          }}
          onSaved={(tagged) => {
            const invites = shownReply(recording.guest) === 'notYetInvited';
            opener.current = guestName.current;
            setRecording(null);
            setNotice({ kind: 'recorded' });
            showGuest(tagged);
            // The sheet unmounts rather than closing, and the Reply section's Record a reply mounts only with this save.
            if (invites)
              setTimeout(() => moveScreenReaderFocus(recordButton.current), FOCUS_AFTER_MS);
          }}
        />
      )}
      {agreeing != null && (
        <AgreeWhatsApp
          key={`whatsApp.${round}`}
          open
          guest={agreeing.guest}
          eventId={eventId}
          opener={opener}
          onClose={() => setAgreeing(null)}
          onGone={() => {
            setAgreeing(null);
            readGuest(agreeing.guest.id, false);
            readList(watch);
          }}
          onSaved={(tagged) => {
            opener.current = whatsAppRow.current;
            setAgreeing(null);
            setSaved(true);
            showGuest(tagged);
          }}
        />
      )}
      {leaving && draft != null && (
        <Ask
          open
          opener={nobody}
          title={t('guestList.discardTitle')}
          line={t('guestList.discardLine', { name: draft.typed })}
          keep={{ label: t('guestList.keepEditing'), testID: 'guest.draft.keep' }}
          confirm={{
            label: t('guestList.discard'),
            removes: true,
            testID: 'guest.draft.discard',
          }}
          onKeep={() => {
            leaves.keep();
            backToDraft();
          }}
          onConfirm={() => leaves.discard()}
          width={ASK_WIDTH}
        />
      )}
      {editing != null && (
        <GuestForm
          key={`edit.${round}`}
          open
          mode={{ kind: 'edit', tagged: editing }}
          {...formProps}
          opener={opener}
          onClose={() => setEditing(null)}
          onSaved={({ guest, tagged }) => {
            setEditing(null);
            if (tagged != null) {
              tags.current.set(guest.id, tagged);
              setPane({ kind: 'guest', guest: tagged.guest });
              setSaved(true);
            }
            readList(watch);
          }}
        />
      )}
      {adding != null && (
        <GuestForm
          key={`add.${adding.round}`}
          open={contacts == null && draft == null}
          mode={ADD}
          {...formProps}
          opener={addOpener}
          fromContacts={
            contactsPickable
              ? {
                  refused: contactsRefused,
                  onPress: () =>
                    void pickContacts().then((outcome) => {
                      if (outcome.kind !== 'choose') setContactsRefused(outcome.refused);
                      if (outcome.kind === 'choose') setContacts({ step: 'choose' });
                      if (outcome.kind === 'picked')
                        setContacts({
                          step: 'review',
                          input: { source: 'contacts', people: outcome.people },
                        });
                    }),
                }
              : null
          }
          onPasted={reviewPaste}
          onView={viewMatch}
          matchesGone={matchesGone}
          onClose={() => setAdding(null)}
          onSaved={({ guest, keepAdding }) => {
            if (!keepAdding) setAdding(null);
            setDone(keepAdding ? null : { kind: 'added', name: guest.fullName });
            setChoice('all');
            readList(watch);
          }}
        />
      )}
      {adding != null && contacts?.step === 'choose' && (
        <ChoosePeople
          open
          opener={addOpener}
          onClose={() => setContacts(null)}
          onReview={(people) =>
            setContacts({ step: 'review', input: { source: 'contacts', people } })
          }
        />
      )}
      {adding != null && contacts?.step === 'review' && load.kind === 'loaded' && (
        <GuestBatchReview
          open
          input={contacts.input}
          eventId={eventId}
          eventName={event.name}
          organisationCountry={account?.organisationCountry ?? ''}
          listedNames={load.list.guests.flatMap((guest) => [
            guest.fullName,
            ...guest.companions.flatMap((one) => (one.fullName == null ? [] : [one.fullName])),
          ])}
          billing={organisation != null && roleHolds(organisation, 'billing.manage')}
          opener={addOpener}
          onClose={() => setContacts(null)}
          onAdded={(count) => {
            setContacts(null);
            setAdding(null);
            setDone(null);
            tell(t('fromContacts.added', { count }));
            setChoice('all');
            readList(watch);
          }}
          onPickAgain={() => setContacts(null)}
        />
      )}
    </>
  );
}

function GuestRows({
  list,
  counts,
  choice,
  onChoice,
  changed,
  typed,
  onTyped,
  expanded,
  onShowAll,
  open,
  onOpen,
  done,
  card,
  phaseCard,
  phase,
  makeLive,
  door,
  kind,
  searchRef,
  timeZone,
  readerZone,
  locale,
  manages,
  replies,
  pasteInRow,
  pasteUnder,
}: {
  list: GuestList;
  counts: Counts;
  choice: Choice;
  onChoice: (choice: Choice) => void;
  changed: ChangedFilter;
  typed: string;
  onTyped: (typed: string) => void;
  expanded: ReadonlySet<Standing>;
  onShowAll: (standing: Standing) => void;
  open: string | null;
  onOpen: (guestId: string) => void;
  done: Done;
  card: Shown | null;
  phaseCard: PhaseCard | null;
  phase: EventPhase | null;
  makeLive: StepProps;
  /** Open check-in, on each of the event's days, for whoever checks guests in (sc-1454). */
  door: StepProps | null;
  kind: LayoutKind;
  searchRef: React.RefObject<TextInputInstance | null>;
  timeZone: string;
  /** The member's (sc-868, else the device's): when a guest changed since the last look. */
  readerZone: string;
  locale: string;
  /** The allergy mark is for people who manage guests (sc-3777). */
  manages: boolean;
  replies: GuestReplies;
  /** sc-54450's Paste a reply: in the search row on an upright iPad below AX1, under it otherwise. */
  pasteInRow: ReactNode;
  pasteUnder: ReactNode;
}) {
  const { t } = useTranslation();
  const changedOnes = changed.inUse ? changedRows(list.guests, changed.rows ?? [], typed) : null;
  const { view, shown } =
    changedOnes == null
      ? viewOf(list.guests, counts, choice, typed, expanded)
      : { view: { kind: 'rows' as const, rows: [] }, shown: changedOnes.length };
  const looking = changed.inUse || choice !== 'all' || typed.trim() !== '';
  const noReply = choice === 'noReply';
  const clear = () => {
    onTyped('');
    onChoice('all');
  };
  const pastes = pasteShown(phase, manages, replies.closedOn, counts.invited);
  const fieldHeight = usePasteHeight();
  const says =
    counts.invited === 0 || phaseCard?.onList === true
      ? t('guestList.onTheList', { count: counts.all })
      : t('guestList.comingOf', {
          comingWords: t('guestList.countComing', { count: counts.coming }),
          invitedWords: t('guestList.countInvited', { count: counts.invited }),
        });
  const row = (person: Person, indent: boolean) => {
    const { name, line } = rowWords(t, person, indent, timeZone, locale, {
      places: noReply ? null : 'counted',
      contact: false,
      group: true,
      invitation:
        noReply && person.companion == null
          ? invitationLine(t, person.guest, timeZone, locale)
          : person.companion == null && person.guest.repliedAt != null
            ? guestReplyBy(
                person.guest,
                shownReply(person.guest),
                replies,
                manages,
                recordOffered(phase, manages),
                timeZone,
                locale,
                t,
              ).reply
            : null,
    });
    const allergy =
      manages &&
      (person.companion == null
        ? [person.guest, ...person.guest.companions].some((one) => hasAllergy(one.needs))
        : hasAllergy(person.companion.needs));
    const selected = open === person.guest.id && person.companion == null;
    const item = (
      <Row
        title={name}
        line={line}
        below={allergy ? <AllergyMark testID={`guests.row.${person.id}.allergy`} /> : undefined}
        lead={<MarkSlot kind={markOf(person.standing)} />}
        opens
        selected={selected}
        pad={person.companion == null ? 11 : 8}
        onPress={() => onOpen(person.guest.id)}
        accessibilityLabel={[name, line, allergy ? t('guestNeeds.allergy') : null]
          .filter((part) => part != null)
          .join(', ')}
        testID={`guests.row.${person.id}`}
      />
    );

    return {
      key: person.id,
      inset: indent ? 80 : 40,
      selected,
      row: indent ? <View style={styles.indent}>{item}</View> : item,
    };
  };

  const changedRow = (person: Person, change: GuestChange) => {
    const name = person.guest.fullName;
    const line = changeLine(t, change, person, readerZone, locale, new Date());
    const selected = open === person.guest.id;

    return {
      key: person.id,
      inset: 40,
      selected,
      row: (
        <Row
          title={name}
          line={line}
          lead={<MarkSlot kind={markOf(person.standing)} />}
          opens
          selected={selected}
          pad={11}
          onPress={() => onOpen(person.guest.id)}
          accessibilityLabel={`${name}, ${line}`}
          testID={`guests.row.${person.id}`}
        />
      ),
    };
  };

  return (
    <View style={styles.rows}>
      {done?.kind === 'added' && <DoneLine words={t('guestList.justAdded', { name: done.name })} />}
      {done?.kind === 'recorded' && (
        <DoneLine words={t('guestList.replyRecorded')} testID="guests.recorded" />
      )}
      {typed.trim() === '' && (
        <GuestsCard
          kind={kind}
          event={card}
          tags={phaseCard?.tags ?? []}
          says={says}
          line={phaseCard?.line ?? (counts.invited > 0 ? haventLine(t, counts) : null)}
          step={phaseCard?.offersMakeLive === true ? makeLive : door}
        />
      )}
      <View style={styles.searchRow}>
        <SearchField
          typed={typed}
          off={false}
          width={null}
          onTyped={onTyped}
          onSearch={() => undefined}
          onClear={() => onTyped('')}
          label={t('guestList.find')}
          height={fieldHeight}
          testID="guests.search"
          ref={searchRef}
        />
        <FilterChoice choice={choice} counts={counts} onChoose={onChoice} changed={changed} />
        {pastes && pasteInRow}
      </View>
      {pastes && pasteUnder}
      {changed.failed && <ChangedFailed onRetry={changed.onChoose} />}
      {view.kind === 'rows' ? (
        <WrittenOrder collapsable={false}>
          {looking && (
            <View style={styles.shownRow}>
              <Text
                size={14.5}
                weight="medium"
                style={[styles.secondary, styles.figures, styles.grow]}
              >
                {t('guestList.shown', { shown, total: counts.all })}
              </Text>
              <TextAction label={t('guestList.clear')} onPress={clear} testID="guests.clear" />
            </View>
          )}
          {changedOnes != null ? (
            changed.rows == null ? null : changedOnes.length > 0 ? (
              <RowList
                items={changedOnes.map(({ person, change }) => changedRow(person, change))}
              />
            ) : typed.trim() === '' ? (
              <NothingChanged onShowAll={clear} />
            ) : (
              <NoMatch onClear={clear} />
            )
          ) : view.rows.length === 0 ? (
            <NoMatch onClear={clear} />
          ) : (
            <RowList items={view.rows.map(({ person, indent }) => row(person, indent))} />
          )}
        </WrittenOrder>
      ) : (
        view.groups.map((group) => (
          // Collapsed, Android draws it as a box beside its rows and Tab takes them out of order (sc-213938).
          <WrittenOrder
            key={group.standing}
            collapsable={false}
            testID={`guests.group.${group.standing}`}
          >
            <GroupHead word={t(REPLY_KEY[group.standing])} count={group.count} />
            <RowList items={group.rows.map(({ person, indent }) => row(person, indent))} />
            {group.collapsed && (
              <TextAction
                label={t('guestList.showAll', { count: group.count })}
                figures
                onPress={() => onShowAll(group.standing)}
                testID={`guests.showAll.${group.standing}`}
              />
            )}
          </WrittenOrder>
        ))
      )}
    </View>
  );
}

/** The filter beside Find a guest: "All · 156", and the house menu under it with each choice counted. */
function FilterChoice({
  choice,
  counts,
  onChoose,
  changed,
}: {
  choice: Choice;
  counts: Counts;
  onChoose: (choice: Choice) => void;
  changed: ChangedFilter;
}) {
  const { t } = useTranslation();
  const trigger = useRef<ViewInstance>(null);
  const first = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  useAnchorFollowsTurn(trigger, at != null, setAt);
  const apart = changed.inUse || changed.count > 0;
  const word = changed.inUse ? t('guestList.changed.filter') : t(CHOICE_KEY[choice]);
  const figure = t('guestList.figure', {
    count: changed.inUse ? changed.count : counts[choice],
  });

  return (
    <>
      <TextAction
        ref={trigger}
        label={`${word} · ${figure}`}
        after="down"
        figures
        onPress={() => anchorUnder(trigger, setAt)}
        testID="guests.filter"
      />
      <AnchoredMenu
        at={at}
        onClose={() => setAt(null)}
        opener={trigger}
        first={first}
        width={filterMenuWidth(apart)}
        testID="guests.filter.menu"
      >
        {apart && (
          <ChangedRow
            ref={first}
            on={changed.inUse}
            count={changed.count}
            onPress={() => {
              setAt(null);
              changed.onChoose();
            }}
          />
        )}
        {filterChoices(counts, choice).map((key, index) => {
          const on = !changed.inUse && key === choice;
          const n = t('guestList.figure', { count: counts[key] });

          return (
            <Pressable
              key={key}
              ref={index === 0 && !apart ? first : undefined}
              onPress={() => {
                setAt(null);
                onChoose(key);
              }}
              style={({ pressed }) => [
                styles.menuRow,
                key === 'invited' && styles.menuApart,
                pressed && styles.menuPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${t(CHOICE_KEY[key])}, ${n}`}
              testID={`guests.filter.${key}`}
            >
              <View style={styles.menuTick}>
                {on && <Glyph name="tick" size={16} ink={tokens.colorAccentText} weight={2.6} />}
              </View>
              <Text
                size={16}
                weight={on ? 'semibold' : 'medium'}
                accessible={false}
                style={[styles.grow, on && styles.accent]}
              >
                {t(CHOICE_KEY[key])}
              </Text>
              <Text
                size={15}
                weight="medium"
                accessible={false}
                style={[styles.secondary, styles.figures]}
              >
                {n}
              </Text>
            </Pressable>
          );
        })}
      </AnchoredMenu>
    </>
  );
}

interface ChangedFilter {
  inUse: boolean;
  count: number;
  rows: readonly GuestChange[] | null;
  /** Choosing it failed: nothing is marked read, and the list stays as it was. */
  failed: boolean;
  onChoose: () => void;
}

/** sc-4331: Changed since you looked, first in the menu and set apart from the reply choices. */
function ChangedRow({
  ref,
  on,
  count,
  onPress,
}: {
  ref: RefObject<ViewInstance | null>;
  on: boolean;
  count: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const word = t('guestList.changed.filter');
  const n = t('guestList.figure', { count });

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, styles.menuApart, pressed && styles.menuPressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${word}, ${n}`}
      testID={`guests.filter.${CHANGED}`}
    >
      <View style={styles.menuTick}>
        {on && <Glyph name="tick" size={16} ink={tokens.colorAccentText} weight={2.6} />}
      </View>
      <Text
        size={16}
        weight={on ? 'semibold' : 'medium'}
        accessible={false}
        style={[styles.grow, on && styles.accent]}
      >
        {word}
      </Text>
      <Text size={15} weight="medium" accessible={false} style={[styles.secondary, styles.figures]}>
        {n}
      </Text>
    </Pressable>
  );
}

function ChangedFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  useReadOut(t('guestList.changed.failed'));

  return (
    <View style={styles.changedFailed} accessibilityRole="alert" testID="guests.changedFailed">
      <View style={styles.shownRow}>
        <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.2} />
        <Text size={14} weight="medium" style={styles.grow}>
          {t('guestList.changed.failed')}
        </Text>
      </View>
      <TextAction
        label={t('guestList.changed.retry')}
        glyph="refresh"
        onPress={onRetry}
        testID="guests.changedFailed.retry"
      />
    </View>
  );
}

function NothingChanged({ onShowAll }: { onShowAll: () => void }) {
  const { t } = useTranslation();
  useReadOut(t('guestList.changed.nothing'));

  return (
    <View style={styles.noMatch} testID="guests.nothingChanged">
      <Text size={18} weight="bold" accessibilityRole="header">
        {t('guestList.changed.nothing')}
      </Text>
      <TextAction
        label={t('guestList.changed.showAll')}
        onPress={onShowAll}
        testID="guests.nothingChanged.showAll"
      />
    </View>
  );
}

/** Before the list is read, the phase's line stands above where the card will be: a Draft's with Make live, a Paused or Finished event's alone (sc-46879). */
function PhaseLine({
  event,
  phase,
  now,
  onChange,
}: {
  event: OrganisationEvent;
  phase: EventPhase;
  now: Date;
  onChange: (event: OrganisationEvent) => void;
}) {
  const { t } = useTranslation();

  if (phase === 'draft')
    return (
      <DraftRow
        event={event}
        manages={roleHolds(event, 'events.manage')}
        now={now}
        onChange={onChange}
      />
    );
  if (phase !== 'paused' && phase !== 'finished') return null;

  return (
    <Text size={15} weight="medium" style={styles.secondary} testID="guests.phaseLine">
      {t(phase === 'paused' ? 'guestList.pausedLine' : 'guestList.finishedLine')}
    </Text>
  );
}

/** The one done line over the list: a guest just added, or sc-54450's reply just recorded from a copied message. */
type Done = { kind: 'added'; name: string } | { kind: 'recorded' } | null;

/** sc-7579: the people picked from contacts, Android's Choose people first when it lists them. */
type Contacts = { step: 'choose' } | { step: 'review'; input: GuestReviewInput } | null;

function DoneLine({ words, testID = 'guests.added' }: { words: string; testID?: string }) {
  useReadOut(words);

  return (
    <View style={styles.added} testID={testID}>
      <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} />
      <Text size={15} weight="semibold" style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

function NoMatch({ onClear }: { onClear: () => void }) {
  const { t } = useTranslation();
  useReadOut(t('guestList.noMatch'));

  return (
    <View style={styles.noMatch} testID="guests.noMatch">
      <Text size={18} weight="bold" accessibilityRole="header">
        {t('guestList.noMatch')}
      </Text>
      <Text size={15} weight="medium" style={styles.secondary}>
        {t('guestList.noMatchLine')}
      </Text>
      <TextAction label={t('guestList.clear')} onPress={onClear} testID="guests.noMatch.clear" />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  rows: { gap: LIST_GAP },
  searchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: tokens.spaceXxs,
  },
  shownRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  changedFailed: { gap: tokens.spaceXs, paddingTop: tokens.spaceXs },
  indent: { paddingLeft: 40 },
  backToDraft: { alignItems: 'flex-start' },
  pick: { paddingTop: 120, alignItems: 'center' },
  added: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  noMatch: { gap: 6, paddingTop: tokens.spaceXs },
  menuRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
  },
  menuApart: {
    marginBottom: tokens.spaceXs,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  menuPressed: { backgroundColor: tokens.colorInset },
  menuTick: { width: 18, alignItems: 'center' },
  phone: { ...LIST_EDGES.phone, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  phoneList: { paddingTop: 0 },
  phoneUnderBand: { paddingTop: LIST_GAP },
  portrait: { ...LIST_EDGES.tabletPortrait, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  landscape: { ...LIST_EDGES.tabletLandscape, gap: LIST_GAP },
  column: { gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  ruledList: {
    paddingTop: 22,
    paddingHorizontal: tokens.spaceXxl,
    gap: LIST_GAP,
    paddingBottom: tokens.space6xl * 2,
  },
  ruledPage: {
    paddingTop: 22,
    paddingHorizontal: 32,
    gap: LIST_GAP,
    paddingBottom: tokens.space6xl * 2,
  },
});

const SPACING: ListAndPageSpacing = {
  phone: [styles.phone, styles.phoneList],
  phonePage: styles.phone,
  tabletPortrait: styles.portrait,
  landscape: styles.landscape,
  column: styles.column,
  listWidth: 400,
  between: tokens.spaceXxl,
  ruled: { list: styles.ruledList, page: styles.ruledPage },
};

const OFFLINE_SPACING: ListAndPageSpacing = {
  ...SPACING,
  phone: [styles.phone, styles.phoneUnderBand],
  phonePage: [styles.phone, styles.phoneUnderBand],
};
