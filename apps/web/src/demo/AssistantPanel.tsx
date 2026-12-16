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
} from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { areaPath } from './handoff.ts';
import { usePhoneBar } from './phoneBar.ts';
import {
  ANSWERED,
  ANSWER_AFTER_S,
  AW,
  type Block,
  CUT_WORDS,
  DRAFTS_BACK,
  FRAGMENT_MS,
  FRAGMENT_WORDS,
  ISSUED,
  OUTCOMES,
  OUTCOME_NAMES,
  type Outcome,
  type Part,
  RETRY_AFTER_S,
  SAMPLE_TODAY,
  type Start,
  TURN_OF,
  type Turn,
  canAsk,
  endedAt,
  guestWords,
  isFull,
  lookedAt,
  partOf,
  retryLeft,
  spokenAtEnd,
  untilWords,
  wordsIn,
  workingLine,
} from './assistantPanel.ts';
import './assistantPanel.css';

const LOCALE = 'en-GB';

interface Panel {
  start: Start;
  eventId: string;
  eventName: string;
  areaName: string;
  tell: Tell;
  inert?: boolean;
}

interface Shared {
  open: boolean;
  off: boolean;
  unavailable: boolean;
  panelId: string;
  returnTo: HTMLElement | null;
  setReturnTo: (returnTo: HTMLElement | null) => void;
  setOpen: (open: boolean) => void;
  setUnavailable: (unavailable: boolean) => void;
}

const AssistantContext = createContext<Shared | null>(null);

/** sc-3982: one panel for every event area. Holds whether it is open, so the area's header button and the panel beside the area agree. */
export function AssistantProvider({ start, children }: { start: Start; children: ReactNode }) {
  const [open, setOpen] = useState(start.open);
  const [unavailable, setUnavailable] = useState(start.unavailable);
  const [returnTo, setReturnTo] = useState<HTMLElement | null>(null);
  const panelId = useId();
  const shared = useMemo(
    () => ({
      open,
      off: start.off,
      unavailable,
      panelId,
      returnTo,
      setReturnTo,
      setOpen,
      setUnavailable,
    }),
    [open, start.off, unavailable, panelId, returnTo],
  );

  return <AssistantContext value={shared}>{children}</AssistantContext>;
}

/** The panel's open state, for a flow's own panel body (sc-3993, sc-3994) beside the area's button. */
export function useAssistantShared(): Shared | null {
  return useContext(AssistantContext);
}

