import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Chevron, RowWords, TextAction } from '../components/SettingsParts.tsx';
import { useAboveFoot } from '../routes/app/events/aboveFoot.ts';
import { BudgetLoading, BudgetShell, Columns, PageTitle } from './BudgetParts.tsx';
import { type SampleEvent, sampleEvent } from './events.ts';
import {
  type Item,
  MAIN,
  type Reader,
  SCHEDULE_EVENT,
  dayAndTime,
  dayName,
  readerOf,
  scheduleAt,
  startsCell,
} from './schedule.ts';
import {
  type Choice,
  type Line,
  type Source,
  type SourceId,
  type StartAt,
  changedSource,
  copiedItems,
  isTicked,
  isUsed,
  itemOfLine,
  linesOf,
  overrunOf,
  previewDays,
  sourceGroups,
  sourceLine,
  sourceOf,
  startAt,
  tickedOf,
} from './startSchedule.ts';
import { type StartWords, startWords } from './startScheduleWords.ts';
import { useSwitcherStart } from './switcher.ts';
import './guests.css';
import './schedule.css';
import './templates.css';
import './startSchedule.css';

const READ_MS = 400;
const SEND_MS = 900;

const NOTICE_FOR = {
  fails: 'notAdded',
  lost: 'unconfirmed',
  changes: 'changed',
  gone: 'gone',
} as const;

/** What Schedule is handed when a copy comes back to it. */
export interface Copied {
  copied: Item[];
}

/** /demo/events/evt-wed-4/schedule/start-from (sc-206154), by ?state= and ?locale=. */
export function StartSchedulePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const raw = params.get('state');
  const locale = params.get('locale');
  const event = sampleEvent(id);
  useSwitcherStart();

  if (event == null) return <Navigate to="/demo/events" replace />;
  if (event.id !== SCHEDULE_EVENT)
    return <Navigate to={`/demo/events/${event.id}?area=schedule`} replace />;

  return (
    <StartFrom
      key={`${raw ?? ''}|${locale ?? ''}`}
      event={event}
      first={startAt(raw)}
      reader={readerOf(locale, null)}
      extra={locale == null ? '' : `locale=${locale}`}
    />
  );
}

