import {
  type AssistantTools,
  type BudgetLine,
  type GuestCondition,
  type MeasurementSystem,
  type OrganisationEvent,
  type Schedule,
  type SeatingPlan,
  ApiError,
  MESSAGE_TOOL,
  AssistantCutOff,
  type CostCard,
  BUDGET_CONTEXT,
  COST_TOOL,
  FLOOR_PLAN_CONTEXT,
  ROOM_TOOL,
  costCardOf,
} from '@soirely/api-client';
import {
  firstAndLastDay,
  type AnswerBlock,
  type AnswerLinkScope,
  type AnswerPart,
  type Notice,
  type TurnEnd,
  againAt,
  answerBlocks,
  answerGuestName,
  answerSpokenText,
  askable as canSend,
  closedOf,
  isFull,
  messagesOf,
  noticeAfterTyping,
  noticeOffersTryAgain,
  OVERVIEW_CONTEXT,
  overviewResources,
  refusalOf,
  retryable,
  showsWorking,
  turnOf,
  workingWords,
  type FloorCard,
  type SeatCard,
  floorCardOf,
  isNothingSeen,
  openFloorRows,
  SEATING_RESOURCES,
  SEATS_TOOL,
  acceptableSeatRows,
  acceptedTables,
  autoProposalOn,
  clearedSeatRows,
  discardedSeatRow,
  seatCardHandled,
  seatCardOf,
  seatChangedLine,
  seatChipWords,
  seatChipsOf,
  seatGroupChip,
  seatOfferOf,
  pendingSeatRows,
  seatPlanLine,
  settledSeatOutcome,
  settledSeatRows,
  undoneSeatRows,
} from '@soirely/domain';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Toast } from '../../../components/Toast.tsx';
import type { NavArea } from '../../../components/eventSideAreas.ts';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import { useHandOver } from '../../../layers.ts';
import { newestMarkedInView } from '../../../newestInView.ts';
import { can, canOn, useSession } from '../../../session.ts';
import {
  type AssistantTurn,
  type Conversation,
  freshConversation,
  keepConversation,
  keptConversation,
} from './assistantConversation.ts';
import { eventAreaPath, shownAreas, useShownEvent } from './EventNav.tsx';
import { type DraftCardActs, DraftCardView, DraftChips } from './DraftAssist.tsx';
import { draftToWords, leftOutWords } from './draftWords.ts';
import {
  type MessageCard,
  composedOf,
  dayIn,
  draftChips,
  messageCardOf,
  outcomeOf,
  typedIn,
  undoStep,
} from '@soirely/api-client';
import { sharedDraftNow, useMessageDraftShared, waitInMessages } from './messageDraftStore.ts';
import { useAudienceMatch } from './MessagesTo.tsx';
import { AssistChips, QuestionsOnly } from './AssistantParts.tsx';
import { OFF_CHECK_MS, costWords } from './assistantParts.ts';
import { type RunCardActs, RunCardView } from './RunningOrder.tsx';
import {
  type RunCard,
  type RunLine,
  RUN_CHIPS,
  RUN_TOOL,
  SCHEDULE_RESOURCES,
  changeDetails,
  discardRest,
  inTimeOrder,
  isOpen,
  isRefused,
  isSaved,
  newDetails,
  nextOpen,
  refusedWords,
  runCardOf,
  runChipWords,
  runOfferOf,
  settledRunOutcome,
  withLine,
} from './runningOrder.ts';
import { type Reader, detailsOfItem } from './scheduleArea.ts';
import { type SeatCardActs, SeatCardView, SeatInstead } from './SeatAssist.tsx';
import {
  shareBudgetCard,
  shareCard,
  shareDraftActs,
  shareFloor,
  sharedNow,
  useAssistantShared,
} from './assistantShared.ts';
import { type BudgetCardActs, BudgetCardView, BudgetChips, CostCardView } from './BudgetAssist.tsx';
import {
  type BudgetCard,
  type DraftLine,
  BUDGET_TOOL,
  budgetCardOf,
  budgetResources,
  draftOfferOf,
  everyDiscarded,
  pendingOf,
  priceLine,
  refusedStale,
  settledBudgetOutcome,
  staleWords,
  undone,
  withFates,
} from './budgetAssist.ts';
import { unseatedComing } from './seatingGuests.ts';
import {
  ClearFloorAsk,
  FloorAskCard,
  FloorCardView,
  FloorChip,
  FloorSizeFirst,
} from './FloorPlan.tsx';
import type { PickedFile } from './floorPlanFile.ts';
import { floorSummary } from './floorPlanWords.ts';
import { type FloorCardActs, recordCleared, useFloorPlan } from './useFloorPlan.ts';
import './assistantPanel.css';

/** Every area but Seating, Schedule, Messages and Budget is Explains only until its flow lands (sc-3996); Overview asks in its own context (sc-3992). */
const CONTEXT = 'organiser';

/** Overview's two questions, shown while the conversation is empty (sc-3992). */
const OVERVIEW_CHIPS = ['assistant.summarise', 'assistant.whatsLate'] as const;

/** Where an answer's link may go: an area the navigation shows, or All dates, which every event has (sc-3992). */
type LinkArea = NavArea | 'dates';

function linkPath(eventId: string, area: LinkArea): string {
  return area === 'dates'
    ? `/app/events/${encodeURIComponent(eventId)}/dates`
    : eventAreaPath(eventId, area);
}

/** Overview reads its event in numbers (sc-3992); every other area the event and its guests. */
function resourcesOf(event: OrganisationEvent, eventId: string, area: NavArea): string[] {
  if (area === 'overview') return overviewResources(eventId, event.permissions);
  const at = `soirely://events/${eventId}`;

  return [at, ...(canOn(event, 'guests.read') ? [`${at}/guests`] : [])];
}

/** Messages' context drafts a message (sc-3994); Overview asks it only through its drafting chips. */
const MESSAGES = 'messages';

const NOT_REPLIED: readonly GuestCondition[] = [{ type: 'notReplied' }];

/** What the drafting chips are read from: the event's days where it happens, and whether Messages is closed. */
interface DraftingEvent {
  startsAt: string;
  endsAt: string;
  timeZone: string;
  closed: boolean;
}

/** Epic 33's most items on an event, for the limit's words before the Schedule page has answered. */
const ITEMS_MOST = 200;

const turnsInView = (list: HTMLElement | null) => newestMarkedInView(list, { removalStays: true });

interface Shared {
  eventId: string;
  open: boolean;
  off: boolean;
  unavailable: boolean;
  panelId: string;
  setOpen: (open: boolean) => void;
  setOff: () => void;
  setUnavailable: () => void;
  returnTo: (element: HTMLElement | null) => void;
  close: () => void;
}

const AssistantContext = createContext<Shared | null>(null);

/** One assistant for every area of an event (sc-3982): whether it is open, Off or Unavailable, shared by the area header's button and the panel beside the area. */
export function AssistantProvider({
  eventId,
  children,
}: {
  eventId: string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const panelId = useId();
  const session = useSession();
  const event = useShownEvent(eventId ?? undefined);
  const [scope, setScope] = useState({
    eventId,
    organisationId: null as string | null,
    member: false,
  });
  // Areas can clear the shown event while navigating within the same event.
  const organisationId =
    event?.organisationId ?? (scope.eventId === eventId ? scope.organisationId : null);
  const member = session.organisations.some((one) => one.id === organisationId);

  if (
    scope.eventId !== eventId ||
    scope.organisationId !== organisationId ||
    scope.member !== member
  ) {
    setScope({ eventId, organisationId, member });
    setOpen(false);
    setOff(true);
    setUnavailable(false);
  }

  useEffect(() => {
    if (eventId == null || organisationId == null) return;
    let current = true;
    let latest = 0;
    const check = async () => {
      const request = ++latest;
      const on = await (
        member
          ? api.assistantSwitch(organisationId).then((now) => now.on && now.notOfferedIn == null)
          : api.eventAssistantSwitch(eventId).then((now) => now.on)
      ).catch(() => undefined);

      if (!current || request !== latest || on === undefined) return;
      setOff(!on);
      if (!on) setOpen(false);
    };
    void check();
    const every = setInterval(() => void check(), OFF_CHECK_MS);

    return () => {
      current = false;
      clearInterval(every);
    };
  }, [eventId, organisationId, member]);

  const returnTo = useCallback((element: HTMLElement | null) => {
    back.current = element;
  }, []);
  const close = useCallback(() => {
    flushSync(() => setOpen(false));
    back.current?.focus();
  }, []);
  const markOff = useCallback(() => {
    flushSync(() => {
      setOpen(false);
      setOff(true);
    });
  }, []);
  const markUnavailable = useCallback(() => {
    flushSync(() => setUnavailable(true));
    back.current?.focus();
  }, []);

  const shared = useMemo(
    () =>
      eventId == null
        ? null
        : {
            eventId,
            open: open && !off && !unavailable,
            off,
            unavailable,
            panelId,
            setOpen,
            setOff: markOff,
            setUnavailable: markUnavailable,
            returnTo,
            close,
          },
    [eventId, open, off, unavailable, panelId, markOff, markUnavailable, returnTo, close],
  );

  return <AssistantContext value={shared}>{children}</AssistantContext>;
}

/** Whether the panel is showing beside the area, as Messages reads it to take its one pane (sc-3994). */
export function useAssistantOpen(): boolean {
  return useContext(AssistantContext)?.open === true;
}

/** The area header's end: **Assistant**, then the bell. Outside an event, the bell alone. */
export function AssistantTop({ bell }: { bell: ReactNode }) {
  const shared = useContext(AssistantContext);

  if (shared == null || shared.off) return bell;

  return (
    <span className="ap-top">
      <AssistantButton
        open={shared.open}
        unavailable={shared.unavailable}
        panelId={shared.panelId}
        setOpen={shared.setOpen}
        returnTo={shared.returnTo}
      />
      {bell}
    </span>
  );
}

/** In the tab order, and never a keyboard shortcut (Decided, 21 Oct). Unavailable shows it disabled with its line. */
function AssistantButton({
  open,
  unavailable,
  panelId,
  setOpen,
  returnTo,
}: Pick<Shared, 'open' | 'unavailable' | 'panelId' | 'setOpen' | 'returnTo'>) {
  const { t } = useTranslation();
  const lineId = useId();

  if (unavailable)
    return (
      <span className="ap-button-row">
        <span id={lineId} className="ap-button-line" tabIndex={-1} ref={returnTo}>
          {t('assistant.unavailable')}
        </span>
        <button type="button" className="ap-button" disabled aria-describedby={lineId}>
          <AssistantMark />
          <span className="ap-button-word">{t('assistant.title')}</span>
        </button>
      </span>
    );

  return (
    <button
      type="button"
      className="ap-button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      ref={returnTo}
      onClick={() => setOpen(!open)}
    >
      <AssistantMark />
      <span className="ap-button-word">{t('assistant.title')}</span>
    </button>
  );
}

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);

  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** The panel beside the area: a labelled complementary region at every width, never a dialog, the area usable beside it and nothing dimmed. */
