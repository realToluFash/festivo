import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { Sparkle, useAssistantShared } from './AssistantPanel.tsx';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { AW, DRAFTS_BACK, SAMPLE_TODAY, untilWords, workingLine } from './assistantPanel.ts';
import {
  type CardAt,
  type Chip,
  type DraftStart,
  type Proposed,
  DM,
  INCOMPLETE,
  OUT_OF_REACH,
  REMINDER,
  THANKS,
  audienceLine,
  changedSince,
  chipsIn,
  composerDraft,
  draftChips,
  draftCostLine,
  leftOutOf,
  overviewChips,
  putBack,
  replaced,
  segmentsOf,
  typedIn,
} from './draftMessage.ts';
import { type Draft, type Segment, tokenWord } from './messages.ts';
import { type World, BOOK, MESSAGES_WORLD } from './messagesTo.ts';
import './assistantPanel.css';
import './draftMessage.css';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;
const SUBJECT_FOCUS = '[data-focus="subject"]';

/** New message, as the panel beside Messages sees it: what it holds, and the two ways to fill it. */
export interface ComposerLink {
  draft: Draft | null;
  open: (draft: Draft) => void;
  set: (draft: Draft) => void;
}

/** A token as Insert makes it in the composer: a chip with a tinted fill and its word, read out as what fills it. */
function TokenChip({ part }: { part: Extract<Segment, { kind: 'token' }> }) {
  const word = tokenWord(part.token);

  return (
    <span className="mg-token dm-token" role="img" aria-label={DM.tokenName(word)}>
      {word}
    </span>
  );
}

function MessageText({ body }: { body: readonly Segment[] }) {
  return (
    <p className="dm-text">
      {body.map((part, at) =>
        part.kind === 'text' ? part.text : <TokenChip key={at} part={part} />,
      )}
    </p>
  );
}

/** sc-3994's card: the draft read-only until used, its audience as the composer's To names it with the server's count. */
function DraftCard({
  proposed,
  world,
  at,
  typed,
  onUse,
  onDiscard,
  onUseThis,
  onKeep,
  onUndo,
}: {
  proposed: Proposed;
  world: World;
  at: CardAt;
  typed: boolean;
  onUse: () => void;
  onDiscard: () => void;
  onUseThis: () => void;
  onKeep: () => void;
  onUndo: () => void;
}) {
  const titleId = useId();
  const left = leftOutOf(proposed, BOOK);
  const body = segmentsOf(proposed.message);

  if (at === 'discarded' || at === 'kept')
    return (
      <p className="dm-gone">
        <Glyph name="tick" size={18} weight={2.4} />
        <span>{at === 'discarded' ? DM.discarded : DM.kept}</span>
      </p>
    );

  if (left != null || body == null || proposed.audience.kind === 'other')
    return (
      <section className="dm-card is-left" aria-labelledby={titleId}>
        <h3 id={titleId} className="dm-left">
          <Glyph name="alert" size={18} weight={2.2} />
          <span>
            <span className="dm-left-label">{DM.leftOut}</span> {DM.reasons[left ?? 'incomplete']}
          </span>
        </h3>
        <div className="dm-actions">
          <button type="button" className="ap-pill is-secondary" onClick={onDiscard}>
            {DM.discard}
          </button>
        </div>
      </section>
    );

  return (
    <section className="dm-card" aria-labelledby={titleId}>
      <h3 id={titleId} className="visually-hidden">
        {DM.draftFor} {audienceLine(proposed.audience, BOOK, world)}
      </h3>
      <dl className="dm-fields">
        <div className="dm-field is-to">
          <dt>{DM.draftFor}</dt>
          <dd>
            <span className="dm-to">{audienceLine(proposed.audience, BOOK, world)}</span>
          </dd>
        </div>
        {proposed.subject !== '' && (
          <div className="dm-field">
            <dt>{DM.subject}</dt>
            <dd className="dm-subject">{proposed.subject}</dd>
          </div>
        )}
        <div className="dm-field">
          <dt>{DM.message}</dt>
          <dd>
            <MessageText body={body} />
          </dd>
        </div>
      </dl>
      {at === 'card' && typed && <p className="dm-note">{DM.beside}</p>}
      {at === 'card' && (
        <div className="dm-actions">
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={typed ? onKeep : onDiscard}
          >
            {typed ? DM.keepMine : DM.discard}
          </button>
          <button type="button" className="ap-pill is-primary" onClick={typed ? onUseThis : onUse}>
            {typed ? DM.useThis : DM.useIt}
          </button>
        </div>
      )}
      {at === 'opened' && <p className="dm-note">{DM.opened}</p>}
      {at === 'replaced' && (
        <div className="dm-undo">
          <p>{DM.replaced}</p>
          <button type="button" className="ap-text" onClick={onUndo}>
            {DM.undo}
          </button>
        </div>
      )}
    </section>
  );
}

