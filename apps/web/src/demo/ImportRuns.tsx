import { type FocusEvent, useEffect, useId, useRef, useState } from 'react';

import { Glyph, type GlyphName } from '../components/Glyph.tsx';
import { Ask } from '../components/SettingsParts.tsx';
import { UNDO_SECONDS, nextCount } from './guestRemove.ts';
import {
  RW,
  type ReverseEnds,
  type Run,
  type RunState,
  runState,
  toRemove,
  when,
} from './importRuns.ts';
import type { Runs } from './useImportRuns.ts';
import './guestRemove.css';
import './importRuns.css';

const STATE_GLYPH: Record<RunState['kind'], GlyphName> = {
  reversible: 'clock',
  late: 'lock',
  nothing: 'slash',
  reversed: 'undo',
};

/** Imports so far: above the file picker, absent with no runs (sc-3783). */
export function ImportsSoFar({ runs }: { runs: Runs }) {
  const heading = useId();
  const alert = useRef<HTMLHeadingElement>(null);
  const refused = runs.refused;

  useEffect(() => {
    if (refused == null) return;
    const timer = window.setTimeout(() => alert.current?.focus(), 0);

    return () => window.clearTimeout(timer);
  }, [refused]);

  if (runs.runs.length === 0) return null;
  const anyReversible = runs.runs.some(
    (run) => runState(run, runs.now, runs.startsAt).kind === 'reversible',
  );

  return (
    <section className="ir" aria-labelledby={heading}>
      <header className="ir-head">
        <h2 id={heading} className="ir-heading">
          {RW.title}
        </h2>
        <p className="desk-line">{RW.line}</p>
      </header>
      {runs.refused != null && (
        <div className="gi-refused" role="alert">
          <Glyph name="alert" size={20} weight={2.2} />
          <div>
            <h3 ref={alert} className="gi-refused-title" tabIndex={-1}>
              {RW.refused[runs.refused].title}
            </h3>
            <p className="desk-line is-ink">{RW.refused[runs.refused].line}</p>
          </div>
        </div>
      )}
      <ul className="ir-runs">
        {runs.runs.map((run) => (
          <RunRow key={run.id} run={run} runs={runs} />
        ))}
      </ul>
      {anyReversible && <ReverseDemo ends={runs.ends} onEnds={runs.onEnds} />}
    </section>
  );
}

function RunRow({ run, runs }: { run: Run; runs: Runs }) {
  const title = useId();
  const state = runState(run, runs.now, runs.startsAt);
  const at = (iso: string | Date) => when(new Date(iso), runs.timeZone, runs.now);

  return (
    <li className="ir-run">
      <div className="ir-words">
        <h3 id={title} className="ir-title">
          {at(run.ranAt)} · “{run.file}”
        </h3>
        <p className="desk-line is-ink">{RW.counts(run)}</p>
        <p className="desk-line">{RW.by(run.by)}</p>
        <p className={`ir-state is-${state.kind}`}>
          <Glyph name={STATE_GLYPH[state.kind]} size={16} weight={2.4} />
          <span>{stateWords(state, at)}</span>
        </p>
      </div>
      {state.kind === 'reversible' && (
        <button
          type="button"
          className="gs-pill is-secondary gi-pill ir-reverse"
          data-run={run.id}
          aria-describedby={title}
          onClick={() => runs.onAsk(run.id)}
        >
          {RW.reverse}
        </button>
      )}
    </li>
  );
}

function stateWords(state: RunState, at: (iso: string | Date) => string): string {
  switch (state.kind) {
    case 'reversible':
      return RW.until(at(state.until), state.why);
    case 'late':
      return RW.late[state.why];
    case 'nothing':
      return RW.nothing;
    case 'reversed':
      return [
        RW.reversed(at(state.reversal.at), state.reversal),
        ...(state.reversal.kept > 0 ? [RW.kept(state.reversal.kept)] : []),
      ].join(' ');
  }
}

function ReverseDemo({ ends, onEnds }: { ends: ReverseEnds; onEnds: (ends: ReverseEnds) => void }) {
  return (
    <div className="gi-demo-only">
      <p>In the demo only: what Reverse it meets next.</p>
      <div className="gi-demo-pills">
        {(
          [
            ['removes', 'Removes them'],
            ['notReversible', 'The event starts meanwhile: 409 import_not_reversible'],
            ['reversed', 'Someone else reverses it first: 409 import_reversed'],
          ] as const
        ).map(([key, words]) => (
          <button
            key={key}
            type="button"
            className="gi-filter"
            aria-pressed={ends === key}
            onClick={() => onEnds(key)}
          >
            {words}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The dialog and the result, on the page's layer rather than inside the first step. */
export function RunsLayers({ runs }: { runs: Runs }) {
  const asking = runs.asking;

  return (
    <>
      {asking != null && (
        <Ask
          title={RW.askTitle(asking.file)}
          line={RW.askLine(toRemove(asking))}
          keep={RW.keep}
          go={RW.go}
          busy={runs.reversing ? 'Reversing…' : undefined}
          keepFirst
          onKeep={runs.onKeep}
          onGo={runs.onReverse}
        >
          {asking.arrived > 0 && <p>{RW.askArrived(asking.arrived)}</p>}
        </Ask>
      )}
      {runs.undo?.reversed != null && (
        <ReversedMessage
          key={runs.undo.id}
          reversal={runs.undo.reversed}
          onUndo={runs.onUndo}
          onGone={runs.onGone}
        />
      )}
    </>
  );
}

/** sc-3774's bottom message: Undo for 10 seconds, paused while focus or the pointer is on it. */
function ReversedMessage({
  reversal,
  onUndo,
  onGone,
}: {
  reversal: NonNullable<Run['reversed']>;
  onUndo: () => void;
  onGone: () => void;
}) {
  const [left, setLeft] = useState(UNDO_SECONDS);
  const focused = useRef(false);
  const pointed = useRef(false);
  const gone = useRef(onGone);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);

  useEffect(() => {
    button.current?.focus();
    const timer = window.setInterval(
      () => setLeft((was) => nextCount(was, focused.current || pointed.current)),
      1000,
    );

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (left === 0) gone.current();
  }, [left]);

  function blurred(event: FocusEvent<HTMLDivElement>): void {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    focused.current = false;
  }

  return (
    <div
      className="toast gr-undo"
      role="status"
      onPointerEnter={() => {
        pointed.current = true;
      }}
      onPointerLeave={() => {
        pointed.current = false;
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={blurred}
    >
      <p className="toast-words">
        {RW.done(reversal.removed)}
        {reversal.kept > 0 && ` ${RW.kept(reversal.kept)}`}
        <span className="visually-hidden"> Undo is open for 10 seconds.</span>
      </p>
      <span className="gr-count" aria-hidden="true">
        {left} s
      </span>
      <button ref={button} type="button" className="toast-undo" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
