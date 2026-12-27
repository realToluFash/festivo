import { callingCode, formatPhone } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Skeleton } from '../components/Skeleton.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import { GuestImportPasteBox } from '../routes/app/events/GuestImportPasteBox.tsx';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { type SampleEvent, sampleEvent } from './events.ts';
import { clockOfKitchen } from './kitchen.ts';
import { Wrong } from './MenuServed.tsx';
import { keptInbox, waitingLine } from './messages.ts';
import { type Entry, RW, rosterAt } from './roster.ts';
import {
  type Act,
  CW,
  type CrewPlan,
  type CrewRow,
  type Done,
  type Issue,
  LISTS,
  NOT_ALLOWED,
  NO_ANSWER,
  type Outcome,
  type Pair,
  type PasteStart,
  type Refused,
  type Review,
  type RowCheck,
  type Settled,
  type World,
  act,
  addCrew,
  boxWrong,
  checkRow,
  chooseJob,
  chooseRowJob,
  chooseShift,
  codeRest,
  editRow,
  everyoneIssue,
  followEveryone,
  jobOfRow,
  kept,
  likeCoded,
  linesOf,
  mobileOfRow,
  needsLook,
  offered,
  openRows,
  openWrong,
  orgCode,
  pasteStart,
  readCrew,
  refuse,
  refusedFor,
  shiftAt,
  shiftOfRow,
  typeNumber,
} from './rosterPaste.ts';
import { COUNTRIES, codeChoice } from './rules.ts';
import { Select } from './Stations.tsx';
import { STATIONS_EVENT } from './stations.ts';
import { useSwitcherStart } from './switcher.ts';
import './guests.css';
import './menu.css';
import './stations.css';
import './guestImport.css';
import './rosterPaste.css';

const ADDING_MS = 600;
const RETRY_MS = 600;

/** /demo/events/evt-wed-4/staff/roster/paste (sc-209812): a crew's message onto the roster, by ?state=. */
export function RosterPastePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const raw = params.get('state');
  const event = sampleEvent(id);
  useSwitcherStart();

  if (event == null) return <Navigate to="/demo/events" replace />;
  if (event.id !== STATIONS_EVENT)
    return <Navigate to={`/demo/events/${event.id}?area=staff`} replace />;

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area="staff"
          now={clockOfKitchen()}
          tell={tell}
          inert={covered}
          waiting={waitingLine(keptInbox())}
        />
      )}
    >
      {(tell) => (
        <RosterPaste
          key={raw ?? ''}
          first={pasteStart(raw)}
          from={(location.state as { entries?: Entry[] } | null)?.entries ?? null}
          event={event}
          tell={tell}
        />
      )}
    </EventsShell>
  );
}

type Settle = (next: Review, focus: string, first?: string) => void;

const rowTitle = (id: number) => `rp-row-${id}`;
const undoAt = (id: number, by: Settled | 'remove') => `rp-${id}-undo-${by}`;

function afterAct(id: number, what: Act): string {
  if (typeof what === 'object') return undoAt(id, 'use');

  return what === 'noShift' || what === 'noJob' ? rowTitle(id) : undoAt(id, what);
}

const FIRST_WRONG = '.rp [data-look], .rp .rp-pair select[aria-invalid="true"]';

