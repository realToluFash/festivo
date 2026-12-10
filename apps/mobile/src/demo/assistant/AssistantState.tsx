import {
  type ReactNode,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ViewInstance } from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';

import {
  AA,
  ANSWER_AFTER_S,
  ISSUED,
  type Notice,
  type Outcome,
  RETRY_AFTER_S,
  type Start,
  TURN_OF,
  type Turn,
  askable,
  isFull,
  nextOutcome,
  noticeLine,
  offersTryAgain,
  retryLeft,
  spokenOf,
} from './assistantModel.ts';

export interface Assistant {
  open: boolean;
  off: boolean;
  unavailable: boolean;
  turns: readonly Turn[];
  typed: string;
  pending: string | null;
  elapsed: number;
  notice: Notice | null;
  retryFor: number;
  offline: boolean;
  full: boolean;
  questionsOnly: null | { canBuy: boolean; asked: boolean };
  outcome: Outcome;
  canSend: boolean;
  tryAgain: boolean;
  setOpen: (open: boolean) => void;
  type: (text: string) => void;
  send: () => void;
  retry: () => void;
  restart: () => void;
  askOwner: () => void;
  setOffline: (offline: boolean) => void;
  cycleOutcome: () => void;
}

const AssistantAt = createContext<Assistant | null>(null);
const OpenerAt = createContext<RefObject<ViewInstance | null> | null>(null);

/** The header's button, where the screen reader goes back to once the assistant closes. */
export function useAssistantOpener(): RefObject<ViewInstance | null> | null {
  return useContext(OpenerAt);
}

/** Outside a provider there is no assistant: every other demo's event areas draw as before. */
export function useAssistant(): Assistant | null {
  return useContext(AssistantAt);
}

/** One conversation for the event, held above the areas, so closing, moving between areas and turning the tablet keep it, and the question being typed. */
export function AssistantProvider({ start, children }: { start: Start; children: ReactNode }) {
  const [open, setOpen] = useState(start.open);
  const [unavailable, setUnavailable] = useState(start.unavailable);
  const [turns, setTurns] = useState(start.turns);
  const [typed, setTyped] = useState(start.typed);
  const [pending, setPending] = useState(start.pending);
  const [elapsed, setElapsed] = useState(start.working ?? 0);
  const [frozen, setFrozen] = useState(start.working != null);
  const [notice, setNotice] = useState(start.notice);
  const [retryFor, setRetryFor] = useState(start.notice === 'busy429' ? RETRY_AFTER_S : 0);
  const [offline, setOffline] = useState(start.offline);
  const [messages, setMessages] = useState(start.messages);
  const [asked, setAsked] = useState(start.questionsOnly?.asked ?? false);
  const [outcome, setOutcome] = useState<Outcome>('answered');
  const opener = useRef<ViewInstance>(null);
  const full = isFull(messages);

  const resolve = useEffectEvent((question: string) => {
    const turn = TURN_OF[outcome];
    setPending(null);
    setElapsed(0);
    if (turn != null) {
      const answered = { ...turn, question };
      setTurns((now) => [...now, answered]);
      setMessages((now) => now + 1);
      readOut(spokenOf(answered, ISSUED));
      return;
    }
    setTyped(question);
    setMessages((now) => now - 1);
    if (outcome === 'unavailable') {
      setNotice('unavailable');
      setUnavailable(true);
      return;
    }
    const next: Notice =
      outcome === 'refused' || outcome === 'failed' || outcome === 'busy429' ? outcome : 'busy';
    setNotice(next);
    setRetryFor(next === 'busy429' ? RETRY_AFTER_S : 0);
  });

  useEffect(() => {
    if (pending == null || frozen) return undefined;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => resolve(pending), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [pending, frozen]);

  useEffect(() => {
    if (retryFor <= 0) return undefined;
    const tick = setInterval(() => setRetryFor((left) => retryLeft(left, 1)), 1000);

    return () => clearInterval(tick);
  }, [retryFor]);

  const said = noticeLine(notice, offline) ?? (full ? AA.full : null);
  useEffect(() => {
    if (said == null) return undefined;
    return readOut(said);
  }, [said]);

  const value = useMemo<Assistant>(() => {
    const begin = (question: string) => {
      setFrozen(false);
      setNotice(null);
      setPending(question);
      setElapsed(0);
      setMessages((now) => now + 1);
    };

    return {
      open,
      off: start.off,
      unavailable,
      turns,
      typed,
      pending,
      elapsed,
      notice,
      retryFor,
      offline,
      full,
      questionsOnly: start.questionsOnly == null ? null : { ...start.questionsOnly, asked },
      outcome,
      canSend: askable({ typed, offline, pending, notice, full }),
      tryAgain: offersTryAgain(notice, offline),
      setOpen,
      type: (text) => {
        setTyped(text);
        if (notice === 'refused') setNotice(null);
      },
      send: () => {
        if (!askable({ typed, offline, pending, notice, full })) return;
        begin(typed.trim());
        setTyped('');
      },
      retry: () => {
        if (retryFor > 0 || offline || !offersTryAgain(notice, offline)) return;
        begin(typed.trim());
        setTyped('');
      },
      restart: () => {
        setFrozen(false);
        setTurns([]);
        setMessages(0);
        setPending(null);
        setNotice(null);
        setTyped('');
        setRetryFor(0);
      },
      askOwner: () => setAsked(true),
      setOffline,
      cycleOutcome: () => setOutcome(nextOutcome),
    };
  }, [
    open,
    start.off,
    start.questionsOnly,
    unavailable,
    turns,
    typed,
    pending,
    elapsed,
    notice,
    retryFor,
    offline,
    full,
    asked,
    outcome,
  ]);

  return (
    <OpenerAt.Provider value={opener}>
      <AssistantAt.Provider value={value}>{children}</AssistantAt.Provider>
    </OpenerAt.Provider>
  );
}