export function AssistantPanel({ area }: { area: NavArea }) {
  const shared = useContext(AssistantContext);
  const session = useSession();
  const event = useShownEvent(shared?.eventId);

  if (shared == null || event == null) return null;
  const seating = area === 'seating';
  const drafts = (area === 'messages' || area === 'overview') && canOn(event, 'messages.manage');
  const schedule = area === 'schedule';
  const budget = area === 'budget' && canOn(event, 'budget.read');

  return (
    <Panel
      key={`${session.userId}:${shared.eventId}`}
      shared={shared}
      userId={session.userId}
      eventName={event.name}
      area={area}
      scope={{
        eventId: shared.eventId,
        areas: [...shownAreas(event), 'dates'],
        origin: window.location.origin,
      }}
      context={
        seating
          ? 'seating'
          : schedule
            ? 'schedule'
            : budget
              ? BUDGET_CONTEXT
              : drafts && area === 'messages'
                ? MESSAGES
                : area === 'overview'
                  ? OVERVIEW_CONTEXT
                  : CONTEXT
      }
      resources={
        seating
          ? SEATING_RESOURCES(shared.eventId)
          : schedule
            ? SCHEDULE_RESOURCES(shared.eventId)
            : budget
              ? budgetResources(shared.eventId, false)
              : resourcesOf(event, shared.eventId, area)
      }
      seating={seating}
      schedule={schedule}
      budget={
        budget ? { currency: event.currency, type: event.type, timeZone: event.timeZone } : null
      }
      manage={
        seating
          ? canOn(event, 'seating.manage')
          : schedule
            ? canOn(event, 'run_of_show.manage')
            : budget && canOn(event, 'budget.manage')
      }
      drafting={
        drafts
          ? {
              startsAt: event.startsAt,
              endsAt: event.endsAt,
              timeZone: event.timeZone,
              closed: closedOf(event, new Date()) != null,
            }
          : null
      }
      organisationId={event.organisationId}
      canBuy={session.organisation?.id === event.organisationId && can(session, 'billing.manage')}
    />
  );
}