function StartFrom({
  event,
  first,
  reader,
  extra,
}: {
  event: SampleEvent;
  first: StartAt;
  reader: Reader;
  extra: string;
}) {
  const W = startWords(reader.locale);
  const navigate = useNavigate();
  const [list, setList] = useState(first.list);
  const [picked, setPicked] = useState<SourceId | null>(first.picked);
  const [preview, setPreview] = useState(first.preview);
  const [changed, setChanged] = useState(first.notice === 'changed');
  const [choice, setChoice] = useState<Choice>(() => ({
    unticked: new Set(first.unticked),
    used: new Set(first.used),
  }));
  const [notice, setNotice] = useState(first.notice);
  const [next, setNext] = useState(first.next);
  const [gone, setGone] = useState<SourceId | null>(first.notice === 'gone' ? 'rafael' : null);
  const [adding, setAdding] = useState(false);
  const [said, setSaid] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const focusAfter = useRef<string | null>(first.notice == null ? null : 'sfe-notice');

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (focusAfter.current == null) return;
    document.getElementById(focusAfter.current)?.focus();
    focusAfter.current = null;
  });

  const source =
    picked == null ? null : changed ? changedSource(sourceOf(picked)) : sourceOf(picked);
  const lines = source == null ? [] : linesOf(source);
  const back = () => navigate(scheduleAt('empty', extra));

  function read(id: SourceId) {
    setPicked(id);
    setPreview('loading');
    timer.current = window.setTimeout(() => {
      setPreview('ready');
      focusAfter.current = 'sfe-preview';
    }, READ_MS);
  }

  function pick(id: SourceId) {
    if (adding) return;
    window.clearTimeout(timer.current);
    setChanged(false);
    setNotice(null);
    setSaid('');
    setChoice({ unticked: new Set(), used: new Set() });
    read(id);
  }

  function readList() {
    setList('loading');
    timer.current = window.setTimeout(() => {
      setList('ready');
      focusAfter.current = 'sfe-list';
    }, READ_MS);
  }

  /** A warning that a press brings, on any line, is said once; one already showing is not said again. */
  function choose(now: Choice) {
    const wordsFor = (line: Line, given: Choice) => {
      const over = overrunOf(line, lines, given);

      return over == null ? null : W.overrunsSaid(line.title, W.overruns(over.by, over.next));
    };
    setSaid(
      lines
        .filter((line) => wordsFor(line, now) !== wordsFor(line, choice))
        .map((line) => wordsFor(line, now))
        .filter((one) => one != null)
        .join(' '),
    );
    setChoice(now);
  }

  function add() {
    if (adding || tickedOf(lines, choice).length === 0) return;
    setAdding(true);
    setNotice(null);
    timer.current = window.setTimeout(() => {
      setAdding(false);
      setNext('adds');
      if (next === 'filled') {
        navigate(scheduleAt('copyRefused', extra), { replace: true });
        return;
      }
      if (next === 'adds') {
        const state: Copied = { copied: copiedItems(lines, choice) };
        navigate(scheduleAt('copied', extra), { state, replace: true });
        return;
      }
      if (next === 'gone') {
        setGone(picked);
        setPicked(null);
      }
      if (next === 'changes') setChanged(true);
      setNotice(NOTICE_FOR[next]);
      focusAfter.current = 'sfe-notice';
    }, SEND_MS);
  }

  const groups = sourceGroups(W, first.typeless, gone);

  return (
    <BudgetShell
      event={event}
      area="schedule"
      trail={[{ label: W.schedule, to: scheduleAt('empty', extra) }, { label: W.title }]}
    >
      {() => (
        <div className="sfe" lang={reader.locale.slice(0, 2)}>
          <PageTitle title={W.title} />
          {notice === 'gone' && <NoticeBox kind="broken">{W.gone}</NoticeBox>}
          {list === 'loading' ? (
            <BudgetLoading words={W.listLoading} card={false} />
          ) : list === 'failed' ? (
            <div className="desk-failed" role="alert">
              <p className="desk-line is-ink">{W.listFailed}</p>
              <TextAction label={W.tryAgain} onClick={readList} />
            </div>
          ) : list === 'none' ? (
            <section className="sfe-none" aria-labelledby="sfe-none">
              <h2 id="sfe-none">{W.none}</h2>
              <p className="desk-line">{W.noneLine}</p>
              <button type="button" className="gs-pill is-primary" onClick={back}>
                {W.back}
              </button>
            </section>
          ) : (
            <Columns
              left={
                <>
                  <p id="sfe-list" className="tpl-intro" tabIndex={-1}>
                    {W.intro}
                  </p>
                  {first.typeless && <p className="tpl-intro">{W.noType}</p>}
                  {groups.map((group) => (
                    <Group
                      key={group.name ?? 'all'}
                      name={group.name}
                      sources={group.sources}
                      picked={picked}
                      words={W}
                      reader={reader}
                      onPick={pick}
                    />
                  ))}
                </>
              }
              right={
                source == null ? (
                  <p className="sfe-choose">{W.choose}</p>
                ) : preview === 'loading' ? (
                  <BudgetLoading words={W.previewLoading} card={false} />
                ) : preview === 'failed' ? (
                  <div className="desk-failed" role="alert">
                    <h2 className="tpl-preview-title">{source.name}</h2>
                    <p className="desk-line is-ink">{W.previewFailed}</p>
                    <TextAction label={W.tryAgain} onClick={() => read(source.id)} />
                  </div>
                ) : (
                  <Preview
                    source={source}
                    lines={lines}
                    choice={choice}
                    words={W}
                    reader={reader}
                    adding={adding}
                    notice={notice}
                    onChoose={choose}
                    onAdd={add}
                    onBack={back}
                  />
                )
              }
            />
          )}
          <p className="visually-hidden" role="status">
            {said}
          </p>
        </div>
      )}
    </BudgetShell>
  );
}

