import {
  type AssistantTools,
  type SeatingPlan,
  BUDGET_CONTEXT,
  COST_TOOL,
  type DraftChip,
  type GuestCondition,
  type MessageCard,
  MESSAGE_TOOL,
  composedOf,
  dayIn,
  draftChips,
  firstAndLastDay,
  messageCardOf,
  outcomeOf,
  typedIn,
  undoStep,
} from '@soirely/api-client';
import {
  type AnswerLinkScope,
  type Notice,
  OVERVIEW_CONTEXT,
  SEATING_RESOURCES,
  seatPlanLine,
  askable,
  canAsk,
  connection,
  isFull,
  overviewResources,
  retryable,
} from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { config } from '../../config.ts';
import { dateLocale } from '../../i18n/index.ts';
import { keptConversation, talks } from '../../kit/assistantStore.ts';
import {
  ASSISTANT_CONTEXT,
  type AnswerPlace,
  type AssistantForm,
  OFF_CHECK_MS,
  conversationKey,
  formOf,
  noticeKey,
  spokenAnswer,
} from '../../kit/assistantTalk.ts';
import type { Asking } from '../../kit/assistantTalks.ts';
import type { EventPlace } from '../../kit/eventNav.ts';
import {
  type Offer,
  type RunConversation,
  type RunTurn,
  RUN_TOOL,
  SCHEDULE_CONTEXT,
  backOnDate,
  costWords as runCostWords,
  landedWords,
  offerOf,
  runCardOf,
  scheduleResources,
} from '../../kit/runningOrderDraft.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { readOut } from '../ReadOut.tsx';
import { useAudienceMatch } from '../messages/useAudienceMatch.ts';
import { type CostTurn, budgetResources, costTurnOf, costTurnWords } from './costAnswer.ts';
import { chipWords, cardWords, costWords } from './draftWords.ts';
import { sharedDraftNow, useMessageDraftShared, waitInMessages } from './messageDraftStore.ts';
import type { QuestionsOnlyState } from './QuestionsOnly.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { type RunningOrder, useRunningOrder } from './useRunningOrder.ts';
import {
  type HeldSeatCard,
  type SeatCardActs,
  type SeatingAssist,
  SEATING_CONTEXT,
  useSeatProposal,
} from './useSeatProposal.ts';

export interface AssistantTurn extends RunTurn {
  /** A drafted message (sc-3994), kept with the conversation on this device. */
  message?: MessageCard;
  /** sc-86's answer to a cost question (sc-108), as it came back, with the rates of the lines it moved. */
  cost?: CostTurn;
  /** The assistant's seat proposal (sc-147449), kept with the conversation on this device. */
  seats?: HeldSeatCard;
}

export interface Conversation extends RunConversation {
  turns: readonly AssistantTurn[];
}

export interface DraftingEvent {
  startsAt: string;
  endsAt: string;
  timeZone: string;
  closed: boolean;
}

export interface DraftCardActs {
  useIt: () => void;
  useThis: () => void;
  keepMine: () => void;
  discard: () => void;
  undo: () => void;
}

/** Messages and Overview, for a person who holds messages.manage (sc-3994): the chips, and what a draft's card does. */
export interface AssistantDrafts {
  chips: readonly DraftChip[];
  cost: string | null;
  ask: (chip: DraftChip) => void;
  /** New message holds the person's words, so a card offers Use this draft and Keep mine. */
  typed: boolean;
  /** New message is open, so the sheet stops at half height and both show. */
  composing: boolean;
  acts: (card: MessageCard) => DraftCardActs;
}

export interface AssistantTalk {
  conversation: Conversation;
  typed: string;
  /** The turn in progress, Working or writing. */
  asking: Asking | null;
  pending: string | null;
  elapsed: number;
  notice: Notice | null;
  /** The notice answers a cut-off turn's Try again, whose own Try again is the one to press (sc-165763). */
  again: boolean;
  /** Try again is held until Retry-After has passed. */
  held: boolean;
  online: boolean;
  full: boolean;
  canSend: boolean;
  canRetry: boolean;
  type: (text: string) => void;
  send: () => void;
  /** A chip's words, sent as they are. */
  ask: (question: string) => void;
  retry: () => void;
  /** Try again on a cut-off turn: the same question as a new turn below it. */
  askAgain: (question: string) => void;
  stop: () => void;
  restart: () => void;
}

