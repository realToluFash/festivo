import { ApiError, AssistantCutOff } from '@soirely/api-client';
import {
  type AnswerBlock,
  type AnswerLinkScope,
  type AnswerPart,
  answerBlocks,
  answerGuestName,
  answerSpokenText,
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
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { retryAfterMs } from '../../../codeCheck.ts';
import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import type { NavArea } from '../../../components/eventSideAreas.ts';
import { canOn, useSession } from '../../../session.ts';
import {
  type AssistantTurn,
  type Conversation,
  type TurnEnd,
  WORKING_FROM_S,
  durationWords,
  freshConversation,
  isFull,
  keepConversation,
  keptConversation,
  messagesOf,
} from './assistantConversation.ts';
import { eventAreaPath, shownAreas, useShownEvent } from './EventNav.tsx';
import './assistantPanel.css';

/** sc-3991's switch is read again this often, so Off hides the button within a minute without a reload. */
const OFF_CHECK_MS = 45_000;

/** Every area is Explains only until its flow lands (sc-3992 to sc-3996, sc-108). */
const CONTEXT = 'organiser';

type Notice = 'busy' | 'busy429' | 'refused' | 'failed';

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
  const [forEvent, setForEvent] = useState(eventId);
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const panelId = useId();
  const session = useSession();
  const event = useShownEvent(eventId ?? undefined);
  const organisationId = event?.organisationId ?? session.organisation?.id ?? null;

  if (forEvent !== eventId) {
    setForEvent(eventId);
    setOpen(false);
    setUnavailable(false);
  }

  useEffect(() => {
    if (eventId == null || organisationId == null) return;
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
  }, [eventId, organisationId]);

  const returnTo = useCallback((element: HTMLElement | null) => {
    back.current = element;
  }, []);
  const close = useCallback(() => {
    flushSync(() => setOpen(false));
    back.current?.focus();
  }, []);
  const markOff = useCallback(() => {
    flushSync(() => setOff(true));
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
          {t('assistant.title')}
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
      {t('assistant.title')}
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

  return (
    <Panel
      key={`${session.userId}:${shared.eventId}`}
      shared={shared}
      userId={session.userId}
      eventName={event.name}
      area={area}
      scope={{
        eventId: shared.eventId,
        areas: shownAreas(event),
        origin: window.location.origin,
      }}
      resources={[
        `soirely://events/${shared.eventId}`,
        ...(canOn(event, 'guests.read') ? [`soirely://events/${shared.eventId}/guests`] : []),
      ]}
    />
  );
}

function Panel({
  shared,
  userId,
  eventName,
  area,
  scope,
  resources,
}: {
  shared: Shared;
  userId: string;
  eventName: string;
  area: NavArea;
  scope: AnswerLinkScope<NavArea>;
  resources: readonly string[];
}) {
  const { t, i18n } = useTranslation();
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
  const [heldFor, setHeldFor] = useState(0);
  const [spoken, setSpoken] = useState('');
  const online = useOnline();
  const aside = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const startAgain = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const asking = useRef<AbortController | null>(null);
  const talk = useRef<HTMLOListElement>(null);
  const titleId = useId();
  const noticeId = useId();
  const live = useRef(true);
  const session = useRef(conversation.sessionId);
  const turns = conversation.turns;
  const full = isFull(turns);
  const unseen = t('assistant.unseen');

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

  useEffect(() => {
    talk.current?.lastElementChild?.scrollIntoView?.({ block: 'end' });
  }, [turns, pending, notice, written]);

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
    const turn: AssistantTurn = { question, answer, lookedAt: [], names, end };
    setConversation((now) => ({ ...now, turns: [...now.turns, turn] }));
    setSpoken(end === 'stopped' ? t('assistant.stopped') : t('assistant.cutOff'));
    settle();
  };

  const refusedWith = (error: unknown, question: string, sessionId: string) => {
    if (!live.current) return;
    settle();
    if (error instanceof ApiError && error.is('assistant_off')) return shared.setOff();
    if (error instanceof ApiError && error.is('assistant_unavailable'))
      return shared.setUnavailable();
    if (session.current !== sessionId) return;
    setTyped(question);
    if (error instanceof ApiError && error.status === 429) {
      setNotice('busy429');
      setHeldFor(retryAfterMs(error));
    } else if (error instanceof ApiError && error.is('assistant_busy')) {
      setNotice('busy');
    } else if (error instanceof ApiError && error.is('assistant_refused')) {
      setNotice('refused');
    } else {
      setNotice('failed');
    }
  };

  const ask = (question: string, keepTyped = false) => {
    const { sessionId } = conversation;
    const asked = new AbortController();
    let sofar = '';
    let named: Readonly<Record<string, string>> = {};
    asking.current = asked;
    setPending(question);
    if (!keepTyped) setTyped('');
    setNotice(null);
    setElapsed(0);
    setSpoken('');
    setWritten('');
    setWrittenNames({});
    api
      .streamAssistant(
        eventId,
        { context: CONTEXT, messages: messagesOf(turns, question), resources, sessionId },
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
          const names = nameOf(answer.references);
          const turn: AssistantTurn = {
            question,
            answer: answer.text,
            lookedAt: answer.lookedAt,
            names,
          };
          setConversation((now) =>
            now.sessionId === sessionId ? { ...now, turns: [...now.turns, turn] } : now,
          );
          setSpoken(spokenTurn(turn));
          settle();
        },
        (error: unknown) => {
          if (!live.current || asked.signal.aborted || session.current !== sessionId) return;
          if (error instanceof AssistantCutOff) return ended(question, sofar, named, 'cutOff');
          refusedWith(error, question, sessionId);
        },
      );
  };

  /** Stop closes the stream, which ends the turn on the server; what was already written stays. */
  const stop = () => {
    if (pending == null) return;
    asking.current?.abort();
    input.current?.focus();
    ended(pending, written, writtenNames, 'stopped');
  };

  if (!open) return null;

  const busy = notice === 'busy' || notice === 'busy429';
  const again = busy || notice === 'failed';
  const askable = typed.trim() !== '' && online && pending == null && !again;
  const send = () => {
    if (askable) ask(typed.trim());
  };
  const retry = () => {
    if (heldFor > 0 || !online || pending != null || typed.trim() === '') return;
    ask(typed.trim());
  };
  const restart = () => {
    asking.current?.abort();
    asking.current = null;
    const fresh = freshConversation();
    session.current = fresh.sessionId;
    flushSync(() => {
      setConversation(fresh);
      setPending(null);
      setWritten('');
      setWrittenNames({});
      setNotice(null);
      setTyped('');
      setSpoken('');
      setHeldFor(0);
    });
    input.current?.focus();
  };

  function spokenTurn(turn: AssistantTurn): string {
    const words = answerSpokenText(answerBlocks(turn.answer, scope), turn.names, unseen);
    const looked = turn.lookedAt.length === 0 ? [t('assistant.lookedAtNothing')] : turn.lookedAt;

    return `${words} ${t('assistant.lookedAt')} ${looked.join(' · ')}`;
  }

  const empty = turns.length === 0 && pending == null;
  const statusLine = !online
    ? t('assistant.offline')
    : busy
      ? t('assistant.busy')
      : notice === 'refused'
        ? t('assistant.refused')
        : notice === 'failed'
          ? t('assistant.failed')
          : null;
  const working =
    pending != null && written === '' && elapsed >= WORKING_FROM_S
      ? t('assistant.working', { duration: durationWords(elapsed, i18n.language) })
      : null;

  return (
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
        {!empty && (
          <button type="button" className="ap-text" onClick={restart}>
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
      <div className="ap-body">
        <p className="ap-ai">
          <Glyph name="info" size={18} weight={2.2} />
          <span>{t('assistant.aiLine')}</span>
        </p>
        <p className="ap-explains">{t('assistant.explainsOnly')}</p>
        <ol ref={talk} className="ap-talk" aria-label={t('assistant.title')}>
          {turns.map((turn, at) => (
            <TurnView
              key={at}
              turn={turn}
              scope={scope}
              unseen={unseen}
              again={
                at === turns.length - 1 && turn.end === 'cutOff' && pending == null && !full
                  ? { ask: () => ask(turn.question, true), heldBy: online ? null : noticeId }
                  : null
              }
            />
          ))}
          {pending != null && (
            <li className="ap-turn">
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
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {spoken}
      </p>
      <footer className="ap-foot">
        {full ? (
          <div className="ap-full">
            <p>{t('assistant.full')}</p>
            <button ref={startAgain} type="button" className="ap-pill is-primary" onClick={restart}>
              {t('assistant.startAgain')}
            </button>
          </div>
        ) : (
          <>
            {statusLine != null && (
              <div id={noticeId} className="ap-notice" role="status">
                <Glyph name={online ? 'alert' : 'slash'} size={18} weight={2.2} />
                <p>{statusLine}</p>
                {again && online && (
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
                  if (notice === 'busy' || notice === 'refused' || notice === 'failed')
                    setNotice(null);
                }}
                onKeyDown={(key) => {
                  if (key.key === 'Enter' && !key.shiftKey && !key.nativeEvent.isComposing) {
                    key.preventDefault();
                    send();
                  }
                }}
              />
              {pending == null ? (
                <button type="submit" className="ap-pill is-primary" disabled={!askable}>
                  {t('assistant.ask')}
                </button>
              ) : (
                <button
                  ref={stopButton}
                  type="button"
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
    </aside>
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
  turn,
  scope,
  unseen,
  again,
}: {
  turn: AssistantTurn;
  scope: AnswerLinkScope<NavArea>;
  unseen: string;
  again: { ask: () => void; heldBy: string | null } | null;
}) {
  const { t } = useTranslation();
  const blocks = answerBlocks(turn.answer, scope);
  const looked = turn.lookedAt.length === 0 ? [t('assistant.lookedAtNothing')] : turn.lookedAt;

  return (
    <li className="ap-turn">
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
  scope: AnswerLinkScope<NavArea>;
  names: Readonly<Record<string, string>>;
  unseen: string;
}

function BlockView({ block, ...words }: { block: AnswerBlock<NavArea> } & Words) {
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

function PartView({ part, scope, names, unseen }: { part: AnswerPart<NavArea> } & Words) {
  if (part.kind === 'text') return part.text;
  if (part.kind === 'guest') {
    const name = answerGuestName(part.ref, names, unseen);

    return <span className={name === unseen ? 'ap-unseen' : 'ap-guest'}>{name}</span>;
  }

  return (
    <Link className="ap-link" to={eventAreaPath(scope.eventId, part.area)}>
      {part.text}
    </Link>
  );
}