function RosterPaste({
  first,
  from,
  event,
  tell,
}: {
  first: PasteStart;
  from: Entry[] | null;
  event: SampleEvent;
  tell: Tell;
}) {
  const navigate = useNavigate();
  const [text, setText] = useState(first.text);
  const [wrong, setWrong] = useState(first.wrong);
  const [review, setReview] = useState<Review | null>(first.review);
  const [checking, setChecking] = useState(first.review != null && !first.back);
  const [world, setWorld] = useState(() =>
    from == null ? first.world : { ...first.world, entries: from },
  );
  const [outcome, setOutcome] = useState<Outcome>(first.outcome);
  const [refused, setRefused] = useState<Refused | null>(first.refused);
  const [load, setLoad] = useState(first.load);
  const [erased, setErased] = useState(first.erased);
  const [early, setEarly] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState({ text: '', said: 0 });
  const focusAfter = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (focusAfter.current == null) return;
    const there =
      focusAfter.current === 'first-wrong'
        ? document.querySelector<HTMLElement>(FIRST_WRONG)
        : document.getElementById(focusAfter.current);
    there?.focus();
    focusAfter.current = null;
  });

  const say = (words: string) => setLive((was) => ({ text: words, said: was.said + 1 }));
  const { plan, entries } = world;

  function leave(roster: { entries?: readonly Entry[]; bar?: string[] | null }) {
    void navigate(rosterAt(), {
      state: { roster: { entries: roster.entries ?? entries, focus: 'rs-paste', ...roster } },
    });
  }

  const changed = review != null && review.text !== text;

  function type(typed: string) {
    setText(typed);
    setWrong((was) => (was != null && boxWrong(typed) === was ? was : null));
    if (review != null && !changed && typed !== review.text) say(CW.changed);
  }

  function read() {
    const no = boxWrong(text);
    setWrong(no);
    if (no != null) return;
    const next = review != null && !changed ? review : openWrong(readCrew(text), world);
    setReview(next);
    setChecking(true);
    setRefused(null);
    setEarly(null);
    const open = openRows(next, plan, entries).length;
    say(CW.readSaid(next.rows.length, open, everyoneIssue(next, plan) != null));
    focusAfter.current = 'rp-title';
  }

  function change(next: Review) {
    setReview(openWrong(next, world));
    setRefused(null);
    setEarly(null);
  }

  function settle(next: Review, focus: string, first = '') {
    change(next);
    const left = CW.settled(
      openRows(next, plan, entries).length,
      everyoneIssue(next, plan) != null,
    );
    say(`${first} ${left}`.trim());
    focusAfter.current = focus;
  }

  function retry() {
    setLoad('loading');
    timer.current = window.setTimeout(() => setLoad('ready'), RETRY_MS);
  }

  function add() {
    if (review == null || busy) return;
    const open = openRows(review, plan, entries).length;
    const shared = everyoneIssue(review, plan) != null;
    if (open > 0 || shared) {
      setRefused(null);
      setEarly(shared ? CW.stoppedShared : CW.stopped(open));
      focusAfter.current = 'first-wrong';
      return;
    }
    setBusy(true);
    setRefused(null);
    setEarly(null);
    say(CW.adding);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      if (outcome === 'erased') {
        setErased(true);
        setReview(null);
        setText('');
        focusAfter.current = 'rp-gone';
        return;
      }
      if (outcome === 'notAllowed') {
        setRefused(NOT_ALLOWED);
        focusAfter.current = 'rp-add';
        return;
      }
      const after = outcome === 'ok' || outcome === 'fails' ? null : refuse(review, world, outcome);
      if (after == null && outcome !== 'fails') {
        const { made, said } = addCrew(review, plan, `pasted${Date.now()}`);
        leave({ entries: [...entries, ...made], bar: [said] });
        return;
      }
      setOutcome('ok');
      if (after == null) {
        setRefused(NO_ANSWER);
        focusAfter.current = 'rp-add';
        return;
      }
      setReview(openWrong(after.review, after.world));
      setWorld(after.world);
      setRefused(refusedFor(after.why));
      focusAfter.current = 'first-wrong';
    }, ADDING_MS);
  }

  if (erased || load !== 'ready')
    return (
      <div className="desk-page ev-page gs mn sn gi rp">
        <div className="ev-wide gi-page">
          <Crumbs event={event} tell={tell} erased={erased} />
          <h1 id="rp-title" className="gs-title" tabIndex={-1}>
            {CW.title}
          </h1>
          {erased ? (
            <Gone
              onClose={() => {
                void navigate(rosterAt('staffErased'));
                focusWhenFree(() => document.getElementById('staffing-erased'));
              }}
            />
          ) : load === 'loading' ? (
            <Skeleton words={CW.loading} shape="cards" cards={[{ lines: 4 }]} />
          ) : (
            <div className="sn-card" role="alert">
              <p className="mn-failed">
                <Glyph name="alert" size={17} weight={2.2} />
                {CW.loadFailed}
              </p>
              <div>
                <button type="button" className="gs-pill is-secondary" onClick={retry}>
                  {CW.tryAgain}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );

  return (
    <div className="desk-page ev-page gs mn sn gi rp">
      <div className="ev-wide gi-page">
        <Crumbs event={event} tell={tell} />
        <p className="visually-hidden" role="status">
          <span key={live.said}>{live.text}</span>
        </p>
        <Steps at={checking && review != null ? 1 : 0} />
        {!checking || review == null ? (
          <section className="gi-step-body">
            <header className="gi-head">
              <h1 id="rp-title" className="gs-title" tabIndex={-1}>
                {CW.title}
              </h1>
              <p className="desk-line">{CW.intro}</p>
              <p className="desk-line is-ink">{CW.adults}</p>
            </header>
            <GuestImportPasteBox
              text={text}
              nothing={wrong != null}
              focusBox
              words={{
                label: CW.label,
                nothing: wrong === 'tooMany' ? CW.tooMany(linesOf(text).length) : CW.nothing,
                hint: review == null ? CW.hint : `${CW.hint}\n${changed ? CW.changed : CW.same}`,
                useFile: CW.cancel,
                read: CW.read,
              }}
              onText={type}
              onRead={read}
              onFile={() => leave({})}
            >
              <DemoLists onPick={type} />
            </GuestImportPasteBox>
          </section>
        ) : (
          <Check
            review={review}
            world={world}
            refused={refused}
            early={early}
            busy={busy}
            outcome={outcome}
            onChange={change}
            onSettle={settle}
            onOutcome={setOutcome}
            onBack={() => {
              setChecking(false);
              setRefused(null);
              setEarly(null);
            }}
            onAdd={add}
          />
        )}
      </div>
    </div>
  );
}

/** The erasure ran while the crew was checked: it takes the rows' place, so no pasted name or number stays on the page (as sc-210538). */
function Gone({ onClose }: { onClose: () => void }) {
  return (
    <section className="gi-step-body">
      <div id="rp-gone" className="gi-refused" role="alert" tabIndex={-1}>
        <Glyph name="alert" size={18} weight={2.2} />
        <div className="rp-told">
          <p className="gi-refused-title">{CW.staleTitle}</p>
          <p>{CW.erased}</p>
        </div>
      </div>
      <div className="gi-foot">
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onClose}>
          {CW.close}
        </button>
      </div>
    </section>
  );
}

