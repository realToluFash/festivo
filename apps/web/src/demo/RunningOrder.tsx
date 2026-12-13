import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { Toast } from '../components/Toast.tsx';
import { Sparkle, useAssistantShared } from './AssistantPanel.tsx';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { costLine } from './assistantDraft.ts';
import { AW, DRAFTS_BACK, SAMPLE_TODAY, untilWords, workingLine } from './assistantPanel.ts';
import {
  type Chip,
  type Line,
  type Proposal,
  type RunStart,
  LEFT_FR,
  LEFT_REASON,
  RO,
  acceptAll,
  acceptName,
  acceptOne,
  afterDraft,
  cardDay,
  dayLine,
  discardName,
  discardRest,
  discardedWords,
  inTimeOrder,
  isOpen,
  leftShown,
  lengthOf,
  lookedAtRun,
  proposalFor,
  undoLines,
  whenOf,
  whoOf,
} from './runningOrder.ts';
import { type Item, type Reader, MOST_ITEMS, RW, atLimit } from './schedule.ts';
import './assistantPanel.css';
import '../routes/app/events/runningOrder.css';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;
const DRAFT_ASK = /\b(draft|running order|order|fit|schedule|speech)\b/iu;

/** The Schedule page's items, which the panel's Accept and Undo change as the page's own form does. */
export interface ScheduleLink {
  items: readonly Item[];
  set: (change: (items: Item[]) => Item[]) => void;
}

function Arrow() {
  return (
    <>
      <span aria-hidden="true">{' → '}</span>
      <span className="visually-hidden">{` ${RO.to} `}</span>
    </>
  );
}

function Refused({ words }: { words: string }) {
  return (
    <p className="ra-status is-refused">
      <Glyph name="alert" size={16} weight={2.2} />
      <span>{words}</span>
    </p>
  );
}

function Status({ line }: { line: Line }) {
  if (line.at === 'added' || line.at === 'saved')
    return (
      <>
        <p className={`ra-status is-${line.at}`}>
          <Glyph name="tick" size={16} weight={2.4} />
          <span>{line.at === 'added' ? RO.added : RO.saved}</span>
        </p>
        {line.notBack && <Refused words={RO.notBack(line.title)} />}
      </>
    );
  if (line.at === 'open') return null;

  return <Refused words={refusedWords(line)} />;
}