/** sc-3994: sc-3982's panel on Messages or Overview, with the drafting chips in its empty conversation and the draft as one card. */
export function DraftAside({
  start,
  area,
  eventId,
  eventName,
  tell,
  composer,
  inert = false,
  world = MESSAGES_WORLD,
}: {
  start: DraftStart;
  area: 'messages' | 'overview';
  eventId: string;
  eventName: string;
  tell: Tell;
  /** New message beside the panel; none on Overview, where Use it in Messages goes to Messages. */
  composer: ComposerLink | null;
  inert?: boolean;
  /** Whose guests the card counts (sc-203614). */
  world?: World;
}) {
  const shared = useAssistantShared();
  const navigate = useNavigate();
  const [asked, setAsked] = useState<Chip | null>(start.asked ? start.chip : null);
  const [elapsed, setElapsed] = useState(start.working ? ANSWER_AFTER_S : 0);
  const [answering, setAnswering] = useState(start.working);
  const [frozen, setFrozen] = useState(start.working);
  const [card, setCard] = useState<CardAt>(start.card);
  const [proposed, setProposed] = useState(start.proposed);
  const [next, setNext] = useState<'usable' | 'incomplete' | 'outOfReach'>('usable');
  const [before, setBefore] = useState<Draft | null>(start.before);
  const [used, setUsed] = useState<Draft | null>(start.card === 'replaced' ? start.composer : null);
  const [typed, setTyped] = useState('');
  const [spoken, setSpoken] = useState('');
  const [questionsAsked, setQuestionsAsked] = useState(false);
  const [armed, setArmed] = useState(false);
  const titleId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const holding = composer?.draft ?? null;
  const open = shared?.open ?? false;

  const { manage, draftingOn, chip, allowance } = start;
  const { chips, cost, drafting } = useMemo(() => {
    const said = chipsIn({ manage, draftingOn, chip });
    const offered = draftChips(said).length > 0;

    return {
      chips: area === 'messages' ? draftChips(said) : overviewChips(said),
      cost: offered ? draftCostLine(allowance, LOCALE) : null,
      drafting: offered,
    };
  }, [area, manage, draftingOn, chip, allowance]);

  /** Undo holds until New message is next changed, or left, and once it has lapsed it stays lapsed. */
  const undoable =
    card === 'replaced' && used != null && holding != null && !changedSince(holding, used);
  if (undoable && !armed) setArmed(true);
  if (!undoable && armed) {
    setArmed(false);
    if (card === 'replaced') setCard('opened');
  }
  const shown: CardAt = card === 'replaced' && !undoable ? 'opened' : card;

  const deliver = useEffectEvent(() => {
    setAnswering(false);
    setElapsed(0);
    setCard('card');
    const left = leftOutOf(proposed, BOOK);
    setSpoken(
      left != null || proposed.audience.kind === 'other'
        ? `${DM.leftOut} ${DM.reasons[left ?? 'incomplete']}`
        : `${DM.draftFor} ${audienceLine(proposed.audience, BOOK, world)}`,
    );
  });

  useEffect(() => {
    if (!answering || frozen) return;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering, frozen]);

  if (shared == null || !open) return null;

  const close = () => {
    flushSync(() => shared.setOpen(false));
    shared.returnTo?.focus();
  };

  const ask = (chip: Chip) => {
    if (chip === 'summarise' || chip === 'late') {
      tell('sc-3992 answers this chip; it has its own design.');
      return;
    }
    const base = chip === 'thanks' ? THANKS : REMINDER;
    setProposed(next === 'incomplete' ? INCOMPLETE : next === 'outOfReach' ? OUT_OF_REACH : base);
    setAsked(chip);
    setFrozen(false);
    setAnswering(true);
    setElapsed(0);
    setCard('none');
  };

  const toSubject = () =>
    requestAnimationFrame(() => {
      const subject = document.querySelector<HTMLInputElement>(SUBJECT_FOCUS);
      subject?.focus();
      subject?.setSelectionRange(subject.value.length, subject.value.length);
    });

  const useIt = () => {
    const filled = composerDraft(proposed, 'new', (holding?.seed ?? 0) + 1);
    if (filled == null) return;
    if (composer == null) {
      const chip = proposed === THANKS ? '&chip=thanks' : '';
      void navigate(`/demo/events/${eventId}/messages?assistant=used${chip}`);
      return;
    }
    composer.open(filled);
    setCard('opened');
    setSpoken(DM.opened);
    toSubject();
  };

  const useThis = () => {
    const filled = composerDraft(proposed);
    if (composer == null || holding == null || filled == null) return;
    const now = replaced(holding, filled);
    setBefore(holding);
    setUsed(now);
    composer.set(now);
    setCard('replaced');
    setSpoken(DM.replaced);
    toSubject();
  };

  const undo = () => {
    if (composer == null || holding == null || before == null || !undoable) return;
    composer.set(putBack(holding, before));
    setBefore(null);
    setUsed(null);
    setCard('card');
    setSpoken(DM.putBack);
    toSubject();
  };

  const working = answering ? workingLine(elapsed, LOCALE) : null;
  const chipsShown = asked == null && chips.length > 0;

  return (
    <aside className="ap" aria-labelledby={titleId} inert={inert}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <Sparkle size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {AW.assistant}
          </h2>
          <p className="ap-knows">
            {AW.knows(eventName, area === 'messages' ? 'Messages' : 'Overview')}
          </p>
        </div>
        {asked != null && (
          <button
            type="button"
            className="ap-text"
            onClick={() => {
              setAsked(null);
              setCard('none');
              setAnswering(false);
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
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
            {questionsAsked ? (
              <p className="ap-sent" role="status">
                <Glyph name="tick" size={18} weight={2.4} />
                <span>{AW.ownerSent(1)}</span>
              </p>
            ) : (
              <button
                type="button"
                className="ap-pill is-secondary"
                onClick={() => setQuestionsAsked(true)}
              >
                {AW.askOwner}
              </button>
            )}
          </div>
        )}
        {asked != null && (
          <ol className="ap-talk" aria-label={AW.assistant}>
            <li className="ap-turn">
              <p className="ap-question">
                <span className="visually-hidden">{AW.you}: </span>
                {DM[asked]}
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
              {card !== 'none' && (
                <div className="ap-answer">
                  <span className="visually-hidden">{AW.answer}: </span>
                  <DraftCard
                    proposed={proposed}
                    world={world}
                    at={shown}
                    typed={typedIn(holding)}
                    onUse={useIt}
                    onDiscard={() => {
                      setCard('discarded');
                      setSpoken(DM.discarded);
                    }}
                    onUseThis={useThis}
                    onKeep={() => {
                      setCard('kept');
                      setSpoken(DM.kept);
                      toSubject();
                    }}
                    onUndo={undo}
                  />
                  <p className="ap-looked">
                    <span className="ap-looked-label">{AW.lookedAt}</span> the event’s details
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
          <div className="dm-chips">
            <div className="dm-chip-row">
              {chips.map((chip) => (
                <button key={chip} type="button" className="dm-chip" onClick={() => ask(chip)}>
                  {(chip === 'reminder' || chip === 'thanks') && <Sparkle size={14} />}
                  {DM[chip]}
                </button>
              ))}
            </div>
            {cost != null && <p className="dm-cost">{cost}</p>}
          </div>
        )}
        <form
          className="ap-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (typed.trim() === '') return;
            tell('Questions answer as in sc-3982’s panel; a draft asked in words is this card.');
            setTyped('');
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
          />
          <button type="submit" className="ap-pill is-primary" disabled={typed.trim() === ''}>
            {AW.ask}
          </button>
        </form>
        {drafting && (
          <DemoOnly>
            <label className="ap-demo">
              <span>The next draft</span>
              <select value={next} onChange={(event) => setNext(event.target.value as typeof next)}>
                <option value="usable">Usable</option>
                <option value="incomplete">Left out: a placeholder Insert does not offer</option>
                <option value="outOfReach">Left out: a group that is not this event’s</option>
              </select>
            </label>
          </DemoOnly>
        )}
      </footer>
    </aside>
  );
}
