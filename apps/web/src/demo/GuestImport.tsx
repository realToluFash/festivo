import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Ask, RowWords, type Tell } from '../components/SettingsParts.tsx';
import { offButton } from '../offButton.ts';
import { AssistantAside, AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { panelStateOf, startOf } from './assistantPanel.ts';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { CLOCKS, type SampleEvent, sampleEvent } from './events.ts';
import {
  type Bulks,
  COLUMNS,
  COMPANIONS_IN_FILE,
  type Column,
  type CreateOutcome,
  type Decisions,
  FILE,
  FILTERS,
  type FileView,
  type Filter,
  IW,
  type Import,
  type ImportStart,
  KEPT_CREATED,
  type Like,
  MEANINGS,
  type Meaning,
  type Problem,
  SHEETS,
  STEPS,
  type Step,
  applyLike,
  type Summary,
  type Verb,
  choose,
  columnCounts,
  decide,
  decidedFix,
  firstMissing,
  fixesOf,
  forgetRow,
  importStart,
  importStateOf,
  likeCounts,
  likeOffer,
  likeRows,
  limitRefusal,
  missingOf,
  refuseGone,
  refuseGoneTwo,
  refuseValue,
  sampleImport,
  shown,
  shownHeld,
  summaryOf,
  verbOf,
  undo,
  undoPress,
  type Will,
  willOf,
} from './guestImport.ts';
import { WEDDING } from './guests.ts';
import { GW } from './guestsWords.ts';
import { ImportsSoFar, RunsLayers } from './ImportRuns.tsx';
import { type RunsStart, runsStart } from './importRuns.ts';
import { type Runs, useRuns } from './useImportRuns.ts';
import { LimitRefusal } from './LimitReached.tsx';
import type { Role } from './limitReached.ts';
import './guests.css';
import './limitReached.css';
import './guestImport.css';

const READING_MS = 1200;
const CREATING_MS = 900;
const KEPT_FROM = '1 December';
const KEPT_UNTIL = '8 December';

/** sc-3781: /demo/guests/import, the four steps at a desk inside the event, by ?state=. */
export function GuestImport() {
  const [params] = useSearchParams();
  const raw = params.get('state') ?? '';
  const state = importStateOf(raw);

  const assistant = params.get('assistant');

  return (
    <ImportAt
      key={`${raw}|${assistant ?? ''}`}
      start={importStart(state)}
      runs={runsStart(raw, CLOCKS.rest)}
      assistant={assistant}
    />
  );
}

/** sc-3783: ?assistant=<state> gives Import's top sc-3982's Assistant button and panel, as Guests has them. */
function ImportAt({
  start,
  runs,
  assistant,
}: {
  start: ImportStart;
  runs: RunsStart;
  assistant: string | null;
}) {
  const [event] = useState(() => sampleEvent(WEDDING));

  if (event == null) return null;

  const shell = (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar event={event} area="guests" now={CLOCKS.rest} tell={tell} inert={covered} />
      )}
      renderAside={
        assistant == null
          ? undefined
          : (tell, covered) => (
              <AssistantAside
                start={startOf(panelStateOf(assistant))}
                eventId={event.id}
                eventName={event.name}
                areaName={GW.title}
                tell={tell}
                inert={covered}
              />
            )
      }
    >
      {(tell) => <ImportPage event={event} start={start} runsAt={runs} tell={tell} />}
    </EventsShell>
  );

  return assistant == null ? (
    shell
  ) : (
    <AssistantProvider start={startOf(panelStateOf(assistant))}>{shell}</AssistantProvider>
  );
}

