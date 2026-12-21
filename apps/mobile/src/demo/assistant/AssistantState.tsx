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
import type { ViewInstance } from 'react-native';

import type { AreaKey } from '../events/EventsSample.ts';

import { readOut } from '../../components/ReadOut.tsx';
import { layoutOf } from '../../components/settingsShell.ts';
import { useLayout } from '../../layout/useLayout.ts';
import type { Ask } from '../messages/CheckWaits.ts';
import { useOwnerAsk } from '../messages/useOwnerAsk.ts';

import {
  AA,
  ANSWER_AFTER_S,
  ANSWERED,
  CUT_WORDS,
  FRAGMENT_MS,
  FRAGMENT_WORDS,
  type FrameIn,
  ISSUED,
  type Notice,
  type Outcome,
  RETRY_AFTER_S,
  type Start,
  TURN_OF,
  type Turn,
  againOffered,
  askable,
  budgetTurnOf,
  endedAt,
  isFull,
  nextOutcome,
  noticeLine,
  offersTryAgain,
  partOf,
  retryLeft,
  spokenAtEnd,
  wordsIn,
} from './assistantModel.ts';
import { overviewTurnOf } from './overviewAsk.ts';

export interface Assistant {
  open: boolean;
  /** The title rows' language in the demo's compared states, and so Assistant's word (sc-3983). */
  titleIn: FrameIn;
  /** The input's prompt in French in the demo's long-prompt state (sc-3983, #176827). */
  promptIn: 'en' | 'fr';
  /** The knows line's event name where the demo overrides it (sc-178918, #178945). */
  eventName: string | null;
  /** A phone tab root's ‹: Overview, as the product has it today, or the opener's (sc-3983, Clarified 18 Dec). */
  tabBack: 'opener' | 'overview';
  off: boolean;
  unavailable: boolean;
  turns: readonly Turn[];
  typed: string;
  pending: string | null;
  /** sc-3988: the answer so far while it is written, null while Working or once it ends. */
  written: Turn | null;
  elapsed: number;
  notice: Notice | null;
  retryFor: number;
  offline: boolean;
  full: boolean;
  questionsOnly: null | { canBuy: boolean; ask: Ask };
  costChips: boolean;
  outcome: Outcome;
  canSend: boolean;
  askable: (question: string) => boolean;
  tryAgain: boolean;
  /** Whether the turn at this index offers Try again after it was cut off (sc-3988). */
  againAt: (at: number) => boolean;
  setOpen: (open: boolean) => void;
  type: (text: string) => void;
  /** Each question carries the area it is asked in, so an area's own answers (Overview's, sc-147479) never reach another; none is asked off the areas, as on New event. */
  send: (area: AreaKey) => void;
  ask: (question: string, area?: AreaKey) => void;
  retry: (area: AreaKey) => void;
  stop: () => void;
  askAgain: (question: string, area: AreaKey) => void;
  restart: () => void;
  askOwner: () => void;
  setOffline: (offline: boolean) => void;
  cycleOutcome: () => void;
}

const AssistantAt = createContext<Assistant | null>(null);
const OpenerAt = createContext<RefObject<ViewInstance | null> | null>(null);
const OwnerSentAt = createContext<RefObject<ViewInstance | null> | null>(null);

interface Held {
  value: Assistant;
  opener: RefObject<ViewInstance | null>;
  sentRef: RefObject<ViewInstance | null>;
}

const HeldAt = createContext<Held | null>(null);

function Shown({ held, children }: { held: Held; children: ReactNode }) {
  return (
    <OpenerAt.Provider value={held.opener}>
      <OwnerSentAt.Provider value={held.sentRef}>
        <AssistantAt.Provider value={held.value}>{children}</AssistantAt.Provider>
      </OwnerSentAt.Provider>
    </OpenerAt.Provider>
  );
}

/** The header's button, where the screen reader goes back to once the assistant closes. */
export function useAssistantOpener(): RefObject<ViewInstance | null> | null {
  return useContext(OpenerAt);
}

