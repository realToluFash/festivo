import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { useTranslation } from 'react-i18next';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { focusChecked } from '../../components/Field.tsx';
import { OfflineBand } from '../../components/OfflineBand.tsx';
import { blurNatively, putKeysDownThen, useKeysUp } from '../../components/keyboardWatch.ts';
import { HEAD_SCROLLS_FROM } from '../../layout/titleFit.ts';
import { checkScrollsWhole, messageFootScrollTop, scrollTopAt } from '../../kit/checkSettle.ts';
import { onItsSideTyping } from '../../kit/createWalk.ts';
import { sideInsets } from '../../components/bodyEdges.ts';
import { phoneOnItsSide } from '../../kit/keyboard.ts';
import {
  conversationScrollsWhole,
  fullWindow,
} from '../../components/messages/conversationScrollRules.ts';
import { readOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { SwitchedNotice } from '../../components/SwitchedNotice.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { type AreaBadge, EventFrame } from '../events/EventFrame.tsx';
import { PinHost, PinProvider, useHoldsRow, usePinStore } from '../events/PanePin.tsx';
import { WindowWide } from '../events/WindowWide.tsx';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { Bell } from '../settings/Frame.tsx';
import type { StageBell } from '../overviewStages/useStageBell.tsx';
import { BellPlace } from './BellPlace.tsx';
import type { BellState } from './BellStates.ts';
import { Back } from '../../components/SettingsParts.tsx';
import {
  type Anchor,
  TextAction,
  bringIntoView,
  useAnchorFollowsTurn,
} from '../../components/Summary.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { AnswerLinesInStream, MiniComposer, SendBeside } from './Composers.tsx';
import { PhoneBar } from '../../components/messages/PhoneBar.tsx';
import { Pushed } from '../../components/messages/Pushed.tsx';
import {
  ComposerBesideSend,
  pageBesideSend,
} from '../../components/messages/ComposerBesideSend.tsx';
import { KeysClear } from './KeysClear.tsx';
import { HeldSteps, Resend, type Talk, partsOf } from './Conversation.tsx';
import { MessagesList, rowName } from './MessagesList.tsx';
import { onConfirmPress, onSendPress } from './SoirelyStop.ts';
import {
  type Action,
  type Closed,
  type FixKind,
  type Messages,
  type Open,
  type ReachedOf,
  type RefusedAt,
  type RowId,
  anyOnItsWay,
  headFixedOf,
  heldReportIn,
  holding,
  badgeShown,
  checkOf,
  dayWords,
  draftTitle,
  followsUp,
  bookOf,
  matchesNobody,
  canSend,
  reachLines,
  refusesText,
  checkSaid,
  smsNamesOf,
  overOf,
  refusalToSettleAt,
  refusedForTo,
  subjectTopAt,
  resendRefusedOff,
  resultOf,
  awaySaidAtOpen,
  isAway,
  isOwn,
  ownOpen,
  sameOpen,
  sectionsOf,
  sendWaits,
  spokenAt,
  toChip,
} from './MessagesModel.ts';
import { unconfirmedShown } from './Unconfirmed.ts';
import { sendUnsure } from './UnsureSend.ts';
import { useRefusalLeft } from './useRefusalLeft.ts';
import { useUnsureSend } from './useUnsureSend.ts';
import { scheduleWaits } from './UnsureSchedule.ts';
import { FilterPicker, MatchPicker, TopToast, WhenItGoes } from './MessagesOverlays.tsx';
import { AudiencePicker } from './AudiencePicker.tsx';
import { LIST_VIEW, refusalOf as toRefusalOf } from './ToAudience.ts';
import { bandTried } from './PreviewModel.ts';
import {
  FIXED_ADDRESS,
  type GuestKey,
  type ManyKey,
  NOT_REACHED,
  PARKING,
  SCHEDULE_AT,
} from './MessagesSample.ts';
import { STOP, W, say, sayStop } from './MessagesWords.ts';
import { waitsCheckOf } from './CheckWaits.ts';
import { SW, refusalLine } from './ScheduledSave.ts';
import { outsideToken, tokenText } from './TokenText.ts';
import {
  type ReachPerson,
  emailBounced,
  fixKindOf,
  flyingOf,
  reachViewOf,
  reachedLine,
} from './Reach.ts';
import { ContactEdit, type RowActions, WhoReached } from './WhoReached.tsx';
import { InsertMenu } from './WriteItOnce.tsx';
import {
  STOP_MS,
  type StopSave,
  type Stopping,
  chooseItem,
  closeActions,
  itemLabel,
  keepWriting,
  openActions,
  press,
  settled,
  stoppingOf,
} from './StopWriting.ts';
import { guestOf, matchFeedOf, nameOf, readsOnly, stillSeeded } from './NoticeStates.ts';
import { NoManageCard } from './NoticeParts.tsx';
import { StopActions, StopAsk } from '../../components/messages/StopWritingParts.tsx';
import { useCheckPage } from '../../components/messages/useCheckPage.ts';
import { HoldBox, HoldTop, useHeldStream } from './HoldTop.tsx';
import { useCreditsBanners } from './CreditsBanners.tsx';
import { CreditsMarks } from './CreditsWarning.ts';
import { markLooked } from '../guests/ChangedSince.ts';
import { measuredUnder } from '../measuredUnder.ts';
import { openOnceSettled, useSheetSettles } from '../menuSettles.ts';
import { AutomaticCard } from './AutomaticScreen.tsx';
import { CopyCut, cutEntryLine } from './CopyCut.ts';
import { heldCounts, heldOf, heldOpens } from './Held.ts';
import { HeldPage } from './HeldPage.tsx';
import { wholeBarAt } from './heldAt.ts';
import { HELD_QUEUE_WORDS, eventQueueOf, shortcutShown } from './HeldSent.ts';
import { AutoSentPage, BeforeSentHead } from './AutomaticSent.tsx';
import type { KeptAsk } from './KeptAsk.ts';
import { beforeSentOf } from './BeforeSent.ts';
import { AW, type AutoState, type AutoStateName, seed as autoSeed } from './AutomaticModel.ts';

/** The confirm opens once the actions' window has gone, since iOS shows one window at a time. */
const ASK_AFTER_MS = 800;

const MENU_AFTER_MS = 300;

const LANDS_AFTER_MS = 4000;

/** The room under a tablet's pane, as in the product. On its side the panel already stops above the home bar; upright the pane clears it too. */
const PANE_FOOT = 22;

function reachedTitle(m: Messages, of: ReachedOf): string {
  if (of === 'before') return beforeSentOf(m.autoBefore ?? 'emailOnly').title;
  if (of === 'parking' || of === 'receipts') return PARKING;
  if (of === 'invite') return W.invitation;

  return m.draft == null ? W.newMessage : draftTitle(m.draft, m.thread);
}

const CLOSED_WORDS: Record<Closed, string> = {
  draft: W.closedDraft,
  ended: W.closedEnded,
};

export function badgeFor(m: Messages): AreaBadge | null {
  return badgeShown(m);
}

function litRow(m: Messages): string | null {
  const { top, needs, scheduled, done } = sectionsOf(m);
  const lit = [...top, ...needs, ...scheduled, ...done].find((id) => sameOpen(m, id));

  return lit == null ? null : rowName(lit);
}

/** Messages B in the event: the list and a conversation pushed over it on the phone, the two side by side on the iPad. */
export function MessagesScreen({
  m,
  dispatch,
  event,
  now,
  more,
  onMore,
  onArea,
  onChanged,
  bell: given,
  start,
  extra,
  auto = null,
  linked = false,
  toSubject,
  leave = null,
}: {
  m: Messages;
  dispatch: (action: Action) => void;
  event: Shown;
  now: Date;
  more: boolean;
  onMore: (open: boolean) => void;
  onArea: (area: AreaKey) => void;
  /** sc-4331: the bell's Guest replies item opens the guest list on Changed since you looked. On a phone it opens over the bell's list, which ‹ goes back to (sc-190507). */
  onChanged?: () => void;
  /** The bell every tab of the event has, in place of this page's own (sc-190507). */
  bell?: Pick<StageBell, 'onBell' | 'bellRef'>;
  start: { fix: boolean; push: boolean; keys: boolean; bell: BellState };
  extra?: ReactNode;
  /** Automatic messages open at this state (sc-3974, #107681): in the pane in landscape, else on its own screen. */
  auto?: AutoStateName | null;
  /** Opened from its link in another organisation, the account moved (sc-133431): Now working in ‹name›. at the head of Messages, until the person moves on. */
  linked?: boolean;
  /** sc-3994: the assistant beside filled New message, so focus lands on its Subject rather than its heading; or its sheet over it, so focus stays on the sheet. */
  toSubject?: { asked: number; pending: RefObject<boolean>; sheetHolds: RefObject<boolean> };
  /** sc-155983: New message opened by a guest's Send reminder; Back returns to their details, with nothing sent. */
  leave?: (() => void) | null;
}) {
  useTranslation();
  const shell = useShell();
  const cut = useContext(CopyCut);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const [offlineAsOf] = useState(() => {
    const day = new Date();
    day.setHours(9, 40, 0, 0);

    return day;
  });
  const previewing = m.preview;
  // sc-124562: the preview failed offline, so the band's Try again is the only one; its retry reaches no server.
  const band =
    previewing?.offline == null ? null : (
      <OfflineBand
        stale={{
          at: offlineAsOf,
          unanswered: previewing.offline.unanswered,
          retry: () => dispatch({ type: 'previewing', previewing: bandTried(previewing) }),
        }}
        inFront
      />
    );
  const phone = shell.layout === 'phone';
  const wide = !phone;
  const sheetSettled = useSheetSettles(phone);
  const [matchSeeded, setMatchSeeded] = useState(m.matching);
  const seededNow = stillSeeded(matchSeeded, m.matching);
  if (seededNow !== matchSeeded) setMatchSeeded(seededNow);
  const insets = useSafeAreaInsets();
  const refs = useRef<Partial<Record<string, ViewInstance | null>>>({});
  const toHeadRef = useRef<(() => void) | null>(null);
  const refusedRef = useRef<(() => void) | null>(null);
  const liveRef = (key: string): RefObject<ViewInstance | null> => ({
    get current() {
      return refs.current[key] ?? null;
    },
  });
  const headRef = useRef<TextHandle>(null);
  const checkRef = useRef<TextHandle>(null);
  const reachedHeadRef = useRef<TextHandle>(null);
  const subjectRef = useRef<TextInputInstance>(null);
  const bodyRef = useRef<TextInputInstance>(null);
  const answerRef = useRef<TextInputInstance>(null);
  const ownerAsks = useRef(new Map<GuestKey, KeptAsk>());
  const ownBellRef = useRef<ViewInstance>(null);
  const bellRef = given?.bellRef ?? ownBellRef;
  const onBell = given?.onBell ?? (() => dispatch({ type: 'bell', open: true }));
  const moreRef = useRef<ViewInstance>(null);
  const insetRef = useRef<TextHandle>(null);
  const afterAsk = useRef<'more' | 'inset'>('more');
  const askOpener = useMemo(
    () => ({
      get current() {
        return afterAsk.current === 'inset' ? insetRef.current : moreRef.current;
      },
    }),
    [],
  );
  const saving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asksLater = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opener = useRef<ScreenReaderTarget | null>(null);
  const openerRef = useMemo(
    () => ({
      get current() {
        return opener.current;
      },
    }),
    [],
  );
  const toOpener = useMemo(
    () => ({
      get current(): ScreenReaderTarget | null {
        return refs.current.to ?? null;
      },
    }),
    [],
  );
  const caret = useRef<number | null>(null);
  const focusBody = useRef(start.keys);
  const focusOver = useRef(m.draft?.over[0] ?? null);
  const reading = readsOnly(m);
  const [automatic, setAutomatic] = useState<AutoState>(() =>
    autoSeed(auto ?? (m.closed === 'draft' ? 'draft' : 'live')),
  );
  const [autoOpen, setAutoOpen] = useState(auto != null);
  const [autoStarted] = useState(auto != null && m.open != null);
  useEffect(() => {
    if (autoStarted) dispatch({ type: 'back' });
  }, [autoStarted, dispatch]);
  const openAutomatic = () => {
    setHeldOpen(false);
    from('row.automatic');
    if (m.open != null) dispatch({ type: 'back' });
    setAutoOpen(true);
    if (shell.layout !== 'landscape') setTimeout(() => moveScreenReaderFocus(headRef.current), 350);
  };
  const closeAutomatic = () => {
    setAutoOpen(false);
    setTimeout(() => moveScreenReaderFocus(refs.current['row.automatic'] ?? null), 350);
  };
  const report = heldReportIn(m);
  const heldList = report == null ? heldOf(m.held) : report.opensQueue ? eventQueueOf(report) : [];
  const credits = useCreditsBanners(m.credits);
  const banners = credits?.banners ?? null;
  const [heldOpen, setHeldOpen] = useState(
    () => auto == null && (heldOpens(m.held) || report?.startsInQueue === true),
  );
  // sc-203693: opened from a sent message, the queue goes back to it, and the message stays the one lit in the list.
  const [heldFrom, setHeldFrom] = useState<'list' | 'message'>(
    report?.startsInQueue === true ? 'message' : 'list',
  );
  const [movedOn, setMovedOn] = useState(false);
  const [navBottom, setNavBottom] = useState<number | null>(null);
  if (linked && !movedOn && (m.open != null || autoOpen || heldOpen)) setMovedOn(true);
  const notice = linked && !movedOn ? <SwitchedNotice /> : null;
  const openHeld = () => {
    from('row.held');
    if (m.open != null) dispatch({ type: 'back' });
    setAutoOpen(false);
    setHeldFrom('list');
    setHeldOpen(true);
    if (shell.layout !== 'landscape') setTimeout(() => moveScreenReaderFocus(headRef.current), 350);
  };
  const openHeldFromMessage = () => {
    dispatch({ type: 'heldStep', step: 'opening' });
    setHeldFrom('message');
    setHeldOpen(true);
    setTimeout(() => moveScreenReaderFocus(headRef.current), 350);
  };
  const closeHeld = () => {
    setHeldOpen(false);
    setTimeout(
      () =>
        moveScreenReaderFocus(
          heldFrom === 'list'
            ? (refs.current['row.held'] ?? null)
            : (refs.current.heldQueue ?? headRef.current),
        ),
      350,
    );
  };
  const closed = m.closed == null || reading ? null : CLOSED_WORDS[m.closed];
  const [typed, setTyped] = useState<Partial<Record<GuestKey, string>>>(m.typed);
  const [toAt, setToAt] = useState<Anchor | null>(null);
  const [insertAt, setInsertAt] = useState<Anchor | null>(null);
  const [bellAt, setBellAt] = useState<Anchor | null>(null);
  const [filterAt, setFilterAt] = useState<Anchor | null>(null);
  const [actionsAt, setActionsAt] = useState<Anchor | null>(null);
  const [fix, setFix] = useState(() => {
    const person = NOT_REACHED[0];
    return {
      key: person?.key ?? ('tomas' as const),
      how: 'fixEmail' as FixKind,
      name: person?.name ?? '',
      was: person?.bounced ?? '',
      bounced: person == null ? false : emailBounced(person),
      start: start.fix ? FIXED_ADDRESS : (person?.bounced ?? ''),
    };
  });
  const refFor = useCallback(
    (key: string) => (node: ViewInstance | null) => {
      refs.current[key] = node;
    },
    [],
  );
  const listPane = useRef<ScrollViewInstance>(null);
  const listTop = usePinStore();
  const holdsTop = useHoldsRow(listTop);
  const startRow = useRef(litRow(m));
  useEffect(() => {
    const name = startRow.current;
    if (name == null || phone) return undefined;
    const frame = requestAnimationFrame(() =>
      bringIntoView(refs.current[`row.${name}`], listPane.current, tokens.spaceLg, false),
    );

    return () => cancelAnimationFrame(frame);
  }, [phone]);
  const from = (key: string) => {
    opener.current = refs.current[key] ?? null;
  };
  const ownDesign = (what: string) => dispatch({ type: 'told', words: say.ownDesign(what) });
  const draft = m.draft;
  const cancelSend = useRef<(() => void) | null>(null);
  useLayoutEffect(
    () => () => {
      cancelSend.current?.();
      cancelSend.current = null;
    },
    [draft, m.open],
  );
  const step = draft?.step;
  const seconds = draft == null || unconfirmedShown(draft) ? undefined : draft.seconds;
  const count = draft == null ? 0 : resultOf(draft).count;

  // A second at a time while any message counts down or is on its way; the countdown is said at 10, 5 and 0 only.
  const ticking = anyOnItsWay(m);
  useEffect(() => {
    if (!ticking) return undefined;
    const tick = setInterval(() => dispatch({ type: 'tick' }), 1000);

    return () => clearInterval(tick);
  }, [ticking, dispatch]);
  // sc-134137: the cancelled line only once Soirely has answered the Cancel, never at the press.
  // A state that opens on a Send again keeps it as drawn; only what the host sends here lands.
  const [drawn] = useState(() => flyingOf(m));
  const flying = flyingOf(m)
    .filter((at) => !drawn.includes(at))
    .join('|');
  useEffect(() => {
    if (flying === '') return undefined;
    const timer = setTimeout(
      () => dispatch({ type: 'landed', ats: flying.split('|') }),
      LANDS_AFTER_MS,
    );

    return () => clearTimeout(timer);
  }, [flying, dispatch]);
  const onReached = m.open?.kind === 'reached' && isOwn(m.open.of);
  const inOwn = m.open != null && JSON.stringify(m.open) === JSON.stringify(ownOpen(m));
  const cancelledBehind = useRef(false);
  const wasStep = useRef(step);
  useEffect(() => {
    const was = wasStep.current;
    wasStep.current = step;
    if (was !== 'countdown' || step !== 'write' || draft?.cancelled !== true) return;
    if (onReached) {
      readOut(W.cancelledSaid);
      cancelledBehind.current = true;
      return;
    }
    if (phone && draft?.failedBeside == null) dispatch({ type: 'told', words: W.cancelled });
    else readOut(W.cancelled);
    setTimeout(() => focusChecked(bodyRef), 350);
  }, [step, draft?.cancelled, draft?.failedBeside, onReached, phone, dispatch]);
  // dev #174751: answered on its own Who it reached, the words are back in the box but shown on Back, with the banner and focus.
  useEffect(() => {
    if (onReached || !cancelledBehind.current) return;
    cancelledBehind.current = false;
    if (!inOwn || draft?.cancelled !== true) return;
    if (phone) dispatch({ type: 'told', words: W.cancelled });
    setTimeout(() => focusChecked(bodyRef), 350);
  }, [onReached, inOwn, draft?.cancelled, phone, dispatch]);
  // ux #172989: a New message's Cancel answered while the host is elsewhere is said once; focus stays in their box.
  const awayCount = m.kept.filter((one) => one.away === true).length;
  const awaySaid = useRef(awaySaidAtOpen(m));
  useEffect(() => {
    if (awayCount > awaySaid.current) readOut(W.cancelledSaid);
    awaySaid.current = awayCount;
  }, [awayCount]);
  // sc-134137: an earlier message's Cancel, once Soirely answers it, is said and leaves focus in the box, as the box's own does.
  const earlierHeld = (m.thread?.earlier ?? []).filter(holding).length;
  const wasHeld = useRef(earlierHeld);
  useEffect(() => {
    const was = wasHeld.current;
    wasHeld.current = earlierHeld;
    if (earlierHeld >= was || draft?.cancelled !== true) return;
    if (onReached) {
      readOut(W.cancelledSaid);
      cancelledBehind.current = true;
      return;
    }
    if (phone && draft?.failedBeside == null) dispatch({ type: 'told', words: W.cancelled });
    else readOut(W.cancelled);
    setTimeout(() => focusChecked(bodyRef), 350);
  }, [earlierHeld, draft?.cancelled, draft?.failedBeside, onReached, phone, dispatch]);
  useEffect(() => {
    if (step === 'countdown' && seconds != null) {
      const words = spokenAt(seconds, count);
      if (words != null) readOut(words);
    } else if (step === 'sending' && seconds === 0) readOut(say.queued(count));
  }, [step, seconds, count]);

  // sc-203546: an unconfirmed send opened from its row says its status, then moves to Check status itself.
  const opensUnsure = useEffectEvent(() => draft != null && sendUnsure(draft));
  const opensOffline = useEffectEvent(
    () => draft?.going === 'offline' && (m.thread?.earlier.length ?? 0) > 0,
  );
  useEffect(() => {
    if (opensUnsure()) return undefined;
    const later = setTimeout(() => {
      if (step === 'check')
        moveScreenReaderFocus(
          opensOffline() ? (refs.current.go ?? checkRef.current) : checkRef.current,
        );
      else if (step === 'countdown') moveScreenReaderFocus(refs.current.cancel ?? null);
      else if (step === 'failed') moveScreenReaderFocus(refs.current.retry ?? null);
    }, 350);

    return () => clearTimeout(later);
  }, [step]);

  useUnsureSend({
    draft,
    locale,
    message: m.thread?.id ?? null,
    open: m.open,
    forbidden: m.forbidden,
    refs,
    headRef,
  });

  // A refused save (sc-3963) is said at once and takes focus, so the keys go down.
  const refused = m.refusedSave;
  useEffect(() => {
    if (refused == null) return undefined;
    Keyboard.dismiss();
    readOut(`${refusalLine(refused)} ${SW.textStillHere}`, { interrupts: true });
    const later = setTimeout(() => moveScreenReaderFocus(refs.current.refused ?? null), 500);

    return () => clearTimeout(later);
  }, [refused]);

  const asking = m.draft?.asking === true;
  useEffect(() => {
    if (!asking) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(refs.current.keep ?? null), 350);

    return () => clearTimeout(later);
  }, [asking]);

  const wasResending = useRef(m.resending);
  const resendingBefore = m.open?.kind === 'reached' && m.open.of === 'before';
  useEffect(() => {
    const closed = wasResending.current && !m.resending;
    wasResending.current = m.resending;
    const to = m.resending ? checkRef : closed && resendingBefore ? reachedHeadRef : null;
    if (to == null) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(to.current), 350);
    return () => clearTimeout(later);
  }, [m.resending, resendingBefore]);

  const openKey = m.open == null ? null : JSON.stringify(m.open);
  const subjectPending = toSubject?.pending;
  const sheetHolds = toSubject?.sheetHolds;
  useEffect(() => {
    if (openKey == null) return undefined;
    const later = setTimeout(() => {
      if (subjectPending?.current === true) return;
      if (sheetHolds?.current === true) {
        sheetHolds.current = false;
        return;
      }
      const over = focusOver.current;
      focusOver.current = null;
      if (over != null) focusChecked(over === 'subject' ? subjectRef : bodyRef);
      else if (focusBody.current) {
        focusBody.current = false;
        bodyRef.current?.focus();
      } else if (!opensUnsure()) moveScreenReaderFocus(headRef.current);
    }, 400);

    return () => clearTimeout(later);
  }, [openKey, subjectPending, sheetHolds]);

  useEffect(() => {
    if (subjectPending?.current !== true) return undefined;
    const later = setTimeout(() => {
      subjectPending.current = false;
      moveScreenReaderFocus(subjectRef.current);
    }, 400);

    return () => clearTimeout(later);
  }, [toSubject?.asked, subjectPending]);

  useEffect(() => {
    if (!m.picking || phone) return undefined;
    return openOnceSettled(measuredUnder(liveRef('to')), setToAt, MENU_AFTER_MS);
  }, [m.picking, phone]);

  useEffect(() => {
    if (!m.filtering || phone) return undefined;
    return openOnceSettled(measuredUnder(liveRef('filter')), setFilterAt, MENU_AFTER_MS);
  }, [m.filtering, phone]);

  useEffect(() => {
    if (!m.inserting || phone) return undefined;
    return openOnceSettled(measuredUnder(liveRef('insert')), setInsertAt, MENU_AFTER_MS);
  }, [m.inserting, phone]);

  const stop = stoppingOf(m);
  useEffect(() => {
    if (!stop.menu || phone) return undefined;
    return openOnceSettled(measuredUnder(moreRef), setActionsAt, MENU_AFTER_MS);
  }, [stop.menu, phone]);
  useEffect(
    () => () => {
      if (saving.current != null) clearTimeout(saving.current);
      if (asksLater.current != null) clearTimeout(asksLater.current);
    },
    [],
  );

  useEffect(() => {
    if (!m.bell || phone) return undefined;
    return openOnceSettled(measuredUnder(bellRef), setBellAt, MENU_AFTER_MS);
  }, [m.bell, phone, bellRef]);
  useAnchorFollowsTurn(bellRef, m.bell && !phone && bellAt != null, setBellAt);

  const focusAwayBody = (sameKey: boolean) => {
    if (!sameKey) {
      focusBody.current = true;
      return;
    }
    setTimeout(() => bodyRef.current?.focus(), 400);
  };
  const open = (id: RowId) => {
    setHeldOpen(false);
    setAutoOpen(false);
    from(`row.${rowName(id)}`);
    if (id.kind === 'guest' && id.key === 'unknown') {
      ownDesign(W.notMatched);
      return;
    }
    const away = id.kind === 'draft' && isAway(m, id.id);
    if (!phone && !away) Keyboard.dismiss();
    if (id.kind === 'draft') {
      dispatch({ type: 'openThread', id: id.id });
      if (away && phone) dispatch({ type: 'told', words: W.cancelled });
      if (away && !phone) focusAwayBody(m.open?.kind === 'draft');
    } else dispatch({ type: 'open', open: id });
  };
  const onNew = (picking: boolean) => {
    if (m.closed != null || reading) return;
    setHeldOpen(false);
    dispatch({ type: 'newMessage', latestWaiting: true });
    focusBody.current = !picking;
    if (picking) dispatch({ type: 'picking', open: true });
  };
  const onDone = (key: GuestKey) => {
    dispatch({ type: 'markDone', key });
    readOut(W.doneSaid);
    if (!wide) return;
    const next = sectionsOf({ ...m, done: [key, ...m.done] }).needs[0];
    const node = next == null ? null : refs.current[`row.${rowName(next)}`];
    setTimeout(() => moveScreenReaderFocus(node ?? null), 300);
  };
  const stopKey = m.open?.kind === 'guest' && m.open.key !== 'unknown' ? m.open.key : null;
  const stopName = stopKey == null ? '' : nameOf(guestOf(m, stopKey));
  const changeStop = (change: (now: Stopping) => Stopping) =>
    dispatch({ type: 'stopping', change });
  const save = (key: GuestKey, what: StopSave) => {
    changeStop((now) => press(now, what));
    if (saving.current != null) clearTimeout(saving.current);
    saving.current = setTimeout(() => {
      saving.current = null;
      if (what === 'stop') afterAsk.current = 'inset';
      changeStop((now) => settled(now, key, true));
      if (what === 'stop') return;
      dispatch({ type: 'told', words: sayStop.writesAgain(nameOf(guestOf(m, key))) });
      setTimeout(() => moveScreenReaderFocus(moreRef.current), 350);
    }, STOP_MS);
  };
  const closeStopActions = () => {
    setActionsAt(null);
    changeStop(closeActions);
  };
  const chooseStopItem = () => {
    if (stopKey == null) return;
    setActionsAt(null);
    afterAsk.current = 'more';
    changeStop(closeActions);
    if (stop.stopped[stopKey] != null) save(stopKey, 'letAgain');
    else
      asksLater.current = setTimeout(
        () => changeStop((now) => chooseItem(now, stopKey)),
        ASK_AFTER_MS,
      );
  };
  const talk: Talk = {
    m,
    closed,
    locale,
    dispatch,
    wide,
    columns: shell.layout === 'landscape',
    refFor,
    headRef,
    checkRef,
    subjectRef,
    bodyRef,
    answerRef,
    ownerAsks,
    typed: m.open?.kind === 'guest' ? (typed[m.open.key] ?? '') : '',
    onTyped: (text) => {
      const at = m.open;
      if (at?.kind === 'guest') setTyped((now) => ({ ...now, [at.key]: text }));
    },
    onAnswer: (key) => {
      const text = (typed[key] ?? '').trim();
      if (text === '') return;
      dispatch({ type: 'answer', key, text });
      if (onConfirmPress(m.soirelyStop) === 'refuse') return;
      setTyped((now) => ({ ...now, [key]: '' }));
    },
    onDone,
    onManyDone: (key: ManyKey) => {
      dispatch({ type: 'markManyDone', key });
      readOut(W.doneSaid);
    },
    onTo: () => {
      from('to');
      dispatch({ type: 'picking', open: true });
    },
    onInsert: () => {
      from('insert');
      dispatch({ type: 'inserting', open: true });
    },
    onCaret: (at) => {
      caret.current = at;
    },
    onWho: () =>
      dispatch({
        type: 'open',
        open: { kind: 'reached', of: m.receipts ? 'receipts' : 'parking' },
      }),
    onWhoSent: (of) => dispatch({ type: 'open', open: { kind: 'reached', of } }),
    onWhoInvited: () => dispatch({ type: 'open', open: { kind: 'reached', of: 'invite' } }),
    onMatch: () => dispatch({ type: 'matching', open: true }),
    onChannel: (key) => {
      dispatch({ type: 'channel', key });
      if (draft == null) return;
      if (
        draft.step === 'write' &&
        key === 'sms' &&
        draft.cannotText != null &&
        !draft.channels.sms
      ) {
        const ticked = { ...draft, channels: { ...draft.channels, sms: true } };
        readOut([reachLines(ticked).sms, ...smsNamesOf(ticked)].join('. '));
      }
      if (draft.step !== 'check') return;
      const next = { ...draft, channels: { ...draft.channels, [key]: !draft.channels[key] } };
      const check = waitsCheckOf(next, m.balance, locale)?.check ?? checkOf(next);
      readOut(checkSaid(next, key, check));
    },
    onLater: () => {
      from('go');
      dispatch({ type: 'when', open: true });
    },
    onSaveScheduled: () => {
      if (refused != null) {
        Keyboard.dismiss();
        moveScreenReaderFocus(refs.current.refused ?? null);
        return;
      }
      if (draft == null || draft.body.trim() === '') return;
      dispatch({ type: 'saveScheduled' });
      readOut(W.savedSaid);
    },
    onCancelScheduled: () => {
      dispatch({ type: 'cancelScheduled' });
      readOut(W.cancelledSaid);
      setTimeout(() => moveScreenReaderFocus(headRef.current), 350);
    },
    onFollowUp: (base) => {
      dispatch({ type: 'followUp', base });
      setTimeout(() => bodyRef.current?.focus(), 400);
    },
    onRetry: () => dispatch({ type: 'retry' }),
    onConfirm: () => dispatch({ type: 'confirm' }),
    onCancelCountdown: () => dispatch({ type: 'cancelCountdown' }),
    onChangeIt: () => {
      const end = draft?.body.length ?? 0;
      dispatch({ type: 'changeIt' });
      caret.current = end;
      setTimeout(() => {
        focusChecked(bodyRef);
        bodyRef.current?.setSelection(end, end);
      }, 350);
    },
    onSend: () => {
      if (draft == null || cancelSend.current != null) return;
      if (onSendPress(m.soirelyStop) === 'refuse') {
        dispatch({ type: 'send' });
        return;
      }
      if (matchesNobody(draft)) {
        Keyboard.dismiss();
        dispatch({ type: 'send' });
        toHeadRef.current?.();
        readOut(W.nobodyMatches);
        moveScreenReaderFocus(refs.current.to ?? null);
        return;
      }
      // sc-199878: Send ends typing, whether it opens the check or is refused; Change it resumes it in the body.
      const field =
        Platform.OS === 'android' &&
        phone &&
        m.thread != null &&
        followsUp(m.thread) &&
        Keyboard.isVisible()
          ? subjectRef.current?.isFocused()
            ? subjectRef.current
            : bodyRef.current
          : null;
      if (canSend(draft) && field == null) Keyboard.dismiss();
      const toRefused = toRefusalOf(draft.audience, bookOf(m).groups);
      if (toRefused != null) {
        if (field != null && canSend(draft)) blurNatively(field);
        dispatch({ type: 'send' });
        if (toRefused.at === 'to') {
          toHeadRef.current?.();
          setTimeout(() => moveScreenReaderFocus(refs.current.to ?? null), 350);
        } else refusedRef.current?.();
        return;
      }
      const over = overOf(draft);
      if (field != null && canSend(draft) && over[0] == null) {
        cancelSend.current = putKeysDownThen(
          () => {
            cancelSend.current = null;
            dispatch({ type: 'send' });
          },
          SETTLED_MS,
          field,
        );
        return;
      }
      if (field != null && canSend(draft)) blurNatively(field);
      dispatch({ type: 'send' });
      if (over[0] != null) {
        refusedRef.current?.();
        const field = over[0] === 'subject' ? subjectRef : bodyRef;
        setTimeout(() => moveScreenReaderFocus(field.current), 350);
      }
    },
    onResent: (sent, ticks) => {
      const refusedOff = resendRefusedOff(m);
      dispatch({ type: 'resent', ticks });
      if (refusedOff || onConfirmPress(m.soirelyStop) === 'refuse') return;
      dispatch({ type: 'told', words: say.queued(sent) });
    },
    ownDesign,
    stop,
    moreRef,
    insetRef,
    onActions: () => changeStop(openActions),
    onHeldQueue: openHeldFromMessage,
    onLetAgain: (key) => {
      if (stop.saving == null) save(key, 'letAgain');
    },
  };

  const insert = (token: string) => {
    if (draft == null) return;
    const at = outsideToken(draft.body, caret.current ?? draft.body.length);
    const run = tokenText(token);
    const after = at + run.length;
    dispatch({ type: 'body', text: `${draft.body.slice(0, at)}${run}${draft.body.slice(at)}` });
    caret.current = after;
    opener.current = bodyRef.current;
    setInsertAt(null);
    dispatch({ type: 'inserting', open: false });
    setTimeout(() => {
      bodyRef.current?.focus();
      bodyRef.current?.setSelection(after, after);
    }, SETTLED_MS);
  };
  const list = (
    <MessagesList
      m={m}
      wide={wide}
      locale={locale}
      head={
        shell.layout === 'landscape' ? (
          <Bell tell={shell.tell} ref={bellRef} onPress={onBell} />
        ) : null
      }
      refFor={refFor}
      onOpen={open}
      onNew={() => {
        from('new');
        onNew(false);
      }}
      onTell={() => dispatch({ type: 'telling', open: true })}
      onDismiss={() => {
        dispatch({ type: 'dismissUntold' });
        dispatch({ type: 'told', words: W.dismissed });
      }}
      closed={closed}
      automatic={{
        line: cutEntryLine(automatic, cut),
        selected: shell.layout === 'landscape' && autoOpen,
        onPress: openAutomatic,
      }}
      held={
        heldList.length === 0
          ? null
          : {
              line: heldCounts(heldList),
              selected: shell.layout === 'landscape' && heldOpen && heldFrom === 'list',
              onPress: openHeld,
            }
      }
      onLoadAgain={() => dispatch({ type: 'loadAgain' })}
      said={
        shell.layout === 'portrait' ? null : phone && banners != null ? (
          <View style={styles.under}>
            {notice}
            {banners}
          </View>
        ) : (
          notice
        )
      }
    />
  );
  const autoSentOpen = m.open?.kind === 'many' && m.open.key === 'auto';
  const autoSent = (phone: boolean) => (
    <AutoSentPage
      phone={phone}
      loading={m.autoSentLoading === true}
      both={m.autoBoth ?? false}
      headRef={headRef}
    />
  );
  const queue = {
    list: heldList,
    state: report?.canBill === false ? ('heldAsk' as const) : m.held,
    headRef,
    ...(report == null ? {} : { words: HELD_QUEUE_WORDS[report.language] }),
    demo:
      heldFrom === 'message' && report != null && shortcutShown(report) ? (
        <DemoOnly title="Demo only">
          <TextAction
            label="This message’s last hold clears"
            plain
            wraps
            onPress={() => dispatch({ type: 'heldStep', step: 'cleared' })}
            testID="messages.held.demo.cleared"
          />
        </DemoOnly>
      ) : null,
  };
  const heldPage = heldOpen && shell.layout !== 'landscape' && <HeldPage {...queue} phone />;
  const pushedPage =
    heldPage ||
    (autoOpen && shell.layout !== 'landscape' && (
      <CreditsMarks value={credits?.marks ?? {}}>
        <AutomaticCard
          s={automatic}
          onChange={setAutomatic}
          manage={!reading}
          wide={false}
          pushed
          headRef={headRef}
        />
      </CreditsMarks>
    ));
  const messagesBack = heldOpen
    ? heldFrom === 'message'
      ? { label: W.back, onPress: closeHeld, plain: true }
      : { label: AW.title, onPress: closeHeld }
    : autoOpen
      ? { label: AW.title, onPress: closeAutomatic }
      : { label: AW.title, onPress: () => dispatch({ type: 'back' }) };
  const focusPerson = (person: ReachPerson) =>
    setTimeout(() => moveScreenReaderFocus(refs.current[`person.${person.key}`] ?? null), 350);
  const sendAgain = (person: ReachPerson) => {
    dispatch({ type: 'sendAgain', key: person.key });
    if (onConfirmPress(m.soirelyStop) === 'refuse') return;
    setTimeout(() => moveScreenReaderFocus(reachedHeadRef.current), 350);
  };
  const notNow = (person: ReachPerson) => {
    dispatch({ type: 'notNowFor', key: person.key });
    focusPerson(person);
  };
  const focusRef = (key: string) =>
    setTimeout(() => moveScreenReaderFocus(refs.current[key] ?? null), 350);
  const rowActions: RowActions = {
    onFix: (person, fixing) => fixPerson(person, fixing),
    onSendAgain: sendAgain,
    onNotNow: notNow,
    onTrySms: (person) => {
      dispatch({ type: 'trySms', key: person.key });
      focusRef(`${person.key}.trySmsOpen`);
    },
    onSendBySms: (person) => {
      dispatch({ type: 'sendBySms', key: person.key });
      if (onConfirmPress(m.soirelyStop) === 'refuse' || refusesText(m, person.key)) return;
      setTimeout(() => moveScreenReaderFocus(reachedHeadRef.current), 350);
    },
    onCancelSms: (person) => {
      dispatch({ type: 'cancelTrySms' });
      focusRef(`${person.key}.trySms`);
    },
  };
  const fixPerson = (person: ReachPerson, fixing: string) => {
    from(`${person.key}.${fixing}`);
    const how = fixKindOf(fixing);
    if (how != null) {
      setFix({
        key: person.key,
        how,
        name: person.name,
        was: person.bounced ?? '',
        bounced: emailBounced(person),
        start: how === 'fixEmail' ? (person.bounced ?? '') : '',
      });
      dispatch({ type: 'fixing', open: true });
    } else if (fixing === W.toldInPerson) {
      dispatch({ type: 'markTold', key: person.key });
      dispatch({ type: 'told', words: say.markedTold(person.name) });
      setTimeout(() => moveScreenReaderFocus(reachedHeadRef.current), 350);
    } else if (fixing === W.undo) {
      dispatch({ type: 'undoTold', key: person.key });
      dispatch({ type: 'told', words: say.unmarkedTold(person.name) });
      setTimeout(() => moveScreenReaderFocus(reachedHeadRef.current), 350);
    } else ownDesign(fixing);
  };
  const openFilter = () => {
    from('filter');
    dispatch({ type: 'filtering', open: true });
  };
  const resendFrom = (of: ReachedOf) => {
    if (onSendPress(m.soirelyStop) === 'refuse' || of === 'before') {
      dispatch({ type: 'resending', open: true, of });
      return;
    }
    dispatch({
      type: 'open',
      open: isOwn(of) ? ownOpen(m) : { kind: 'many', key: of },
    });
    dispatch({ type: 'resending', open: true, of });
  };
  const view = m.open?.kind === 'reached' ? reachViewOf(m, m.open.of) : null;
  const beforeHead = (
    <BeforeSentHead before={m.autoBefore ?? 'emailOnly'} phone={phone} headRef={headRef} />
  );
  const reachedHow = (of: ReachedOf) => (
    <Text size={15} weight="medium" style={styles.secondary}>
      {reachedLine(m, of, locale)}
    </Text>
  );
  const reached = (of: ReachedOf, back: ReactNode, title: ReactNode, bottom: number) =>
    of === 'before' && m.resending ? (
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.beforeResend, { paddingBottom: bottom }]}
        testID="messages.beforeSent.resend"
      >
        {back}
        {beforeHead}
        <Resend talk={talk} of="before" />
      </ScrollView>
    ) : (
      <WhoReached
        view={reachViewOf(m, of)}
        headRef={reachedHeadRef}
        actions={rowActions}
        closed={closed}
        head={
          <>
            {back}
            {of === 'before' ? beforeHead : title}
          </>
        }
        demo={
          of === 'draft' && draft?.heldReport != null ? (
            <HeldSteps talk={talk} report={draft.heldReport} />
          ) : null
        }
        refFor={refFor}
        bottom={bottom}
        onFilter={openFilter}
        onShowNotReached={() => dispatch({ type: 'filter', filter: 'notReached' })}
        onResend={() => resendFrom(of)}
        stop={{ stop: m.soirelyStop, refusedIn: m.stopRefusedIn }}
        waits={m.waits}
      />
    );
  const overlays = (
    <>
      <AudiencePicker
        open={m.picking && (phone ? sheetSettled : toAt != null)}
        picking={m.picking}
        draft={draft}
        book={bookOf(m)}
        start={m.toView ?? LIST_VIEW}
        offline={m.toOffline === true}
        unloaded={m.toUnloaded ?? []}
        addresses={m.toAddresses !== false}
        phone={phone}
        at={m.picking ? toAt : null}
        opener={toOpener}
        onAudience={(audience) => dispatch({ type: 'audience', audience })}
        onBook={(book) => dispatch({ type: 'book', book })}
        onRefuse={(refusal) => {
          dispatch({ type: 'refuseTo', refusal });
          toHeadRef.current?.();
          setTimeout(() => moveScreenReaderFocus(refs.current.to ?? null), 350);
        }}
        onClose={() => dispatch({ type: 'picking', open: false })}
      />
      <InsertMenu
        open={m.inserting === true && (phone ? sheetSettled : insertAt != null)}
        phone={phone}
        at={m.inserting === true ? insertAt : null}
        opener={openerRef}
        onInsert={insert}
        onClose={() => {
          setInsertAt(null);
          dispatch({ type: 'inserting', open: false });
        }}
      />
      <FilterPicker
        open={m.filtering && view != null && (phone ? sheetSettled : filterAt != null)}
        options={view?.options ?? []}
        on={view?.filterOn ?? 'notReached'}
        phone={phone}
        at={m.filtering ? filterAt : null}
        opener={openerRef}
        onChoose={(filter) => {
          dispatch({ type: 'filter', filter });
          setTimeout(() => moveScreenReaderFocus(reachedHeadRef.current), 500);
        }}
        onClose={() => dispatch({ type: 'filtering', open: false })}
      />
      <ContactEdit
        key={`${fix.key}:${fix.how}:${fix.start}:${String(m.fixing)}`}
        open={m.fixing}
        how={fix.how}
        name={fix.name}
        was={fix.was}
        bounced={fix.bounced}
        start={fix.start}
        opener={openerRef}
        onCancel={() => dispatch({ type: 'fixing', open: false })}
        onSaved={(address) => {
          dispatch({ type: 'fixed', key: fix.key, address, how: fix.how });
          setTimeout(() => moveScreenReaderFocus(refs.current[`${fix.key}.again`] ?? null), 500);
        }}
      />
      {given == null && (
        <BellPlace
          open={m.bell}
          phone={phone}
          at={m.bell ? bellAt : null}
          opener={bellRef}
          push={start.push}
          state={start.bell}
          allRead={m.allRead}
          onAllRead={() => {
            dispatch({ type: 'allRead' });
            markLooked(now);
          }}
          onClose={() => dispatch({ type: 'bell', open: false })}
          onSettings={() => shell.openSection('notifications')}
          warned={credits?.warned ?? []}
          onItem={(key) => {
            const overList = phone && key === 'replies' && onChanged != null;
            if (!overList) dispatch({ type: 'bell', open: false });
            if (key.startsWith('credits.')) {
              if (phone) dispatch({ type: 'open', open: null });
            } else if (key === 'missed')
              dispatch({ type: 'open', open: { kind: 'reached', of: 'parking' } });
            else if (key === 'security') shell.openSection('security');
            else if (key !== 'replies') onArea('overview');
            else if (onChanged != null) onChanged();
            else if (phone) dispatch({ type: 'open', open: null });
          }}
        />
      )}
      <MatchPicker
        key={`match:${String(m.matching)}`}
        open={m.matching}
        phone={phone}
        feed={matchFeedOf(m)}
        seeded={matchSeeded}
        opener={openerRef}
        onClose={() => dispatch({ type: 'matching', open: false })}
        onMatch={(name) => {
          dispatch(
            matchFeedOf(m).moves ? { type: 'matching', open: false } : { type: 'match', name },
          );
          readOut(say.matchedSaid(name));
          setTimeout(() => moveScreenReaderFocus(headRef.current), 500);
        }}
      />
      <WhenItGoes
        key={`when:${String(m.when)}`}
        open={m.when}
        phone={phone}
        start={draft?.at ?? draft?.chosen ?? SCHEDULE_AT}
        kept={draft?.at == null && draft?.chosen != null}
        waiting={draft != null && scheduleWaits(draft)}
        locale={locale}
        opener={openerRef}
        onClose={() => dispatch({ type: 'when', open: false })}
        onNow={() => dispatch({ type: 'when', open: false })}
        onSchedule={(at) => {
          dispatch({ type: 'schedule', at });
          if (draft?.step === 'check' && onConfirmPress(m.soirelyStop) === 'refuse') return;
          if (draft?.step === 'check' && draft.scheduleGoes != null) {
            // The check's own line says it was not scheduled.
            if (draft.scheduleGoes.finds === 'offline')
              setTimeout(() => moveScreenReaderFocus(refs.current.later ?? null), 500);
            return;
          }
          readOut(say.scheduledSaid(dayWords(at.date, locale), at.time));
          setTimeout(() => moveScreenReaderFocus(headRef.current), 500);
        }}
      />
      <StopActions
        open={stop.menu && stopKey != null && (phone ? sheetSettled : actionsAt != null)}
        phone={phone}
        cancel={STOP.cancel}
        at={stop.menu ? actionsAt : null}
        item={stopKey == null ? '' : itemLabel(stop, stopKey, stopName)}
        opener={moreRef}
        onChoose={chooseStopItem}
        onClose={closeStopActions}
      />
      <StopAsk
        open={stop.asking && stopKey != null}
        title={sayStop.title(stopName)}
        words={STOP}
        layout={shell.layout}
        saving={stop.saving === 'stop'}
        failed={stop.failed === 'stop'}
        opener={askOpener}
        onConfirm={() => {
          if (stopKey != null && stop.saving == null) save(stopKey, 'stop');
        }}
        onKeep={() => {
          afterAsk.current = 'more';
          changeStop(keepWriting);
        }}
      />
      {extra}
    </>
  );

  const phonePage = pushedPage || (autoSentOpen && autoSent(true));

  if (phone)
    return (
      <EventFrame
        event={event}
        now={now}
        area="messages"
        onArea={onArea}
        more={more}
        onMore={onMore}
        fill={phonePage === false}
        back={phonePage === false ? null : messagesBack}
        badge={badgeFor(m)}
        covered={
          m.bell
            ? () => dispatch({ type: 'bell', open: false })
            : m.open == null || phonePage !== false
              ? null
              : (leave ?? (() => dispatch({ type: 'back' })))
        }
        onBell={given == null ? onBell : undefined}
        overlay={
          <>
            {m.open != null && !autoSentOpen && !heldOpen && (
              <Pushed key={m.open.kind === 'draft' ? 'draft' : JSON.stringify(m.open)}>
                {m.open.kind === 'reached' ? (
                  <View
                    style={[styles.fill, { paddingTop: insets.top }, sideInsets('phone', insets)]}
                  >
                    <View style={[styles.fill, styles.phoneReached]}>
                      {reached(
                        m.open.of,
                        <View style={styles.reachedTop}>
                          <Back label={W.back} onPress={() => dispatch({ type: 'back' })} />
                        </View>,
                        <View style={styles.reachedTitle}>
                          <Text
                            ref={headRef}
                            size={26}
                            weight="bold"
                            accessibilityRole="header"
                            style={styles.title}
                          >
                            {reachedTitle(m, m.open.of)}
                          </Text>
                          {reachedHow(m.open.of)}
                        </View>,
                        Math.max(insets.bottom, tokens.spaceLg),
                      )}
                    </View>
                  </View>
                ) : (
                  <PhoneConversation
                    talk={talk}
                    open={m.open}
                    band={band}
                    headRef={headRef}
                    toHeadRef={toHeadRef}
                    refusedRef={refusedRef}
                    onBack={leave ?? (() => dispatch({ type: 'back' }))}
                    backLabel={leave == null ? W.messages : W.back}
                    onNavBottom={setNavBottom}
                  />
                )}
              </Pushed>
            )}
            {overlays}
            {m.told != null && (
              <TopToast
                words={m.told}
                under={m.open != null && m.open.kind !== 'reached' ? navBottom : null}
                onClose={() => dispatch({ type: 'told', words: null })}
              />
            )}
          </>
        }
      >
        {m.forbidden ? (
          <Refusal said={notice} />
        ) : phonePage === false ? (
          <View style={styles.fill}>
            {m.open == null && <WindowWide side={0}>{band}</WindowWide>}
            <PhoneList list={list} onNew={onNew} closed={closed} readOnly={reading} />
          </View>
        ) : (
          phonePage
        )}
      </EventFrame>
    );

  const landscape = shell.layout === 'landscape';
  let pane: ReactNode;
  if (m.forbidden) pane = null;
  else if (m.phase === 'loading') pane = <LoadingPane />;
  else if (heldOpen && landscape)
    pane = (
      <HeldPage
        {...queue}
        phone={false}
        back={
          heldFrom === 'message' ? (
            <Back label={reachedTitle(m, 'draft')} onPress={closeHeld} />
          ) : null
        }
      />
    );
  else if (autoOpen && landscape)
    pane = (
      <CreditsMarks value={credits?.marks ?? {}}>
        <AutomaticCard s={automatic} onChange={setAutomatic} manage={!reading} wide />
      </CreditsMarks>
    );
  else if (m.open == null)
    pane = (
      <View style={styles.fill}>
        <View style={styles.centred}>
          <Text size={14.5} weight="medium" style={[styles.secondary, styles.middle]}>
            {m.phase === 'first'
              ? W.noneLine
              : closed == null && !reading
                ? W.pickOne
                : W.pickOneClosed}
          </Text>
        </View>
        {reading ? (
          <NoManageCard />
        ) : (
          <MiniComposer
            to={toChip('all')}
            placeholder={W.writeToGuests}
            reason={closed}
            onOpen={onNew}
          />
        )}
      </View>
    );
  else if (m.open.kind === 'reached')
    pane = reached(
      m.open.of,
      m.open.of === 'before' ? null : (
        <View style={styles.reachedPane}>
          <Back label={reachedTitle(m, m.open.of)} onPress={() => dispatch({ type: 'back' })} />
          {reachedHow(m.open.of)}
        </View>
      ),
      null,
      0,
    );
  else if (autoSentOpen) pane = autoSent(false);
  else pane = <PaneConversation talk={talk} open={m.open} headRef={headRef} />;

  return (
    <EventFrame
      event={event}
      now={now}
      area="messages"
      onArea={onArea}
      more={more}
      onMore={onMore}
      fill={pushedPage === false}
      back={
        pushedPage !== false
          ? messagesBack
          : leave != null
            ? { label: W.back, onPress: leave }
            : null
      }
      badge={badgeFor(m)}
      bellRef={bellRef}
      onBell={given == null ? onBell : undefined}
      toast={
        m.told == null
          ? null
          : { words: m.told, onClose: () => dispatch({ type: 'told', words: null }) }
      }
      overlay={overlays}
    >
      {pushedPage !== false && !m.forbidden ? (
        pushedPage
      ) : m.forbidden ? (
        <View style={[styles.fill, !landscape && styles.panesUp]}>
          <Refusal said={notice} />
        </View>
      ) : (
        <>
          {band}
          {!landscape && notice != null && <View style={styles.across}>{notice}</View>}
          {banners != null && <View style={styles.across}>{banners}</View>}
          <View style={[styles.panes, !landscape && styles.panesUp]}>
            <View style={[styles.listPane, { width: landscape ? 330 : 320 }]}>
              <PinHost store={listTop} style={styles.listTop} />
              <ScrollView
                ref={listPane}
                style={styles.fill}
                contentContainerStyle={[styles.listBody, holdsTop && styles.listUnder]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <PinProvider value={landscape ? listTop : null}>{list}</PinProvider>
              </ScrollView>
            </View>
            <View
              style={[
                styles.pane,
                {
                  paddingHorizontal: landscape ? 28 : 24,
                  paddingBottom: landscape ? PANE_FOOT : insets.bottom + PANE_FOOT,
                },
              ]}
            >
              {pane}
            </View>
          </View>
        </>
      )}
    </EventFrame>
  );
}