function Panel({
  shared,
  userId,
  eventName,
  area,
  scope,
  context,
  resources,
  seating,
  schedule,
  budget,
  manage,
  drafting,
  organisationId,
  canBuy,
}: {
  shared: Shared;
  userId: string;
  eventName: string;
  area: NavArea;
  scope: AnswerLinkScope<LinkArea>;
  context: string;
  resources: readonly string[];
  seating: boolean;
  schedule: boolean;
  /** The Budget area's event, where the assistant drafts and costs (sc-108). */
  budget: { currency: string; type: string; timeZone: string } | null;
  manage: boolean;
  drafting: DraftingEvent | null;
  organisationId: string;
  canBuy: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = currentLocale();
  const handOver = useHandOver();
  const { eventId, open } = shared;
  const [conversation, setConversation] = useState<Conversation>(() =>
    keptConversation(userId, eventId),
  );
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [written, setWritten] = useState('');
  const [writtenNames, setWrittenNames] = useState<Readonly<Record<string, string>>>({});
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [noticeAgain, setNoticeAgain] = useState(false);
  const [heldFor, setHeldFor] = useState(0);
  const [spoken, setSpoken] = useState('');
  const online = useOnline();
  const aside = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const startAgain = useRef<HTMLButtonElement>(null);
  const headAgain = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const asking = useRef<AbortController | null>(null);
  const titleId = useId();
  const noticeId = useId();
  const live = useRef(true);
  const session = useRef(conversation.sessionId);
  const turns = conversation.turns;
  const full = isFull(turns);
  const unseen = t('assistant.unseen');
  const lent = useAssistantShared(eventId);
  const plan = lent.plan;
  const floorCard = [...turns].reverse().find((turn) => turn.floor != null)?.floor ?? null;
  const [clearing, setClearing] = useState(false);
  /** The proposal is on its way and may be charged, so it can no longer be stopped. */
  const [placing, setPlacing] = useState(false);
  const itemsMaximum = lent.schedule?.itemsMaximum ?? ITEMS_MOST;
  const reader: Reader = {
    locale: dateLocale(),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const toolContext = seating
    ? 'seating'
    : schedule
      ? 'schedule'
      : budget != null
        ? BUDGET_CONTEXT
        : null;
  const [toolsFor, setTools] = useState<{ context: string; tools: AssistantTools } | null>(null);
  const tools = toolsFor != null && toolsFor.context === toolContext ? toolsFor.tools : null;
  const [toolsAgain, setToolsAgain] = useState(0);
  const autoOn = autoProposalOn(plan);
  const waiting = plan == null ? null : unseatedComing(plan.guests).length > 0;
  const toolsKey =
    manage && toolContext != null
      ? `${toolContext}:${seating ? `${String(waiting)}:${String(autoOn)}` : ''}:${toolsAgain}`
      : null;
  const offer = seating
    ? seatOfferOf({ manage, tools, plan })
    : schedule
      ? runOfferOf({ manage, tools })
      : null;
  const card = [...turns].reverse().find((turn) => turn.seats != null)?.seats ?? null;
  const outcome = card == null ? null : settledSeatOutcome(card, plan);
  const runCard = [...turns].reverse().find((turn) => turn.run != null)?.run ?? null;
  const runOutcome = runCard == null ? null : settledRunOutcome(runCard);
  const [runToast, setRunToast] = useState<{
    words: string;
    callId: string;
    keys: readonly string[];
  } | null>(null);
  const runBusy = useRef(false);
  const budgetCard = [...turns].reverse().find((turn) => turn.budget != null)?.budget ?? null;
  const budgetOutcome = budgetCard == null ? null : settledBudgetOutcome(budgetCard);
  const draftOffer = budget == null ? null : draftOfferOf({ manage, tools, card: budgetCard });
  const [budgetToast, setBudgetToast] = useState<{
    words: string;
    callId: string;
    keys: readonly string[];
    was: 'accepted' | 'discarded';
  } | null>(null);
  const budgetBusy = useRef(false);
  const sharedBudget = lent.budget;
  const recording = useRef<string | null>(null);
  const navigate = useNavigate();
  const drafts = drafting != null;
  const [draftTools, setDraftTools] = useState<AssistantTools | null>(null);
  const notReplied = useAudienceMatch(eventId, drafts && open ? NOT_REPLIED : null);
  const held = useMessageDraftShared(eventId).composer?.held ?? null;
  const draft = [...turns].reverse().find((turn) => turn.message != null)?.message ?? null;
  const draftOutcome = draft == null ? null : outcomeOf(draft.at);
  const draftRecording = useRef<string | null>(null);

  useEffect(() => {
    if (!drafts) return;
    let current = true;
    api.assistantTools(eventId, MESSAGES).then(
      (now) => {
        if (current) setDraftTools(now);
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, drafts, toolsAgain]);

  const updateDraft = useCallback((callId: string, change: (now: MessageCard) => MessageCard) => {
    setConversation((now) => ({
      ...now,
      turns: now.turns.map((turn) =>
        turn.message?.callId === callId ? { ...turn, message: change(turn.message) } : turn,
      ),
    }));
  }, []);

  const stepped = draft == null ? null : undoStep(draft, held);
  if (draft != null && stepped != null && stepped !== draft)
    updateDraft(draft.callId, () => stepped);

  const recordDraft = useEffectEvent(
    (settled: MessageCard, now: NonNullable<typeof draftOutcome>) => {
      const key = `${settled.callId}:${now}`;
      if (draftRecording.current === key) return;
      draftRecording.current = key;
      api.recordProposalOutcome(settled.interactionId, now).then(
        () => updateDraft(settled.callId, (was) => ({ ...was, recorded: now })),
        () => {
          draftRecording.current = null;
        },
      );
    },
  );

  useEffect(() => {
    if (draft != null && draftOutcome != null && draftOutcome !== draft.recorded)
      recordDraft(draft, draftOutcome);
  }, [draft, draftOutcome]);

  useEffect(() => {
    if (toolsKey == null || toolContext == null) return;
    let current = true;
    api.assistantTools(eventId, toolContext).then(
      (now) => {
        if (current) setTools({ context: toolContext, tools: now });
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, toolContext, toolsKey]);

  useEffect(() => shareCard(eventId, card), [eventId, card]);
  useEffect(() => () => shareCard(eventId, null), [eventId]);

  const updateCard = useCallback((callId: string, change: (now: SeatCard) => SeatCard) => {
    setConversation((now) => ({
      ...now,
      turns: now.turns.map((turn) =>
        turn.seats?.callId === callId ? { ...turn, seats: change(turn.seats) } : turn,
      ),
    }));
  }, []);

  const updateFloor = useCallback((callId: string, change: (now: FloorCard) => FloorCard) => {
    setConversation((now) => ({
      ...now,
      turns: now.turns.map((turn) =>
        turn.floor?.callId === callId ? { ...turn, floor: change(turn.floor) } : turn,
      ),
    }));
  }, []);

  const floorFlow = useFloorPlan({
    eventId,
    here: seating && manage && open,
    plan,
    card: floorCard,
    again: toolsAgain,
    onCard: updateFloor,
    onSpoken: setSpoken,
    onAsk: (picked, uploadId) => askFloor(picked, uploadId),
  });
  const sending = floorFlow.step.at === 'uploading';

  useEffect(() => shareFloor(eventId, floorCard), [eventId, floorCard]);
  useEffect(() => () => shareFloor(eventId, null), [eventId]);

  const updateBudget = useCallback((callId: string, change: (now: BudgetCard) => BudgetCard) => {
    setConversation((now) => ({
      ...now,
      turns: now.turns.map((turn) =>
        turn.budget?.callId === callId ? { ...turn, budget: change(turn.budget) } : turn,
      ),
    }));
  }, []);

  useEffect(() => shareBudgetCard(eventId, budgetCard), [eventId, budgetCard]);
  useEffect(() => () => shareBudgetCard(eventId, null), [eventId]);

  const updateRun = useCallback((callId: string, change: (now: RunCard) => RunCard) => {
    setConversation((now) => ({
      ...now,
      turns: now.turns.map((turn) =>
        turn.run?.callId === callId ? { ...turn, run: change(turn.run) } : turn,
      ),
    }));
  }, []);

  if (card != null && autoOn && pendingSeatRows(card, plan).length > 0) {
    updateCard(card.callId, (now) => ({ ...now, ended: true }));
    setSpoken(t('seatAssist.autoEnded'));
  }

  const recordOutcome = useEffectEvent(
    (
      settled: { callId: string; interactionId: string },
      now: NonNullable<typeof outcome>,
      recorded: () => void,
    ) => {
      const key = `${settled.callId}:${now}`;
      if (recording.current === key) return;
      recording.current = key;
      api.recordProposalOutcome(settled.interactionId, now).then(recorded, () => {
        recording.current = null;
      });
    },
  );

  useEffect(() => {
    if (card != null && outcome != null && outcome !== card.recorded)
      recordOutcome(card, outcome, () =>
        updateCard(card.callId, (was) => ({ ...was, recorded: outcome })),
      );
  }, [card, outcome, updateCard]);

  useEffect(() => {
    if (budgetCard != null && budgetOutcome != null && budgetOutcome !== budgetCard.recorded)
      recordOutcome(budgetCard, budgetOutcome, () =>
        updateBudget(budgetCard.callId, (was) => ({ ...was, recorded: budgetOutcome })),
      );
  }, [budgetCard, budgetOutcome, updateBudget]);

  useEffect(() => {
    if (runCard != null && runOutcome != null && runOutcome !== runCard.recorded)
      recordOutcome(runCard, runOutcome, () =>
        updateRun(runCard.callId, (was) => ({ ...was, recorded: runOutcome })),
      );
  }, [runCard, runOutcome, updateRun]);

  useEffect(() => {
    live.current = true;

    return () => {
      live.current = false;
      asking.current?.abort();
    };
  }, []);

  useEffect(() => {
    session.current = conversation.sessionId;
    keepConversation(userId, eventId, conversation);
  }, [userId, eventId, conversation]);

  const focusFirst = useEffectEvent(() => (full ? startAgain.current : input.current)?.focus());

  useEffect(() => {
    if (open) focusFirst();
  }, [open]);

  const escape = useEffectEvent((key: KeyboardEvent) => {
    if (key.key !== 'Escape' || !(key.target instanceof Node)) return;
    if (!(aside.current?.contains(key.target) ?? false)) return;
    key.preventDefault();
    shared.close();
  });

  useEffect(() => {
    if (!open) return;
    document.addEventListener('keydown', escape);

    return () => document.removeEventListener('keydown', escape);
  }, [open]);

  useEffect(() => {
    if (pending == null || written !== '') return;
    const started = Date.now();
    const tick = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);

    return () => clearInterval(tick);
  }, [pending, written]);

  useEffect(() => {
    if (heldFor <= 0) return;
    const lift = setTimeout(() => setHeldFor(0), heldFor);

    return () => clearTimeout(lift);
  }, [heldFor]);

  /** The turn is over and Ask comes back: if Stop held focus, the input takes it rather than the page. */
  const settle = () => {
    if (document.activeElement === stopButton.current) input.current?.focus();
    asking.current = null;
    setPending(null);
    setWritten('');
    setWrittenNames({});
    setElapsed(0);
  };

  const ended = (
    question: string,
    answer: string,
    names: Readonly<Record<string, string>>,
    end: TurnEnd,
  ) => {
    const turn: AssistantTurn = {
      question,
      answer,
      lookedAt: [],
      names,
      end,
      ...(floorFlow.step.at === 'asked' ? { floor: null } : {}),
    };
    setConversation((now) => ({ ...now, turns: [...now.turns, turn] }));
    setSpoken(end === 'stopped' ? t('assistant.stopped') : t('assistant.cutOff'));
    settle();
  };

  const refusedWith = (error: unknown, question: string, sessionId: string, again: boolean) => {
    if (!live.current) return;
    settle();
    const refusal = refusalOf(error);
    if (refusal.kind === 'off') return shared.setOff();
    if (refusal.kind === 'unavailable') return shared.setUnavailable();
    if (session.current !== sessionId) return;
    if (!again) setTyped(question);
    setNotice(refusal.notice);
    setNoticeAgain(again);
    setHeldFor(refusal.holdMs);
  };

  const ask = (
    question: string,
    again = false,
    inContext: string = context,
    forDraft = draftOffer === 'chip',
  ) => {
    const { sessionId } = conversation;
    const asked = new AbortController();
    let sofar = '';
    let named: Readonly<Record<string, string>> = {};
    asking.current = asked;
    setPending(question);
    if (!again) setTyped('');
    setNotice(null);
    setNoticeAgain(false);
    setElapsed(0);
    setSpoken('');
    setWritten('');
    setWrittenNames({});
    api
      .streamAssistant(
        eventId,
        {
          context: inContext,
          messages: messagesOf(
            turns.filter((turn) => turn.floor === undefined),
            question,
          ),
          resources:
            inContext === MESSAGES
              ? [`soirely://events/${eventId}`]
              : budget != null
                ? budgetResources(eventId, forDraft)
                : resources,
          sessionId,
        },
        (fragment, references) => {
          if (asked.signal.aborted) return;
          sofar += fragment;
          named = { ...named, ...nameOf(references) };
          setWritten(sofar);
          setWrittenNames(named);
        },
        asked.signal,
      )
      .then(
        (answer) => {
          if (!live.current || asked.signal.aborted || session.current !== sessionId) return;
          const land = (
            cards: {
              seats?: SeatCard;
              run?: RunCard;
              message?: MessageCard;
              budget?: BudgetCard;
              cost?: CostCard;
            } = {},
            said: string | null = null,
          ) => {
            const turn: AssistantTurn = {
              ...turnOf(question, answer),
              ...(said == null ? {} : { answer: said }),
              ...cards,
            };
            setConversation((now) =>
              now.sessionId === sessionId ? { ...now, turns: [...now.turns, turn] } : now,
            );
            setSpoken(
              cards.seats != null
                ? seatPlanLine(t, cards.seats)
                : cards.run != null
                  ? runLine(cards.run)
                  : cards.message != null
                    ? draftLine(cards.message)
                    : cards.budget != null
                      ? budgetLine(cards.budget)
                      : cards.cost != null
                        ? t('budgetAssist.figuresOurs')
                        : spokenTurn(turn),
            );
            settle();
          };
          const call = answer.toolCall;
          const offered = seating
            ? SEATS_TOOL
            : schedule
              ? RUN_TOOL
              : budget != null
                ? BUDGET_TOOL
                : null;

          if (call?.name === COST_TOOL) {
            api
              .callAssistantTool(eventId, {
                sessionId,
                callId: call.callId,
                name: call.name,
                args: call.args,
              })
              .then(
                (result) => {
                  if (!live.current || asked.signal.aborted || session.current !== sessionId)
                    return;
                  land({ cost: costCardOf(result) });
                },
                (error: unknown) => {
                  if (asked.signal.aborted) return;
                  refusedWith(error, question, sessionId, again);
                },
              );
            return;
          }

          if (
            budget != null &&
            manage &&
            call?.name === BUDGET_TOOL &&
            pendingOf(budgetCard).length > 0
          )
            return land({}, t('budgetAssist.oneDraft'));

          if (drafts && call?.name === MESSAGE_TOOL) {
            api
              .callAssistantTool(eventId, {
                sessionId,
                callId: call.callId,
                name: call.name,
                args: call.args,
              })
              .then(
                (result) => {
                  setToolsAgain((n) => n + 1);
                  if (!live.current || asked.signal.aborted || session.current !== sessionId)
                    return;
                  land({ message: messageCardOf(answer, call.callId, result) });
                },
                (error: unknown) => {
                  setToolsAgain((n) => n + 1);
                  if (asked.signal.aborted) return;
                  refusedWith(error, question, sessionId, again);
                },
              );
            return;
          }

          if (!manage || call == null || call.name !== offered) return land();
          api
            .callAssistantTool(eventId, {
              sessionId,
              callId: call.callId,
              name: call.name,
              args: call.args,
            })
            .then(
              (result) => {
                setToolsAgain((n) => n + 1);
                if (!live.current || asked.signal.aborted || session.current !== sessionId) return;
                land(
                  seating
                    ? { seats: seatCardOf(answer, call, result, sharedNow(eventId).plan) }
                    : budget != null
                      ? { budget: budgetCardOf(answer, call.callId, result, budget.currency) }
                      : { run: runCardOf(answer, call, result) },
                );
              },
              (error: unknown) => {
                setToolsAgain((n) => n + 1);
                if (asked.signal.aborted) return;
                refusedWith(error, question, sessionId, again);
              },
            );
        },
        (error: unknown) => {
          if (!live.current || asked.signal.aborted || session.current !== sessionId) return;
          if (error instanceof AssistantCutOff) return ended(question, sofar, named, 'cutOff');
          refusedWith(error, question, sessionId, again);
        },
      );
  };

  /** The question about an uploaded floor plan: what the model writes is not shown, only the room it reads, or that it saw none. */
  function askFloor(picked: PickedFile, uploadId: string): boolean {
    if (asking.current != null || !navigator.onLine) return false;
    const { sessionId } = conversation;
    const file = picked.file.name;
    const question = t('floorAssist.asked', { file });
    const asked = new AbortController();
    const gone = () => !live.current || asked.signal.aborted || session.current !== sessionId;
    const creditsLeft = floorFlow.drafting?.creditsLeft ?? 0;
    const room = plan?.roomName;
    asking.current = asked;
    setPending(question);
    setNotice(null);
    setNoticeAgain(false);
    setElapsed(0);
    setSpoken('');
    if (document.activeElement?.closest('.fp-card') != null) handOver(() => stopButton.current);
    void (async () => {
      const answer = await api.streamAssistant(
        eventId,
        {
          context: FLOOR_PLAN_CONTEXT,
          messages: [{ role: 'user', content: t('floorAssist.sent') }],
          resources: [],
          sessionId,
          floorPlan: uploadId,
        },
        () => undefined,
        asked.signal,
      );
      if (gone()) return;
      const call = answer.toolCall?.name === ROOM_TOOL ? answer.toolCall : null;
      setPlacing(true);
      const proposed =
        call == null
          ? { parts: [], leftOut: [], charged: { credits: 0, creditsLeft, includedDraft: false } }
          : await api.proposeRoom(eventId, sessionId, call);
      if (gone()) return;
      const shown = floorCardOf(
        { interactionId: answer.interactionId, callId: call?.callId ?? answer.interactionId, file },
        proposed,
      );
      const words = floorLine(shown);
      setConversation((now) => ({
        ...now,
        turns: [
          ...now.turns,
          {
            question,
            answer: words,
            lookedAt: [file, ...(room == null ? [] : [room])],
            names: {},
            floor: shown,
          },
        ],
      }));
      setSpoken(words);
      floorFlow.setStep({ at: 'idle' });
      settle();
    })()
      .catch(async (error: unknown) => {
        if (gone()) return;
        const refused = await floorFlow.refusedStep(error, picked);
        if (gone()) return;
        floorFlow.setStep(refused ?? { at: 'chosen', picked });
        if (refused == null) refusedWith(error, question, sessionId, true);
        else settle();
      })
      .finally(() => {
        setPlacing(false);
        setToolsAgain((n) => n + 1);
      });
    return true;
  }

  function floorLine(shown: FloorCard): string {
    if (isNothingSeen(shown)) return t('floorAssist.nothingSeen', { file: shown.file });

    return shown.rows.length === 0
      ? [
          `${t('floorAssist.nothingToAdd')}.`,
          t('floorAssist.nothingToAddLine'),
          ...shown.leftOut.map((one) => `${t('seatAssist.leftOutLine')} ${one.reason}.`),
        ].join(' ')
      : floorSummary(t, shown.rows);
  }

  function draftLine(card: MessageCard): string {
    return card.proposal.kind === 'draft'
      ? `${t('draftAssist.draftFor')} ${draftToWords(t, card.proposal.draft)}`
      : leftOutWords(t, card.proposal.reason);
  }

  const saidAt = (callId: string) => () =>
    document.querySelector<HTMLElement>(`[data-card="${callId}"] [data-said="card"]`);

  const draftActs = (shown: MessageCard): DraftCardActs => {
    const settle = (at: MessageCard['at'], words: string, used: MessageCard['used'] = null) => {
      updateDraft(shown.callId, (now) => ({ ...now, at, used, armed: false }));
      setSpoken(words);
    };

    return {
      onUse: () => {
        const filled = composedOf(shown.proposal);
        if (filled == null) return;
        const composer = sharedDraftNow(eventId).composer;
        settle('opened', t('draftAssist.opened'));
        if (composer != null) return composer.open(filled);
        waitInMessages(eventId, filled);
        void navigate(eventAreaPath(eventId, 'messages'));
      },
      onUseThis: () => {
        const filled = composedOf(shown.proposal);
        const composer = sharedDraftNow(eventId).composer;
        if (filled == null || composer == null) return;
        composer.replace(filled);
        settle('replaced', t('draftAssist.replaced'), filled);
      },
      onKeep: () => {
        const composer = sharedDraftNow(eventId).composer;
        settle('kept', t('draftAssist.kept'));
        if (!composer?.keep()) handOver(saidAt(shown.callId));
      },
      onDiscard: () => {
        settle('discarded', t('draftAssist.discarded'));
        handOver(saidAt(shown.callId));
      },
      onUndo: () => {
        const composer = sharedDraftNow(eventId).composer;
        if (composer == null || shown.at !== 'replaced') return;
        composer.undo();
        settle('card', t('draftAssist.putBack'));
      },
    };
  };

  /** Stop closes the stream, which ends the turn on the server; what was already written stays. */
  const stop = () => {
    if (pending == null || placing) return;
    asking.current?.abort();
    input.current?.focus();
    ended(pending, written, writtenNames, 'stopped');
    const { step } = floorFlow;
    if (step.at === 'asked') floorFlow.setStep({ at: 'chosen', picked: step.picked });
  };

  const tableNameOf = (tableId: string, fallback: string) =>
    sharedNow(eventId).plan?.tables.find((one) => one.id === tableId)?.name ?? fallback;
  const rowAt = (callId: string, tableId: string) => () =>
    document.querySelector<HTMLElement>(`[data-card="${callId}"] [data-row="${tableId}"]`);

  const actsOn = (shown: SeatCard): SeatCardActs => ({
    onAccept: (tableIds) => {
      const rows = acceptableSeatRows(shown, sharedNow(eventId).plan, tableIds);
      if (rows.length === 0) return;
      const names = (ids: readonly string[]) =>
        ids.map((id) => tableNameOf(id, rows.find((row) => row.tableId === id)?.name ?? ''));
      const settle = (accepted: readonly string[], refused: readonly string[]) =>
        updateCard(shown.callId, (now) => settledSeatRows(now, rows, accepted, refused));
      const focusAfter = () =>
        handOver(
          tableIds?.length === 1
            ? rowAt(shown.callId, tableIds[0] ?? '')
            : () => document.querySelector<HTMLElement>(`[data-card="${shown.callId}"] .sa-first`),
        );

      sharedNow(eventId).bridge?.clear();
      api.acceptAssistantSeats(eventId, shown.callId, acceptedTables(rows)).then(
        (done) => {
          const bridge = sharedNow(eventId).bridge;
          bridge?.take(done.seating);
          settle(done.accepted, done.refused);
          focusAfter();
          const refusal =
            done.refused.length > 0 ? seatChangedLine(t, locale, names(done.refused)) : null;
          if (done.accepted.length === 0) return setSpoken(refusal ?? '');
          const words =
            tableIds != null && done.accepted.length === 1 && refusal == null
              ? t('seatAssist.seatedAt', {
                  count: done.moves.length,
                  table: names(done.accepted)[0],
                })
              : [
                  t('seatAssist.seatedAll', {
                    guests: t('seatAssist.guests', { count: done.moves.length }),
                    tables: t('seatAssist.tables', { count: done.accepted.length }),
                  }),
                  refusal,
                ]
                  .filter((line) => line != null)
                  .join(' ');
          const accepted = done.accepted;
          const undone = () => updateCard(shown.callId, (now) => undoneSeatRows(now, accepted));

          if (bridge == null) setSpoken(words);
          else bridge.seated(words, done.moves, undone);
        },
        (error: unknown) => {
          if (error instanceof ApiError && error.is('seating_proposal_changed')) {
            settle(
              [],
              rows.map((row) => row.tableId),
            );
            focusAfter();
            setSpoken(seatChangedLine(t, locale, names(rows.map((row) => row.tableId))));
          } else setSpoken(t('seating.notSaved'));
        },
      );
    },
    onDiscard: (tableId) => {
      const open = pendingSeatRows(shown, sharedNow(eventId).plan);
      sharedNow(eventId).bridge?.clear();
      if (tableId != null) {
        const row = open.find((one) => one.tableId === tableId);
        if (row == null) return;
        const words = t('seatAssist.discardedRow', {
          table: tableNameOf(row.tableId, row.name),
          count: row.people,
        });
        updateCard(shown.callId, (now) => discardedSeatRow(now, row));
        setSpoken(words);
        handOver(rowAt(shown.callId, tableId));
        return;
      }
      const people = open.reduce((sum, row) => sum + row.people, 0);
      const words = t(
        seatCardHandled(shown) ? 'seatAssist.discardedRest' : 'seatAssist.discardedCard',
        { count: people },
      );
      updateCard(shown.callId, (now) => clearedSeatRows(now, open, words));
      setSpoken(words);
      handOver(() =>
        document.querySelector<HTMLElement>(`[data-card="${shown.callId}"] [data-said="card"]`),
      );
    },
  });

  const scheduleNow = async (): Promise<Schedule> =>
    sharedNow(eventId).schedule ?? (await api.schedule(eventId));
  const showSchedule = (next: Schedule) => sharedNow(eventId).scheduleBridge?.take(next);
  const versionIn = (next: Schedule, itemId: string, was: number) =>
    next.items.find((one) => one.id === itemId)?.version ?? was;
  const acceptOf = (callId: string, key: string | undefined) => () =>
    (key == null
      ? null
      : document.querySelector<HTMLElement>(`[data-card="${callId}"] [data-accept="${key}"]`)) ??
    input.current ??
    startAgain.current;
  const refusedLine = (line: RunLine) =>
    t('runningOrder.refusedLine', {
      title: line.title,
      words: refusedWords(line, t, itemsMaximum),
    });

  /** One Accept through the Schedule's own routes, naming the propose call; a refusal comes back as the line's state, and anything else is thrown. */
  const saveLine = async (callId: string, line: RunLine): Promise<RunLine> => {
    if (line.kind === 'new') {
      try {
        const done = await api.addScheduleItem(eventId, newDetails(line), callId);
        showSchedule(done.schedule);
        return {
          ...line,
          at: 'added',
          itemId: done.itemId,
          version: versionIn(done.schedule, done.itemId, 0),
          notBack: false,
        };
      } catch (error) {
        if (error instanceof ApiError && error.is('schedule_item_limit'))
          return { ...line, at: 'limit', refused: true };
        throw error;
      }
    }
    const itemId = line.itemId ?? '';
    const shared = sharedNow(eventId).schedule?.items.find((one) => one.id === itemId);
    const item =
      shared?.version === line.version
        ? shared
        : (await api.schedule(eventId)).items.find((one) => one.id === itemId);
    if (item == null) return { ...line, at: 'deleted', refused: true };
    try {
      const done = await api.changeScheduleItem(
        eventId,
        itemId,
        changeDetails(line, item),
        line.version,
        callId,
      );
      showSchedule(done.schedule);
      return {
        ...line,
        at: 'saved',
        version: versionIn(done.schedule, itemId, line.version),
        before: detailsOfItem(item),
        notBack: false,
      };
    } catch (error) {
      if (error instanceof ApiError && error.status === 412)
        return { ...line, at: 'changed', refused: true };
      if (error instanceof ApiError && error.status === 404)
        return { ...line, at: 'deleted', refused: true };
      throw error;
    }
  };

  /** Undo is the person's own change and names no call: an added item comes off, a changed one gets its before back. */
  const undoLine = async (line: RunLine): Promise<RunLine> => {
    const itemId = line.itemId ?? '';
    try {
      if (line.kind === 'new') {
        const there = (await scheduleNow()).items.find((one) => one.id === itemId);
        if (there?.version !== line.version) return { ...line, notBack: true };
        showSchedule(await api.deleteScheduleItem(eventId, itemId));
        return { ...line, at: 'open', itemId: null, version: 0, notBack: false };
      }
      if (line.before == null) return { ...line, notBack: true };
      const done = await api.changeScheduleItem(eventId, itemId, line.before, line.version);
      showSchedule(done.schedule);
      return {
        ...line,
        at: 'open',
        version: versionIn(done.schedule, itemId, line.version),
        before: null,
        notBack: false,
      };
    } catch {
      return { ...line, notBack: true };
    }
  };

  const runActsOn = (shown: RunCard): RunCardActs => {
    const { callId } = shown;
    const after = (key: string) =>
      nextOpen(
        shown.lines.map((one) => (one.key === key ? { ...one, at: 'discarded' as const } : one)),
        key,
      )?.key;
    const merged = (done: readonly RunLine[]) => (now: RunCard) => ({
      ...now,
      lines: now.lines.map((one) => done.find((each) => each.key === one.key) ?? one),
    });

    const acceptOne = async (key: string) => {
      const line = shown.lines.find((one) => one.key === key);
      if (line == null || !isOpen(line)) return;
      const next = after(key);
      try {
        const done = { ...(await saveLine(callId, line)), notSaved: false };
        updateRun(callId, (now) => withLine(now, key, () => done));
        if (isSaved(done)) {
          setRunToast({
            words: t(done.at === 'added' ? 'schedule.added' : 'schedule.saved', {
              title: line.title,
            }),
            callId,
            keys: [key],
          });
          setSpoken('');
        } else setSpoken(refusedLine(done));
        handOver(acceptOf(callId, next));
      } catch {
        updateRun(callId, (now) => withLine(now, key, (one) => ({ ...one, notSaved: true })));
        setSpoken(t('guestList.notSaved'));
      }
    };

    const acceptEvery = async () => {
      const done: RunLine[] = [];
      let failed = false;
      for (const line of inTimeOrder(shown.lines).filter(isOpen)) {
        try {
          done.push({ ...(await saveLine(callId, line)), notSaved: false });
        } catch {
          failed = true;
          done.push({ ...line, notSaved: true });
        }
      }
      updateRun(callId, merged(done));
      const saved = done.filter(isSaved);
      if (saved.length > 0)
        setRunToast({
          words: t('runningOrder.savedAll', { count: saved.length }),
          callId,
          keys: saved.map((one) => one.key),
        });
      setSpoken(
        [
          ...done.filter(isRefused).map(refusedLine),
          ...(failed ? [t('guestList.notSaved')] : []),
        ].join(' '),
      );
      handOver(acceptOf(callId, undefined));
    };

    const pressed = (work: () => Promise<void>) => {
      if (runBusy.current) return;
      runBusy.current = true;
      void work().finally(() => {
        runBusy.current = false;
      });
    };

    return {
      onAccept: (key) => pressed(() => (key == null ? acceptEvery() : acceptOne(key))),
      onDiscard: (key) => {
        if (runBusy.current) return;
        if (key == null) {
          const cleared = discardRest(shown);
          updateRun(callId, discardRest);
          setSpoken(
            t(
              cleared.discarded === 'all'
                ? 'runningOrder.allDiscarded'
                : 'runningOrder.restDiscarded',
            ),
          );
          handOver(acceptOf(callId, undefined));
          return;
        }
        const line = shown.lines.find((one) => one.key === key);
        if (line == null) return;
        const next = after(key);
        updateRun(callId, (now) => withLine(now, key, (one) => ({ ...one, at: 'discarded' })));
        setSpoken(t('runningOrder.discarded', { title: line.title }));
        handOver(acceptOf(callId, next));
      },
    };
  };

  const undoRun = () => {
    const toast = runToast;
    const shown = runCard;
    setRunToast(null);
    if (toast == null || shown == null || shown.callId !== toast.callId || runBusy.current) return;
    runBusy.current = true;
    void (async () => {
      const done: RunLine[] = [];
      for (const line of inTimeOrder(shown.lines))
        if (toast.keys.includes(line.key) && isSaved(line)) done.push(await undoLine(line));
      const opened = done.filter(isOpen);
      updateRun(toast.callId, (now) => {
        const lines = now.lines.map((one) => done.find((each) => each.key === one.key) ?? one);

        return {
          ...now,
          lines,
          discarded: lines.some(isSaved) ? now.discarded : null,
        };
      });
      setSpoken(
        [
          ...(opened.length > 0 ? [t('runningOrder.undoneAll', { count: opened.length })] : []),
          ...done
            .filter((one) => one.notBack)
            .map((one) => t('runningOrder.notBack', { title: one.title })),
        ].join(' '),
      );
      handOver(acceptOf(toast.callId, opened[0]?.key));
    })().finally(() => {
      runBusy.current = false;
    });
  };

  const typedOf = (line: DraftLine) => ({
    label: line.name,
    category: line.category,
    basis: line.basis,
    currency: budget?.currency ?? '',
    ...(line.basis === 'fixed' ? { amount: line.rate } : { rate: line.rate }),
  });
  const budgetReload = () => sharedNow(eventId).budgetBridge?.reload() ?? Promise.resolve();
  const firstOf = (callId: string, key: string | undefined) => () =>
    (key == null
      ? document.querySelector<HTMLElement>(`[data-card="${callId}"] .bx-first`)
      : document.querySelector<HTMLElement>(`[data-card="${callId}"] [data-accept="${key}"]`)) ??
    document.querySelector<HTMLElement>(`[data-card="${callId}"] [data-said="card"]`) ??
    input.current;

  /** Each line through the budget's own Add, naming the propose call; a changed budget refuses it, and every line still pending with it. */
  const acceptBudget = async (shown: BudgetCard, keys: readonly string[]) => {
    const lines = pendingOf(shown).filter((one) => keys.includes(one.key));
    const added: DraftLine[] = [];
    let stale: readonly { lineId: string; label: string; at: string }[] | null = null;
    let failed = false;
    for (const line of lines) {
      try {
        const lineId = await api.addBudgetLine(eventId, typedOf(line), shown.callId);
        added.push({ ...line, fate: 'accepted', lineId });
      } catch (error) {
        if (error instanceof ApiError && error.is('budget_changed_since_draft'))
          stale = error.problem.added ?? [];
        else failed = true;
        break;
      }
    }
    updateBudget(shown.callId, (now) => {
      const accepted = withFates(
        now,
        added.map((one) => one.key),
        (one) => added.find((each) => each.key === one.key) ?? one,
      );

      return stale == null ? accepted : refusedStale(accepted, stale);
    });
    if (added.length > 0) {
      await budgetReload();
      setBudgetToast({
        words:
          added.length === 1
            ? t('budgetAssist.toastOne', { name: added[0]?.name ?? '' })
            : t('budgetAssist.toastMany', { count: added.length }),
        callId: shown.callId,
        keys: added.map((one) => one.key),
        was: 'accepted',
      });
    }
    setSpoken(
      stale != null
        ? staleWords(t, stale, budget?.timeZone ?? 'UTC', dateLocale())
        : failed
          ? t('guestList.notSaved')
          : '',
    );
    handOver(firstOf(shown.callId, undefined));
  };

  const budgetPressed = (work: () => Promise<void>) => {
    if (budgetBusy.current) return;
    budgetBusy.current = true;
    void work().finally(() => {
      budgetBusy.current = false;
    });
  };

  const discardBudget = (shown: BudgetCard, keys: readonly string[]) => {
    if (budgetBusy.current) return;
    const open = pendingOf(shown).filter((one) => keys.includes(one.key));
    if (open.length === 0) return;
    const next = withFates(
      shown,
      open.map((one) => one.key),
      (one) => ({ ...one, fate: 'discarded' }),
    );
    updateBudget(shown.callId, () => next);
    const words = t('budgetAssist.toastDiscarded');
    setBudgetToast({
      words,
      callId: shown.callId,
      keys: open.map((one) => one.key),
      was: 'discarded',
    });
    setSpoken(everyDiscarded(next) ? t('budgetAssist.allDiscarded') : words);
    handOver(firstOf(shown.callId, pendingOf(next)[0]?.key));
  };

  const budgetActsOn = (shown: BudgetCard) => ({
    onAccept: (keys: readonly string[]) => budgetPressed(() => acceptBudget(shown, keys)),
    onDiscard: (keys: readonly string[]) => discardBudget(shown, keys),
    onUndo: () => undoBudget(),
    onAgain:
      draftOffer === 'out' || draftOffer == null
        ? null
        : () => {
            if (online && pending == null) ask(t('budgetAssist.draftAsked'), false, context, true);
          },
    undoable: budgetToast?.callId === shown.callId ? budgetToast.keys : [],
    againLine: tools == null ? null : costWords(t, tools.drafting),
  });

  /** Undo after an Accept takes the line it added back off, naming the same call so it stales nothing; after a Discard the lines are pending again */
  const undoBudget = () => {
    const toast = budgetToast;
    const shown = budgetCard;
    setBudgetToast(null);
    if (toast == null || shown == null || shown.callId !== toast.callId) return;
    budgetPressed(async () => {
      const back: string[] = [];
      for (const line of shown.lines)
        if (toast.keys.includes(line.key)) {
          if (toast.was === 'discarded' && line.fate === 'discarded') back.push(line.key);
          if (toast.was === 'accepted' && line.fate === 'accepted' && line.lineId != null) {
            try {
              await api.removeBudgetLine(eventId, line.lineId, shown.callId);
              back.push(line.key);
            } catch {
              setSpoken(t('budget.notRemoved'));
            }
          }
        }
      updateBudget(shown.callId, (now) => undone(now, back));
      if (toast.was === 'accepted' && back.length > 0) await budgetReload();
      handOver(firstOf(shown.callId, back[0]));
    });
  };

  const acceptDraft = useEffectEvent(() => {
    const shown = budgetCard;
    if (shown != null)
      budgetPressed(() =>
        acceptBudget(
          shown,
          pendingOf(shown).map((one) => one.key),
        ),
      );
  });
  const discardDraft = useEffectEvent(() => {
    if (budgetCard != null)
      discardBudget(
        budgetCard,
        pendingOf(budgetCard).map((one) => one.key),
      );
  });
  const budgetHere = budget != null;
  useEffect(() => {
    if (!budgetHere) return;
    shareDraftActs(eventId, { accept: () => acceptDraft(), discard: () => discardDraft() });

    return () => shareDraftActs(eventId, null);
  }, [eventId, budgetHere]);

  function budgetLine(card: BudgetCard): string {
    return card.lines.length === 0
      ? card.leftOut.map((one) => t('budgetAssist.leftOut', one)).join(' ')
      : t('budgetAssist.intro', { count: card.lines.length });
  }

  if (!open) return null;

  const retries = noticeOffersTryAgain(notice, noticeAgain);
  const askable = canSend({ typed, online, pending, notice, again: noticeAgain, full });
  const send = () => {
    if (askable && !sending) ask(typed.trim());
  };
  const retry = () => {
    if (retryable({ typed, online, pending, heldMs: heldFor })) ask(typed.trim());
  };
  const restart = () => {
    asking.current?.abort();
    asking.current = null;
    floorFlow.reset();
    const fresh = freshConversation();
    session.current = fresh.sessionId;
    setToolsAgain((n) => n + 1);
    flushSync(() => {
      setConversation(fresh);
      setPending(null);
      setWritten('');
      setWrittenNames({});
      setNotice(null);
      setNoticeAgain(false);
      setTyped('');
      setSpoken('');
      setHeldFor(0);
    });
    input.current?.focus();
  };

  const startOver = () => {
    if (placing) return;
    if (openFloorRows(floorCard).length > 0) setClearing(true);
    else restart();
  };
  const idleHere = online && pending == null && !sending;
  const floorShown =
    !full && floorFlow.free && floorFlow.drafting != null && floorFlow.step.at !== 'asked';
  const floorCardOpen = floorShown && (turns.length === 0 || floorFlow.step.at !== 'idle');
  const floorShort = floorShown && floorFlow.drafting?.on === false;
  const buyer = { event: { id: eventId, organisationId }, canBuy };

  function runLine(shown: RunCard): string {
    return shown.lines.length === 0
      ? t('runningOrder.nothingToAccept')
      : t('runningOrder.changes', { count: shown.lines.length });
  }

  function spokenTurn(turn: AssistantTurn): string {
    const words = answerSpokenText(answerBlocks(turn.answer, scope), turn.names, unseen);
    const looked = turn.lookedAt.length === 0 ? [t('assistant.lookedAtNothing')] : turn.lookedAt;

    return `${words} ${t('assistant.lookedAt')} ${looked.join(' · ')}`;
  }

  const empty = turns.length === 0 && pending == null;
  const today = drafting == null ? '' : dayIn(new Date(), drafting.timeZone);
  const chips =
    drafting == null || draftTools == null || !draftTools.tools.includes(MESSAGE_TOOL)
      ? []
      : draftChips({
          manage: true,
          draftingOn: draftTools.drafting.on,
          closed: drafting.closed,
          today,
          ...firstAndLastDay(drafting),
          notReplied: notReplied.match?.count ?? 0,
        });
  const draftsShown = empty && chips.length > 0;
  const overviewChips = OVERVIEW_CHIPS.map((key) => (
    <button
      key={key}
      type="button"
      className="ap-chip"
      disabled={!online}
      onClick={() => ask(t(key))}
    >
      <Sparkle />
      {t(key)}
    </button>
  ));
  const statusLine = !online
    ? t('assistant.offline')
    : notice === 'busy' || notice === 'busy429'
      ? t('assistant.busy')
      : notice === 'refused'
        ? t('assistant.refused')
        : notice === 'failed'
          ? t('assistant.failed')
          : null;
  const working =
    pending != null && written === '' && showsWorking(elapsed)
      ? t('assistant.working', { duration: workingWords(elapsed, i18n.language) })
      : null;

  const panel = (
    <aside id={shared.panelId} className="ap" aria-labelledby={titleId} ref={aside}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <AssistantMark size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {t('assistant.title')}
          </h2>
          <p className="ap-knows">
            {t('assistant.knows', { event: eventName, area: t(`eventNav.${area}`) })}
          </p>
        </div>
        {!empty && !floorFlow.undoOffered && (
          <button
            ref={headAgain}
            type="button"
            aria-disabled={placing || undefined}
            className="ap-text"
            onClick={startOver}
          >
            {t('assistant.startAgain')}
          </button>
        )}
        <button
          type="button"
          className="ap-close"
          aria-label={t('assistant.close')}
          onClick={shared.close}
        >
          <Glyph name="clear" size={20} weight={2.2} />
        </button>
      </header>
      <div ref={turnsInView} className="ap-body">
        <p className="ap-ai">
          <Glyph name="info" size={18} weight={2.2} />
          <span>{t('assistant.aiLine')}</span>
        </p>
        {budget != null && !manage && (
          <p className="bx-status">{t('budgetAssist.explainsOnlyStatus')}</p>
        )}
        {budget != null && draftOffer === 'out' && (
          <p className="bx-status">{t('budgetAssist.questionsOnly')}</p>
        )}
        {budget != null && !manage && (
          <p className="ap-explains">
            {t('assistant.explainsOnly')} {t('budgetAssist.noManage')}
          </p>
        )}
        {budget == null && !drafts && (offer == null || offer === 'explainsOnly') && (
          <p className="ap-explains">{t('assistant.explainsOnly')}</p>
        )}
        {budget != null && draftOffer === 'out' && tools != null && (
          <QuestionsOnly
            drafting={tools.drafting}
            event={{ id: eventId, organisationId }}
            canBuy={canBuy}
          />
        )}
        {offer === 'questionsOnly' && tools != null && (
          <QuestionsOnly
            way={!floorShort}
            drafting={tools.drafting}
            event={{ id: eventId, organisationId }}
            canBuy={canBuy}
          />
        )}
        {draftTools != null && !draftTools.drafting.on && (
          <QuestionsOnly
            drafting={draftTools.drafting}
            event={{ id: eventId, organisationId }}
            canBuy={canBuy}
          />
        )}
        {empty && offer != null && <SeatInstead offer={offer} />}
        {seating && manage && plan == null && lent.bridge != null && <FloorSizeFirst />}
        {!empty && (
          <ol className="ap-talk" aria-label={t('assistant.title')}>
            {turns.map((turn, at) => (
              <TurnView
                key={at}
                at={at}
                newest={pending == null && at === turns.length - 1}
                turn={turn}
                scope={scope}
                unseen={unseen}
                again={
                  againAt(turns, at, pending, full)
                    ? {
                        ask: () => ask(turn.question, true),
                        heldBy: online && heldFor <= 0 ? null : noticeId,
                      }
                    : null
                }
                seats={
                  seating && turn.seats != null
                    ? { card: turn.seats, plan, acts: actsOn(turn.seats) }
                    : null
                }
                message={
                  turn.message == null
                    ? null
                    : { card: turn.message, typed: typedIn(held), acts: draftActs(turn.message) }
                }
                run={
                  schedule && turn.run != null
                    ? { card: turn.run, reader, itemsMaximum, acts: runActsOn(turn.run) }
                    : null
                }
                budget={
                  budget != null && turn.budget != null
                    ? {
                        card: turn.budget,
                        eventType: budget.type,
                        zone: budget.timeZone,
                        acts: budgetActsOn(turn.budget),
                      }
                    : null
                }
                floor={
                  seating && turn.floor != null
                    ? {
                        card: turn.floor,
                        system: lent.system,
                        acts: floorFlow.actsOn(turn.floor),
                      }
                    : null
                }
                cost={
                  turn.cost == null ? null : { card: turn.cost, lines: sharedBudget?.lines ?? null }
                }
              />
            ))}
            {pending != null && (
              <li className="ap-turn" data-newest={turns.length} data-newest-end="">
                <Question text={pending} />
                {working != null && (
                  <p className="ap-working">
                    <span className="ap-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    {working}
                  </p>
                )}
                {written !== '' && (
                  <div className="ap-answer" aria-busy="true">
                    {answerBlocks(written, scope).map((block, at) => (
                      <BlockView
                        key={at}
                        block={block}
                        scope={scope}
                        names={writtenNames}
                        unseen={unseen}
                      />
                    ))}
                  </div>
                )}
              </li>
            )}
          </ol>
        )}
        {floorCardOpen && floorFlow.drafting != null && (
          <FloorAskCard
            flow={floorFlow}
            drafting={floorFlow.drafting}
            buyer={buyer}
            held={!idleHere}
          />
        )}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {spoken}
      </p>
      <footer className="ap-foot">
        {full ? (
          <div className="ap-full">
            <p>{t('assistant.full')}</p>
            {!floorFlow.undoOffered && (
              <button
                ref={startAgain}
                type="button"
                aria-disabled={placing || undefined}
                className="ap-pill is-primary"
                onClick={startOver}
              >
                {t('assistant.startAgain')}
              </button>
            )}
          </div>
        ) : (
          <>
            {statusLine != null && (
              <div id={noticeId} className="ap-notice" role="status">
                <Glyph name={online ? 'alert' : 'slash'} size={18} weight={2.2} />
                <p>{statusLine}</p>
                {retries && online && (
                  <button
                    type="button"
                    className="ap-pill is-secondary"
                    disabled={heldFor > 0}
                    onClick={retry}
                  >
                    {t('assistant.tryAgain')}
                  </button>
                )}
              </div>
            )}
            {floorShown && !floorCardOpen && floorFlow.drafting != null && (
              <FloorChip
                drafting={floorFlow.drafting}
                buyer={buyer}
                held={!idleHere}
                onOpen={() => floorFlow.press({ at: 'open' })}
              />
            )}
            {empty && offer === 'chips' && tools != null && seating && plan != null && (
              <AssistChips
                chips={seatChipsOf(seatGroupChip(plan.guests, locale)).map((chip) =>
                  seatChipWords(t, chip, seatGroupChip(plan.guests, locale)),
                )}
                cost={costWords(t, tools.drafting)}
                onAsk={(words) => {
                  if (idleHere) ask(words);
                }}
              />
            )}
            {((empty && area === 'overview') || (draftsShown && draftTools != null)) && (
              <DraftChips
                chips={draftsShown ? chips : []}
                lead={area === 'overview' ? overviewChips : null}
                cost={draftsShown && draftTools != null ? costWords(t, draftTools.drafting) : null}
                onAsk={(words) => {
                  if (online && pending == null) ask(words, false, MESSAGES);
                }}
              />
            )}
            {empty && budget != null && (
              <BudgetChips
                offer={draftOffer}
                price={
                  draftOffer === 'chip' && tools != null
                    ? priceLine(t, costWords(t, tools.drafting))
                    : null
                }
                busy={!online || pending != null}
                onAsk={(words, forDraft) => {
                  if (online && pending == null) ask(words, false, context, forDraft);
                }}
              />
            )}
            {empty && offer === 'chips' && tools != null && schedule && (
              <AssistChips
                chips={RUN_CHIPS.map((chip) => runChipWords(t, chip))}
                cost={costWords(t, tools.drafting)}
                described
                onAsk={(words) => {
                  if (online && pending == null) ask(words);
                }}
              />
            )}
            <form
              className="ap-form"
              onSubmit={(submitted) => {
                submitted.preventDefault();
                send();
              }}
            >
              <textarea
                ref={input}
                className="ap-input"
                aria-label={t('assistant.input')}
                placeholder={t('assistant.input')}
                rows={2}
                value={typed}
                aria-describedby={statusLine != null ? noticeId : undefined}
                onChange={(changed) => {
                  setTyped(changed.target.value);
                  setNotice(noticeAfterTyping(notice));
                }}
                onKeyDown={(key) => {
                  if (key.key === 'Enter' && !key.shiftKey && !key.nativeEvent.isComposing) {
                    key.preventDefault();
                    send();
                  }
                }}
              />
              {pending == null ? (
                <button type="submit" className="ap-pill is-primary" disabled={!askable || sending}>
                  {t('assistant.ask')}
                </button>
              ) : (
                <button
                  ref={stopButton}
                  type="button"
                  aria-disabled={placing || undefined}
                  className="ap-pill is-secondary ap-stop"
                  onClick={stop}
                >
                  <StopSquare filled />
                  {t('assistant.stop')}
                </button>
              )}
            </form>
          </>
        )}
      </footer>
      {budgetToast != null && (
        <Toast
          key={budgetToast.words + budgetToast.keys.join()}
          words={budgetToast.words}
          counted={{ said: t('budgetAssist.undoOpen') }}
          onUndo={undoBudget}
          onClose={() => setBudgetToast(null)}
        />
      )}
      {runToast != null && (
        <Toast
          key={runToast.words + runToast.keys.join()}
          words={runToast.words}
          counted={{ said: t('schedule.undoOpen') }}
          onUndo={undoRun}
          onClose={() => setRunToast(null)}
        />
      )}
    </aside>
  );

  return (
    <>
      {panel}
      {clearing && floorCard != null && (
        <ClearFloorAsk
          charged={floorCard.charged}
          onKeep={() => {
            setClearing(false);
            handOver(() => headAgain.current);
          }}
          onGo={() => {
            setClearing(false);
            recordCleared(floorCard);
            restart();
          }}
        />
      )}
    </>
  );
}

/** The assistant's suggestion mark, as the chips of sc-3994 and sc-3995 carry it. */
function Sparkle() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3.5 13.9 9.1 19.5 11 13.9 12.9 12 18.5 10.1 12.9 4.5 11 10.1 9.1Z" />
      <path d="M19 3v3.5M17.25 4.75h3.5" strokeLinecap="round" />
    </svg>
  );
}

function Question({ text }: { text: string }) {
  const { t } = useTranslation();

  return (
    <p className="ap-question">
      <span className="visually-hidden">{t('assistant.you')}: </span>
      {text}
    </p>
  );
}

/** Stop's square, filled on the button and an outline on a Stopped turn, so the mark never reads as a control. */
function StopSquare({ filled }: { filled: boolean }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
      <rect
        x={filled ? 3 : 3.75}
        y={filled ? 3 : 3.75}
        width={filled ? 10 : 8.5}
        height={filled ? 10 : 8.5}
        rx={2}
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth={1.5}
      />
    </svg>
  );
}

function nameOf(
  references: Readonly<Record<string, { guestId: string; name: string }>>,
): Record<string, string> {
  return Object.fromEntries(Object.entries(references).map(([ref, guest]) => [ref, guest.name]));
}

function TurnView({
  at,
  newest,
  turn,
  scope,
  unseen,
  again,
  seats,
  message,
  run,
  budget,
  cost,
  floor,
}: {
  at: number;
  newest: boolean;
  turn: AssistantTurn;
  scope: AnswerLinkScope<LinkArea>;
  unseen: string;
  again: { ask: () => void; heldBy: string | null } | null;
  seats: { card: SeatCard; plan: SeatingPlan | null; acts: SeatCardActs } | null;
  message: { card: MessageCard; typed: boolean; acts: DraftCardActs } | null;
  run: { card: RunCard; reader: Reader; itemsMaximum: number; acts: RunCardActs } | null;
  budget: { card: BudgetCard; eventType: string; zone: string; acts: BudgetCardActs } | null;
  cost: { card: CostCard; lines: readonly BudgetLine[] | null } | null;
  floor: { card: FloorCard; system: MeasurementSystem; acts: FloorCardActs } | null;
}) {
  const { t } = useTranslation();
  const blocks =
    floor == null &&
    seats == null &&
    run == null &&
    message == null &&
    budget == null &&
    cost == null
      ? answerBlocks(turn.answer, scope)
      : [];
  const looked = turn.lookedAt.length === 0 ? [t('assistant.lookedAtNothing')] : turn.lookedAt;

  // A proposed room is taller than the panel, so it opens at its head, under a name of its own as the pending turn held the foot.
  return (
    <li
      className="ap-turn"
      data-newest={floor == null ? at : `${at}-room`}
      data-newest-end={newest && floor == null ? '' : undefined}
    >
      <Question text={turn.question} />
      <div className="ap-answer">
        {blocks.length > 0 && <span className="visually-hidden">{t('assistant.answered')}: </span>}
        {blocks.map((block, at) => (
          <BlockView key={at} block={block} scope={scope} names={turn.names} unseen={unseen} />
        ))}
        {turn.end === 'stopped' && (
          <p className="ap-ended">
            <StopSquare filled={false} />
            {t('assistant.stopped')}
          </p>
        )}
        {turn.end === 'cutOff' && (
          <div className="ap-cut">
            <Glyph name="alert" size={18} weight={2.2} />
            <p>{t('assistant.cutOff')}</p>
            {again != null && (
              <button
                type="button"
                className="ap-pill is-secondary"
                disabled={again.heldBy != null}
                aria-describedby={again.heldBy ?? undefined}
                onClick={again.ask}
              >
                {t('assistant.tryAgain')}
              </button>
            )}
          </div>
        )}
        {seats != null && (
          <div data-card={seats.card.callId}>
            <SeatCardView card={seats.card} plan={seats.plan} acts={seats.acts} />
          </div>
        )}
        {message != null && (
          <div data-card={message.card.callId}>
            <DraftCardView
              card={message.card}
              at={message.card.at}
              typed={message.typed}
              acts={message.acts}
            />
          </div>
        )}
        {run != null && (
          <div data-card={run.card.callId}>
            <RunCardView
              card={run.card}
              reader={run.reader}
              itemsMaximum={run.itemsMaximum}
              acts={run.acts}
            />
          </div>
        )}
        {budget != null && (
          <div data-card={budget.card.callId}>
            <BudgetCardView
              card={budget.card}
              eventType={budget.eventType}
              zone={budget.zone}
              acts={budget.acts}
            />
          </div>
        )}
        {floor != null && (
          <FloorCardView card={floor.card} system={floor.system} acts={floor.acts} />
        )}
        {cost != null && <CostCardView card={cost.card} lines={cost.lines} />}
        {turn.end == null && (
          <p className="ap-looked">
            <span className="ap-looked-label">{t('assistant.lookedAt')}</span>{' '}
            {looked.map((label, at) => (
              <span key={at}>
                {at > 0 && <span aria-hidden="true">{' · '}</span>}
                {at > 0 && <span className="visually-hidden">, </span>}
                {label}
              </span>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

interface Words {
  scope: AnswerLinkScope<LinkArea>;
  names: Readonly<Record<string, string>>;
  unseen: string;
}

function BlockView({ block, ...words }: { block: AnswerBlock<LinkArea> } & Words) {
  if (block.kind === 'para')
    return (
      <p>
        {block.parts.map((part, at) => (
          <PartView key={at} part={part} {...words} />
        ))}
      </p>
    );

  return (
    <ul>
      {block.items.map((item, at) => (
        <li key={at}>
          {item.map((part, n) => (
            <PartView key={n} part={part} {...words} />
          ))}
        </li>
      ))}
    </ul>
  );
}

function PartView({ part, scope, names, unseen }: { part: AnswerPart<LinkArea> } & Words) {
  if (part.kind === 'text') return part.text;
  if (part.kind === 'guest') {
    const name = answerGuestName(part.ref, names, unseen);

    return <span className={name === unseen ? 'ap-unseen' : 'ap-guest'}>{name}</span>;
  }

  return (
    <Link className="ap-link" to={linkPath(scope.eventId, part.area)}>
      {part.text}
    </Link>
  );
}
