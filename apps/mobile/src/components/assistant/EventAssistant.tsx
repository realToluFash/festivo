import type { AssistantTools } from '@soirely/api-client';
import {
  type AnswerLinkScope,
  type Notice,
  askable,
  canAsk,
  connection,
  isFull,
  retryable,
} from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { config } from '../../config.ts';
import { keptConversation, talks } from '../../kit/assistantStore.ts';
import {
  ASSISTANT_CONTEXT,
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
  RUN_TOOL,
  SCHEDULE_CONTEXT,
  backOnDate,
  costWords,
  landedWords,
  offerOf,
  runCardOf,
  scheduleResources,
} from '../../kit/runningOrderDraft.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { readOut } from '../ReadOut.tsx';
import type { QuestionsOnlyState } from './QuestionsOnly.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { type RunningOrder, useRunningOrder } from './useRunningOrder.ts';

export interface AssistantTalk {
  conversation: RunConversation;
  typed: string;
  /** The turn in progress, Working or writing. */
  asking: Asking | null;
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
  readsGuests,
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
  readsSchedule: boolean;
  managesSchedule: boolean;
  /** billing.manage in the event's organisation. */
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
  const key = conversationKey(userId, eventId);
  const talkNow = useSyncExternalStore(
    useCallback((listener: () => void) => talks.subscribe(key, listener), [key]),
    () => talks.talk(key),
  );
  const { conversation, asking, typed, notice } = talkNow;
  const pending = asking?.question ?? null;
  const [elapsed, setElapsed] = useState(0);
  const [heldNow, setHeldNow] = useState(Date.now);
  const online = useOnline();
  const turns = conversation.turns;
  const full = isFull(turns);
  const held = talkNow.heldUntil > heldNow;
  const loaded = talks.loaded(key);
  const inSchedule = area === 'schedule';
  const [tools, setTools] = useState<AssistantTools | null>(null);
  const [toolsAgain, setToolsAgain] = useState(0);
  const setConversation = useCallback(
    (change: RunConversation | ((now: RunConversation) => RunConversation)) =>
      talks.update(key, typeof change === 'function' ? change : () => change),
    [key],
  );
  const run = useRunningOrder({ eventId, conversation, setConversation });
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

  useEffect(
    () =>
      talks.watch(key, (end) => {
        if (end.kind === 'answered') {
          readOut(
            end.turn.schedule == null
              ? spokenAnswer(end.turn, scope, {
                  unseen: t('assistant.unseen'),
                  lookedAt: t('assistant.lookedAt'),
                  nothing: t('assistant.lookedAtNothing'),
                })
              : landedWords(t, end.turn.schedule),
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

  const ask = (question: string, keepTyped = false) => {
    const drafts = inSchedule && managesSchedule;
    talks.ask(
      key,
      question,
      ({ messages, sessionId }, onText, signal) =>
        api.streamAssistant(
          eventId,
          {
            context: inSchedule ? SCHEDULE_CONTEXT : ASSISTANT_CONTEXT,
            messages,
            resources: inSchedule
              ? scheduleResources(eventId, readsSchedule)
              : [
                  `soirely://events/${eventId}`,
                  ...(readsGuests ? [`soirely://events/${eventId}/guests`] : []),
                ],
            sessionId,
          },
          onText,
          signal,
        ),
      {
        keepTyped,
        follow: (answer, sessionId) => {
          const call = answer.toolCall;
          if (!drafts) return null;
          if (call?.name !== RUN_TOOL) {
            setToolsAgain((n) => n + 1);
            return null;
          }
          const proposed = api.callAssistantTool(eventId, {
            sessionId,
            callId: call.callId,
            name: call.name,
            args: call.args,
          });
          void proposed.finally(() => setToolsAgain((n) => n + 1)).catch(() => undefined);

          return proposed.then((result) => ({
            schedule: runCardOf(answer, call.callId, result),
          }));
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
    held,
    online,
    full,
    canSend: loaded && askable({ typed, online, pending, notice, full }),
    canRetry: loaded && retryable({ typed, online, pending, heldMs: held ? 1 : 0 }),
    type: (text) => talks.type(key, text),
    send: () => {
      if (askable({ typed, online, pending, notice, full })) ask(typed.trim());
    },
    ask: (question) => {
      if (loaded && online && pending == null && !full) ask(question);
    },
    retry: () => {
      if (retryable({ typed, online, pending, heldMs: held ? 1 : 0 }) && canAsk(typed))
        ask(typed.trim());
    },
    askAgain: (question) => {
      if (online && pending == null && !full) ask(question, true);
    },
    stop: () => talks.stop(key),
    restart: () => {
      talks.restart(key);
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
          cost: offer === 'chips' && tools != null ? costWords(t, tools.drafting) : null,
          run,
        }
      : null;
  const scheduleOnly =
    schedule?.offer === 'questionsOnly' && tools != null
      ? { back: backOnDate(tools.drafting.backOn, new Date()), billing }
      : null;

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
    questionsOnly: inSchedule ? scheduleOnly : questionsOnly,
    setQuestionsOnly,
    talk,
    schedule,
  };

  return (
    <AssistantOpener value={opener}>
      <EventAssistantContext value={on ? shared : null}>{children}</EventAssistantContext>
    </AssistantOpener>
  );
}