function LineView({
  line,
  day,
  reader,
  onAccept,
  onDiscard,
}: {
  line: Line;
  day: string;
  reader: Reader;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  const from = line.from;
  const moves = from != null && from.starts !== line.starts;
  const lengthens = from != null && from.lasts !== line.lasts;
  const refused = line.at === 'changed' || line.at === 'deleted' || line.at === 'limit';

  return (
    <li
      className={`ra-line is-${line.at}${line.notBack ? ' is-not-back' : ''}`}
      data-line={line.key}
    >
      <p className="ra-kind">
        <span className={`ra-tag is-${line.kind}`}>
          {line.kind === 'new' ? RO.newItem : RO.change}
        </span>
      </p>
      <h4 className="ra-title">{line.title}</h4>
      {line.kind === 'new' || from == null ? (
        <p className="ra-when">
          {whenOf(line, day, reader)} · {lengthOf(line.lasts)}
        </p>
      ) : (
        <dl className="ra-diff">
          {moves && (
            <div>
              <dt>{RO.starts}</dt>
              <dd>
                {whenOf(from, day, reader)}
                <Arrow />
                <b>{whenOf(line, day, reader)}</b>
              </dd>
            </div>
          )}
          {lengthens && (
            <div>
              <dt>{RO.lasts}</dt>
              <dd>
                {lengthOf(from.lasts)}
                <Arrow />
                <b>{lengthOf(line.lasts)}</b>
              </dd>
            </div>
          )}
        </dl>
      )}
      <p className="ra-who">{whoOf(line)}</p>
      <Status line={line} />
      {(isOpen(line) || refused) && (
        <div className="ra-acts">
          {isOpen(line) && (
            <button
              type="button"
              className="desk-text"
              data-accept={line.key}
              aria-label={acceptName(line, day, reader)}
              onClick={onAccept}
            >
              {RO.accept}
            </button>
          )}
          <button
            type="button"
            className="desk-text"
            data-discard={line.key}
            aria-label={discardName(line, day, reader)}
            onClick={onDiscard}
          >
            {RO.discard}
          </button>
        </div>
      )}
    </li>
  );
}

/** sc-3995's card: the lines in time order, each with Accept and Discard, then what was left out and why, then Accept all. */
function RunCard({
  proposal,
  reader,
  fr,
  onAccept,
  onDiscard,
  onAcceptAll,
  onDiscardRest,
}: {
  proposal: Proposal;
  reader: Reader;
  fr: boolean;
  onAccept: (line: Line) => void;
  onDiscard: (line: Line) => void;
  onAcceptAll: () => void;
  onDiscardRest: () => void;
}) {
  const titleId = useId();
  const day = cardDay(proposal);
  const lines = inTimeOrder(proposal.lines);
  const cleared = discardedWords(proposal);
  const empty = cleared == null && proposal.lines.length === 0 && proposal.leftOut.length === 0;
  const none = cleared == null && proposal.lines.length === 0 && proposal.leftOut.length > 0;

  return (
    <section className="ra-card" aria-labelledby={titleId}>
      <div className="ra-top">
        <h3 id={titleId} className="ra-first">
          {none ? RO.nothingToAccept : RO.changes(proposal.lines.length)}
        </h3>
        {!none && <p className="ra-day">{dayLine(proposal, reader)}</p>}
        {none && <p className="ra-day">{RO.notCharged}</p>}
      </div>
      {lines.length > 0 && (
        <ul className="ra-lines">
          {lines.map((line) => (
            <LineView
              key={line.key}
              line={line}
              day={day}
              reader={reader}
              onAccept={() => onAccept(line)}
              onDiscard={() => onDiscard(line)}
            />
          ))}
        </ul>
      )}
      {empty && <p className="ra-day">{RO.allDiscarded}</p>}
      {cleared != null && <p className="ra-day">{cleared}</p>}
      {proposal.leftOut.length > 0 && (
        <section className="ra-out" aria-label={RO.leftOut} lang={fr ? 'fr' : undefined}>
          {!fr && <h4 className="ra-sub">{RO.leftOut}</h4>}
          <ul>
            {proposal.leftOut.map((one) => {
              const shown = leftShown(one, reader);

              return (
                <li key={one.key}>
                  {shown != null && <span className="ra-left-what">{shown}</span>}
                  <span className="ra-reason">
                    <Glyph name="alert" size={16} weight={2.2} />
                    <span>
                      <span className="ra-label">{fr ? LEFT_FR.label : RO.leftOutLine}</span>{' '}
                      {fr && one.reason === 'outOfReach'
                        ? LEFT_FR.outOfReach
                        : LEFT_REASON[one.reason]}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {lines.some(isOpen) && (
        <div className="ra-card-acts">
          <button type="button" className="ap-pill is-primary" onClick={onAcceptAll}>
            {RO.acceptAll}
          </button>
          <button type="button" className="ap-pill is-secondary" onClick={onDiscardRest}>
            {RO.discard}
          </button>
        </div>
      )}
    </section>
  );
}

const CHIP_WORDS: Record<Chip, string> = { draft: RO.draftChip, speech: RO.speechChip };

/** sc-3995: sc-3982's panel beside Schedule, the two chips and the cost line in an empty conversation, and the running order as one card. */
export function RunAside({
  start,
  eventName,
  reader,
  schedule,
  tell,
  inert = false,
}: {
  start: RunStart;
  eventName: string;
  reader: Reader;
  schedule: ScheduleLink;
  tell: Tell;
  inert?: boolean;
}) {
  const shared = useAssistantShared();
  const [asked, setAsked] = useState<Chip | null>(start.asked);
  const [answering, setAnswering] = useState<Chip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [proposal, setProposal] = useState<Proposal | null>(start.proposal);
  const [allowance, setAllowance] = useState(start.allowance);
  const [toast, setToast] = useState(start.toast);
  const [typed, setTyped] = useState('');
  const [spoken, setSpoken] = useState('');
  const [ownerAsked, setOwnerAsked] = useState(false);
  const [looked, setLooked] = useState(start.proposal?.looked ?? start.items.length);
  const titleId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const made = useRef(0);
  const open = shared?.open ?? false;
  const { items, set } = schedule;

  const deliver = useEffectEvent((chip: Chip) => {
    setAnswering(null);
    setElapsed(0);
    const next = proposalFor(chip, items);
    setProposal(next);
    setLooked(items.length);
    setAllowance((now) => afterDraft(now, next));
    setSpoken(
      next == null
        ? RO.nothing
        : next.lines.length === 0
          ? RO.nothingToAccept
          : RO.changes(next.lines.length),
    );
  });

  useEffect(() => {
    if (answering == null) return;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(answering), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering]);

  if (shared == null || !open) return null;

  const drafting = start.manage && start.draftingOn;
  const conversation = asked != null;
  const chipsShown = drafting && !conversation;
  const cost = chipsShown ? costLine(allowance, LOCALE) : null;
  const working = answering == null ? null : workingLine(elapsed, LOCALE);

  const close = () => {
    flushSync(() => shared.setOpen(false));
    shared.returnTo?.focus();
  };

  const ask = (chip: Chip) => {
    setAsked(chip);
    setAnswering(chip);
    setElapsed(0);
    setProposal(null);
    setToast(null);
    setSpoken('');
  };

  /** After Accept or Discard, the next open line's Accept, or the input once none is left. */
  const focusAfter = (key: string, lines: readonly Line[]) => {
    const order = inTimeOrder(lines);
    const at = order.findIndex((one) => one.key === key);
    const next = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find(isOpen);
    requestAnimationFrame(() => {
      const there =
        next == null
          ? null
          : card.current?.querySelector<HTMLElement>(`[data-accept="${next.key}"]`);
      (there ?? input.current)?.focus();
    });
  };

  const newId = () => {
    made.current += 1;
    return `assistant-${made.current}`;
  };

  const accept = (line: Line) => {
    if (proposal == null) return;
    const done = acceptOne(items as Item[], line, newId());
    const lines = proposal.lines.map((one) => (one.key === line.key ? done.line : one));
    set(() => done.items);
    setProposal({ ...proposal, lines });
    if (done.line.saved == null) {
      setSpoken(`${line.title}: ${refusedWords(done.line)}`);
    } else {
      setToast({
        words: line.kind === 'new' ? RW.added(line.title) : RW.saved(line.title),
        keys: [line.key],
      });
      setSpoken('');
    }
    focusAfter(line.key, lines);
  };

  const acceptEvery = () => {
    if (proposal == null) return;
    const done = acceptAll(items as Item[], proposal.lines.filter(isOpen), () => newId());
    const lines = proposal.lines.map((one) => done.lines.find((d) => d.key === one.key) ?? one);
    const saved = done.lines.filter((one) => one.saved != null);
    const refused = done.lines.filter((one) => one.saved == null);
    set(() => done.items);
    setProposal({ ...proposal, lines });
    if (saved.length > 0)
      setToast({ words: RO.savedAll(saved.length), keys: saved.map((one) => one.key) });
    setSpoken(refused.map((one) => `${one.title}: ${refusedWords(one)}`).join(' '));
    requestAnimationFrame(() => input.current?.focus());
  };

  const discard = (line: Line) => {
    if (proposal == null) return;
    const lines = proposal.lines.filter((one) => one.key !== line.key);
    setProposal({ ...proposal, lines });
    setSpoken(RO.discarded(line.title));
    focusAfter(line.key, proposal.lines);
  };

  const discardEvery = () => {
    if (proposal == null) return;
    const next = discardRest(proposal);
    flushSync(() => {
      setProposal(next);
      setSpoken(discardedWords(next) ?? '');
    });
    input.current?.focus();
  };

  /** Undo opens its lines again, and focus goes to the first of them, or the input when none opened. */
  const undo = () => {
    if (proposal == null || toast == null) return;
    const back = undoLines(items as Item[], proposal.lines, toast.keys);
    flushSync(() => {
      set(() => back.items);
      setProposal({
        ...proposal,
        lines: back.lines,
        discarded: back.lines.some((one) => one.saved != null) ? proposal.discarded : null,
      });
      setToast(null);
      setSpoken(
        [
          back.opened.length > 0 ? RO.undoneAll(back.opened.length) : null,
          ...back.notBack.map(RO.notBack),
        ]
          .filter(Boolean)
          .join(' '),
      );
    });
    const first = inTimeOrder(back.lines).find((one) => back.opened.includes(one.key));
    const there =
      first == null
        ? null
        : card.current?.querySelector<HTMLElement>(`[data-accept="${first.key}"]`);
    (there ?? input.current)?.focus();
  };

  const restart = () => {
    setAsked(null);
    setAnswering(null);
    setProposal(null);
    setToast(null);
    setSpoken('');
    requestAnimationFrame(() => input.current?.focus());
  };

  const send = () => {
    const words = typed.trim();
    if (words === '' || answering != null) return;
    setTyped('');
    if (drafting && !conversation && DRAFT_ASK.test(words))
      return ask(/speech/iu.test(words) ? 'speech' : 'draft');
    tell('A question answers as in sc-3982’s panel; asking for a running order gets this card.');
  };

  const answered = conversation && answering == null;

  return (
    <aside className="ap ra" aria-labelledby={titleId} inert={inert}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <Sparkle size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {AW.assistant}
          </h2>
          <p className="ap-knows">{AW.knows(eventName, RW.title)}</p>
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
        {!start.manage && <p className="ap-explains">{AW.explainsOnly}</p>}
        {start.manage && !start.draftingOn && (
          <div className="ap-credits">
            <p>{AW.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE))}</p>
            {start.canBuy ? (
              <button
                type="button"
                className="ap-pill is-secondary"
                onClick={() => tell('Plan and billing has its own design.')}
              >
                {AW.addCredits}
              </button>
            ) : ownerAsked ? (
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
                {CHIP_WORDS[asked]}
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
              {answered && (
                <div className="ap-answer" ref={card}>
                  <span className="visually-hidden">{AW.answer}: </span>
                  {proposal == null ? (
                    <p>{RO.nothing}</p>
                  ) : (
                    <RunCard
                      proposal={proposal}
                      reader={reader}
                      fr={start.fr}
                      onAccept={accept}
                      onDiscard={discard}
                      onAcceptAll={acceptEvery}
                      onDiscardRest={discardEvery}
                    />
                  )}
                  <p className="ap-looked">
                    <span className="ap-looked-label">{AW.lookedAt}</span>{' '}
                    {lookedAtRun(looked, LOCALE).map((label, at) => (
                      <span key={label}>
                        {at > 0 && <span aria-hidden="true">{' · '}</span>}
                        {at > 0 && <span className="visually-hidden">, </span>}
                        {label}
                      </span>
                    ))}
                  </p>
                </div>
              )}
            </li>
          </ol>
        )}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {spoken}
      </p>
      <footer className="ap-foot">
        {chipsShown && (
          <div className="ra-chips">
            <div className="ra-chip-row">
              {(['draft', 'speech'] as const).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="ra-chip"
                  aria-describedby={cost == null ? undefined : `${titleId}-cost`}
                  onClick={() => ask(chip)}
                >
                  <Sparkle size={14} />
                  {CHIP_WORDS[chip]}
                </button>
              ))}
            </div>
            {cost != null && (
              <p id={`${titleId}-cost`} className="ra-cost">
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
          <button type="submit" className="ap-pill is-primary" disabled={typed.trim() === ''}>
            {AW.ask}
          </button>
        </form>
        {proposal != null && proposal.lines.length > 0 && (
          <DemoOnly>
            <p>What someone else does meanwhile</p>
            <div className="ra-demo">
              <button
                type="button"
                className="desk-text"
                onClick={() =>
                  set((now) =>
                    now.map((one) =>
                      one.id === 'photos' ? { ...one, starts: '2026-11-06T15:20' } : one,
                    ),
                  )
                }
              >
                Moves Photos to 15:20
              </button>
              <button
                type="button"
                className="desk-text"
                onClick={() =>
                  set((now) =>
                    now.map((one) =>
                      one.id === 'speeches' ? { ...one, starts: '2026-11-06T19:20' } : one,
                    ),
                  )
                }
              >
                Moves Speeches to 19:20
              </button>
              <button
                type="button"
                className="desk-text"
                onClick={() => set((now) => now.filter((one) => one.id !== 'speeches'))}
              >
                Deletes Speeches
              </button>
              <button
                type="button"
                className="desk-text"
                onClick={() =>
                  set((now) => [
                    ...now,
                    ...atLimit()
                      .filter((one) => one.id.startsWith('pad-'))
                      .slice(0, Math.max(0, MOST_ITEMS - now.length)),
                  ])
                }
              >
                Fills the schedule to 200
              </button>
            </div>
          </DemoOnly>
        )}
      </footer>
      {toast != null && (
        <Toast
          key={toast.words + toast.keys.join()}
          words={toast.words}
          counted={{ said: RW.undoOpen }}
          onUndo={undo}
          onClose={() => setToast(null)}
        />
      )}
    </aside>
  );
}

function refusedWords(line: Line): string {
  return line.at === 'changed'
    ? RO.changedSince
    : line.at === 'deleted'
      ? RO.deletedSince
      : line.at === 'limit'
        ? RO.limit
        : '';
}
