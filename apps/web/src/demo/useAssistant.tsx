import { type ReactNode, useEffect, useEffectEvent, useId, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Ask } from '../components/SettingsParts.tsx';
import {
  AD,
  ASSIST_SAMPLE,
  ASSIST_SOURCE,
  type Assist,
  type AssistField,
  type AssistState,
  accepted,
  costLine,
  delivered,
  dismissed,
  drafting,
  edited,
  failed,
  proposalOf,
  sourceLine,
  spent,
  typedOf,
  valuesOf,
  stillProposed,
} from './assistantDraft.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { EVENT_WORDS as W } from './events.ts';
import type { NewTyped } from './newEvent.ts';
import './assistantDraft.css';

const LOCALE = 'en-US';
const DRAFT_MS = 2500;

const LABEL: Record<AssistField, string> = {
  name: W.eventName,
  type: W.type,
  host: W.hostedBy,
  start: W.starts,
  end: W.ends,
  venueName: 'Venue name',
  timeZone: W.timeZone,
};

type Outcome = 'deliver' | 'fail' | 'off';

/** sc-31233: Draft with the assistant on New event from an enquiry. Each proposal sits under its field, still editable, until it is accepted, dismissed or changed. */
export function useAssistant({
  state,
  client,
  opened,
  typed,
  put,
  focusField,
  proceed,
  off,
}: {
  state: AssistState | null;
  client: string;
  opened: { assist: Assist; asking: boolean } | null;
  typed: NewTyped;
  put: (next: Partial<NewTyped>) => void;
  focusField: (field: AssistField) => void;
  proceed: () => void;
  off: boolean;
}) {
  const id = useId();
  const [assist, setAssist] = useState<Assist | null>(opened?.assist ?? null);
  const [asking, setAsking] = useState(opened?.asking ?? false);
  const [outcome, setOutcome] = useState<Outcome>('deliver');
  const [timed, setTimed] = useState(false);
  const sample = state == null ? null : ASSIST_SAMPLE[ASSIST_SOURCE[state]];

  const end = (how: Outcome) => {
    setTimed(false);
    if (assist == null || sample == null || assist.phase !== 'drafting') return;
    if (how !== 'deliver') return setAssist(failed(assist, how === 'off'));
    const done = delivered(assist, valuesOf(typed), sample.answer, sample.notes);
    setAssist(done.assist);
    put(typedOf(done.values, typed.hosts));
  };
  const ended = useEffectEvent((how: Outcome) => end(how));

  useEffect(() => {
    if (!timed) return undefined;
    const later = window.setTimeout(() => ended(outcome), DRAFT_MS);

    return () => window.clearTimeout(later);
  }, [timed, outcome]);

  /** After the commit, so the field is there to take focus. */
  const focusSoon = (field: AssistField) => window.setTimeout(() => focusField(field), 0);

  if (assist == null || state == null) return null;

  /** Whatever the person changes stays theirs: a draft out now, or Draft again later, leaves it. */
  const touch = (field: AssistField) =>
    setAssist((was) => (was == null || was.marks[field] === 'edited' ? was : edited(was, field)));
  const accept = (field: AssistField) => {
    setAssist({ ...accepted(assist, field), said: null });
    focusSoon(field);
  };
  const dismiss = (field: AssistField) => {
    const gone = dismissed(assist, field);
    setAssist({ ...gone.assist, said: null });
    put(typedOf({ ...valuesOf(typed), [field]: gone.value }, typed.hosts));
    focusSoon(field);
  };
  const draft = () => {
    if (off || assist.phase === 'drafting') return;
    setAssist(drafting(assist, client));
    setTimed(true);
  };
  const left = stillProposed(assist);
  const shown = assist.phase !== 'off' && !spent(assist.allowance);
  const cost = costLine(assist.allowance, LOCALE);
  const stripId = (field: AssistField) => `${id}-${field}`;

  const strip = (field: AssistField): ReactNode => {
    const proposal = proposalOf(assist, field);
    if (proposal == null) return null;

    return (
      <div className="ad-strip" data-field={field}>
        <p id={`${stripId(field)}-mark`} className="ad-mark">
          <span className="ad-ring" aria-hidden="true" />
          {AD.proposed}
        </p>
        <p id={`${stripId(field)}-from`} className="ad-from">
          {sourceLine(proposal.source, LOCALE)}
        </p>
        <div className="ad-actions">
          <button
            type="button"
            className="desk-text"
            aria-label={`${AD.accept} ${LABEL[field]}`}
            disabled={off}
            onClick={() => accept(field)}
          >
            {AD.accept}
          </button>
          <button
            type="button"
            className="desk-text"
            aria-label={`${AD.dismiss} ${LABEL[field]}`}
            disabled={off}
            onClick={() => dismiss(field)}
          >
            {AD.dismiss}
          </button>
        </div>
      </div>
    );
  };

  const panel = (
    <div className="ad-panel">
      {shown && (
        <button
          type="button"
          className="button ad-draft"
          aria-disabled={off || assist.phase === 'drafting'}
          aria-describedby={cost == null ? undefined : `${id}-cost`}
          onClick={draft}
        >
          {assist.drafts > 0 ? AD.again : AD.draft}
        </button>
      )}
      {shown && cost != null && (
        <p id={`${id}-cost`} className="ad-cost">
          {cost}
        </p>
      )}
      <div className="ad-said" role="status">
        {assist.said != null && (
          <p className="ad-line">
            {assist.phase === 'drafting' ? (
              <span className="pending-spinner" aria-hidden="true" />
            ) : (
              <Glyph name={assist.phase === 'drafted' ? 'info' : 'alert'} size={16} weight={2.2} />
            )}
            {assist.said}
          </p>
        )}
      </div>
      {assist.phase === 'drafting' && (
        <DemoOnly>
          <p>{AD.demoTitle}</p>
          <div className="ad-actions">
            <button type="button" className="desk-text" onClick={() => end('deliver')}>
              {AD.demoDeliver}
            </button>
            <button type="button" className="desk-text" onClick={() => end('fail')}>
              {AD.demoFail}
            </button>
            <button type="button" className="desk-text" onClick={() => end('off')}>
              {AD.demoOff}
            </button>
          </div>
        </DemoOnly>
      )}
      {assist.phase === 'ready' && (
        <DemoOnly>
          <p>{AD.demoTitle}</p>
          <div className="ad-actions">
            {(['deliver', 'fail', 'off'] as const).map((one) => (
              <label key={one} className="ad-choice">
                <input
                  type="radio"
                  name={`${id}-outcome`}
                  checked={outcome === one}
                  onChange={() => setOutcome(one)}
                />
                {one === 'deliver' ? AD.demoDeliver : one === 'fail' ? AD.demoFail : AD.demoOff}
              </label>
            ))}
          </div>
        </DemoOnly>
      )}
    </div>
  );

  const tail = assist.phase === 'drafted' && (
    <div className="ad-tail">
      {assist.unread > 0 && (
        <p className="ad-read">
          {AD.notesRead(
            ASSIST_SAMPLE[ASSIST_SOURCE[state]].notes.length - assist.unread,
            assist.unread,
          )}
        </p>
      )}
      {assist.settle.length > 0 && (
        <section className="ad-settle" aria-labelledby={`${id}-settle`}>
          <h3 id={`${id}-settle`}>{AD.settle}</h3>
          <ul>
            {assist.settle.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  const ask = asking && (
    <Ask
      title={AD.askTitle(left.length)}
      line={AD.askLine(left.length)}
      keep={AD.check(left.length)}
      go={AD.createEvent}
      red={false}
      onKeep={() => {
        setAsking(false);
        const first = left[0];
        if (first != null) focusSoon(first);
      }}
      onGo={() => {
        setAsking(false);
        proceed();
      }}
    />
  );

  return {
    panel,
    tail,
    ask,
    strip,
    touch,
    holds: () => {
      if (left.length === 0) return false;
      setAsking(true);
      return true;
    },
    stripIds: (field: AssistField) => [`${stripId(field)}-mark`, `${stripId(field)}-from`],
    describedBy: (field: AssistField) =>
      proposalOf(assist, field) == null ? null : `${stripId(field)}-mark ${stripId(field)}-from`,
    proposed: (field: AssistField) => proposalOf(assist, field) != null,
  };
}

export type Assistant = NonNullable<ReturnType<typeof useAssistant>>;