export interface EventAssistantShared {
  eventId: string;
  eventName: string;
  organisationId: string | null;
  area: EventPlace;
  /** The areas this person's navigation shows: only these take an area link. */
  shown: readonly EventPlace[];
  /** Where an answer's links may go (OWASP LLM05). */
  scope: AnswerLinkScope<AnswerPlace>;
  onArea: (area: EventPlace) => void;
  /** All dates is not an area and has no assistant, so going there closes the sheet or the panel; the conversation is kept (sc-147479). */
  onDates: () => void;
  form: AssistantForm;
  open: boolean;
  setOpen: (open: boolean) => void;
  off: boolean;
  unavailable: boolean;
  /** Set by an area's flow when drafting is refused for want of credits (sc-3989); no area drafts yet. */
  questionsOnly: QuestionsOnlyState | null;
  setQuestionsOnly: (only: QuestionsOnlyState | null) => void;
  drafts: AssistantDrafts | null;
  talk: AssistantTalk;
  /** In Schedule only (sc-3995). */
  schedule: ScheduleAssist | null;
  /** In Budget, for a person who holds budget.read (sc-108): the two cost questions over the input. Budgets are drafted on the web (sc-93). */
  costChips: boolean;
  /** In Seating only, for a person who holds seating.manage (sc-147449). */
  seating: SeatingAssist | null;
  /** The seat card shows, and works, wherever the conversation opens. */
  seats: SeatCards;
}

export interface SeatCards {
  plan: SeatingPlan | null;
  off: boolean;
  acts: (card: HeldSeatCard) => SeatCardActs;
  people: number;
  /** Review on the bar: the sheet opens scrolled to the card. */
  review: () => void;
  toCard: boolean;
  atCard: () => void;
}

export interface ScheduleAssist {
  offer: Offer;
  /** The chips and their cost line show only while the conversation is empty. */
  chips: boolean;
  cost: string | null;
  run: RunningOrder;
}

export const FOCUS_AFTER_MS = 250;

/** Closing, whichever way, gives the screen reader back to the Assistant button. */
export function backToOpener(opener: RefObject<ViewInstance | null> | null): void {
  setTimeout(() => moveScreenReaderFocus(opener?.current ?? null), FOCUS_AFTER_MS);
}

/** Messages' context drafts a message (sc-3994); Overview asks it only through its drafting chips. */
const MESSAGES = 'messages';

const NOT_REPLIED: readonly GuestCondition[] = [{ type: 'notReplied' }];

const EventAssistantContext = createContext<EventAssistantShared | null>(null);

const AssistantOpener = createContext<RefObject<ViewInstance | null> | null>(null);

export function useAssistantOpener(): RefObject<ViewInstance | null> | null {
  return useContext(AssistantOpener);
}

export function useEventAssistant(): EventAssistantShared | null {
  return useContext(EventAssistantContext);
}

/** Online until a request goes unanswered or the device says so, and again once one answers or the network returns. */
function useOnline(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => connection.subscribe((change) => setOnline(change !== 'lost')), []);

  return online;
}