/** Without messages.read (sc-3976, Decided 1 Nov, point 3): the app's refusal, with no button, no count and no list. A link that moved the account says so above it (sc-133431). */
function Refusal({ said = null }: { said?: ReactNode }) {
  const refusal = (
    <View style={styles.refusal} testID="messages.forbidden">
      <Text size={22} weight="bold" accessibilityRole="header" style={styles.refusalTitle}>
        {W.forbiddenTitle}
      </Text>
      <Text size={15} weight="medium" style={[styles.secondary, styles.refusalBody]}>
        {W.forbiddenBody}
      </Text>
    </View>
  );

  if (said == null) return refusal;

  return (
    <View style={styles.fill}>
      <View style={styles.across}>{said}</View>
      {refusal}
    </View>
  );
}

function PhoneList({
  list,
  onNew,
  closed,
  readOnly,
}: {
  list: ReactNode;
  onNew: (picking: boolean) => void;
  closed: string | null;
  readOnly: boolean;
}) {
  const insets = useSafeAreaInsets();
  const foot = Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const pinned = foot + PHONE_TAB_BAR + tokens.spaceXl;
  const [composer, setComposer] = useState(116);

  return (
    <View style={styles.fill}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[
          styles.phoneList,
          { paddingBottom: pinned + composer + tokens.space3xl },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {list}
      </ScrollView>
      <View
        style={[styles.pinned, { bottom: pinned }]}
        onLayout={(event) => setComposer(event.nativeEvent.layout.height)}
      >
        {readOnly ? (
          <NoManageCard />
        ) : (
          <MiniComposer
            to={toChip('all')}
            placeholder={W.writeToGuests}
            reason={closed}
            onOpen={onNew}
          />
        )}
      </View>
    </View>
  );
}

type Opened = Exclude<Open, null | { kind: 'reached' }>;

function refusedAtOf(draft: Talk['m']['draft']): RefusedAt {
  if (draft == null) return null;
  if (draft.over.includes('subject')) return 'head';
  return draft.over.length > 0 || draft.toRefused?.at === 'send' ? 'end' : null;
}

/** The bar scrolls with the one scroll, so a toast keeps to the top of the phone instead of under it. */
function scrollsAway() {}

function PhoneConversation({
  talk,
  open,
  band,
  headRef,
  toHeadRef,
  refusedRef,
  onBack,
  backLabel,
  onNavBottom,
}: {
  talk: Talk;
  open: Opened;
  /** Under the one bar, across the screen, as the product's New message has it. */
  band: ReactNode;
  headRef: RefObject<TextHandle | null>;
  toHeadRef: RefObject<(() => void) | null>;
  /** Called on each Send the composer refuses, so a second refusal settles as the first did. */
  refusedRef: RefObject<(() => void) | null>;
  onBack: () => void;
  backLabel: string;
  /** Where the nav bar ends, so the phone's banner sits under it and Back stays in reach (sc-186625). */
  onNavBottom: (bottom: number | null) => void;
}) {
  const parts = partsOf(talk, open);
  const narrow = talk.m.notice?.narrow;
  const insets = useSafeAreaInsets();
  const keysUp = useKeysUp();
  const reduced = useReducedMotion();
  const { width, height, fontScale } = useWindowDimensions();
  const stream = useRef<ScrollViewInstance>(null);
  const page = useRef<ScrollViewInstance>(null);
  const pageView = useRef({
    on: false,
    typing: false,
    atTo: false,
    toFoot: false,
    refusedAt: null as RefusedAt,
    refusedNow: null as RefusedAt,
    content: 0,
    height: 0,
    head: 0,
    streamAt: 0,
    footAt: 0,
    under: null as number | null,
    composer: null as number | null,
    kept: false,
    stays: false,
  });
  const toEnd = parts.align === 'end';
  // On a phone on its side the keys leave the stream 0 high, so the whole page under the bar scrolls, the composer with
  // it. Only styles change: a field moved to another parent remounts, and the keys go down (sc-31556, #153893).
  const sideways = parts.head != null && onItsSideTyping({ phone: true, width, height, keysUp });
  const locked = parts.headPinned === true;
  const checking = locked && talk.m.draft?.step === 'check';
  // From 1.35 the check, the bar over it and the box scroll as one page, so an unconfirmed follow-up's status and
  // Check status fit together (sc-221370).
  const checkAtLargeText = checking && fontScale >= HEAD_SCROLLS_FROM;
  const checkOnPage =
    checkAtLargeText || (checking && phoneOnItsSide({ phone: true, width, height }));
  // Upright, the stop notice leaves a small phone no room for Send above the keys, nor for the refusal once they go, so
  // everything under the bar scrolls as one page (sc-199878, qa #227786).
  const stopOnPage =
    talk.m.soirelyStop?.seen === true &&
    parts.send != null &&
    !phoneOnItsSide({ phone: true, width, height });
  const composerOnPage =
    sideways ||
    (stopOnPage && keysUp) ||
    (Platform.OS === 'android' && locked && keysUp && !checking);
  // A guest's conversation is the product's one scroll from 1.35, or on a phone under 660 tall: the bar, transcript,
  // notice and Write your answer scroll together, chosen from the window before the keys came up (sc-191235, #195740).
  const fullSize = fullWindow(Platform.OS, { width, height }, Dimensions.get('screen'));
  const [heldWindow, setHeldWindow] = useState(fullSize);
  if (!keysUp && (heldWindow.width !== fullSize.width || heldWindow.height !== fullSize.height))
    setHeldWindow(fullSize);
  const whole = open.kind === 'guest' && conversationScrollsWhole(true, fontScale, heldWindow);
  // With the keys down a line above the composer cut Send off on a phone on its side, with nothing to scroll: To, the
  // channels and the composer scroll as one page under the bar (sc-199878, dev2 #200936).
  const sendOnPage =
    !keysUp && parts.send != null && phoneOnItsSide({ phone: true, width, height });
  // A sent message's Write a follow-up went under the screen's foot below the stop notice, so it scrolls the same way (qa3 #201152).
  const miniOnPage =
    !keysUp && parts.mini === true && phoneOnItsSide({ phone: true, width, height });
  const onePage = composerOnPage || whole || checkOnPage || sendOnPage || stopOnPage || miniOnPage;
  const stopRefused = talk.m.stopRefusedIn === 'composer' && (sendOnPage || stopOnPage);
  const refusalLeft = useRefusalLeft(
    talk.m.stopRefusedIn === 'composer' ? (talk.m.soirelyStop?.refused ?? null) : null,
    keysUp,
  );
  const refusalHeld = stopRefused && !keysUp && !refusalLeft;
  const holdsPage = checkOnPage || refusalHeld;
  // A short phone on its side keeps under 90 above the keys, less than the bar and one row, so the bar scrolls with the
  // page and Send stands beside it, whole whichever field has the focus (sc-199878, dev2 #200590).
  const barScrolls = whole || sideways || checkAtLargeText;
  const sendBeside = sideways && parts.send != null;
  // With the keys and iOS's suggestion bar up, the nav, the To and channel rows and the composer outgrow a phone,
  // and the composer went under the keys; the rows scroll with the stream instead, just above it (sc-31370), except
  // a follow-up's To row, which stays pinned as in the product (sc-188197).
  const headFixed =
    !sendOnPage &&
    !stopOnPage &&
    headFixedOf({
      head: parts.head != null,
      headPinned: parts.headPinned === true,
      keysUp,
      sideways,
    });
  // The field stays in the foot as the lines move, or it remounts and the keys go down (sc-190829).
  const linesInStream = keysUp && !onePage && parts.footLines != null;
  const draft = talk.m.draft;
  const refusedAt = refusedAtOf(draft);
  const toRefused = draft != null && refusedForTo(draft);
  const [refusals, setRefusals] = useState(0);
  const { subjectRef } = talk;
  const settlePage = useCallback(() => {
    const { on, typing, atTo, toFoot, refusedAt, content, height, footAt, under, composer, kept } =
      pageView.current;
    if (!on || holdsPage || kept || height === 0) return;
    stream.current?.scrollTo({ y: 0, animated: false });
    const atHead =
      refusedAt == null ? typing && subjectRef.current?.isFocused() === true : refusedAt === 'head';
    if (atTo && !typing)
      page.current?.scrollTo({
        y: scrollTopAt({ top: pageView.current.streamAt + pageView.current.head, content, height }),
        animated: false,
      });
    else if (toFoot)
      page.current?.scrollTo({
        y: wholeBarAt({ end: footAt - height, bar: pageView.current.streamAt }),
        animated: false,
      });
    else if (atHead)
      page.current?.scrollTo({
        y: scrollTopAt({
          top: subjectTopAt({ footAt, composerFoot: content - tokens.spaceMd, composer }),
          content,
          height,
        }),
        animated: false,
      });
    else if (typing && under != null && refusedAt == null)
      page.current?.scrollTo({
        y: messageFootScrollTop(content, height, tokens.spaceMd + under),
        animated: false,
      });
    else page.current?.scrollToEnd({ animated: false });
  }, [holdsPage, subjectRef]);
  const onUnder = useCallback(
    (under: number, composer: number) => {
      pageView.current.under = sendBeside ? under : null;
      pageView.current.composer = composer;
      settlePage();
    },
    [sendBeside, settlePage],
  );
  // Neither a drag nor a refusal under the Message keeps a Subject tapped with the keys up from opening whole.
  const onSubjectFocus = useCallback(() => {
    pageView.current.atTo = false;
    pageView.current.kept = false;
    pageView.current.refusedAt = null;
    settlePage();
  }, [settlePage]);
  const besideSend = useMemo(
    () =>
      sendBeside || sendOnPage || stopOnPage
        ? { beside: sendBeside, onUnder, onSubjectFocus }
        : null,
    [sendBeside, sendOnPage, stopOnPage, onUnder, onSubjectFocus],
  );
  const held = useHeldStream(stream, toEnd, pageView);
  const subjectFocused = useCallback(() => subjectRef.current?.isFocused() === true, [subjectRef]);
  const heldPage = useHeldStream(page, holdsPage, undefined, pageView, subjectFocused);
  const { settle: settleHeldPage, resume: resumeHeldPage, endTyping } = heldPage;
  const stopRefusals = talk.m.soirelyStop?.refused;
  useLayoutEffect(() => {
    if (checking || stopRefused) endTyping();
  }, [checking, stopRefused, stopRefusals, endTyping]);
  useLayoutEffect(() => {
    if (holdsPage) {
      stream.current?.scrollTo({ y: 0, animated: false });
      resumeHeldPage();
      settleHeldPage();
    }
  }, [holdsPage, stopRefusals, resumeHeldPage, settleHeldPage]);

  // Typing changes the refusal, but the page keeps the place a refused press or a turn gave it (#154171).
  useLayoutEffect(() => {
    pageView.current.refusedNow = refusedAt;
    if (refusedAt == null) pageView.current.refusedAt = null;
  }, [refusedAt]);

  useLayoutEffect(() => {
    if (!toRefused || !onePage) pageView.current.atTo = false;
  }, [toRefused, onePage]);

  // The one scroll opens with the transcript's end above the foot, or at the reply when a tap ends it, as the product's
  // ConversationScroll lands. The keys coming up bring Write your answer back above them; going down keeps the place.
  const wholeTyping = whole && keysUp;
  const toFoot = whole && !keysUp && parts.openAtReply !== true;
  const typedBefore = useRef(false);

  useLayoutEffect(() => {
    pageView.current.toFoot = toFoot;
  }, [toFoot]);

  useLayoutEffect(() => {
    if (besideSend != null) return;
    pageView.current.under = null;
    pageView.current.composer = null;
  }, [besideSend]);

  // Upright the page is the same with the keys down, so a host who went on writing stays where they were.
  useLayoutEffect(() => {
    pageView.current.stays = stopOnPage && refusalLeft;
  }, [stopOnPage, refusalLeft]);

  useLayoutEffect(() => {
    const keysWentDown = pageView.current.typing && !composerOnPage;
    const opening =
      onePage && (!pageView.current.on || (composerOnPage && !pageView.current.typing));
    pageView.current.on = onePage;
    pageView.current.typing = composerOnPage;
    if (composerOnPage) pageView.current.atTo = false;
    pageView.current.refusedAt = refusalToSettleAt({
      refused: pageView.current.refusedNow,
      opening,
    });
    pageView.current.kept = keysWentDown && pageView.current.stays;
    settlePage();
  }, [onePage, composerOnPage, miniOnPage, refusals, settlePage]);

  // The page keeps its offset as it stops scrolling, so a check opened with the keys up on a phone on its side showed
  // its actions with its top off screen; the product puts the page back and opens the check at its top (sc-199878).
  // Its own effect, so a change to toEnd re-settles the held block and never resets the page (#8012).
  const { settle: settleHeld } = held;
  useLayoutEffect(() => {
    if (!onePage) {
      page.current?.scrollTo({ y: 0, animated: false });
      settleHeld();
    }
  }, [onePage, settleHeld]);

  useLayoutEffect(() => {
    if (wholeTyping) {
      pageView.current.kept = false;
      settlePage();
    } else if (typedBefore.current) pageView.current.kept = true;
    typedBefore.current = wholeTyping;
  }, [wholeTyping, settlePage]);

  useEffect(() => {
    if (!sideways && !sendOnPage) return;
    toHeadRef.current = () => {
      pageView.current.kept = true;
      pageView.current.atTo = true;
      page.current?.scrollTo({
        y: pageView.current.streamAt + pageView.current.head,
        animated: !reduced,
      });
    };
    refusedRef.current = () => {
      pageView.current.atTo = false;
      setRefusals((now) => now + 1);
    };

    return () => {
      toHeadRef.current = null;
      refusedRef.current = null;
    };
  }, [sideways, sendOnPage, reduced, toHeadRef, refusedRef]);

  const bar = (
    <>
      <PhoneBar
        title={parts.title}
        onBack={onBack}
        backLabel={backLabel}
        headRef={headRef}
        startTitle={open.kind === 'guest'}
        wrapTitle={open.kind === 'guest'}
        testID="messages.conversation.back"
        action={parts.rightBelow === true ? undefined : parts.right}
        detailActions={parts.rightBelow === true ? parts.right : undefined}
        below={band}
        onBottom={barScrolls ? scrollsAway : onNavBottom}
        detail={
          headFixed ? (
            parts.head
          ) : parts.head == null && parts.line != null ? (
            <Text size={14} weight="semibold" wholeLines={1.4} style={styles.secondary}>
              {parts.line}
            </Text>
          ) : null
        }
      />
      {parts.under != null && <View style={styles.phoneUnder}>{parts.under}</View>}
    </>
  );

  return (
    <KeysClear
      style={[
        styles.fill,
        { paddingTop: insets.top },
        narrow == null ? sideInsets('phone', insets) : [styles.narrow, { width: narrow }],
      ]}
    >
      {!barScrolls && bar}
      <ScrollView
        ref={page}
        style={[styles.fill, sendBeside && pageBesideSend]}
        contentContainerStyle={onePage ? styles.page : styles.pageHeld}
        scrollEnabled={onePage}
        // Upright, a drag on the stream would make this page, which never scrolls, the responder, and React Native
        // blurs the field when a responder lets go without having scrolled itself, as in the product (sc-137714).
        disableScrollViewPanResponder={!onePage}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => {
          pageView.current.kept = true;
          heldPage.keep();
        }}
        onLayout={(event) => {
          pageView.current.height = event.nativeEvent.layout.height;
          heldPage.onLayout(event);
          settlePage();
        }}
        onContentSizeChange={(width, height) => {
          pageView.current.content = height;
          heldPage.onContentSizeChange(width, height);
          settlePage();
        }}
      >
        {barScrolls && bar}
        <ScrollView
          ref={stream}
          style={onePage ? styles.wholeStream : styles.fill}
          scrollEnabled={!onePage}
          // As the page above does upright: a drag that scrolls the page would let go here and drop the keys (sc-199878).
          disableScrollViewPanResponder={onePage}
          contentContainerStyle={[
            styles.streamBody,
            parts.align === 'end' ? styles.toFoot : styles.toTop,
          ]}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={checking ? held.keep : undefined}
          onLayout={(event) => {
            pageView.current.streamAt = event.nativeEvent.layout.y;
            held.onLayout(event);
            settleHeldPage();
            if (pageView.current.atTo) settlePage();
          }}
          onContentSizeChange={held.onContentSizeChange}
        >
          <HoldTop.Provider value={checkOnPage || stopRefused ? heldPage.hold : held.hold}>
            {parts.stream}
          </HoldTop.Provider>
          {linesInStream && (
            <View style={styles.linesInStream} testID="messages.answer.linesInStream">
              {parts.footLines}
            </View>
          )}
          {parts.head != null && !headFixed && (
            <View
              onLayout={(event) => {
                pageView.current.head = event.nativeEvent.layout.y;
                if (pageView.current.atTo) settlePage();
              }}
            >
              {parts.head}
            </View>
          )}
        </ScrollView>
        {parts.foot != null && (
          <View
            style={[
              keysUp
                ? styles.footBar
                : [styles.footFloat, { paddingBottom: insets.bottom + tokens.spaceXs }],
              open.kind === 'guest' && styles.footInStream,
            ]}
            onLayout={(event) => {
              pageView.current.footAt = event.nativeEvent.layout.y;
              settleHeldPage();
              settlePage();
            }}
            onFocus={heldPage.onFootFocus}
            onBlur={heldPage.onFootBlur}
          >
            <AnswerLinesInStream.Provider value={linesInStream}>
              <SendBeside.Provider value={besideSend}>{parts.foot}</SendBeside.Provider>
            </AnswerLinesInStream.Provider>
          </View>
        )}
        {parts.foot == null && !keysUp && <View style={{ height: insets.bottom }} />}
      </ScrollView>
      {sendBeside && <ComposerBesideSend>{parts.send}</ComposerBesideSend>}
    </KeysClear>
  );
}