function ImportPage({
  event,
  start,
  runsAt,
  tell,
}: {
  event: SampleEvent;
  start: ImportStart;
  runsAt: RunsStart;
  tell: Tell;
}) {
  const runs = useRuns(runsAt, event, CLOCKS.rest, tell);
  const [step, setStep] = useState<Step>(start.step);
  const [file, setFile] = useState<FileView>(start.file);
  const [columns, setColumns] = useState<readonly Column[]>(start.columns);
  const [decisions, setDecisions] = useState<Decisions>(start.decisions);
  const [filter, setFilter] = useState<Filter>(start.filter);
  const [failed, setFailed] = useState(start.failed);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CreateOutcome>(start.outcome);
  const [role, setRole] = useState<Role>(start.role);
  const [refusing, setRefusing] = useState(start.outcome === 'plan' || start.outcome === 'ceiling');
  const [kept, setKept] = useState(start.kept);
  const [on, setOn] = useState<Import>(start.on);
  const [reopened, setReopened] = useState(start.reopened);
  const [discarding, setDiscarding] = useState(start.discarding);
  const [said, setSaid] = useState(start.said);
  const [held, setHeld] = useState(start.held);
  const [bulks, setBulks] = useState<Bulks>(start.bulks);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const summary = summaryOf(on, decisions);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    heading.current?.focus();
  }, [step, file.kind]);

  function readFile(): void {
    setFile({ kind: 'reading' });
    timer.current = window.setTimeout(() => setFile({ kind: 'sheets' }), READING_MS);
  }

  function chooseOther(): void {
    window.clearTimeout(timer.current);
    setFile({ kind: 'drop' });
  }

  function stopReading(): void {
    window.clearTimeout(timer.current);
    setFile({ kind: 'drop' });
    tell(IW.stopped);
  }

  function openRows(to: Filter, rows: readonly Problem[]): void {
    setStep('fix');
    setFilter(to);
    setHeld(null);
    const first = rows[0];
    if (first == null) return;
    window.setTimeout(() => {
      root.current?.querySelector<HTMLElement>(`[data-row="${first.row}"] h3`)?.focus();
    }, 0);
  }

  function fixOf(row: number, key: string): string {
    const problem = on.problems.find((one) => one.row === row);

    return problem == null ? '' : (fixesOf(problem).find((fix) => fix.key === key)?.label ?? '');
  }

  function decideRow(row: number, key: string): void {
    const next = decide(decisions, row, key);
    setDecisions(next);
    setHeld(likeRows(on.problems, next, row).length > 0 ? row : null);
  }

  function undoRow(row: number): void {
    setDecisions((was) => undo(was, row));
    setBulks((was) => forgetRow(was, row));
    tell(IW.undone(row));
  }

  function applyRows(row: number): void {
    const key = decisions[row];
    if (key == null) return;
    const rows = likeRows(on.problems, decisions, row);
    const next = applyLike(decisions, rows, key);
    setDecisions(next);
    setBulks((was) => ({ ...was, [row]: { key, rows } }));
    setSaid(IW.liked(fixOf(row, key), rows.length, summaryOf(on, next).open));
  }

  function undoAll(row: number): void {
    const next = undoPress(decisions, bulks, row);
    setDecisions(next.decisions);
    setBulks(next.bulks);
    setSaid(IW.undoneAll(next.back.length, summaryOf(on, next.decisions).open));
  }

  function discardKept(): void {
    setDiscarding(false);
    setOn(sampleImport());
    setReopened(false);
    setDecisions({});
    setBulks({});
    setHeld(null);
    setFilter('all');
    setColumns(COLUMNS);
    setKept(0);
    setFile({ kind: 'drop' });
    setStep('file');
  }

  function create(keep: boolean): void {
    if (busy) return;
    if (!keep && summary.open > 0) {
      openRows('open', shown(on.problems, decisions, 'open'));
      return;
    }
    setBusy(true);
    setFailed(false);
    setSaid('');
    timer.current = window.setTimeout(() => {
      setBusy(false);
      const verb = verbOf(summary) === 'update' ? 'update' : 'create';
      const refused =
        outcome === 'value'
          ? refuseValue(on, decisions, verb)
          : outcome === 'several'
            ? (refuseGoneTwo(on, decisions) ?? refuseGone(on, decisions, 'nobody'))
            : outcome === 'nobody' || outcome === 'other'
              ? refuseGone(on, decisions, outcome)
              : null;
      if (refused != null) {
        setOn(refused.on);
        setDecisions(refused.decisions);
        setOutcome('ok');
        setSaid(IW.reopened(refused.rows, verb));
        openRows('open', shown(refused.on.problems, refused.decisions, 'open'));
      } else if (outcome === 'fails') setFailed(true);
      else if (outcome === 'plan' || outcome === 'ceiling') setRefusing(true);
      else {
        setKept(keep ? summary.open : 0);
        setStep('created');
      }
    }, CREATING_MS);
  }

  return (
    <div ref={root} className="desk-page ev-page gs gi">
      <div className="ev-wide gi-page">
        <div className="ev-crumb-row">
          <nav className="ev-crumb" aria-label={GW.crumb}>
            <ol>
              <li className="ev-crumb-part">
                <Link to="/demo/events">{GW.events}</Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
                  {event.name}
                </Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to="/demo/guests">
                  {GW.title}
                </Link>
              </li>
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{IW.import}</span>
              </li>
            </ol>
          </nav>
          <AssistantButton />
          <DemoBell tell={tell} />
        </div>
        <StepBar step={step} will={step === 'file' ? null : willOf(summary)} />
        <p className="visually-hidden" role="status">
          {said}
        </p>
        {step === 'file' && (
          <FileStep
            file={file}
            runs={runs}
            heading={heading}
            onRead={readFile}
            onStop={stopReading}
            onOther={chooseOther}
            onSheet={(rows) => {
              if (rows === 0) setFile({ kind: 'refused', why: 'empty', file: FILE });
              else setStep('columns');
            }}
          />
        )}
        {step === 'columns' && (
          <ColumnsStep
            columns={columns}
            on={on}
            heading={heading}
            onChoose={(at, meaning) => setColumns((was) => choose(was, at, meaning))}
            onBack={() => {
              setStep('file');
              setFile({ kind: 'drop' });
            }}
            onNext={() => setStep(on.problems.length === 0 ? 'create' : 'fix')}
          />
        )}
        {step === 'fix' && (
          <FixStep
            on={on}
            reopened={reopened}
            onChooseAnother={() => setDiscarding(true)}
            decisions={decisions}
            bulks={bulks}
            held={held}
            filter={filter}
            heading={heading}
            onFilter={(to) => {
              setFilter(to);
              setHeld(null);
            }}
            onDecide={decideRow}
            onUndo={undoRow}
            onApply={applyRows}
            onUndoAll={undoAll}
            onBack={() => {
              setHeld(null);
              setStep('columns');
            }}
            onNext={() => {
              setHeld(null);
              setStep('create');
            }}
          />
        )}
        {step === 'create' && (
          <CreateStep
            on={on}
            decisions={decisions}
            heading={heading}
            failed={failed}
            busy={busy}
            outcome={outcome}
            role={role}
            onOutcome={setOutcome}
            onRole={setRole}
            onChange={openRows}
            onCreate={create}
          />
        )}
        {step === 'created' && (
          <CreatedStep
            created={summary.created}
            updated={summary.updated}
            skipped={summary.skipped}
            dropped={summary.dropped}
            kept={kept}
            invites={start.invites}
            heading={heading}
            tell={tell}
          />
        )}
      </div>
      <RunsLayers runs={runs} />
      {discarding && (
        <Ask
          title={IW.discardTitle(on.problems.length, on.file)}
          line={IW.discardLine(KEPT_CREATED)}
          keep={IW.discardKeep}
          go={IW.discardGo}
          onKeep={() => setDiscarding(false)}
          onGo={discardKept}
        />
      )}
      {refusing && (outcome === 'plan' || outcome === 'ceiling') && (
        <LimitRefusal
          refusal={limitRefusal(outcome, summary.created + COMPANIONS_IN_FILE)}
          role={role}
          start={{ now: 'ready' }}
          tell={tell}
          onBack={() => {
            setRefusing(false);
            heading.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function StepBar({ step, will }: { step: Step; will: Will }) {
  const at = step === 'created' ? STEPS.length : STEPS.indexOf(step);

  return (
    <div className="gi-bar">
      <ol className="gi-steps" aria-label={IW.stepsLabel}>
        {STEPS.map((one, index) => {
          const done = index < at;
          const now = index === at;

          return (
            <li
              key={one}
              className={['gi-step', done && 'is-done', now && 'is-now'].filter(Boolean).join(' ')}
              aria-current={now ? 'step' : undefined}
            >
              <span className="gi-step-mark" aria-hidden="true">
                {done ? <Glyph name="tick" size={14} weight={3} /> : index + 1}
              </span>
              <span>{IW.steps[one]}</span>
              {done && <span className="visually-hidden">, {IW.done}</span>}
            </li>
          );
        })}
      </ol>
      {will != null && (
        <p className="gi-will" aria-live="polite">
          <span className="gi-will-word">{IW.will[will.verb]}</span>
          <span className="gi-will-count">{will.count.toLocaleString('en-GB')}</span>
        </p>
      )}
    </div>
  );
}

type HeadingRef = RefObject<HTMLHeadingElement | null>;

function StepHead({
  heading,
  title,
  line,
  children,
}: {
  heading: HeadingRef;
  title: string;
  line?: string;
  children?: ReactNode;
}) {
  return (
    <header className="gi-head">
      <h1 ref={heading} className="gs-title" tabIndex={-1}>
        {title}
      </h1>
      {line != null && <p className="desk-line">{line}</p>}
      {children}
    </header>
  );
}

function FileStep({
  file,
  runs,
  heading,
  onRead,
  onStop,
  onOther,
  onSheet,
}: {
  file: FileView;
  runs: Runs;
  heading: HeadingRef;
  onRead: () => void;
  onStop: () => void;
  onOther: () => void;
  onSheet: (rows: number) => void;
}) {
  const [sheet, setSheet] = useState(0);
  const name = useId();

  if (file.kind === 'sheets') {
    return (
      <section className="gi-step-body">
        <StepHead
          heading={heading}
          title={IW.sheetsTitle}
          line={IW.sheetsLine(FILE, SHEETS.length)}
        />
        <fieldset className="desk-choices gi-sheets">
          <legend className="visually-hidden">{IW.sheetsTitle}</legend>
          <ul className="desk-rows">
            {SHEETS.map((one, index) => (
              <li key={one.name}>
                <label className={index === sheet ? 'desk-row is-picked' : 'desk-row'}>
                  <RowWords
                    title={one.name}
                    lines={[
                      one.rows === 0
                        ? IW.empty
                        : `${one.rows.toLocaleString('en-GB')} rows · ${one.headings.join(', ')}`,
                    ]}
                  />
                  <input
                    type="radio"
                    className="desk-radio"
                    name={name}
                    checked={index === sheet}
                    onChange={() => setSheet(index)}
                  />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <div className="gi-foot">
          <button type="button" className="gs-pill is-secondary gi-pill" onClick={onOther}>
            {IW.otherFile}
          </button>
          <button
            type="button"
            className="gs-pill is-primary gi-pill"
            onClick={() => onSheet(SHEETS[sheet]?.rows ?? 0)}
          >
            {IW.useSheet}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="gi-step-body">
      <StepHead heading={heading} title={IW.title} line={IW.hint} />
      <p className="desk-note">{IW.howTo}</p>
      {file.kind === 'refused' && (
        <div className="gi-refused" role="alert">
          <Glyph name="alert" size={20} weight={2.2} />
          <div>
            <h2 className="gi-refused-title">{IW.refusedTitle[file.why]}</h2>
            <p className="desk-line is-ink">{IW.refused[file.why](file.file)}</p>
            <p className="desk-line">{IW.nothing}</p>
          </div>
        </div>
      )}
      <ImportsSoFar runs={runs} />
      {file.kind === 'reading' ? (
        <div className="gi-drop is-reading" role="status">
          <span className="pending-spinner desk-turning" aria-hidden="true" />
          <span className="gi-drop-words">{IW.reading(FILE)}</span>
          <button type="button" className="gs-pill is-secondary gi-pill" onClick={onStop}>
            {IW.stop}
          </button>
        </div>
      ) : (
        <button type="button" className="gi-drop" onClick={onRead}>
          <Glyph name="page" size={28} weight={2} />
          <span className="gi-drop-words">{IW.drop}</span>
          <span className="gs-pill is-secondary gi-pill" aria-hidden="true">
            {IW.choose}
          </span>
        </button>
      )}
    </section>
  );
}

function ColumnsStep({
  columns,
  on,
  heading,
  onChoose,
  onBack,
  onNext,
}: {
  columns: readonly Column[];
  on: Import;
  heading: HeadingRef;
  onChoose: (at: number, meaning: Meaning) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const missing = missingOf(columns);
  const counts = columnCounts(columns);
  const byHeading = columns.filter((column) => column.how === 'heading').length;

  return (
    <section className="gi-step-body">
      <StepHead
        heading={heading}
        title={IW.columnsTitle}
        line={IW.columnsLine(on.file, on.rows, columns.length, byHeading)}
      />
      <div ref={box} className="gi-preview" role="region" aria-label={IW.columnsTitle}>
        <table className="gi-table">
          <thead>
            <tr>
              <th scope="col">{IW.heading}</th>
              <th scope="col">{IW.firsts}</th>
              <th scope="col">{IW.meaning}</th>
            </tr>
          </thead>
          <tbody>
            {columns.map((column, at) => {
              const mark =
                column.meaning == null ? 'needs' : column.how === 'heading' ? 'heading' : 'chose';

              return (
                <tr key={column.heading} className={mark === 'needs' ? 'is-needs' : undefined}>
                  <th scope="row">{column.heading}</th>
                  <td>
                    <ul className="gi-firsts">
                      {column.firsts.map((value, index) => (
                        <li key={index} className={value === '' ? 'is-empty' : undefined}>
                          {value === '' ? IW.emptyValue : value}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td>
                    <div className="gi-means">
                      <div className="desk-box gi-select">
                        <select
                          id={`${id}-${at}`}
                          data-column={at}
                          aria-label={`${IW.meaning}: ${column.heading}`}
                          value={column.meaning ?? ''}
                          onChange={(change) => onChoose(at, change.target.value as Meaning)}
                        >
                          {column.meaning == null && <option value="">{IW.chooseMeaning}</option>}
                          {MEANINGS.map((one) => (
                            <option key={one} value={one}>
                              {IW.meanings[one]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <span className={`gi-mark is-${mark}`}>
                        <Glyph
                          name={mark === 'needs' ? 'alert' : mark === 'heading' ? 'tick' : 'pen'}
                          size={14}
                          weight={2.6}
                        />
                        {IW.marks[mark]}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="desk-note">{IW.ignoredNote}</p>
      <p className="desk-note">
        {IW.columnCounts(counts.matched, counts.ignored, counts.toDecide)}
      </p>
      <div className="gi-foot">
        <button type="button" className="gs-pill is-secondary gi-pill" onClick={onBack}>
          {IW.back}
        </button>
        <button
          type="button"
          className="gs-pill is-primary gi-pill"
          onClick={() => {
            if (missing == null) onNext();
            else
              box.current
                ?.querySelector<HTMLSelectElement>(`[data-column="${firstMissing(columns)}"]`)
                ?.focus();
          }}
        >
          {missing != null
            ? IW.missing(missing)
            : on.problems.length === 0
              ? IW.nextCreate
              : IW.nextFix(on.problems.length)}
        </button>
      </div>
    </section>
  );
}

function FixStep({
  on,
  reopened,
  decisions,
  bulks,
  held,
  filter,
  heading,
  onFilter,
  onDecide,
  onUndo,
  onApply,
  onUndoAll,
  onBack,
  onNext,
  onChooseAnother,
}: {
  on: Import;
  reopened: boolean;
  decisions: Decisions;
  bulks: Bulks;
  held: number | null;
  filter: Filter;
  heading: HeadingRef;
  onFilter: (filter: Filter) => void;
  onDecide: (row: number, key: string) => void;
  onUndo: (row: number) => void;
  onApply: (row: number) => void;
  onUndoAll: (row: number) => void;
  onBack: () => void;
  onNext: () => void;
  onChooseAnother: () => void;
}) {
  const open = summaryOf(on, decisions).open;
  const rows = shownHeld(on.problems, decisions, filter, held);
  const likes = likeCounts(on.problems, decisions);
  const count = (one: Filter) => shown(on.problems, decisions, one).length;

  return (
    <section className="gi-step-body">
      <StepHead
        heading={heading}
        title={
          open === 0
            ? IW.fixAllDecided(on.problems.length)
            : IW.fixTitle(open, reopened ? on.problems.length : on.rows)
        }
        line={reopened ? IW.keptLine(on.file, KEPT_FROM, KEPT_UNTIL) : IW.fixLine(on.fine)}
      >
        {reopened && (
          <button type="button" className="desk-text" onClick={onChooseAnother}>
            {IW.chooseAnother}
          </button>
        )}
      </StepHead>
      <div className="gi-filters" role="group" aria-label={IW.filtersLabel}>
        {FILTERS.map((one) => (
          <button
            key={one}
            type="button"
            className="gi-filter"
            aria-pressed={one === filter}
            onClick={() => onFilter(one)}
          >
            {one === filter && <Glyph name="tick" size={14} weight={2.8} />}
            {IW.filters[one]}
            <span className="gi-filter-count">{count(one)}</span>
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="gi-nothing">{IW.nothingHere}</p>
      ) : (
        <ul className="gi-rows">
          {rows.map((problem) => (
            <ProblemRow
              key={problem.row}
              problem={problem}
              decisions={decisions}
              like={likeOffer(problem, decisions, bulks, likes)}
              onDecide={onDecide}
              onUndo={onUndo}
              onLike={(like) =>
                like.kind === 'apply' ? onApply(problem.row) : onUndoAll(problem.row)
              }
            />
          ))}
        </ul>
      )}
      <div className="gi-foot">
        {!reopened && (
          <button type="button" className="gs-pill is-secondary gi-pill" onClick={onBack}>
            {IW.back}
          </button>
        )}
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onNext}>
          {IW.nextCreate}
        </button>
      </div>
    </section>
  );
}

function ProblemRow({
  problem,
  decisions,
  like,
  onDecide,
  onUndo,
  onLike,
}: {
  problem: Problem;
  decisions: Decisions;
  like: Like;
  onDecide: (row: number, key: string) => void;
  onUndo: (row: number) => void;
  onLike: (like: NonNullable<Like>) => void;
}) {
  const done = decidedFix(problem, decisions);

  return (
    <li className={done == null ? 'gi-row' : 'gi-row is-decided'} data-row={problem.row}>
      <div className="gi-row-head">
        <span className="gi-row-no">{IW.row(problem.row)}</span>
        <h3 className={problem.name == null ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
          {problem.name ?? IW.noName}
        </h3>
        <span className="gi-kind">{IW.kinds[problem.kind]}</span>
      </div>
      <p className="desk-line is-ink">{problem.sentence}</p>
      <p className="gi-in-file">
        <span className="gi-in-file-word">{IW.inFile}</span>
        <span className="gi-in-file-value">{problem.inFile}</span>
      </p>
      {done == null ? (
        <div className="gi-fixes">
          {fixesOf(problem).map((fix) =>
            fix.key === 'drop' ? (
              <button
                key={fix.key}
                type="button"
                className="desk-text is-red"
                onClick={() => onDecide(problem.row, fix.key)}
              >
                {fix.label}
              </button>
            ) : (
              <button
                key={fix.key}
                type="button"
                className="gs-pill is-secondary gi-pill"
                onClick={() => onDecide(problem.row, fix.key)}
              >
                {fix.label}
              </button>
            ),
          )}
        </div>
      ) : (
        <div className="gi-done">
          <Glyph name={done.outcome === 'drop' ? 'slash' : 'tick'} size={16} weight={2.6} />
          <span>{done.done}</span>
          <button type="button" className="desk-text" onClick={() => onUndo(problem.row)}>
            <Glyph name="undo" size={15} weight={2.4} />
            {IW.undo}
          </button>
          {like != null && <LikeButton like={like} fix={done.label} onLike={onLike} />}
        </div>
      )}
    </li>
  );
}

/** sc-147758: one button that turns into its own way back, so focus stays where it was pressed. */
function LikeButton({
  like,
  fix,
  onLike,
}: {
  like: NonNullable<Like>;
  fix: string;
  onLike: (like: NonNullable<Like>) => void;
}) {
  const words = like.kind === 'apply' ? IW.like(like.count) : IW.undoAll(like.count);

  return (
    <button
      type="button"
      className="desk-text gi-like"
      aria-label={IW.likeName(words, fix)}
      onClick={() => onLike(like)}
    >
      <Glyph name={like.kind === 'apply' ? 'copy' : 'undo'} size={15} weight={2.4} />
      {words}
    </button>
  );
}

function CreateStep({
  on,
  decisions,
  heading,
  failed,
  busy,
  outcome,
  role,
  onOutcome,
  onRole,
  onChange,
  onCreate,
}: {
  on: Import;
  decisions: Decisions;
  heading: HeadingRef;
  failed: boolean;
  busy: boolean;
  outcome: CreateOutcome;
  role: Role;
  onOutcome: (outcome: CreateOutcome) => void;
  onRole: (role: Role) => void;
  onChange: (filter: Filter, rows: readonly Problem[]) => void;
  onCreate: (keep: boolean) => void;
}) {
  const s = summaryOf(on, decisions);
  const verb = verbOf(s);
  const decidedAs = (...outcomes: string[]) =>
    on.problems.filter((problem) => {
      const fix = decidedFix(problem, decisions);
      return fix != null && outcomes.includes(fix.outcome);
    });
  const lines = [
    {
      key: 'created',
      title: IW.summary.created(s.created),
      line: IW.summary.createdLine,
      rows: on.problems,
      filter: 'all' as const,
    },
    {
      key: 'fixed',
      title: IW.summary.fixed(s.fixed),
      line: IW.summary.fixedLine(s.updated),
      rows: decidedAs('create', 'update', 'merge'),
      filter: 'decided' as const,
    },
    {
      key: 'skipped',
      title: IW.summary.skipped(s.skipped),
      line: IW.summary.skippedLine,
      rows: decidedAs('skip'),
      filter: 'decided' as const,
    },
    {
      key: 'dropped',
      title: IW.summary.dropped(s.dropped),
      line: IW.summary.droppedLine,
      rows: decidedAs('drop'),
      filter: 'decided' as const,
    },
    {
      key: 'open',
      title: IW.summary.open(s.open),
      line:
        s.open === 0
          ? IW.summary.openLineDone
          : s.created === 0
            ? IW.summary.openLineNone
            : IW.summary.openLine,
      rows: shown(on.problems, decisions, 'open'),
      filter: 'open' as const,
    },
  ];

  return (
    <section className="gi-step-body">
      <StepHead heading={heading} title={IW.createTitle} line={IW.createLine} />
      {failed && (
        <p className="gi-failed" role="alert">
          <Glyph name="alert" size={18} weight={2.2} />
          {verb === 'update' ? IW.failedUpdate : IW.failed}
        </p>
      )}
      <ul className="desk-rows gi-summary">
        {lines.map((one) => (
          <li key={one.key} className={one.key === 'open' && s.open > 0 ? 'is-open' : undefined}>
            <div className="desk-row-words">
              <span className="desk-row-title">{one.title}</span>
              <span className="desk-row-line">{one.line}</span>
            </div>
            {one.rows.length > 0 && (
              <button
                type="button"
                className="desk-text"
                aria-label={`${IW.change}: ${one.title}`}
                onClick={() => onChange(one.filter, one.rows)}
              >
                {IW.change}
              </button>
            )}
          </li>
        ))}
      </ul>
      {verb === 'create' && (
        <p className="gi-note">
          <Glyph name="info" size={16} weight={2.2} />
          {IW.nobodyInvited}
        </p>
      )}
      {verb === 'nothing' ? (
        <>
          <p className="gi-nothing" role="status">
            {IW.nothingToAdd}
          </p>
          <div className="gi-foot">
            <Link to="/demo/guests" className="gs-pill is-primary gi-pill">
              {IW.seeThem}
            </Link>
          </div>
          <div className="gi-demo-only">
            <p>
              In the demo only. See them in Guests sends nothing and writes no audit entry. It
              clears this import’s kept rows, and the next Import opens on the drop area.
            </p>
          </div>
        </>
      ) : (
        <CreateFoot s={s} verb={verb} busy={busy} onCreate={onCreate} />
      )}
      {verb !== 'nothing' && (
        <CreateDemo
          outcome={outcome}
          role={role}
          updates={s.updated}
          onOutcome={onOutcome}
          onRole={onRole}
        />
      )}
    </section>
  );
}

function CreateFoot({
  s,
  verb,
  busy,
  onCreate,
}: {
  s: Summary;
  verb: Verb;
  busy: boolean;
  onCreate: (keep: boolean) => void;
}) {
  const count = verb === 'update' ? s.updated : s.created;
  const words =
    verb === 'update'
      ? s.open > 0
        ? IW.updateOpen(count, s.open)
        : IW.updateAll(count)
      : s.open > 0
        ? IW.createOpen(count, s.open)
        : IW.createAll(count);

  return (
    <div className="gi-foot">
      {s.open > 0 && s.created > 0 && (
        <button
          type="button"
          className="gs-pill is-secondary gi-pill"
          {...offButton(busy, { dim: false })}
          onClick={() => onCreate(true)}
        >
          {IW.createKeep(s.created, s.open)}
        </button>
      )}
      <button
        type="button"
        className="gs-pill is-primary gi-pill"
        aria-busy={busy || undefined}
        {...offButton(busy, { dim: false })}
        onClick={() => onCreate(false)}
      >
        {busy && <span className="pending-spinner desk-turning" aria-hidden="true" />}
        {busy ? (verb === 'update' ? IW.updating : IW.creating) : words}
      </button>
    </div>
  );
}

function CreateDemo({
  outcome,
  role,
  updates,
  onOutcome,
  onRole,
}: {
  outcome: CreateOutcome;
  role: Role;
  updates: number;
  onOutcome: (outcome: CreateOutcome) => void;
  onRole: (role: Role) => void;
}) {
  return (
    <div className="gi-demo-only">
      <p>In the demo only: what Create meets next.</p>
      <div className="gi-demo-pills">
        {(
          [
            ['ok', 'Creates them'],
            ['fails', 'Fails'],
            ['plan', 'Over people per event (sc-3930)'],
            ['ceiling', 'Over the 10,000 ceiling'],
            ['value', 'A mobile the API refuses (sc-130913)'],
            ...(updates > 0
              ? ([
                  ['nobody', 'A guest to update was deleted (sc-129650)'],
                  ['other', 'Deleted, and another guest has their email or mobile'],
                ] as const)
              : []),
            ...(updates >= 2
              ? ([['several', 'Two deleted: one matches nobody, one another guest']] as const)
              : []),
          ] as const
        ).map(([key, words]) => (
          <button
            key={key}
            type="button"
            className="gi-filter"
            aria-pressed={outcome === key}
            onClick={() => onOutcome(key)}
          >
            {words}
          </button>
        ))}
      </div>
      {outcome === 'plan' && (
        <div className="gi-demo-pills">
          {(
            [
              ['manage', 'billing.manage'],
              ['other', 'Anyone else'],
            ] as const
          ).map(([key, words]) => (
            <button
              key={key}
              type="button"
              className="gi-filter"
              aria-pressed={role === key}
              onClick={() => onRole(key)}
            >
              {words}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CreatedStep({
  created,
  updated,
  skipped,
  dropped,
  kept,
  invites,
  heading,
  tell,
}: {
  created: number;
  updated: number;
  skipped: number;
  dropped: number;
  kept: number;
  invites: boolean;
  heading: HeadingRef;
  tell: Tell;
}) {
  const onlyUpdated = created === 0 && updated > 0;
  const invite = invites && !onlyUpdated;

  return (
    <section className="gi-step-body">
      <div className="gi-created">
        <span className="gi-created-mark" aria-hidden="true">
          <Glyph name="tick" size={22} weight={2.8} />
        </span>
        <StepHead
          heading={heading}
          title={onlyUpdated ? IW.updatedTitle(updated) : IW.createdTitle(created)}
          line={onlyUpdated ? IW.updatedLine(skipped, dropped) : IW.createdLine(skipped, dropped)}
        />
      </div>
      {kept > 0 && (
        <p className="gi-note">
          <Glyph name="clock" size={16} weight={2.2} />
          {IW.createdKept(kept)}
        </p>
      )}
      <div className="gi-foot is-start">
        <Link
          to="/demo/guests"
          className={invite ? 'gs-pill is-secondary gi-pill' : 'gs-pill is-primary gi-pill'}
        >
          {IW.seeThem}
        </Link>
        {invite && (
          <button
            type="button"
            className="gs-pill is-primary gi-pill"
            onClick={() =>
              tell(
                `Messages opens on New message, To: the ${created.toLocaleString('en-GB')} guests this import created (sc-3942).`,
              )
            }
          >
            {IW.inviteThem}
          </button>
        )}
      </div>
      <div className="gi-demo-only">
        <p>
          {onlyUpdated
            ? 'In the demo only. Invite the new guests never shows after an import that only updated guests: nobody is new.'
            : 'In the demo only. Invite the new guests shows to messages.manage while the event invites (Live or Happening now).'}
        </p>
        {kept > 0 && <Link to="/demo/guests/import?state=kept">Press Import again</Link>}
      </div>
    </section>
  );
}