function Crumbs({
  event,
  tell,
  erased = false,
}: {
  event: SampleEvent;
  tell: Tell;
  erased?: boolean;
}) {
  return (
    <div className="ev-crumb-row">
      <nav className="ev-crumb" aria-label="Breadcrumb">
        <ol>
          <li className="ev-crumb-part">
            <Link to="/demo/events">Events</Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
              {event.name}
            </Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={`/demo/events/${event.id}/staff`}>
              {RW.title}
            </Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={rosterAt(erased ? 'staffErased' : undefined)}>
              {RW.roster}
            </Link>
          </li>
          <li className="ev-crumb-part" aria-current="page">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <span className="ev-crumb-name">{CW.title}</span>
          </li>
        </ol>
      </nav>
      <DemoBell tell={tell} />
    </div>
  );
}

function Steps({ at }: { at: number }) {
  return (
    <div className="gi-bar">
      <ol className="gi-steps" aria-label={CW.stepsLabel}>
        {CW.steps.map((name, index) => {
          const done = index < at;
          const now = index === at;

          return (
            <li
              key={name}
              className={['gi-step', done && 'is-done', now && 'is-now'].filter(Boolean).join(' ')}
              aria-current={now ? 'step' : undefined}
            >
              <span className="gi-step-mark" aria-hidden="true">
                {done ? <Glyph name="tick" size={14} weight={3} /> : index + 1}
              </span>
              <span>{name}</span>
              {done && <span className="visually-hidden">, {CW.stepDone}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function DemoLists({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="gi-demo-only">
      <p>In the demo only: what to paste. Nothing is read from your clipboard.</p>
      <div className="gi-demo-pills">
        {(
          [
            ['Fifteen waiters', LISTS.crew],
            ['A message as it comes', LISTS.mixed],
            ['230 lines', LISTS.tooMany],
            ['Only spaces', '   \n  '],
          ] as const
        ).map(([name, list]) => (
          <button key={name} type="button" className="gi-filter" onClick={() => onPick(list)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

const OUTCOMES: readonly [Outcome, string][] = [
  ['ok', 'Everyone is added'],
  ['places', 'Places filled since'],
  ['shiftGone', 'The shift was removed'],
  ['jobGone', 'The job was removed'],
  ['match', 'A number joined the roster'],
  ['notAllowed', 'No longer allowed'],
  ['erased', 'Staff details erased'],
  ['fails', 'No answer comes back'],
];

function Check({
  review,
  world,
  refused,
  early,
  busy,
  outcome,
  onChange,
  onSettle,
  onOutcome,
  onBack,
  onAdd,
}: {
  review: Review;
  world: World;
  refused: Refused | null;
  early: string | null;
  busy: boolean;
  outcome: Outcome;
  onChange: (next: Review) => void;
  onSettle: Settle;
  onOutcome: (next: Outcome) => void;
  onBack: () => void;
  onAdd: () => void;
}) {
  const { plan, entries } = world;
  const outcomes = OUTCOMES.filter(
    ([one]) =>
      one === 'ok' ||
      one === 'notAllowed' ||
      one === 'erased' ||
      one === 'fails' ||
      refuse(review, world, one) != null,
  );
  const chosen = outcomes.some(([one]) => one === outcome) ? outcome : 'ok';
  const n = kept(review).length;
  const open = openRows(review, plan, entries).length;

  return (
    <section className="gi-step-body">
      <header className="gi-head">
        <h1 id="rp-title" className="gs-title" tabIndex={-1}>
          {CW.check(open, n)}
        </h1>
        <p className="desk-line">{n === 0 ? CW.nobody : CW.checkLine}</p>
      </header>
      {refused != null && (
        <div className="gi-refused" role="alert">
          <Glyph name="alert" size={18} weight={2.2} />
          <div className="rp-told">
            <p className="gi-refused-title">{refused.title}</p>
            <p>{refused.line}</p>
            {refused.what != null && (
              <ul className="rp-what">
                <li>{refused.what}</li>
              </ul>
            )}
          </div>
        </div>
      )}
      <div className="rp-check" inert={busy}>
        {n > 0 && <Everyone review={review} plan={plan} onChange={onChange} onSettle={onSettle} />}
        <ol className="gi-rows" aria-label={CW.rows}>
          {review.rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              check={checkRow(review, plan, entries, row)}
              review={review}
              plan={plan}
              entries={entries}
              onChange={onChange}
              onSettle={onSettle}
            />
          ))}
        </ol>
      </div>
      <div className="rp-dock">
        {early != null && (
          <p className="rp-early" role="alert">
            {early}
          </p>
        )}
        <div className="gi-foot">
          <button
            type="button"
            className="gs-pill is-secondary gi-pill"
            disabled={busy}
            onClick={onBack}
          >
            {CW.back}
          </button>
          {n > 0 && (
            <button
              id="rp-add"
              type="button"
              className="gs-pill is-primary gi-pill"
              aria-busy={busy || undefined}
              onClick={onAdd}
            >
              {busy ? CW.adding : CW.go(n)}
            </button>
          )}
        </div>
      </div>
      {n > 0 && (
        <div className="gi-demo-only">
          <p>
            In the demo only: what happens at Add. A change that touches nobody here is left out.
          </p>
          <div className="gi-demo-pills">
            {outcomes.map(([one, name]) => (
              <button
                key={one}
                type="button"
                className="gi-filter"
                aria-pressed={one === chosen}
                onClick={() => onOutcome(one)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Everyone({
  review,
  plan,
  onChange,
  onSettle,
}: {
  review: Review;
  plan: CrewPlan;
  onChange: (next: Review) => void;
  onSettle: Settle;
}) {
  const { everyone } = review;
  const issue = everyoneIssue(review, plan);

  return (
    <section className="sn-card" aria-labelledby="rp-everyone">
      <div className="sn-card-names">
        <h2 id="rp-everyone" tabIndex={-1}>
          {CW.everyone}
        </h2>
      </div>
      <PairFields
        id="rp-all"
        pair={everyone}
        plan={plan}
        issue={issue}
        onJob={(job) => onChange(chooseJob(review, plan, job))}
        onShift={(shift) => onChange(chooseShift(review, shift))}
      />
      {issue != null && (
        <IssueBlock
          id="rp-all-issue"
          issue={issue}
          onAct={(what) =>
            onSettle(
              {
                ...review,
                everyone: {
                  job: what === 'noJob' ? '' : everyone.job,
                  shift: '',
                  lost: null,
                },
              },
              'rp-everyone',
            )
          }
        />
      )}
    </section>
  );
}

const AS_EVERYONE = 'everyone';

function PairFields({
  id,
  whose,
  pair,
  row,
  everyone,
  plan,
  issue,
  onJob,
  onShift,
}: {
  id: string;
  whose?: string;
  pair: Pair;
  row?: CrewRow;
  everyone?: Pair;
  plan: CrewPlan;
  issue: Issue | null;
  onJob: (job: string) => void;
  onShift: (shift: string) => void;
}) {
  const shift = shiftAt(plan, pair.shift);
  const shifts = offered(plan, pair.job, pair.shift);
  const jobWrong = issue != null && (pair.lost?.why === 'jobGone' || pair.job === '');
  const label = (word: string) => (whose == null ? {} : { label: `${word}, ${whose}` });
  const told = issue == null ? {} : { describedBy: `${id}-issue` };
  const allJob = CW.asEveryone(everyone?.job || CW.noJobNow);
  const allShift = CW.asEveryone(shiftAt(plan, everyone?.shift ?? '')?.words ?? CW.noShiftNow);
  const jobAll = row != null && row.job == null;
  const shiftAll = row != null && row.shift == null;
  const likeAll = row != null && pair.job === everyone?.job;

  return (
    <div className="rp-pair">
      <div className="desk-field">
        <label htmlFor={`${id}-job`} className="desk-label gs-label">
          {RW.job}
          <span className="gs-optional">{RW.optional}</span>
        </label>
        <Select
          id={`${id}-job`}
          {...label(RW.job)}
          value={jobAll ? AS_EVERYONE : pair.job}
          shown={jobAll ? allJob : pair.job === '' ? RW.noJob : pair.job}
          wrong={jobWrong}
          {...(jobWrong ? told : {})}
          onChange={onJob}
          options={[
            ...(row == null ? [] : [{ value: AS_EVERYONE, label: allJob }]),
            { value: '', label: RW.noJob },
            ...plan.jobs.map((one) => ({ value: one, label: one })),
          ]}
        />
      </div>
      {pair.job !== '' && (
        <div className="desk-field">
          <label htmlFor={`${id}-shift`} className="desk-label gs-label">
            {RW.shift}
            <span className="gs-optional">{RW.optional}</span>
          </label>
          <Select
            id={`${id}-shift`}
            {...label(RW.shift)}
            value={shiftAll ? AS_EVERYONE : pair.shift}
            shown={shiftAll ? allShift : (shift?.words ?? RW.noShift)}
            wrong={issue != null && !jobWrong}
            {...(jobWrong ? {} : told)}
            onChange={onShift}
            options={[
              ...(likeAll ? [{ value: AS_EVERYONE, label: allShift }] : []),
              { value: '', label: RW.noShift },
              ...shifts.map((one) => ({ value: one.id, label: one.words })),
            ]}
          />
        </div>
      )}
    </div>
  );
}

function IssueBlock({
  id,
  issue,
  whose,
  onAct,
}: {
  id: string;
  issue: Issue;
  whose?: string;
  onAct: (what: Act) => void;
}) {
  const paired = issue.part === 'lost' || issue.part === 'over';

  return (
    <div id={id} className="rp-issue" {...(paired ? {} : { 'data-look': '', tabIndex: -1 })}>
      <div className="rp-issue-words">
        <Glyph name="warn" size={17} weight={2.2} />
        <div>
          <h3>{issue.title}</h3>
          {issue.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
      {issue.fixes.length > 0 && (
        <div className="gi-fixes rp-fixes">
          {issue.fixes.map((fix) => (
            <button
              key={fix.label}
              type="button"
              className="gs-pill is-secondary gi-pill"
              aria-label={whose == null ? undefined : `${fix.label}: ${whose}`}
              onClick={() => onAct(fix.act)}
            >
              {fix.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({
  row,
  check,
  review,
  plan,
  entries,
  onChange,
  onSettle,
}: {
  row: CrewRow;
  check: RowCheck;
  review: Review;
  plan: CrewPlan;
  entries: readonly Entry[];
  onChange: (next: Review) => void;
  onSettle: Settle;
}) {
  const at = `rp-${row.id}`;
  const name = row.name.trim();
  const whose = name === '' ? CW.row(row.id) : name;
  const title = rowTitle(row.id);
  const edit = (next: Partial<CrewRow>) => onChange(editRow(review, row.id, next));
  const settle = (next: Partial<CrewRow>, focus = title) =>
    onSettle(editRow(review, row.id, next), focus);
  const onAct = (what: Act) => onSettle(act(review, entries, row, what), afterAct(row.id, what));
  const job = jobOfRow(row, review.everyone);
  const shift = shiftOfRow(row, review.everyone);
  const paired = check.issues.find((one) => one.part === 'lost' || one.part === 'over') ?? null;
  const contact = check.issues.filter((one) => one !== paired);

  const heading = (
    <h2 id={title} className={name === '' ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
      {name === '' ? CW.noName : name}
    </h2>
  );
  const pasted = (
    <p className="gi-in-file rp-pasted">
      <span className="gi-in-file-word">{CW.asPasted}</span>{' '}
      <span className="gi-in-file-value">{row.line}</span>
    </p>
  );

  if (row.removed)
    return (
      <li className="gi-row rp-gone">
        <span className="gi-row-no">{CW.row(row.id)}</span>
        {heading}
        <span>{CW.removed}</span>
        <button
          id={undoAt(row.id, 'remove')}
          type="button"
          className="desk-text"
          aria-label={`${CW.undo}: ${whose}`}
          onClick={() => settle({ removed: false })}
        >
          <Glyph name="undo" size={15} weight={2.4} />
          {CW.undo}
        </button>
      </li>
    );

  const remove = (
    <button
      type="button"
      className="desk-text is-red"
      aria-label={`${CW.remove}: ${whose}`}
      onClick={() => settle({ removed: true }, undoAt(row.id, 'remove'))}
    >
      {CW.remove}
    </button>
  );

  if (!row.open) {
    const mobile = mobileOfRow(row);
    const email = row.email.trim();
    const own = row.job != null || row.shift != null;

    return (
      <li className="gi-row rp-row is-closed">
        <div className="rp-line" role="group" aria-labelledby={title}>
          <div className="rp-line-who">
            <span className="visually-hidden">{CW.row(row.id)}</span>
            {heading}
            {pasted}
          </div>
          <div className="rp-line-what">
            <p>{mobile == null ? CW.noNumber : formatPhone(mobile)}</p>
            {email !== '' && <p>{email}</p>}
          </div>
          <div className="rp-line-what">
            <p>
              <span className="visually-hidden">{CW.assigned} </span>
              {job === '' ? RW.noJob : `${job} · ${shiftAt(plan, shift)?.words ?? RW.noShift}`}
              {own && <span className="gs-optional">{CW.own}</span>}
            </p>
          </div>
          <div className="gi-fixes">
            <button
              id={`${at}-edit`}
              type="button"
              className="desk-text"
              aria-label={`${CW.edit}: ${whose}`}
              onClick={() => {
                edit({ open: true });
                window.setTimeout(() => document.getElementById(`${at}-name`)?.focus(), 0);
              }}
            >
              {CW.edit}
            </button>
            {remove}
          </div>
        </div>
        {check.member != null && <Member name={check.member} />}
      </li>
    );
  }

  const alike = likeCoded(review).length;

  return (
    <li className="gi-row rp-row">
      <div className="rp-group" role="group" aria-labelledby={title}>
        <div className="gi-row-head">
          <span className="gi-row-no">{CW.row(row.id)}</span>
          {heading}
          <div className="rp-acts">
            {!needsLook(check) && (
              <button
                type="button"
                className="desk-text"
                aria-label={`${CW.done}: ${whose}`}
                onClick={() => {
                  edit({ open: false });
                  window.setTimeout(() => document.getElementById(`${at}-edit`)?.focus(), 0);
                }}
              >
                {CW.done}
              </button>
            )}
            {remove}
          </div>
        </div>
        {pasted}
        <ContactFields at={at} row={row} check={check} issues={contact} onEdit={edit} />
        {contact.map((issue) => (
          <IssueBlock
            key={issue.part}
            id={`${at}-${issue.part}`}
            issue={issue}
            whose={whose}
            onAct={onAct}
          />
        ))}
        {check.done.map((one) => (
          <DoneLine
            key={one.by}
            id={undoAt(row.id, one.by)}
            done={one}
            alike={one.by === 'code' ? alike : 0}
            onUndo={() => settle(one.undo)}
            onRest={() =>
              onSettle(codeRest(review), undoAt(row.id, 'code'), CW.addedMore(orgCode(), alike))
            }
          />
        ))}
        {check.member != null && <Member name={check.member} />}
        <PairFields
          id={`${at}-own`}
          whose={whose}
          pair={{ job, shift, lost: row.lost }}
          row={row}
          everyone={review.everyone}
          plan={plan}
          issue={paired}
          onJob={(next) =>
            onChange(
              next === AS_EVERYONE
                ? followEveryone(review, row.id)
                : chooseRowJob(review, plan, row, next),
            )
          }
          onShift={(next) => edit({ shift: next === AS_EVERYONE ? null : next, lost: null })}
        />
        {paired != null && (
          <IssueBlock id={`${at}-own-issue`} issue={paired} whose={whose} onAct={onAct} />
        )}
      </div>
    </li>
  );
}

function DoneLine({
  id,
  done,
  alike,
  onUndo,
  onRest,
}: {
  id: string;
  done: Done;
  alike: number;
  onUndo: () => void;
  onRest: () => void;
}) {
  return (
    <div className="gi-done">
      <Glyph name="tick" size={16} weight={2.6} />
      <span>{done.words}</span>
      <button
        id={id}
        type="button"
        className="desk-text"
        aria-label={`${CW.undo}: ${done.words}`}
        onClick={onUndo}
      >
        <Glyph name="undo" size={15} weight={2.4} />
        {CW.undo}
      </button>
      {alike > 0 && (
        <button type="button" className="desk-text gi-like" onClick={onRest}>
          <Glyph name="copy" size={15} weight={2.4} />
          {CW.addMore(orgCode(), alike)}
        </button>
      )}
    </div>
  );
}

function Member({ name }: { name: string }) {
  return (
    <p className="rp-member">
      <Glyph name="users" size={17} weight={2.2} />
      {CW.member(name)}
    </p>
  );
}

function ContactFields({
  at,
  row,
  check,
  issues,
  onEdit,
}: {
  at: string;
  row: CrewRow;
  check: RowCheck;
  issues: readonly Issue[];
  onEdit: (next: Partial<CrewRow>) => void;
}) {
  const about = issues.filter((one) => one.part !== 'plus').map((one) => `${at}-${one.part}`);
  const told = [check.mobile == null ? null : `${at}-mobile-error`, ...about]
    .filter(Boolean)
    .join(' ');
  const asked = issues.some((one) => one.part === 'noCode' || one.part === 'numbers');
  const code = row.country === '' ? CW.code : `${row.country} ${callingCode(row.country) ?? ''}`;

  return (
    <div className="rp-fields">
      <div className="desk-field">
        <label htmlFor={`${at}-name`} className="desk-label">
          {RW.person}
        </label>
        <div className={check.name == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            id={`${at}-name`}
            type="text"
            value={row.name}
            autoComplete="off"
            required
            aria-invalid={check.name != null}
            aria-describedby={check.name == null ? undefined : `${at}-name-error`}
            {...(check.name == null ? {} : { 'data-look': '' })}
            onChange={(typed) => onEdit({ name: typed.target.value })}
          />
        </div>
        {check.name != null && <Wrong id={`${at}-name-error`}>{check.name}</Wrong>}
      </div>
      <div className="desk-field">
        <label htmlFor={`${at}-mobile`} className="desk-label gs-label">
          {RW.mobile}
          <span className="gs-optional">{RW.optional}</span>
        </label>
        <div className="gs-phone">
          <div className="desk-box gs-country">
            <span aria-hidden="true">{code.trim()}</span>
            <Glyph name="chevdown" size={15} weight={2.4} />
            <select
              aria-label={CW.country(row.id)}
              value={row.country}
              onChange={(typed) => onEdit(typeNumber(row, { country: typed.target.value }))}
            >
              {row.country === '' && <option value="">{CW.chooseCode}</option>}
              {COUNTRIES.map((each) => (
                <option key={each.code} value={each.code}>
                  {codeChoice(each.code)}
                </option>
              ))}
            </select>
          </div>
          <div className={check.mobile == null && !asked ? 'desk-box' : 'desk-box is-wrong'}>
            <input
              id={`${at}-mobile`}
              type="tel"
              value={row.number}
              autoComplete="off"
              aria-invalid={check.mobile != null || asked}
              aria-describedby={told === '' ? undefined : told}
              {...(check.mobile == null ? {} : { 'data-look': '' })}
              onChange={(typed) => onEdit(typeNumber(row, { number: typed.target.value }))}
            />
          </div>
        </div>
        {check.mobile != null && <Wrong id={`${at}-mobile-error`}>{check.mobile}</Wrong>}
      </div>
      <div className="desk-field">
        <label htmlFor={`${at}-email`} className="desk-label gs-label">
          {RW.email}
          <span className="gs-optional">{RW.optional}</span>
        </label>
        <div className={check.email == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            id={`${at}-email`}
            type="email"
            value={row.email}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={check.email != null}
            aria-describedby={check.email == null ? undefined : `${at}-email-error`}
            {...(check.email == null ? {} : { 'data-look': '' })}
            onChange={(typed) => onEdit({ email: typed.target.value })}
          />
        </div>
        {check.email != null && <Wrong id={`${at}-email-error`}>{check.email}</Wrong>}
      </div>
    </div>
  );
}