/** One assistant for every area of an event (sc-3983): open or not, Off and Unavailable are held here, above the frame, so moving between areas or turning a tablet keeps them; the conversation is held above the screens (sc-160678). */
export function EventAssistant({
  on,
  eventId,
  eventName,
  organisationId,
  userId,
  area,
  shown,
  onArea,
  onDates,
  permissions,
  drafting,
  readsSchedule,
  managesSchedule,
  readsBudget,
  billing,
  children,
}: {
  /** Only in a loaded event's area: elsewhere, and while it loads, no button. */
  on: boolean;
  eventId: string;
  eventName: string;
  organisationId: string | null;
  userId: string;
  area: EventPlace;
  shown: readonly EventPlace[];
  onArea: (area: EventPlace) => void;
  onDates: () => void;
  /** The person's permissions on the event: Overview reads each resource only with its own (sc-3992). */
  permissions: readonly string[];
  /** On Messages and Overview for a person who holds messages.manage; null elsewhere. */
  drafting: DraftingEvent | null;
  readsSchedule: boolean;
  managesSchedule: boolean;
  readsBudget: boolean;
  /** billing.manage in the event's organisation. */
  billing: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const [open, setOpen] = useState(false);
  const [toCard, setToCard] = useState(false);
  const [off, setOff] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [questionsOnly, setQuestionsOnly] = useState<QuestionsOnlyState | null>(null);
  const opener = useRef<ViewInstance>(null);
  const key = conversationKey(userId, eventId);
  const talkNow = useSyncExternalStore(
    useCallback((listener: () => void) => talks.subscribe(key, listener), [key]),
    () => talks.talk(key),
  );
  const { asking, typed, notice, again } = talkNow;
  const conversation: Conversation = talkNow.conversation;
  const pending = asking?.question ?? null;
  const [elapsed, setElapsed] = useState(0);
  const [heldNow, setHeldNow] = useState(Date.now);
  const online = useOnline();
  const turns = conversation.turns;
  const full = isFull(turns);
  const held = talkNow.heldUntil > heldNow;
  const loaded = talks.loaded(key);
  const drafts = on && drafting != null;
  const [draftTools, setDraftTools] = useState<AssistantTools | null>(null);
  const notReplied = useAudienceMatch(eventId, drafts && open ? NOT_REPLIED : null, online);
  const composer = useMessageDraftShared(drafts ? eventId : null).composer;
  const composed = composer?.held ?? null;
  const draft = [...turns].reverse().find((turn) => turn.message != null)?.message ?? null;
  const draftOutcome = draft == null ? null : outcomeOf(draft.at);
  const draftRecording = useRef<string | null>(null);
  const inSchedule = area === 'schedule';
  const inBudget = area === 'budget' && readsBudget;
  const inSeating = area === 'seating';
  const managesSeating = permissions.includes('seating.manage');
  const [tools, setTools] = useState<AssistantTools | null>(null);
  const [toolsAgain, setToolsAgain] = useState(0);
  const setConversation = useCallback(
    (change: RunConversation | ((now: RunConversation) => RunConversation)) =>
      talks.update(key, typeof change === 'function' ? change : () => change),
    [key],
  );
  const run = useRunningOrder({ eventId, conversation, setConversation });
  const seat = useSeatProposal({
    on,
    eventId,
    conversationKey: key,
    turns,
    online,
    inSeating,
    manage: managesSeating,
    empty: turns.length === 0 && pending == null,
    billing,
  });
  const offer = offerOf({ manage: managesSchedule, tools });

  useEffect(() => {
    if (!on || talks.loaded(key)) return undefined;
    let current = true;
    void keptConversation(key).then((kept) => {
      if (current) talks.load(key, kept);
    });

    return () => {
      current = false;
    };
  }, [on, key]);

  useEffect(() => {
    if (!on || organisationId == null) return undefined;
    let current = true;
    const check = () =>
      api.assistantSwitch(organisationId).then(
        (now) => {
          if (current) setOff(!now.on);
        },
        () => undefined,
      );
    void check();
    const every = setInterval(() => void check(), OFF_CHECK_MS);

    return () => {
      current = false;
      clearInterval(every);
    };
  }, [on, organisationId]);

  useEffect(() => {
    if (!on || !inSchedule || !managesSchedule) return undefined;
    let current = true;
    api.assistantTools(eventId, SCHEDULE_CONTEXT).then(
      (now) => {
        if (current) setTools(now);
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [on, inSchedule, managesSchedule, eventId, toolsAgain]);

  const startedAt = asking != null && asking.written === '' ? asking.startedAt : null;
  useEffect(() => {
    if (startedAt == null) return undefined;
    const count = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    count();
    const tick = setInterval(count, 1000);

    return () => clearInterval(tick);
  }, [startedAt]);

  useEffect(() => {
    const wait = talkNow.heldUntil - Date.now();
    if (wait <= 0) return undefined;
    const lift = setTimeout(() => setHeldNow(Date.now()), wait);

    return () => clearTimeout(lift);
  }, [talkNow.heldUntil]);

  useEffect(() => {
    if (!drafts) return undefined;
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

  const updateDraft = useCallback(
    (callId: string, change: (now: MessageCard) => MessageCard) =>
      talks.update(key, (now: Conversation) => ({
        ...now,
        turns: now.turns.map((turn) =>
          turn.message?.callId === callId ? { ...turn, message: change(turn.message) } : turn,
        ),
      })),
    [key],
  );

  const stepped = draft == null ? null : undoStep(draft, composed);
  useEffect(() => {
    if (draft != null && stepped != null && stepped !== draft)
      updateDraft(draft.callId, () => stepped);
  }, [draft, stepped, updateDraft]);

  const recordDraft = useEffectEvent(
    (settled: MessageCard, now: NonNullable<typeof draftOutcome>) => {
      const recording = `${settled.callId}:${now}`;
      if (draftRecording.current === recording) return;
      draftRecording.current = recording;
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

  const words = noticeKey(notice, online);
  useEffect(() => {
    if (open && words != null) readOut(t(words));
  }, [open, words, t]);
  useEffect(() => {
    if (open && full) readOut(t('assistant.full'));
  }, [open, full, t]);

  const scope = useMemo(
    (): AnswerLinkScope<AnswerPlace> => ({
      eventId,
      areas: [...shown, 'dates'],
      origin: config.webBaseUrl,
    }),
    [eventId, shown],
  );

  useEffect(
    () =>
      talks.watch(key, (end) => {
        if (end.kind === 'answered') {
          const turn: AssistantTurn = end.turn;
          readOut(
            turn.seats != null
              ? seatPlanLine(t, turn.seats)
              : turn.schedule != null
                ? landedWords(t, turn.schedule)
                : turn.cost != null
                  ? costTurnWords(t, turn.cost, dateLocale())
                  : turn.message != null
                    ? cardWords(t, turn.message, dateLocale())
                    : spokenAnswer(turn, scope, {
                        unseen: t('assistant.unseen'),
                        lookedAt: t('assistant.lookedAt'),
                        nothing: t('assistant.lookedAtNothing'),
                      }),
          );
        } else if (end.kind === 'stopped') {
          readOut(t('assistant.stopped'));
        } else if (end.kind === 'cutOff') {
          readOut(t('assistant.cutOff'));
        } else if (end.refusal.kind === 'off') {
          setOff(true);
        } else if (end.refusal.kind === 'unavailable') {
          setOpen(false);
          setUnavailable(true);
          backToOpener(opener);
        }
      }),
    [key, scope, t],
  );

  const ask = (
    question: string,
    again = false,
    asked: string = inSchedule
      ? SCHEDULE_CONTEXT
      : inSeating && managesSeating
        ? SEATING_CONTEXT
        : inBudget
          ? BUDGET_CONTEXT
          : drafts && area === 'messages'
            ? MESSAGES
            : area === 'overview'
              ? OVERVIEW_CONTEXT
              : ASSISTANT_CONTEXT,
  ) => {
    const runs = inSchedule && managesSchedule;
    talks.ask(
      key,
      question,
      ({ messages, sessionId }, onText, signal) =>
        api.streamAssistant(
          eventId,
          {
            context: asked,
            messages,
            resources:
              asked === MESSAGES
                ? [`soirely://events/${eventId}`]
                : asked === SCHEDULE_CONTEXT
                  ? scheduleResources(eventId, readsSchedule)
                  : asked === SEATING_CONTEXT
                    ? SEATING_RESOURCES(eventId)
                    : asked === BUDGET_CONTEXT
                      ? budgetResources(eventId)
                      : asked === OVERVIEW_CONTEXT
                        ? overviewResources(eventId, permissions)
                        : [
                            `soirely://events/${eventId}`,
                            ...(permissions.includes('guests.read')
                              ? [`soirely://events/${eventId}/guests`]
                              : []),
                          ],
            sessionId,
          },
          onText,
          signal,
        ),
      {
        again,
        follow: (answer, sessionId) => {
          const call = answer.toolCall;
          const seated = call == null ? null : seat.follow(answer, call, sessionId);
          if (seated != null) return seated;
          if (call?.name === COST_TOOL) {
            const costed = api.callAssistantTool(eventId, {
              sessionId,
              callId: call.callId,
              name: call.name,
              args: call.args,
            });
            const lines = readsBudget
              ? api.budget(eventId).then(
                  (budget) => budget.lines,
                  () => [],
                )
              : Promise.resolve([]);

            return Promise.all([costed, lines]).then(([result, read]) => ({
              cost: costTurnOf(result, read),
            }));
          }
          const message = drafts && call?.name === MESSAGE_TOOL;
          if (!message && !runs) return null;
          if (!message && call?.name !== RUN_TOOL) {
            setToolsAgain((n) => n + 1);
            return null;
          }
          if (call == null) return null;
          const proposed = api.callAssistantTool(eventId, {
            sessionId,
            callId: call.callId,
            name: call.name,
            args: call.args,
          });
          void proposed.finally(() => setToolsAgain((n) => n + 1)).catch(() => undefined);

          return proposed.then((result) =>
            message
              ? { message: messageCardOf(answer, call.callId, result) }
              : { schedule: runCardOf(answer, call.callId, result) },
          );
        },
      },
    );
  };

  const talk: AssistantTalk = {
    conversation,
    typed,
    asking,
    pending,
    elapsed,
    notice,
    again,
    held,
    online,
    full,
    canSend: loaded && askable({ typed, online, pending, notice, again, full }),
    canRetry: loaded && retryable({ typed, online, pending, heldMs: held ? 1 : 0 }),
    type: (text) => talks.type(key, text),
    send: () => {
      if (askable({ typed, online, pending, notice, again, full })) ask(typed.trim());
    },
    ask: (question) => {
      if (loaded && online && pending == null && !full) ask(question);
    },
    retry: () => {
      if (retryable({ typed, online, pending, heldMs: held ? 1 : 0 }) && canAsk(typed))
        ask(typed.trim());
    },
    askAgain: (question) => {
      if (online && !held && pending == null && !full) ask(question, true);
    },
    stop: () => talks.stop(key),
    restart: () => {
      talks.restart(key);
      run.forget();
      setToolsAgain((n) => n + 1);
      seat.toolsAgain();
    },
  };
  const empty = turns.length === 0 && pending == null;
  const schedule: ScheduleAssist | null =
    on && inSchedule
      ? {
          offer,
          chips: empty && offer === 'chips',
          cost: offer === 'chips' && tools != null ? runCostWords(t, tools.drafting) : null,
          run,
        }
      : null;
  const scheduleOnly =
    schedule?.offer === 'questionsOnly' && tools != null
      ? { back: backOnDate(tools.drafting.backOn, new Date()), billing }
      : null;

  const settle = (
    callId: string,
    at: MessageCard['at'],
    spoken: string,
    used: MessageCard['used'] = null,
  ) => {
    updateDraft(callId, (now) => ({ ...now, at, used, armed: false }));
    readOut(spoken);
  };

  const acts = (card: MessageCard): DraftCardActs => ({
    useIt: () => {
      const filled = composedOf(card.proposal);
      if (filled == null) return;
      const link = sharedDraftNow(eventId).composer;
      settle(card.callId, 'opened', t('draftAssist.opened'));
      if (link != null) return link.open(filled);
      waitInMessages(eventId, filled);
      onArea('messages');
    },
    useThis: () => {
      const filled = composedOf(card.proposal);
      const link = sharedDraftNow(eventId).composer;
      if (filled == null || link == null) return;
      link.replace(filled);
      settle(card.callId, 'replaced', t('draftAssist.replaced'), filled);
    },
    keepMine: () => settle(card.callId, 'kept', t('draftAssist.kept')),
    discard: () => settle(card.callId, 'discarded', t('draftAssist.discarded')),
    undo: () => {
      const link = sharedDraftNow(eventId).composer;
      if (link == null || card.at !== 'replaced') return;
      link.undo();
      settle(card.callId, 'card', t('draftAssist.putBack'));
    },
  });

  const chips =
    drafting == null || draftTools == null || !draftTools.tools.includes(MESSAGE_TOOL)
      ? []
      : draftChips({
          manage: true,
          draftingOn: draftTools.drafting.on,
          closed: drafting.closed,
          today: dayIn(new Date(), drafting.timeZone),
          ...firstAndLastDay(drafting),
          notReplied: notReplied.match?.count ?? 0,
        });
  const backOn = drafts && draftTools?.drafting.on === false ? draftTools.drafting.backOn : null;

  const shared: EventAssistantShared = {
    eventId,
    eventName,
    organisationId,
    area,
    shown,
    scope,
    onArea,
    onDates: () => {
      setOpen(false);
      onDates();
    },
    form: formOf(kind),
    open: open && !off && !unavailable,
    setOpen,
    off,
    unavailable,
    questionsOnly: inSchedule
      ? scheduleOnly
      : inSeating && managesSeating
        ? seat.questionsOnly
        : backOn == null
          ? questionsOnly
          : { back: new Date(backOn), billing },
    setQuestionsOnly,
    drafts: drafts
      ? {
          chips,
          cost: draftTools == null ? null : costWords(t, draftTools.drafting),
          ask: (chip) => {
            if (loaded && online && pending == null) ask(chipWords(t, chip), false, MESSAGES);
          },
          typed: typedIn(composed),
          composing: composed != null,
          acts,
        }
      : null,
    talk,
    schedule,
    costChips: on && inBudget,
    seating: seat.assist,
    seats: {
      plan: seat.plan,
      off: seat.off,
      acts: seat.acts,
      people: seat.people,
      review: () => {
        setToCard(true);
        setOpen(true);
      },
      toCard,
      atCard: () => setToCard(false),
    },
  };

  return (
    <AssistantOpener value={opener}>
      <EventAssistantContext value={on ? shared : null}>{children}</EventAssistantContext>
    </AssistantOpener>
  );
}