function PaneConversation({
  talk,
  open,
  headRef,
}: {
  talk: Talk;
  open: Opened;
  headRef: RefObject<TextHandle | null>;
}) {
  const parts = partsOf(talk, open);
  const stream = useRef<ScrollViewInstance>(null);
  const toEnd = parts.align === 'end';
  // With the keys up on an iPad on its side the stream is shorter than the check, which opened at its foot with its
  // heading under Let them know by; a held block opens at its top, as on the phone (sc-184034).
  const { fontScale } = useWindowDimensions();
  const page = useRef<ScrollViewInstance>(null);
  const checking = open.kind === 'draft' && talk.m.draft?.step === 'check';
  const onePage = checkScrollsWhole(talk.columns, checking, fontScale);
  const pageView = useRef({ on: onePage });
  const held = useHeldStream(stream, toEnd, pageView);
  const { draft } = talk.m;
  const notSent = draft?.going === 'refused' || draft?.going === 'offline' ? draft.going : null;
  const sendWaiting = draft != null && sendWaits(draft) ? 'waiting' : null;
  const { subjectRef } = talk;
  const subjectFocused = useCallback(() => subjectRef.current?.isFocused() === true, [subjectRef]);
  const checkPage = useCheckPage(
    page,
    { checking, on: onePage },
    draft?.unsure != null ? 'unsure' : (notSent ?? sendWaiting),
    subjectFocused,
  );
  const { settle: settleHeld } = held;
  useLayoutEffect(() => {
    pageView.current.on = onePage;
    (onePage ? stream : page).current?.scrollTo({ y: 0, animated: false });
    if (!onePage) settleHeld();
  }, [onePage, settleHeld]);

  return (
    <KeysClear style={styles.fill}>
      <ScrollView
        ref={page}
        style={styles.fill}
        contentContainerStyle={onePage ? styles.page : styles.pageHeld}
        scrollEnabled={onePage}
        disableScrollViewPanResponder={!onePage}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={onePage ? checkPage.keep : undefined}
        onLayout={checkPage.onLayout}
        onContentSizeChange={checkPage.onContentSizeChange}
      >
        {parts.bare !== true && (
          <View style={[styles.paneHead, open.kind !== 'guest' && styles.paneHeadRule]}>
            {(parts.headPinned === true ? null : parts.head) ?? (
              <View style={styles.paneHeadRow}>
                {parts.lead}
                <View style={styles.grow}>
                  <Text
                    ref={headRef}
                    size={18}
                    weight="bold"
                    accessibilityRole="header"
                    numberOfLines={parts.titleLines}
                    style={styles.paneTitle}
                  >
                    {parts.title}
                  </Text>
                  {parts.head ??
                    (parts.line != null && (
                      <Text size={13.5} weight="medium" style={[styles.secondary, styles.headLine]}>
                        {parts.line}
                      </Text>
                    ))}
                </View>
                {parts.right}
              </View>
            )}
          </View>
        )}
        {parts.under != null && <View style={styles.paneUnder}>{parts.under}</View>}
        <ScrollView
          ref={stream}
          style={onePage ? styles.wholeStream : styles.fill}
          scrollEnabled={!onePage}
          disableScrollViewPanResponder={onePage}
          contentContainerStyle={[
            styles.paneStream,
            parts.align === 'end' ? styles.toFoot : styles.toTop,
          ]}
          keyboardShouldPersistTaps="handled"
          onLayout={(event) => {
            held.onLayout(event);
            checkPage.onStream(event);
          }}
          onContentSizeChange={held.onContentSizeChange}
        >
          <HoldBox.Provider value={checkPage.box}>
            <HoldTop.Provider value={held.hold}>{parts.stream}</HoldTop.Provider>
          </HoldBox.Provider>
        </ScrollView>
        {parts.foot != null && (
          <View
            style={styles.paneFoot}
            onLayout={checkPage.onFoot}
            onFocus={checkPage.onFootFocus}
            onBlur={checkPage.onFootBlur}
          >
            {parts.foot}
          </View>
        )}
      </ScrollView>
    </KeysClear>
  );
}

