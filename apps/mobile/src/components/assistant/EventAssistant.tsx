import {
  type AssistantTools,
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
  askable,
  canAsk,
  connection,
  isFull,
  messagesOf,
  noticeAfterTyping,
  refusalOf,
  retryable,
  turnOf,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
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
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { config } from '../../config.ts';
import { dateLocale } from '../../i18n/index.ts';
import { keepConversation, keptConversation } from '../../kit/assistantStore.ts';
import {
  ASSISTANT_CONTEXT,
  type AssistantForm,
  OFF_CHECK_MS,
  formOf,
  noticeKey,
  spokenAnswer,
} from '../../kit/assistantTalk.ts';
import type { EventPlace } from '../../kit/eventNav.ts';
import {
  type Offer,
  type RunCard,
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
import { chipWords, cardWords, costWords } from './draftWords.ts';
import { sharedDraftNow, useMessageDraftShared, waitInMessages } from './messageDraftStore.ts';
import type { QuestionsOnlyState } from './QuestionsOnly.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { type RunningOrder, useRunningOrder } from './useRunningOrder.ts';

export interface AssistantTurn extends RunTurn {
  /** A drafted message (sc-3994), kept with the conversation on this device. */
  message?: MessageCard;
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
  pending: string | null;
  elapsed: number;
  notice: Notice | null;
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
  scope: AnswerLinkScope<EventPlace>;
  onArea: (area: EventPlace) => void;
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

function freshConversation(): Conversation {
  return { sessionId: randomUUID(), turns: [] };
}

/** One assistant for every area of an event (sc-3983): open or not, Off, Unavailable and the conversation are held here, above the frame, so moving between areas or turning a tablet keeps them. */
export function EventAssistant({
  on,
  eventId,
  eventName,
  organisationId,
  userId,
  area,
  shown,
  onArea,
  readsGuests,
  drafting,
  readsSchedule,
  managesSchedule,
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
  readsGuests: boolean;
  /** On Messages and Overview for a person who holds messages.manage; null elsewhere. */
  drafting: DraftingEvent | null;
  /** Holds billing.manage in the event's organisation: told credits cannot be bought here. */
  readsSchedule: boolean;
  managesSchedule: boolean;
  billing: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [questionsOnly, setQuestionsOnly] = useState<QuestionsOnlyState | null>(null);
  const opener = useRef<ViewInstance>(null);
  const [conversation, setConversation] = useState<Conversation>(freshConversation);
  const [loaded, setLoaded] = useState(false);
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [heldFor, setHeldFor] = useState(0);
  const online = useOnline();
  const live = useRef(true);
  const session = useRef(conversation.sessionId);
  const turns = conversation.turns;
  const full = isFull(turns);
  const drafts = on && drafting != null;
  const [draftTools, setDraftTools] = useState<AssistantTools | null>(null);
  const notReplied = useAudienceMatch(eventId, drafts && open ? NOT_REPLIED : null, online);
  const composer = useMessageDraftShared(drafts ? eventId : null).composer;
  const held = composer?.held ?? null;
  const draft = [...turns].reverse().find((turn) => turn.message != null)?.message ?? null;
  const draftOutcome = draft == null ? null : outcomeOf(draft.at);
  const draftRecording = useRef<string | null>(null);
  const inSchedule = area === 'schedule';
  const [tools, setTools] = useState<AssistantTools | null>(null);
  const [toolsAgain, setToolsAgain] = useState(0);
  const run = useRunningOrder({ eventId, conversation, setConversation });
  const offer = offerOf({ manage: managesSchedule, tools });

  useEffect(() => {
    live.current = true;

    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    if (!on) return undefined;
    let current = true;
    void keptConversation(userId, eventId).then((kept) => {
      if (!current) return;
      if (kept != null) {
        session.current = kept.sessionId;
        setConversation(kept);
      }
      setLoaded(true);
    });

    return () => {
      current = false;
    };
  }, [on, userId, eventId]);

  useEffect(() => {
    session.current = conversation.sessionId;
    if (on && loaded) void keepConversation(userId, eventId, conversation);
  }, [on, userId, eventId, conversation, loaded]);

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

  useEffect(() => {
    if (pending == null) return undefined;
    const started = Date.now();
    const tick = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);

    return () => clearInterval(tick);
  }, [pending]);

  useEffect(() => {
    if (heldFor <= 0) return undefined;
    const lift = setTimeout(() => setHeldFor(0), heldFor);

    return () => clearTimeout(lift);
  }, [heldFor]);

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

  const words = noticeKey(notice, online);
  useEffect(() => {
    if (open && words != null) readOut(t(words));
  }, [open, words, t]);
  useEffect(() => {
    if (open && full) readOut(t('assistant.full'));
  }, [open, full, t]);

  const scope = useMemo(
    (): AnswerLinkScope<EventPlace> => ({ eventId, areas: shown, origin: config.webBaseUrl }),
    [eventId, shown],
  );

  const refused = useCallback((error: unknown, question: string, sessionId: string) => {
    if (!live.current) return;
    setPending(null);
    setElapsed(0);
    const refusal = refusalOf(error);
    if (refusal.kind === 'off') return setOff(true);
    if (refusal.kind === 'unavailable') {
      setOpen(false);
      setUnavailable(true);
      backToOpener(opener);
      return undefined;
    }
    if (session.current !== sessionId) return undefined;
    setTyped(question);
    setNotice(refusal.notice);
    setHeldFor(refusal.holdMs);
    return undefined;
  }, []);

  const ask = useCallback(
    (
      question: string,
      asked: string = inSchedule
        ? SCHEDULE_CONTEXT
        : drafts && area === 'messages'
          ? MESSAGES
          : ASSISTANT_CONTEXT,
    ) => {
      const { sessionId } = conversation;
      const runs = inSchedule && managesSchedule;
      setPending(question);
      setTyped('');
      setNotice(null);
      setElapsed(0);
      const refusedWith = (error: unknown) => refused(error, question, sessionId);
      api
        .askAssistant(eventId, {
          context: asked,
          messages: messagesOf(conversation.turns, question),
          resources:
            asked === MESSAGES
              ? [`soirely://events/${eventId}`]
              : asked === SCHEDULE_CONTEXT
                ? scheduleResources(eventId, readsSchedule)
                : [
                    `soirely://events/${eventId}`,
                    ...(readsGuests ? [`soirely://events/${eventId}/guests`] : []),
                  ],
          sessionId,
        })
        .then((answer) => {
          if (!live.current || session.current !== sessionId) return;
          const land = (cards: { schedule?: RunCard; message?: MessageCard } = {}) => {
            const turn: AssistantTurn = { ...turnOf(question, answer), ...cards };
            setConversation((now) =>
              now.sessionId === sessionId ? { ...now, turns: [...now.turns, turn] } : now,
            );
            setPending(null);
            setElapsed(0);
            readOut(
              cards.schedule != null
                ? landedWords(t, cards.schedule)
                : cards.message != null
                  ? cardWords(t, cards.message, dateLocale())
                  : spokenAnswer(turn, scope, {
                      unseen: t('assistant.unseen'),
                      lookedAt: t('assistant.lookedAt'),
                      nothing: t('assistant.lookedAtNothing'),
                    }),
            );
          };
          const call = answer.toolCall;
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
                  if (!live.current || session.current !== sessionId) return;
                  land({ message: messageCardOf(answer, call.callId, result) });
                },
                (error: unknown) => {
                  setToolsAgain((n) => n + 1);
                  refusedWith(error);
                },
              );
            return;
          }
          if (!runs || call?.name !== RUN_TOOL) {
            if (runs) setToolsAgain((n) => n + 1);
            return land();
          }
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
                if (!live.current || session.current !== sessionId) return;
                land({ schedule: runCardOf(answer, call.callId, result) });
              },
              (error: unknown) => {
                setToolsAgain((n) => n + 1);
                refusedWith(error);
              },
            );
        }, refusedWith);
    },
    [
      area,
      conversation,
      drafts,
      eventId,
      inSchedule,
      managesSchedule,
      readsGuests,
      readsSchedule,
      refused,
      scope,
      t,
      setToolsAgain,
    ],
  );

  const talk: AssistantTalk = {
    conversation,
    typed,
    pending,
    elapsed,
    notice,
    held: heldFor > 0,
    online,
    full,
    canSend: askable({ typed, online, pending, notice, full }),
    canRetry: retryable({ typed, online, pending, heldMs: heldFor }),
    type: (text) => {
      setTyped(text);
      setNotice(noticeAfterTyping(notice));
    },
    send: () => {
      if (askable({ typed, online, pending, notice, full })) ask(typed.trim());
    },
    ask: (question) => {
      if (online && pending == null && !full) ask(question);
    },
    retry: () => {
      if (retryable({ typed, online, pending, heldMs: heldFor }) && canAsk(typed))
        ask(typed.trim());
    },
    restart: () => {
      const fresh = freshConversation();
      session.current = fresh.sessionId;
      setConversation(fresh);
      setPending(null);
      setNotice(null);
      setTyped('');
      setHeldFor(0);
      run.forget();
      setToolsAgain((n) => n + 1);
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
    words: string,
    used: MessageCard['used'] = null,
  ) => {
    updateDraft(callId, (now) => ({ ...now, at, used, armed: false }));
    readOut(words);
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
    form: formOf(kind),
    open: open && !off && !unavailable,
    setOpen,
    off,
    unavailable,
    questionsOnly: inSchedule
      ? scheduleOnly
      : backOn == null
        ? questionsOnly
        : { back: new Date(backOn), billing },
    setQuestionsOnly,
    drafts: drafts
      ? {
          chips,
          cost: draftTools == null ? null : costWords(t, draftTools.drafting),
          ask: (chip) => {
            if (online && pending == null) ask(chipWords(t, chip), MESSAGES);
          },
          typed: typedIn(held),
          composing: held != null,
          acts,
        }
      : null,
    talk,
    schedule,
  };

  return (
    <AssistantOpener value={opener}>
      <EventAssistantContext value={on ? shared : null}>{children}</EventAssistantContext>
    </AssistantOpener>
  );
}