function NoticeBox({ kind, children }: { kind: 'broken' | 'changed'; children: ReactNode }) {
  return (
    <div id="sfe-notice" className={`sfe-notice is-${kind}`} role="alert" tabIndex={-1}>
      <Glyph name={kind === 'broken' ? 'alert' : 'warn'} size={18} weight={2.2} />
      <p>{children}</p>
    </div>
  );
}

function Group({
  name,
  sources,
  picked,
  words: W,
  reader,
  onPick,
}: {
  name: string | null;
  sources: readonly Source[];
  picked: SourceId | null;
  words: StartWords;
  reader: Reader;
  onPick: (id: SourceId) => void;
}) {
  const id = useId();

  return (
    <section
      className="tpl-group"
      {...(name == null ? { 'aria-label': W.title } : { 'aria-labelledby': id })}
    >
      {name != null && (
        <h2 id={id} className="tpl-caps">
          {name}
        </h2>
      )}
      <ul className="desk-rows bud-rows">
        {sources.map((source) => (
          <li key={source.id}>
            <button
              type="button"
              className={source.id === picked ? 'desk-row sfe-source is-on' : 'desk-row sfe-source'}
              aria-current={source.id === picked ? 'true' : undefined}
              onClick={() => onPick(source.id)}
            >
              <span className="bud-lead tpl-lead">
                <Glyph name={source.id === picked ? 'tick' : 'calendar'} size={20} />
              </span>
              <RowWords title={source.name} lines={[sourceLine(source, W, reader)]} />
              <Chevron />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Preview({
  source,
  lines,
  choice,
  words: W,
  reader,
  adding,
  notice,
  onChoose,
  onAdd,
  onBack,
}: {
  source: Source;
  lines: readonly Line[];
  choice: Choice;
  words: StartWords;
  reader: Reader;
  adding: boolean;
  notice: StartAt['notice'];
  onChoose: (next: Choice) => void;
  onAdd: () => void;
  onBack: () => void;
}) {
  const foot = useRef<HTMLDivElement>(null);
  const onFocus = useAboveFoot(foot);
  const left = lines.filter((line) => line.left != null);
  const nothing = left.length === lines.length;
  const count = tickedOf(lines, choice).length;

  return (
    <section className="sfe-preview" aria-labelledby="sfe-preview" onFocus={onFocus}>
      <h2 id="sfe-preview" className="tpl-preview-title" tabIndex={-1}>
        {source.name}
      </h2>
      {notice === 'changed' && <NoticeBox kind="changed">{W.changed}</NoticeBox>}
      {nothing ? (
        <div className="sfe-none">
          <h3>{W.allLeftOut}</h3>
          <p className="desk-line">{W.allLeftOutLine}</p>
        </div>
      ) : (
        <p className="tpl-preview-line">{W.stays(source.name)}</p>
      )}
      {!nothing && !source.finished && <p className="tpl-preview-line">{W.notFinished}</p>}
      {previewDays(lines).map(({ day, tables }) => (
        <section key={day} className="sfe-day" aria-labelledby={`sfe-day-${day}`}>
          <h3 id={`sfe-day-${day}`}>{dayName(day, reader)}</h3>
          {tables.map((table, at) => (
            <section
              key={table.place}
              className="sfe-place"
              aria-labelledby={`sfe-place-${day}-${at}`}
            >
              <h4 id={`sfe-place-${day}-${at}`}>{table.place === MAIN ? W.main : table.place}</h4>
              <ul className="sfe-lines">
                {table.lines.map((line) => (
                  <PreviewLine
                    key={line.id}
                    line={line}
                    lines={lines}
                    day={day}
                    choice={choice}
                    held={adding}
                    words={W}
                    reader={reader}
                    onChoose={onChoose}
                  />
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
      {left.length > 0 && (
        <section className="sfe-day" aria-labelledby="sfe-left">
          <h3 id="sfe-left">{W.leftOut}</h3>
          <ul className="sfe-lines">
            {left.map((line) => (
              <li key={line.id} className="sfe-left">
                <span className="sfe-title">{`${dayAndTime(line.starts, reader)} · ${line.title}`}</span>
                <span className="sfe-left-why">
                  <Glyph name="alert" size={15} weight={2.2} />
                  <span>
                    <b>{W.leftOutLine}</b> {W.reason[line.left ?? 'outside']}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div ref={foot} className="sfe-foot">
        {(notice === 'notAdded' || notice === 'unconfirmed') && (
          <NoticeBox kind="broken">{W[notice]}</NoticeBox>
        )}
        {nothing ? (
          <button type="button" className="gs-pill is-secondary" onClick={onBack}>
            {W.back}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="tpl-primary sfe-add"
              aria-disabled={count === 0 || adding || undefined}
              aria-describedby={count === 0 ? 'sfe-tick-one' : undefined}
              onClick={onAdd}
            >
              {adding ? W.adding : count === 0 ? W.addNone : W.add(count)}
            </button>
            {count === 0 && (
              <p id="sfe-tick-one" className="sfe-tick-one">
                {W.tickOne}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const toggled = (set: ReadonlySet<string>, id: string): Set<string> => {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);

  return next;
};

function PreviewLine({
  line,
  lines,
  day,
  choice,
  held,
  words: W,
  reader,
  onChoose,
}: {
  line: Line;
  lines: readonly Line[];
  day: string;
  choice: Choice;
  held: boolean;
  words: StartWords;
  reader: Reader;
  onChoose: (next: Choice) => void;
}) {
  const id = useId();
  const ticked = isTicked(line, choice);
  const used = isUsed(line, choice);
  const over = overrunOf(line, lines, choice);
  const planned = line.lasts;

  return (
    <li className={ticked ? 'sfe-line' : 'sfe-line is-off'}>
      <label className="sfe-pick">
        <input
          type="checkbox"
          className="gs-box"
          checked={ticked}
          disabled={held}
          aria-describedby={id}
          onChange={() => onChoose({ ...choice, unticked: toggled(choice.unticked, line.id) })}
        />
        <span className="sfe-time">{startsCell(itemOfLine(line, choice), day, reader)}</span>
        <span className="sfe-title">{line.title}</span>
      </label>
      <div className="sfe-more">
        <div id={id} className="sfe-facts">
          {!ticked && <span className="sfe-off">{W.notAdding}</span>}
          <span>{lengthLine(line, used, W)}</span>
          {line.role != null && <span>{line.role}</span>}
          {line.fixed && (
            <span className="ro-pill">
              <Glyph name="lock" size={13} weight={2.4} />
              {W.fixed}
            </span>
          )}
        </div>
        {over != null && (
          <p className="sfe-over">
            <Glyph name="warn" size={16} weight={2.2} />
            {W.overruns(over.by, over.next)}
          </p>
        )}
        {ticked && line.ran != null && line.ran !== planned && (
          <button
            type="button"
            className="desk-text sfe-use"
            aria-label={
              !used
                ? W.takeRanFor(line.ran, line.title)
                : planned == null
                  ? W.goBackNoneFor(line.title)
                  : W.goBackFor(planned, line.title)
            }
            aria-disabled={held || undefined}
            onClick={() => {
              if (!held) onChoose({ ...choice, used: toggled(choice.used, line.id) });
            }}
          >
            {!used ? W.takeRan(line.ran) : planned == null ? W.goBackNone : W.goBack(planned)}
          </button>
        )}
      </div>
    </li>
  );
}

function lengthLine(line: Line, used: boolean, W: StartWords): string {
  if (line.ran == null) return line.lasts == null ? W.noLength : W.minutes(line.lasts);
  if (used)
    return `${W.asRan(line.ran)} · ${line.lasts == null ? W.wasNotPlanned : W.wasPlanned(line.lasts)}`;

  return `${line.lasts == null ? W.notPlanned : W.planned(line.lasts)} · ${W.ran(line.ran)}`;
}