/** Ask an owner's sent line, where the screen reader goes once the ask is sent. */
export function useOwnerSentRef(): RefObject<ViewInstance | null> | null {
  return useContext(OwnerSentAt);
}

/** Outside a provider there is no assistant: every other demo's event areas draw as before. */
export function useAssistant(): Assistant | null {
  return useContext(AssistantAt);
}

/** One conversation for the event, held above the areas, so closing, moving between areas and turning the tablet keep it, and the question being typed. */
/** `landscapeOnly` keeps its state through a turn of the iPad and shows it only on its side, so the phone and the upright iPad stay as they were (sc-199588). */
export function AssistantProvider({
  start,
  landscapeOnly = false,
  children,
}: {
  start: Start;
  landscapeOnly?: boolean;
  children: ReactNode;
}) {
  const layout = layoutOf(useLayout().kind);
  const hidden = landscapeOnly && layout !== 'landscape';
  const [open, setOpen] = useState(start.open);
  const [unavailable, setUnavailable] = useState(start.unavailable);
  const [turns, setTurns] = useState(start.turns);
  const [typed, setTyped] = useState(start.typed);
  const [pending, setPending] = useState(start.pending);
  const [askedIn, setAskedIn] = useState<AreaKey | null>(start.area);
  const [elapsed, setElapsed] = useState(start.working ?? 0);
  const [writing, setWriting] = useState(start.writing);
  const [source, setSource] = useState<Turn | null>(
    start.writing == null || start.pending == null
      ? null
      : { ...ANSWERED, question: start.pending },
  );
  const [cutAt, setCutAt] = useState<number | null>(null);
  const [frozen, setFrozen] = useState(start.working != null);
  const [notice, setNotice] = useState(start.notice);
  const [retryFor, setRetryFor] = useState(start.notice === 'busy429' ? RETRY_AFTER_S : 0);
  const [offline, setOffline] = useState(start.offline);
  const [messages, setMessages] = useState(start.messages);
  const owner = useOwnerAsk(start.questionsOnly?.asked === true ? 'sent' : 'ready');
  const [outcome, setOutcome] = useState<Outcome>('answered');
  const opener = useRef<ViewInstance>(null);
  const full = isFull(messages);

  const finish = useCallback((turn: Turn) => {
    setTurns((now) => [...now, turn]);
    if (turn.blocks.length > 0) setMessages((now) => now + 1);
    readOut(spokenAtEnd(turn, ISSUED));
    setPending(null);
    setWriting(null);
    setSource(null);
    setCutAt(null);
    setElapsed(0);
  }, []);

  const resolve = useEffectEvent((question: string) => {
    const turn =
      budgetTurnOf(question, start) ??
      overviewTurnOf(question, start.overview, askedIn) ??
      TURN_OF[outcome];
    if (turn != null) {
      setSource({ ...turn, question });
      setWriting(FRAGMENT_WORDS);
      setCutAt(outcome === 'cutOff' ? CUT_WORDS : null);
      return;
    }
    setPending(null);
    setElapsed(0);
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
    if (pending == null || frozen || writing != null) return undefined;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => resolve(pending), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [pending, frozen, writing]);

  const ended = useEffectEvent((turn: Turn) => finish(turn));

  /** A turn's fragments, counted here rather than from render, so a tick never lands on a stale count. A new turn always starts at its first fragment. */
  useEffect(() => {
    if (source == null || frozen) return undefined;
    let count = FRAGMENT_WORDS;
    const tick = setInterval(() => {
      count += FRAGMENT_WORDS;
      const cut = cutAt != null && count >= cutAt ? cutAt : null;
      if (cut == null && count < wordsIn(source)) {
        setWriting(count);
        return;
      }
      clearInterval(tick);
      ended(cut == null ? source : endedAt(source, cut, 'cutOff'));
    }, FRAGMENT_MS);

    return () => clearInterval(tick);
  }, [source, frozen, cutAt]);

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
    const begin = (question: string, area: AreaKey | null) => {
      setAskedIn(area);
      setFrozen(false);
      setNotice(null);
      setPending(question);
      setElapsed(0);
      setMessages((now) => now + 1);
    };
    const written =
      source == null || writing == null || writing <= 0 ? null : partOf(source, writing);

    return {
      open,
      titleIn: start.titleIn,
      promptIn: start.promptIn,
      eventName: start.eventName,
      tabBack: start.tabBack,
      off: start.off,
      unavailable,
      turns,
      typed,
      pending,
      written,
      elapsed,
      notice,
      retryFor,
      offline,
      full,
      questionsOnly:
        start.questionsOnly == null ? null : { canBuy: start.questionsOnly.canBuy, ask: owner.ask },
      costChips: start.budget?.seesBudget === true,
      outcome,
      canSend: askable({ typed, offline, pending, notice, full }),
      askable: (question) => askable({ typed: question, offline, pending, notice, full }),
      tryAgain: offersTryAgain(notice, offline),
      againAt: (at) => againOffered(turns, at, pending, full),
      setOpen,
      type: (text) => {
        setTyped(text);
        if (notice === 'refused') setNotice(null);
      },
      send: (area) => {
        if (!askable({ typed, offline, pending, notice, full })) return;
        begin(typed.trim(), area);
        setTyped('');
      },
      ask: (question, area) => {
        if (!askable({ typed: question, offline, pending, notice, full })) return;
        begin(question, area ?? null);
      },
      retry: (area) => {
        if (retryFor > 0 || offline || !offersTryAgain(notice, offline)) return;
        begin(typed.trim(), area);
        setTyped('');
      },
      stop: () => {
        if (pending == null) return;
        finish(
          endedAt(
            source ?? { question: pending, blocks: [], lookedAt: [] },
            writing ?? 0,
            'stopped',
          ),
        );
      },
      askAgain: (question, area) => {
        if (offline || full || pending != null) return;
        begin(question, area);
      },
      restart: () => {
        setFrozen(false);
        setWriting(null);
        setSource(null);
        setCutAt(null);
        setTurns([]);
        setMessages(0);
        setPending(null);
        setNotice(null);
        setTyped('');
        setRetryFor(0);
      },
      askOwner: owner.onAsk,
      setOffline,
      cycleOutcome: () => setOutcome(nextOutcome),
    };
  }, [
    open,
    start.titleIn,
    start.promptIn,
    start.eventName,
    start.tabBack,
    start.off,
    start.questionsOnly,
    start.budget,
    unavailable,
    turns,
    typed,
    pending,
    writing,
    source,
    finish,
    elapsed,
    notice,
    retryFor,
    offline,
    full,
    owner.ask,
    owner.onAsk,
    outcome,
  ]);

  const held = useMemo<Held>(
    () => ({ value, opener, sentRef: owner.sentRef }),
    [value, owner.sentRef],
  );

  return (
    <HeldAt.Provider value={held}>
      <OpenerAt.Provider value={hidden ? null : opener}>
        <OwnerSentAt.Provider value={hidden ? null : owner.sentRef}>
          <AssistantAt.Provider value={hidden ? null : value}>{children}</AssistantAt.Provider>
        </OwnerSentAt.Provider>
      </OpenerAt.Provider>
    </HeldAt.Provider>
  );
}

/** An area whose own top carries Assistant in every layout shows the event's one, even where the event holds it out of sight, so turning the iPad keeps the conversation (sc-199588); outside any, it holds its own from `start`. */
export function AreaAssistant({ start, children }: { start: Start | null; children: ReactNode }) {
  const held = useContext(HeldAt);

  if (start == null) return children;
  if (held != null) return <Shown held={held}>{children}</Shown>;
  return <AssistantProvider start={start}>{children}</AssistantProvider>;
}
