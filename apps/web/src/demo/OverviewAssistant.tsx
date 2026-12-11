import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { Sparkle, useAssistantShared } from './AssistantPanel.tsx';
import { costLine } from './assistantDraft.ts';
import { AW, DRAFTS_BACK, SAMPLE_TODAY, untilWords, workingLine } from './assistantPanel.ts';
import { areaPath } from './handoff.ts';
import {
  type Answer,
  type Ask,
  type Bit,
  type OverviewStart,
  type Target,
  OA,
  answerOf,
  askOf,
  wordsOf,
} from './overviewAnswers.ts';
import './assistantPanel.css';
import './overviewAnswers.css';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;

function pathOf(eventId: string, to: Target): string {
  return to === 'dates' ? `/demo/events/${eventId}/dates` : areaPath(eventId, to);
}

function BitView({ bit, eventId }: { bit: Bit; eventId: string }) {
  if (bit.kind === 'text') return bit.text;
  if (bit.kind === 'label') return <strong className="oa-label">{bit.text}</strong>;

  return (
    <Link className="ap-link" to={pathOf(eventId, bit.to)}>
      {bit.text}
    </Link>
  );
}

function Bits({ bits, eventId }: { bits: readonly Bit[]; eventId: string }) {
  return bits.map((bit, at) => <BitView key={at} bit={bit} eventId={eventId} />);
}

function AnswerView({ answer, eventId }: { answer: Answer; eventId: string }) {
  return (
    <div className="ap-answer oa-answer">
      <span className="visually-hidden">{AW.answer}: </span>
      {answer.blocks.map((block, at) =>
        block.kind === 'list' ? (
          <ul key={at} className="oa-lines">
            {block.items.map((item, n) => (
              <li key={n}>
                <Bits bits={item} eventId={eventId} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={at} className={block.kind === 'status' ? 'oa-status' : undefined}>
            {block.kind === 'status' && <Glyph name="info" size={16} weight={2.2} />}
            <span>
              <Bits bits={block.bits} eventId={eventId} />
            </span>
          </p>
        ),
      )}
      <p className="ap-looked">
        <span className="ap-looked-label">{AW.lookedAt}</span>{' '}
        {answer.lookedAt.map((label, at) => (
          <span key={label}>
            {at > 0 && <span aria-hidden="true">{' · '}</span>}
            {at > 0 && <span className="visually-hidden">, </span>}
            {label}
          </span>
        ))}
      </p>
    </div>
  );
}

/** sc-3992: sc-3982's panel beside Overview with its two questions. It proposes nothing: drafting on Overview is sc-3994's chip, drawn third. */
export function OverviewAside({
  start,
  eventId,
  eventName,
  tell,
  inert = false,
}: {
  start: OverviewStart;
  eventId: string;
  eventName: string;
  tell: Tell;
  inert?: boolean;
}) {
  const shared = useAssistantShared();
  const [asked, setAsked] = useState<{ ask: Ask; words: string } | null>(
    start.asked == null ? null : { ask: start.asked, words: '' },
  );
  const [answer, setAnswer] = useState<Answer | null>(() =>
    start.asked == null ? null : answerOf(start.asked, start.fixture, start.access),
  );
  const [elapsed, setElapsed] = useState(0);
  const [answering, setAnswering] = useState(false);
  const [typed, setTyped] = useState('');
  const [spoken, setSpoken] = useState('');
  const [ownerAsked, setOwnerAsked] = useState(false);
  const titleId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const open = shared?.open ?? false;

  const deliver = useEffectEvent(() => {
    if (asked == null) return;
    const next = answerOf(asked.ask, start.fixture, start.access);
    setAnswering(false);
    setElapsed(0);
    setAnswer(next);
    setSpoken(`${wordsOf(next)} ${AW.lookedAt} ${next.lookedAt.join(', ')}`);
  });

  useEffect(() => {
    if (!answering) return;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (shared == null || !open) return null;

  const conversation = asked != null;
  const cost = start.draftChip == null ? null : costLine(start.draftChip, LOCALE);
  const working = answering ? workingLine(elapsed, LOCALE) : null;
  const shownAnswer = answering ? null : answer;
  const question = asked == null ? null : asked.words === '' ? questionOf(asked.ask) : asked.words;

  const close = () => {
    flushSync(() => shared.setOpen(false));
    shared.returnTo?.focus();
  };

  const ask = (one: Ask, words = '') => {
    setAsked({ ask: one, words });
    setAnswer(null);
    setAnswering(true);
    setElapsed(0);
    setSpoken('');
  };

  const restart = () => {
    setAsked(null);
    setAnswer(null);
    setAnswering(false);
    setSpoken('');
    requestAnimationFrame(() => input.current?.focus());
  };

  const send = () => {
    const words = typed.trim();
    if (words === '' || answering) return;
    const one = askOf(words);
    setTyped('');
    if (one == null) return tell(OA.otherQuestion);
    ask(one, words);
  };

  return (
    <aside id={shared.panelId} className="ap oa" aria-labelledby={titleId} inert={inert}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <Sparkle size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {AW.assistant}
          </h2>
          <p className="ap-knows">{AW.knows(eventName, 'Overview')}</p>
        </div>
        {conversation && (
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
        {start.explainsOnly && <p className="ap-explains">{AW.explainsOnly}</p>}
        {start.questionsOnly && (
          <div className="ap-credits">
            <p>{AW.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE))}</p>
            {ownerAsked ? (
              <p className="ap-sent" role="status">
                <Glyph name="tick" size={18} weight={2.4} />
                <span>{AW.ownerSent(1)}</span>
              </p>
            ) : (
              <button
                type="button"
                className="ap-pill is-secondary"
                onClick={() => setOwnerAsked(true)}
              >
                {AW.askOwner}
              </button>
            )}
          </div>
        )}
        {conversation && (
          <ol className="ap-talk" aria-label={AW.assistant}>
            <li className="ap-turn">
              <p className="ap-question">
                <span className="visually-hidden">{AW.you}: </span>
                {question}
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
              {shownAnswer != null && <AnswerView answer={shownAnswer} eventId={eventId} />}
            </li>
          </ol>
        )}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {spoken}
      </p>
      <footer className="ap-foot">
        {!conversation && (
          <div className="oa-chips">
            <div className="oa-chip-row">
              {(['summarise', 'late'] as const).map((one) => (
                <button key={one} type="button" className="oa-chip" onClick={() => ask(one)}>
                  <Sparkle size={14} />
                  {questionOf(one)}
                </button>
              ))}
              {start.draftChip != null && !start.questionsOnly && (
                <button
                  type="button"
                  className="oa-chip"
                  aria-describedby={cost == null ? undefined : `${titleId}-cost`}
                  onClick={() => tell(OA.reminderChip)}
                >
                  <Sparkle size={14} />
                  {OA.reminder}
                </button>
              )}
            </div>
            {cost != null && !start.questionsOnly && (
              <p id={`${titleId}-cost`} className="oa-cost">
                {cost}
              </p>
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
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
          />
          <button
            type="submit"
            className="ap-pill is-primary"
            disabled={typed.trim() === '' || answering}
          >
            {AW.ask}
          </button>
        </form>
      </footer>
    </aside>
  );
}

function questionOf(ask: Ask): string {
  return ask === 'late' ? OA.late : ask === 'needs' ? OA.needsAsked : OA.summarise;
}
