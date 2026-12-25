import { callingCode } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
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
  type Issue,
  LISTS,
  type Outcome,
  type Pair,
  type PasteStart,
  type Review,
  type RowCheck,
  act,
  addCrew,
  askedFor,
  checkRow,
  chooseJob,
  chooseRowJob,
  chooseShift,
  editRow,
  everyoneIssue,
  followEveryone,
  isOwn,
  jobOfRow,
  kept,
  needsLook,
  offered,
  openRows,
  pasteStart,
  readCrew,
  refuse,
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

const rowTitle = (id: number) => `rp-row-${id}`;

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
  const [nothing, setNothing] = useState(first.nothing);
  const [review, setReview] = useState<Review | null>(first.review);
  const [checking, setChecking] = useState(first.review != null);
  const [world, setWorld] = useState(() =>
    from == null ? first.world : { ...first.world, entries: from },
  );
  const [outcome, setOutcome] = useState<Outcome>(first.outcome);
  const [refused, setRefused] = useState<string | null>(
    first.refused == null ? null : CW[first.refused],
  );
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState({ text: '', said: 0 });
  const focusAfter = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (focusAfter.current == null) return;
    const there =
      focusAfter.current === 'first-wrong'
        ? document.querySelector<HTMLElement>('.rp [data-look]')
        : document.getElementById(focusAfter.current);
    there?.focus();
    focusAfter.current = null;
  });

  const say = (words: string) => setLive((was) => ({ text: words, said: was.said + 1 }));
  const { plan, entries } = world;

  function leave(roster: { entries?: readonly Entry[]; bar?: string[] }) {
    void navigate(rosterAt(), {
      state: { roster: { entries: roster.entries ?? entries, focus: 'rs-paste', ...roster } },
    });
  }

  function read() {
    if (text.trim() === '') {
      setNothing(true);
      return;
    }
    const next = review?.text === text ? review : readCrew(text);
    setReview(next);
    setChecking(true);
    setRefused(null);
    const open = openRows(next, plan, entries).length;
    say(CW.readSaid(next.rows.length, open, everyoneIssue(next, plan) != null));
    focusAfter.current = 'rp-title';
  }

  function change(next: Review) {
    setReview(next);
    setRefused(null);
  }

  function settle(next: Review, focus: string) {
    change(next);
    say(CW.settled(openRows(next, plan, entries).length, everyoneIssue(next, plan) != null));
    focusAfter.current = focus;
  }

  function add() {
    if (review == null || busy) return;
    const open = openRows(review, plan, entries).length;
    if (open > 0 || everyoneIssue(review, plan) != null) {
      setRefused(open > 0 ? CW.stopped(open) : CW.stoppedShared);
      focusAfter.current = 'first-wrong';
      return;
    }
    setBusy(true);
    setRefused(null);
    say(CW.adding);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      if (outcome === 'ok') {
        const { made, said } = addCrew(review, plan, `pasted${Date.now()}`);
        leave({ entries: [...entries, ...made], bar: said });
        return;
      }
      setOutcome('ok');
      if (outcome === 'fails') {
        setRefused(CW.failed);
        return;
      }
      const after = refuse(review, world, outcome);
      setReview(after.review);
      setWorld(after.world);
      setRefused(CW.stale);
      focusAfter.current = 'first-wrong';
    }, ADDING_MS);
  }

  return (
    <div className="desk-page ev-page gs mn sn gi rp">
      <div className="ev-wide gi-page">
        <Crumbs event={event} tell={tell} />
        <p className="visually-hidden" role="status">
          <span key={live.said}>{live.text}</span>
        </p>
        {!checking || review == null ? (
          <section className="gi-step-body">
            <header className="gi-head">
              <h1 id="rp-title" className="gs-title" tabIndex={-1}>
                {CW.title}
              </h1>
              <p className="desk-line is-ink">{CW.adults}</p>
            </header>
            <GuestImportPasteBox
              text={text}
              nothing={nothing}
              focusBox
              words={{
                label: CW.label,
                nothing: CW.nothing,
                hint: CW.hint,
                useFile: CW.cancel,
                read: CW.read,
              }}
              onText={(typed) => {
                setText(typed);
                if (typed.trim() !== '') setNothing(false);
              }}
              onRead={read}
              onFile={() => leave({})}
            >
              <DemoLists
                onPick={(list) => {
                  setText(list);
                  setNothing(false);
                }}
              />
            </GuestImportPasteBox>
          </section>
        ) : (
          <Check
            review={review}
            plan={plan}
            entries={entries}
            refused={refused}
            busy={busy}
            outcome={outcome}
            onChange={change}
            onSettle={settle}
            onOutcome={setOutcome}
            onBack={() => {
              setChecking(false);
              setRefused(null);
            }}
            onCancel={() => leave({})}
            onAdd={add}
          />
        )}
      </div>
    </div>
  );
}

