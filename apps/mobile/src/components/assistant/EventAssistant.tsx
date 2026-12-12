import {
  type AnswerLinkScope,
  type Conversation,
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
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { config } from '../../config.ts';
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
import { useLayout } from '../../layout/useLayout.ts';
import { readOut } from '../ReadOut.tsx';
import type { QuestionsOnlyState } from './QuestionsOnly.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';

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
  talk: AssistantTalk;
}

export const FOCUS_AFTER_MS = 250;

/** Closing, whichever way, gives the screen reader back to the Assistant button. */
export function backToOpener(opener: RefObject<ViewInstance | null> | null): void {
  setTimeout(() => moveScreenReaderFocus(opener?.current ?? null), FOCUS_AFTER_MS);
}

const EventAssistantContext = createContext<EventAssistantShared | null>(null);

/** The Assistant button, which closing gives the screen reader back to. */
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

  const ask = useCallback(
    (question: string) => {
      const { sessionId } = conversation;
      setPending(question);
      setTyped('');
      setNotice(null);
      setElapsed(0);
      api
        .askAssistant(eventId, {
          context: ASSISTANT_CONTEXT,
          messages: messagesOf(conversation.turns, question),
          resources: [
            `soirely://events/${eventId}`,
            ...(readsGuests ? [`soirely://events/${eventId}/guests`] : []),
          ],
          sessionId,
        })
        .then(
          (answer) => {
            if (!live.current || session.current !== sessionId) return;
            const turn = turnOf(question, answer);
            setConversation((now) =>
              now.sessionId === sessionId ? { ...now, turns: [...now.turns, turn] } : now,
            );
            setPending(null);
            setElapsed(0);
            readOut(
              spokenAnswer(turn, scope, {
                unseen: t('assistant.unseen'),
                lookedAt: t('assistant.lookedAt'),
                nothing: t('assistant.lookedAtNothing'),
              }),
            );
          },
          (error: unknown) => {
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
          },
        );
    },
    [conversation, eventId, readsGuests, scope, t],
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
    },
  };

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
    questionsOnly,
    setQuestionsOnly,
    talk,
  };

  return (
    <AssistantOpener value={opener}>
      <EventAssistantContext value={on ? shared : null}>{children}</EventAssistantContext>
    </AssistantOpener>
  );
}