export function Sparkle({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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

/** sc-3988: Stop's square, filled on the button and an outline on a Stopped turn, so the mark never reads as a control. */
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

/** The words an Assistant button says, as the product has them in another language (`?locale=`). */
export interface AssistantWords {
  assistant: string;
  unavailable: string;
}

/** The area header's Assistant button: in the tab order, never a keyboard shortcut (Decided, 21 Oct). Off shows none; Unavailable shows it disabled with its line. Outside a provider, nothing. Its word is a span of its own so a row without room for it can show the sparkle alone, still named Assistant (sc-162660). */
export function AssistantButton({
  words = AW,
  inBar = false,
}: {
  words?: AssistantWords;
  /** sc-160238: at 640 px and under the product's phone bar carries Assistant, so the page's own top shows none. */
  inBar?: boolean;
}) {
  const shared = useContext(AssistantContext);
  const lineId = useId();
  const bar = usePhoneBar();

  if (shared == null || shared.off || bar !== inBar) return null;
  const { open, unavailable, panelId, setReturnTo, setOpen } = shared;

  if (unavailable)
    return (
      <div className="ap-button-row">
        <p id={lineId} className="ap-button-line" tabIndex={-1} ref={setReturnTo}>
          {words.unavailable}
        </p>
        <button type="button" className="ap-button" disabled aria-describedby={lineId}>
          <Sparkle />
          <span className="ap-button-word">{words.assistant}</span>
        </button>
      </div>
    );

  return (
    <button
      type="button"
      className="ap-button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      ref={setReturnTo}
      onClick={() => setOpen(!open)}
    >
      <Sparkle />
      <span className="ap-button-word">{words.assistant}</span>
    </button>
  );
}

function PartView({ part, eventId }: { part: Part; eventId: string }) {
  if (part.kind === 'text') return part.text;
  if (part.kind === 'guest') {
    const name = guestWords(part.ref, ISSUED);

    return <span className={name === AW.unseen ? 'ap-unseen' : 'ap-guest'}>{name}</span>;
  }

  return (
    <Link className="ap-link" to={areaPath(eventId, part.area)}>
      {part.text}
    </Link>
  );
}

function BlockView({ block, eventId }: { block: Block; eventId: string }) {
  if (block.kind === 'para')
    return (
      <p>
        {block.parts.map((part, at) => (
          <PartView key={at} part={part} eventId={eventId} />
        ))}
      </p>
    );

  return (
    <ul>
      {block.items.map((item, at) => (
        <li key={at}>
          {item.map((part, n) => (
            <PartView key={n} part={part} eventId={eventId} />
          ))}
        </li>
      ))}
    </ul>
  );
}

function TurnView({
  turn,
  eventId,
  again,
}: {
  turn: Turn;
  eventId: string;
  again: { ask: () => void; heldBy: string | null } | null;
}) {
  return (
    <li className="ap-turn">
      <p className="ap-question">
        <span className="visually-hidden">{AW.you}: </span>
        {turn.question}
      </p>
      <div className="ap-answer">
        {turn.blocks.length > 0 && <span className="visually-hidden">{AW.answer}: </span>}
        {turn.blocks.map((block, at) => (
          <BlockView key={at} block={block} eventId={eventId} />
        ))}
        {turn.end === 'stopped' && (
          <p className="ap-ended">
            <StopSquare filled={false} />
            {AW.stopped}
          </p>
        )}
        {turn.end === 'cutOff' && (
          <div className="ap-cut">
            <Glyph name="alert" size={18} weight={2.2} />
            <p>{AW.cutOff}</p>
            {again != null && (
              <button
                type="button"
                className="ap-pill is-secondary"
                disabled={again.heldBy != null}
                aria-describedby={again.heldBy ?? undefined}
                onClick={again.ask}
              >
                {AW.tryAgain}
              </button>
            )}
          </div>
        )}
        {turn.end == null && (
          <p className="ap-looked">
            <span className="ap-looked-label">{AW.lookedAt}</span>{' '}
            {lookedAt(turn.lookedAt).map((label, at) => (
              <span key={label}>
                {at > 0 && <span aria-hidden="true">{'\u00a0· '}</span>}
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

interface Frame {
  eventName: string;
  areaName: string;
  inert: boolean;
  /** Start again in the header, while there is a conversation to clear. */
  restart: (() => void) | null;
  /** What takes focus each time the panel opens. */
  focusOnOpen: () => HTMLElement | null;
  spoken: string;
  body: ReactNode;
  foot: ReactNode;
}

/** sc-3982's panel around any body: its header, AI line, live region, close and Escape returning focus to the button, and focus on open. sc-3992's Overview answers render in it too. */
export function AssistantFrame({
  eventName,
  areaName,
  inert,
  restart,
  focusOnOpen,
  spoken,
  body,
  foot,
}: Frame) {
  const shared = useContext(AssistantContext);
  const aside = useRef<HTMLElement>(null);
  const titleId = useId();
  const open = shared?.open ?? false;

  const close = useCallback(() => {
    flushSync(() => shared?.setOpen(false));
    shared?.returnTo?.focus();
  }, [shared]);

  const focusFirst = useEffectEvent(() => focusOnOpen()?.focus());

  useEffect(() => {
    if (open) focusFirst();
  }, [open]);

  const escape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape' || !(event.target instanceof Node)) return;
    if (!(aside.current?.contains(event.target) ?? false)) return;
    event.preventDefault();
    close();
  });

  useEffect(() => {
    if (!open) return;
    document.addEventListener('keydown', escape);

    return () => document.removeEventListener('keydown', escape);
  }, [open]);

  if (shared == null || !open) return null;

  return (
    <aside id={shared.panelId} className="ap" aria-labelledby={titleId} inert={inert} ref={aside}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <Sparkle size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {AW.assistant}
          </h2>
          <p className="ap-knows">{AW.knows(eventName, areaName)}</p>
        </div>
        {restart != null && (
          <button type="button" className="ap-text" onClick={restart}>
            {AW.startAgain}
          </button>
        )}
        <button type="button" className="ap-close" aria-label={AW.close} onClick={close}>
          <Glyph name="clear" size={20} weight={2.2} />
        </button>
      </header>
      <div className="ap-body">
        <p className="ap-ai">
          <Glyph name="info" size={18} weight={2.2} />
          <span>{AW.aiLine}</span>
        </p>
        {body}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {spoken}
      </p>
      <footer className="ap-foot">{foot}</footer>
    </aside>
  );
}

/** The panel beside the area: a labelled complementary region, not a dialog, the area still usable beside it and nothing dimmed. */
/** sc-3982's Questions only box, shared by every area's panel: billing.manage buys credits, anyone else asks an owner. */
export function QuestionsOnly({
  canBuy,
  asked,
  ask,
  tell,
}: {
  canBuy: boolean;
  asked: boolean;
  ask: () => void;
  tell: Tell;
}) {
  return (
    <div className="ap-credits">
      <p>{AW.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE))}</p>
      {canBuy ? (
        <button
          type="button"
          className="ap-pill is-secondary"
          onClick={() => tell('Plan and billing has its own design.')}
        >
          {AW.addCredits}
        </button>
      ) : asked ? (
        <p className="ap-sent" role="status">
          <Glyph name="tick" size={18} weight={2.4} />
          <span>{AW.ownerSent(1)}</span>
        </p>
      ) : (
        <button type="button" className="ap-pill is-secondary" onClick={ask}>
          {AW.askOwner}
        </button>
      )}
    </div>
  );
}

export function AssistantAside({
  start,
  eventId,
  eventName,
  areaName,
  tell,
  inert = false,
}: Panel) {
  const shared = useContext(AssistantContext);
  const [turns, setTurns] = useState(start.turns);
  const [typed, setTyped] = useState(start.typed);
  const [pending, setPending] = useState(start.pending);
  const [elapsed, setElapsed] = useState(start.working ?? 0);
  const [writing, setWriting] = useState(start.writing);
  const [source, setSource] = useState<Turn | null>(
    start.writing == null || start.pending == null
      ? null
      : { ...ANSWERED, question: start.pending },
  );
  const [cutAt, setCutAt] = useState<number | null>(null);
  const [notice, setNotice] = useState(start.notice);
  const [retryFor, setRetryFor] = useState(start.notice === 'busy429' ? RETRY_AFTER_S : 0);
  const [offline, setOffline] = useState(start.offline);
  const [messages, setMessages] = useState(start.messages);
  const [asked, setAsked] = useState(start.questionsOnly?.asked ?? false);
  const [outcome, setOutcome] = useState<Outcome>('answered');
  const [spoken, setSpoken] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const startAgain = useRef<HTMLButtonElement>(null);
  const talk = useRef<HTMLOListElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const noticeId = useId();
  const [frozen, setFrozen] = useState(start.working != null);
  const open = shared?.open ?? false;
  const full = isFull(messages);

  useEffect(() => {
    talk.current?.lastElementChild?.scrollIntoView?.({ block: 'end' });
  }, [open, turns, pending, notice, writing]);

  /** The turn is over and Stop goes: if it held focus, the input takes it rather than the page. */
  const settle = () => {
    if (document.activeElement === stopButton.current) input.current?.focus();
    setPending(null);
    setWriting(null);
    setSource(null);
    setCutAt(null);
    setElapsed(0);
  };

  const finish = (turn: Turn) => {
    setTurns((now) => [...now, turn]);
    if (turn.blocks.length > 0) setMessages((now) => now + 1);
    setSpoken(spokenAtEnd(turn, ISSUED));
    settle();
  };

  const resolve = useEffectEvent((question: string) => {
    const turn = TURN_OF[outcome];

    if (turn != null) {
      setSource({ ...turn, question });
      setWriting(FRAGMENT_WORDS);
      setCutAt(outcome === 'cutOff' ? CUT_WORDS : null);
      return;
    }
    setTyped(question);
    setMessages((now) => now - 1);
    if (outcome === 'unavailable') {
      setNotice('unavailable');
      shared?.setUnavailable(true);
    } else if (outcome === 'refused' || outcome === 'failed') {
      setNotice(outcome);
    } else {
      setNotice(outcome === 'busy429' ? 'busy429' : 'busy');
      setRetryFor(outcome === 'busy429' ? RETRY_AFTER_S : 0);
    }
    setPending(null);
    setElapsed(0);
  });

  useEffect(() => {
    if (pending == null || frozen || writing != null) return;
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
    if (source == null || frozen) return;
    let count = FRAGMENT_WORDS;
    const tick = setInterval(() => {
      count += FRAGMENT_WORDS;
      const cut = cutAt != null && count >= cutAt ? cutAt : null;
      if (cut == null && count < wordsIn(source)) return setWriting(count);
      clearInterval(tick);
      ended(cut == null ? source : endedAt(source, cut, 'cutOff'));
    }, FRAGMENT_MS);

    return () => clearInterval(tick);
  }, [source, frozen, cutAt]);

  useEffect(() => {
    if (retryFor <= 0) return;
    const tick = setInterval(() => setRetryFor((left) => retryLeft(left, 1)), 1000);

    return () => clearInterval(tick);
  }, [retryFor]);

  if (shared == null || !open) return null;

  const busy = notice === 'busy' || notice === 'busy429';
  const again = busy || notice === 'failed';
  const askable =
    canAsk(typed) && !offline && pending == null && !again && notice !== 'unavailable';
  const send = () => {
    if (!askable) return;
    setFrozen(false);
    setPending(typed.trim());
    setTyped('');
    setNotice(null);
    setElapsed(0);
    setMessages((now) => now + 1);
    setSpoken('');
  };
  const retry = () => {
    if (retryFor > 0 || offline) return;
    setFrozen(false);
    setNotice(null);
    setPending(typed.trim());
    setTyped('');
    setElapsed(0);
    setMessages((now) => now + 1);
  };
  const stop = () => {
    if (pending == null) return;
    const asked = source ?? { question: pending, blocks: [], lookedAt: [] };
    input.current?.focus();
    finish(endedAt(asked, writing ?? 0, 'stopped'));
  };
  const askAgain = (question: string) => {
    if (offline || full || pending != null) return;
    setFrozen(false);
    setNotice(null);
    setPending(question);
    setElapsed(0);
    setMessages((now) => now + 1);
    setSpoken('');
    input.current?.focus();
  };
  const restart = () => {
    setFrozen(false);
    setWriting(null);
    setSource(null);
    setCutAt(null);
    setTurns([]);
    setMessages(0);
    setPending(null);
    setNotice(null);
    setTyped('');
    setSpoken('');
    requestAnimationFrame(() => input.current?.focus());
  };
  const working = pending == null || writing != null ? null : workingLine(elapsed, LOCALE);
  const last = turns.length - 1;
  const empty = turns.length === 0 && pending == null;
  const statusLine =
    notice === 'unavailable'
      ? AW.unavailable
      : offline
        ? AW.offline
        : busy
          ? AW.busy
          : notice === 'refused'
            ? AW.refused
            : notice === 'failed'
              ? AW.failed
              : null;

  return (
    <AssistantFrame
      eventName={eventName}
      areaName={areaName}
      inert={inert}
      restart={!empty && !full ? restart : null}
      focusOnOpen={() => (full ? startAgain.current : input.current)}
      spoken={spoken}
      body={
        <>
          {start.questionsOnly == null ? (
            <p className="ap-explains">{AW.explainsOnly}</p>
          ) : (
            <QuestionsOnly
              canBuy={start.questionsOnly.canBuy}
              asked={asked}
              ask={() => setAsked(true)}
              tell={tell}
            />
          )}
          <ol ref={talk} className="ap-talk" aria-label={AW.assistant}>
            {turns.map((turn, at) => (
              <TurnView
                key={at}
                turn={turn}
                eventId={eventId}
                again={
                  at === last && turn.end === 'cutOff' && pending == null && !full
                    ? { ask: () => askAgain(turn.question), heldBy: offline ? noticeId : null }
                    : null
                }
              />
            ))}
            {pending != null && (
              <li className="ap-turn">
                <p className="ap-question">
                  <span className="visually-hidden">{AW.you}: </span>
                  {pending}
                </p>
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
                {source != null && writing != null && writing > 0 && (
                  <div className="ap-answer" aria-busy="true">
                    {partOf(source, writing).blocks.map((block, at) => (
                      <BlockView key={at} block={block} eventId={eventId} />
                    ))}
                  </div>
                )}
              </li>
            )}
          </ol>
        </>
      }
      foot={
        <>
          {full ? (
            <div className="ap-full">
              <p>{AW.full}</p>
              <button
                ref={startAgain}
                type="button"
                className="ap-pill is-primary"
                onClick={restart}
              >
                {AW.startAgain}
              </button>
            </div>
          ) : (
            <>
              {statusLine != null && (
                <div id={noticeId} className="ap-notice" role="status">
                  <Glyph name={offline ? 'slash' : 'alert'} size={18} weight={2.2} />
                  <p>{statusLine}</p>
                  {again && !offline && (
                    <button
                      type="button"
                      className="ap-pill is-secondary"
                      disabled={retryFor > 0}
                      onClick={retry}
                    >
                      {AW.tryAgain}
                    </button>
                  )}
                </div>
              )}
              <form
                className="ap-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  send();
                }}
              >
                <textarea
                  ref={input}
                  className="ap-input"
                  aria-label={AW.input}
                  placeholder={AW.input}
                  rows={2}
                  value={typed}
                  aria-describedby={statusLine != null ? noticeId : undefined}
                  onChange={(event) => {
                    setTyped(event.target.value);
                    if (notice === 'busy' || notice === 'refused' || notice === 'failed')
                      setNotice(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      send();
                    }
                  }}
                />
                {pending == null ? (
                  <button type="submit" className="ap-pill is-primary" disabled={!askable}>
                    {AW.ask}
                  </button>
                ) : (
                  <button
                    ref={stopButton}
                    type="button"
                    className="ap-pill is-secondary ap-stop"
                    onClick={stop}
                  >
                    <StopSquare filled />
                    {AW.stop}
                  </button>
                )}
              </form>
            </>
          )}
          <DemoOnly>
            <label className="ap-demo">
              <span>The next answer</span>
              <select
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as Outcome)}
              >
                {OUTCOMES.map((one) => (
                  <option key={one} value={one}>
                    {OUTCOME_NAMES[one]}
                  </option>
                ))}
              </select>
            </label>
            <label className="ap-demo">
              <input
                type="checkbox"
                checked={offline}
                onChange={(event) => setOffline(event.target.checked)}
              />
              <span>Offline</span>
            </label>
          </DemoOnly>
        </>
      }
    />
  );
}