function Crumbs({ event, tell }: { event: SampleEvent; tell: Tell }) {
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
            <Link className="ev-crumb-name" to={rosterAt()}>
              {RW.title}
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

function DemoLists({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="gi-demo-only">
      <p>In the demo only: what to paste. Nothing is read from your clipboard.</p>
      <div className="gi-demo-pills">
        {(
          [
            ['Fifteen waiters', LISTS.crew],
            ['A message as it comes', LISTS.mixed],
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
  ['fails', 'It does not go through'],
];

function Check({
  review,
  plan,
  entries,
  refused,
  busy,
  outcome,
  onChange,
  onSettle,
  onOutcome,
  onBack,
  onCancel,
  onAdd,
}: {
  review: Review;
  plan: CrewPlan;
  entries: readonly Entry[];
  refused: string | null;
  busy: boolean;
  outcome: Outcome;
  onChange: (next: Review) => void;
  onSettle: (next: Review, focus: string) => void;
  onOutcome: (next: Outcome) => void;
  onBack: () => void;
  onCancel: () => void;
  onAdd: () => void;
}) {
  const n = kept(review).length;
  const open = openRows(review, plan, entries).length;
  const shared = everyoneIssue(review, plan) != null;
  const line = open > 0 ? CW.look(open) : shared ? CW.lookShared : CW.fine;

  return (
    <section className="gi-step-body">
      <header className="gi-head">
        <h1 id="rp-title" className="gs-title" tabIndex={-1}>
          {CW.check(n)}
        </h1>
        <p className="desk-line">{n === 0 ? CW.nobody : line}</p>
      </header>
      <div className="rp-check" inert={busy}>
        {n > 0 && <Everyone review={review} plan={plan} onChange={onChange} onSettle={onSettle} />}
        <ul className="gi-rows">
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
        </ul>
      </div>
      {refused != null && (
        <p className="gi-failed" role="alert">
          <Glyph name="alert" size={18} weight={2.2} />
          {refused}
        </p>
      )}
      <div className="gi-foot">
        <button type="button" className="desk-text" disabled={busy} onClick={onCancel}>
          {CW.cancel}
        </button>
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
            type="button"
            className="gs-pill is-primary gi-pill"
            aria-busy={busy || undefined}
            onClick={onAdd}
          >
            {busy ? CW.adding : CW.go(n)}
          </button>
        )}
      </div>
      {n > 0 && (
        <div className="gi-demo-only">
          <p>In the demo only: what happens at Add.</p>
          <div className="gi-demo-pills">
            {OUTCOMES.map(([one, name]) => (
              <button
                key={one}
                type="button"
                className="gi-filter"
                aria-pressed={one === outcome}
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
  onSettle: (next: Review, focus: string) => void;
}) {
  const { everyone } = review;
  const issue = everyoneIssue(review, plan);

  return (
    <section className="sn-card" aria-labelledby="rp-everyone">
      <div className="sn-card-names">
        <h2 id="rp-everyone" tabIndex={-1}>
          {CW.everyone}
        </h2>
        <p className="mn-sub">{CW.everyoneHelp}</p>
      </div>
      <PairFields
        id="rp-all"
        pair={everyone}
        plan={plan}
        issue={issue}
        asked={askedFor(review, everyone.shift)}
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

function PairFields({
  id,
  whose,
  pair,
  plan,
  issue,
  asked,
  onJob,
  onShift,
}: {
  id: string;
  whose?: string;
  pair: Pair;
  plan: CrewPlan;
  issue: Issue | null;
  asked: number;
  onJob: (job: string) => void;
  onShift: (shift: string) => void;
}) {
  const shift = shiftAt(plan, pair.shift);
  const shifts = offered(plan, pair.job, pair.shift);
  const jobLost = pair.lost?.why === 'jobGone';
  const label = (word: string) => (whose == null ? {} : { label: `${word}, ${whose}` });
  const told = issue == null ? {} : { describedBy: `${id}-issue` };
  const help =
    pair.job === ''
      ? null
      : shifts.length === 0
        ? CW.noneOpen(pair.job)
        : shift != null && asked <= shift.open
          ? CW.open(shift.open)
          : null;

  return (
    <div className="rp-pair">
      <div className="desk-field">
        <label htmlFor={`${id}-job`} className="desk-label">
          {RW.job}
        </label>
        <Select
          id={`${id}-job`}
          {...label(RW.job)}
          value={pair.job}
          shown={pair.job === '' ? RW.noJob : pair.job}
          wrong={jobLost}
          {...(jobLost ? told : {})}
          onChange={onJob}
          options={[
            { value: '', label: RW.noJob },
            ...plan.jobs.map((one) => ({ value: one, label: one })),
          ]}
        />
      </div>
      {pair.job !== '' && (
        <div className="desk-field">
          <label htmlFor={`${id}-shift`} className="desk-label">
            {RW.shift}
          </label>
          <Select
            id={`${id}-shift`}
            {...label(RW.shift)}
            value={pair.shift}
            shown={shift?.words ?? RW.noShift}
            wrong={issue != null && !jobLost}
            {...told}
            onChange={onShift}
            options={[
              { value: '', label: RW.noShift },
              ...shifts.map((one) => ({ value: one.id, label: one.words })),
            ]}
          />
          {help != null && <p className="desk-help">{help}</p>}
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
  return (
    <div id={id} className="rp-issue" data-look tabIndex={-1}>
      <div className="rp-issue-words">
        <Glyph name="warn" size={17} weight={2.2} />
        <div>
          {issue.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
      {issue.fixes.length > 0 && (
        <div className="gi-fixes">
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
  onSettle: (next: Review, focus: string) => void;
}) {
  const [opened, setOpened] = useState(isOwn(row));
  const at = `rp-${row.id}`;
  const name = row.name.trim();
  const whose = name === '' ? CW.row(row.id) : name;
  const title = rowTitle(row.id);
  const edit = (next: Partial<CrewRow>) => onChange(editRow(review, row.id, next));
  const settle = (next: Partial<CrewRow>) => onSettle(editRow(review, row.id, next), title);
  const job = jobOfRow(row, review.everyone);
  const shift = shiftOfRow(row, review.everyone);
  const paired = check.issues.find((one) => one.part === 'lost' || one.part === 'over') ?? null;
  const contact = check.issues.filter((one) => one !== paired);

  const head = (
    <div className="gi-row-head">
      <span className="gi-row-no">{CW.row(row.id)}</span>
      <h2 id={title} className={name === '' ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
        {name === '' ? CW.noName : name}
      </h2>
    </div>
  );
  const pasted = (
    <p className="gi-in-file">
      <span className="gi-in-file-word">{CW.asPasted}</span>
      <span className="gi-in-file-value">{row.line}</span>
    </p>
  );

  if (row.removed)
    return (
      <li className="gi-row is-decided">
        {head}
        {pasted}
        <div className="gi-done">
          <Glyph name="slash" size={16} weight={2.6} />
          <span>{CW.removed}</span>
          <button
            type="button"
            className="desk-text"
            aria-label={`${CW.undo}: ${whose}`}
            onClick={() => settle({ removed: false })}
          >
            <Glyph name="undo" size={15} weight={2.4} />
            {CW.undo}
          </button>
        </div>
      </li>
    );

  return (
    <li className={needsLook(check) ? 'gi-row rp-row is-look' : 'gi-row rp-row'}>
      <div className="rp-group" role="group" aria-labelledby={title}>
        {head}
        {pasted}
        <ContactFields at={at} row={row} check={check} issues={contact} onEdit={edit} />
        {contact.map((issue) => (
          <IssueBlock
            key={issue.part}
            id={`${at}-${issue.part}`}
            issue={issue}
            whose={whose}
            onAct={(what) => onSettle(act(review, entries, row, what), title)}
          />
        ))}
        {check.done.map((one) => (
          <div key={one.words} className="gi-done">
            <Glyph name="tick" size={16} weight={2.6} />
            <span>{one.words}</span>
            <button
              type="button"
              className="desk-text"
              aria-label={`${CW.undo}: ${one.words}`}
              onClick={() => settle(one.undo)}
            >
              <Glyph name="undo" size={15} weight={2.4} />
              {CW.undo}
            </button>
          </div>
        ))}
        {check.member != null && (
          <p className="rp-member">
            <Glyph name="users" size={17} weight={2.2} />
            {CW.member(check.member)}
          </p>
        )}
        {opened || paired != null ? (
          <>
            <PairFields
              id={`${at}-own`}
              whose={whose}
              pair={{ job, shift, lost: row.lost }}
              plan={plan}
              issue={paired}
              asked={askedFor(review, shift)}
              onJob={(next) => {
                setOpened(true);
                onChange(chooseRowJob(review, plan, row, next));
              }}
              onShift={(next) => {
                setOpened(true);
                edit({ shift: next, lost: null });
              }}
            />
            {paired != null && (
              <IssueBlock
                id={`${at}-own-issue`}
                issue={paired}
                whose={whose}
                onAct={(what) => {
                  setOpened(true);
                  onSettle(act(review, entries, row, what), title);
                }}
              />
            )}
          </>
        ) : (
          <p className="rp-assigned">
            <span className="gi-in-file-word">{CW.assigned}</span>
            <span>
              {job === '' ? RW.noJob : `${job} · ${shiftAt(plan, shift)?.words ?? RW.noShift}`}
            </span>
          </p>
        )}
        <div className="gi-fixes">
          {!opened && paired == null && (
            <button
              id={`${at}-change`}
              type="button"
              className="desk-text"
              aria-label={`${CW.change}: ${whose}`}
              onClick={() => {
                setOpened(true);
                window.setTimeout(() => document.getElementById(`${at}-own-job`)?.focus(), 0);
              }}
            >
              {CW.change}
            </button>
          )}
          {isOwn(row) && (
            <button
              type="button"
              className="desk-text"
              aria-label={`${CW.same}: ${whose}`}
              onClick={() => {
                setOpened(false);
                onSettle(followEveryone(review, row.id), title);
              }}
            >
              {CW.same}
            </button>
          )}
          <button
            type="button"
            className="desk-text is-red"
            aria-label={`${CW.remove}: ${whose}`}
            onClick={() => settle({ removed: true })}
          >
            {CW.remove}
          </button>
        </div>
      </div>
    </li>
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
          {CW.mobile}
          <span className="gs-optional">{RW.optional}</span>
        </label>
        <div className="gs-phone">
          <div className="desk-box gs-country">
            <span aria-hidden="true">{code.trim()}</span>
            <Glyph name="chevdown" size={15} weight={2.4} />
            <select
              aria-label={RW.country}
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
