import { ApiError, type OrganisationEvent } from '@soirely/api-client';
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

/** Every area is Explains only until its flow lands (sc-3993 to sc-3996, sc-108); Overview asks in its own context (sc-3992). */
const CONTEXT = 'organiser';
const OVERVIEW_CONTEXT = 'overview';

/** Overview's two questions, shown while the conversation is empty (sc-3992). */
const OVERVIEW_CHIPS = ['assistant.summarise', 'assistant.whatsLate'] as const;

/** Where an answer's link may go: an area the navigation shows, or All dates, which every event has (sc-3992). */
type LinkArea = NavArea | 'dates';

function linkPath(eventId: string, area: LinkArea): string {
  return area === 'dates'
    ? `/app/events/${encodeURIComponent(eventId)}/dates`
    : eventAreaPath(eventId, area);
}

/** Overview reads its event in numbers, each resource only for whoever may read it (sc-3992); every other area the event and its guests. */
function resourcesOf(event: OrganisationEvent, eventId: string, area: NavArea): string[] {
  const at = `soirely://events/${eventId}`;

  if (area !== 'overview') return [at, ...(canOn(event, 'guests.read') ? [`${at}/guests`] : [])];

  return [
    at,
    ...(canOn(event, 'guests.read') ? [`${at}/guests/counts`] : []),
    ...(canOn(event, 'seating.read') ? [`${at}/seating-numbers`] : []),
    `${at}/timeline`,
    ...(canOn(event, 'messages.read') ? [`${at}/messages/counts`] : []),
    ...(canOn(event, 'budget.read') ? [`${at}/budget/totals`] : []),
  ];
}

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
        areas: [...shownAreas(event), 'dates'],
        origin: window.location.origin,
      }}
      resources={resourcesOf(event, shared.eventId, area)}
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
  scope: AnswerLinkScope<LinkArea>;
  resources: readonly string[];
}) {
  const { t, i18n } = useTranslation();
  const { eventId, open } = shared;
  const [conversation, setConversation] = useState<Conversation>(() =>
    keptConversation(userId, eventId),
  );
  const [typed, setTyped] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [heldFor, setHeldFor] = useState(0);
  const [spoken, setSpoken] = useState('');
  const online = useOnline();
  const aside = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const startAgain = useRef<HTMLButtonElement>(null);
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
    if (pending == null) return;
    const started = Date.now();
    const tick = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);

    return () => clearInterval(tick);
  }, [pending]);

  useEffect(() => {
    if (heldFor <= 0) return;
    const lift = setTimeout(() => setHeldFor(0), heldFor);

    return () => clearTimeout(lift);
  }, [heldFor]);

  useEffect(() => {
    talk.current?.lastElementChild?.scrollIntoView?.({ block: 'end' });
  }, [turns, pending, notice]);

  const refusedWith = (error: unknown, question: string, sessionId: string) => {
    if (!live.current) return;
    setPending(null);
    setElapsed(0);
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

  const ask = (question: string) => {
    const { sessionId } = conversation;
    setPending(question);
    setTyped('');
    setNotice(null);
    setElapsed(0);
    setSpoken('');
    api
      .askAssistant(eventId, {
        context: area === 'overview' ? OVERVIEW_CONTEXT : CONTEXT,
        messages: messagesOf(turns, question),
        resources,
        sessionId,
      })
      .then(
        (answer) => {
          if (!live.current || session.current !== sessionId) return;
          const names = Object.fromEntries(
            Object.entries(answer.references).map(([ref, guest]) => [ref, guest.name]),
          );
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
          setPending(null);
          setElapsed(0);
        },
        (error: unknown) => refusedWith(error, question, sessionId),
      );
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
    const fresh = freshConversation();
    session.current = fresh.sessionId;
    flushSync(() => {
      setConversation(fresh);
      setPending(null);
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
    pending != null && elapsed >= WORKING_FROM_S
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
            <TurnView key={at} turn={turn} scope={scope} unseen={unseen} />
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
            {empty && area === 'overview' && (
              <div className="ap-chips">
                {OVERVIEW_CHIPS.map((key) => (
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
                ))}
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
              <button type="submit" className="ap-pill is-primary" disabled={!askable}>
                {t('assistant.ask')}
              </button>
            </form>
          </>
        )}
      </footer>
    </aside>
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

function TurnView({
  turn,
  scope,
  unseen,
}: {
  turn: AssistantTurn;
  scope: AnswerLinkScope<LinkArea>;
  unseen: string;
}) {
  const { t } = useTranslation();
  const blocks = answerBlocks(turn.answer, scope);
  const looked = turn.lookedAt.length === 0 ? [t('assistant.lookedAtNothing')] : turn.lookedAt;

  return (
    <li className="ap-turn">
      <Question text={turn.question} />
      <div className="ap-answer">
        <span className="visually-hidden">{t('assistant.answered')}: </span>
        {blocks.map((block, at) => (
          <BlockView key={at} block={block} scope={scope} names={turn.names} unseen={unseen} />
        ))}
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