function LoadingPane() {
  return (
    <View
      style={[styles.fill, styles.toFoot, styles.shapes]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {[0, 1, 2, 3].map((index) => (
        <View
          key={index}
          style={[
            styles.shape,
            {
              alignSelf: index % 2 === 0 ? 'flex-end' : 'flex-start',
              width: `${50 + ((index * 17) % 30)}%`,
              height: 44 + (index % 3) * 18,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  narrow: {
    alignSelf: 'center',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: tokens.colorBorder,
  },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  middle: { textAlign: 'center', lineHeight: 14.5 * 1.45 },
  refusal: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.space3xl,
  },
  refusalTitle: { textAlign: 'center', lineHeight: 22 * 1.25 },
  refusalBody: { textAlign: 'center', lineHeight: 15 * 1.45, maxWidth: 420 },
  title: { letterSpacing: -0.5, lineHeight: 26 * 1.15 },
  phoneList: { paddingHorizontal: tokens.spaceXxl, paddingTop: 14 },
  pinned: { position: 'absolute', left: 14, right: 14 },
  headLine: { lineHeight: 14 * 1.4 },
  phoneUnder: { paddingTop: tokens.spaceMd, paddingHorizontal: tokens.spaceXxl },
  paneUnder: { paddingTop: tokens.spaceMd },
  streamBody: {
    flexGrow: 1,
    gap: 14,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
  },
  toFoot: { justifyContent: 'flex-end' },
  page: { flexGrow: 1 },
  // React Native keeps the height the page had while it scrolled as its flex basis, so it must be free to shrink back.
  pageHeld: { flex: 1, flexShrink: 1 },
  wholeStream: { flexGrow: 1, flexShrink: 0 },
  toTop: { justifyContent: 'flex-start' },
  footBar: {
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  footFloat: { paddingHorizontal: 14, paddingTop: tokens.spaceXs },
  footInStream: { paddingHorizontal: tokens.spaceXxl },
  linesInStream: { gap: tokens.spaceXs },
  phoneReached: { paddingHorizontal: tokens.spaceXxl },
  reachedTop: { minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  beforeResend: { gap: tokens.spaceXl },
  reachedTitle: { gap: tokens.spaceXxs },
  reachedPane: { gap: tokens.spaceSm },
  panes: { flex: 1, flexDirection: 'row' },
  across: { paddingHorizontal: tokens.spaceXxl, paddingTop: tokens.spaceLg },
  under: { gap: tokens.spaceMd },
  panesUp: { borderTopWidth: 1, borderTopColor: tokens.colorBorder, marginTop: tokens.spaceSm },
  listPane: { flexGrow: 0, borderRightWidth: 1, borderRightColor: tokens.colorBorder },
  listBody: { paddingTop: 22, paddingHorizontal: tokens.spaceXxl, paddingBottom: 14 },
  listTop: { paddingTop: 22, paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceLg },
  listUnder: { paddingTop: 0 },
  pane: { flex: 1, minWidth: 0, paddingTop: 22 },
  paneHead: { paddingBottom: tokens.spaceLg },
  paneHeadRule: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  paneHeadRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  paneTitle: { lineHeight: 18 * 1.25 },
  paneStream: { flexGrow: 1, gap: 14, paddingVertical: 14 },
  paneFoot: { paddingTop: 14 },
  centred: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXxl,
  },
  shapes: { gap: 14 },
  shape: { borderRadius: 18, backgroundColor: tokens.colorInset },
});
