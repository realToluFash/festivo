import {
  ApiError,
  type OrganisationEvent,
  STAFF_BATCH_MAXIMUM,
  asStaffPlan,
} from '@soirely/api-client';
import { callingCode, countryChoices, formatPhone } from '@soirely/domain';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Skeleton } from '../../../components/Skeleton.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { type ImportKey, importKeyFor } from '../../../guestImportKey.ts';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import { useHandOver } from '../../../layers.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { codeChoice } from '../../../phoneProblem.ts';
import { useSession } from '../../../session.ts';
import { FieldWrong } from './GuestFields.tsx';
import { GuestImportPasteBox } from './GuestImportPasteBox.tsx';
import { MovedHere } from './MovedHere.tsx';
import type { RosterArrival } from './rosterArrival.ts';
import {
  type Act,
  type BoxWrong,
  type CrewPlan,
  type CrewRow,
  type Done,
  type Issue,
  type Pair,
  type Review,
  type RowCheck,
  type Settled,
  type Words,
  type World,
  act,
  batchOf,
  boxWrong,
  checkRow,
  chooseJob,
  chooseRowJob,
  chooseShift,
  codeRest,
  contactKey,
  contactOf,
  contactsOf,
  editRow,
  everyoneIssue,
  followEveryone,
  homeCode,
  inWords,
  jobName,
  jobOfRow,
  kept,
  likeCoded,
  linesOf,
  mobileOfRow,
  needsLook,
  offered,
  openRows,
  openWrong,
  readCrew,
  reconcile,
  refuseFields,
  shiftAt,
  shiftOfRow,
  typeEmail,
  typeName,
  typeNumber,
  worldOf,
} from './rosterPaste.ts';
import { rangeWords, staffTimes } from './staffTimes.ts';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './guests.css';
import './roster.css';
import './jobsShifts.css';
import './guestImport.css';
import './rosterPaste.css';

const LOOKUP_MS = 400;
const FIRST_WRONG = '.rp [data-look], .rp .rp-pair select[aria-invalid="true"]';
const AS_EVERYONE = 'everyone';

const rowTitle = (id: number) => `rp-row-${id}`;
const undoAt = (id: number, by: Settled | 'remove') => `rp-${id}-undo-${by}`;

function afterAct(id: number, what: Act): string {
  if (typeof what === 'object') return undoAt(id, 'use');

  return what === 'noShift' || what === 'noJob' ? rowTitle(id) : undoAt(id, what);
}

const arriving = (pasted: number): RosterArrival => ({ pasted });

const said = (one: Words | string, t: TFunction) =>
  typeof one === 'string' ? one : inWords(one, t);

type Settle = (next: Review, focus: string, first?: string) => void;

interface Refused {
  title: string;
  line: string;
  what: readonly string[];
}

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'erased' }
  | { kind: 'gone'; line: string }
  | { kind: 'ready'; world: World };

/** /app/events/:id/staff/roster/paste (sc-209812): a crew's message onto the roster, each row checked and nobody added until Add. */
export function RosterPaste({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const roster = `/app/events/${encodeURIComponent(event.id)}/staff/roster`;

  usePageTitle(pageTitle(t, [t('rosterPaste.title'), event.name]));

  useEffect(() => {
    let current = true;

    api.staffPlan(event.id).then(
      (plan) => {
        if (!current) return;
        const times = staffTimes(event, plan.shifts, dateLocale());
        setLoad(
          plan.erased === true
            ? { kind: 'erased' }
            : { kind: 'ready', world: worldOf(plan, (from, to) => rangeWords(from, to, times, t)) },
        );
      },
      () => current && setLoad({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
    // The event is read once: a change to it while the crew is checked is met at Add.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, attempt]);

  if (load.kind === 'erased') return <Navigate to={roster} replace />;

  return (
    <div className="desk ev desk-page ev-page gs mn sn rs gi rp">
      <div className="ev-wide gi-page">
        <Crumbs event={event} roster={roster} />
        <MovedHere />
        {load.kind !== 'ready' && (
          <h1 id="rp-title" className="gs-title" tabIndex={-1}>
            {t('rosterPaste.title')}
          </h1>
        )}
        {load.kind === 'loading' && (
          <Skeleton words={t('roster.loading')} shape="cards" cards={[{ lines: 4 }]} />
        )}
        {load.kind === 'failed' && (
          <div className="sn-card" role="alert">
            <p className="mn-failed">
              <Glyph name="alert" size={17} weight={2.2} />
              {t('roster.failed')}
            </p>
            <div>
              <button
                type="button"
                className="gs-pill is-secondary"
                onClick={() => {
                  setLoad({ kind: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('roster.tryAgain')}
              </button>
            </div>
          </div>
        )}
        {load.kind === 'gone' && (
          <Gone line={load.line} onClose={() => void navigate(roster, { state: arriving(0) })} />
        )}
        {load.kind === 'ready' && (
          <Paste
            event={event}
            loaded={load.world}
            roster={roster}
            onGone={(line) => setLoad({ kind: 'gone', line })}
          />
        )}
      </div>
    </div>
  );
}

/** The erasure ran while the crew was checked: it takes the rows' place, so no pasted name or number stays on the page (as sc-210538). */
function Gone({ line, onClose }: { line: string; onClose: () => void }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const handOver = useHandOver();

  useLayoutEffect(() => handOver(() => box.current, { committed: true }), [handOver]);

  return (
    <section className="gi-step-body">
      <div ref={box} className="gi-refused" role="alert" tabIndex={-1}>
        <Glyph name="alert" size={18} weight={2.2} />
        <div className="rp-told">
          <p className="gi-refused-title">{t('rosterPaste.staleTitle')}</p>
          <p>{line}</p>
        </div>
      </div>
      <div className="gi-foot">
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onClose}>
          {t('roster.close')}
        </button>
      </div>
    </section>
  );
}

/** The members the contacts belong to, looked up once each as they settle. A lookup that fails only leaves their line out: Add matches them again. */
function useMembers(eventId: string, review: Review | null): ReadonlyMap<string, string | null> {
  const [members, setMembers] = useState<ReadonlyMap<string, string | null>>(new Map());

  useEffect(() => {
    const asked =
      review == null ? [] : contactsOf(review).filter((one) => !members.has(contactKey(one)));
    if (asked.length === 0) return;
    let current = true;
    const timer = window.setTimeout(() => {
      api.staffMemberMatches(eventId, asked).then(
        (names) => {
          if (!current) return;
          const found = asked.map((one, at) => [contactKey(one), names[at] ?? null] as const);
          setMembers((was) => new Map([...was, ...found]));
        },
        () => undefined,
      );
    }, LOOKUP_MS);

    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [eventId, review, members]);

  return members;
}

function Paste({
  event,
  loaded,
  roster,
  onGone,
}: {
  event: OrganisationEvent;
  loaded: World;
  roster: string;
  onGone: (line: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState<BoxWrong | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [checking, setChecking] = useState(false);
  const [world, setWorld] = useState(loaded);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [early, setEarly] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState({ text: '', said: 0 });
  const members = useMembers(event.id, review);
  const press = useRef<ImportKey | null>(null);
  const focusAfter = useRef<string | null>(null);
  const shown = useRef(true);

  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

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
  const changed = review != null && review.text !== text;

  function leave(added: number) {
    void navigate(roster, { state: arriving(added) });
  }

  function stillOpen(next: Review, fine: string): string {
    const open = openRows(next, world).length;
    if (open > 0) return t('rosterPaste.stillOpen', { count: open });

    return everyoneIssue(next, world.plan) == null ? fine : t('rosterPaste.stillAll');
  }

  function type(typed: string) {
    setText(typed);
    setWrong((was) => (was != null && boxWrong(typed) === was ? was : null));
    if (review != null && !changed && typed !== review.text) say(t('rosterPaste.changed'));
  }

  function read() {
    const no = boxWrong(text);
    setWrong(no);
    if (no != null) return;
    const next =
      review != null && !changed
        ? review
        : openWrong(readCrew(text, event.organisationCountry ?? ''), world);
    setReview(next);
    setChecking(true);
    setRefused(null);
    setEarly(null);
    say(
      t('rosterPaste.readSaid', {
        count: next.rows.length,
        next: stillOpen(next, t('rosterPaste.fine')),
      }),
    );
    focusAfter.current = 'rp-title';
  }

  function change(next: Review) {
    setReview(openWrong(next, world));
    setRefused(null);
    setEarly(null);
  }

  function settle(next: Review, focus: string, first = '') {
    change(next);
    say(`${first} ${stillOpen(next, t('rosterPaste.settled'))}`.trim());
    focusAfter.current = focus;
  }

  function refuse(what: Refused, focus: string) {
    setRefused(what);
    focusAfter.current = focus;
  }

  function refusedBy(failure: unknown, sent: Review) {
    if (!(failure instanceof ApiError) || failure.status >= 500) {
      refuse(
        { title: t('rosterPaste.failedTitle'), line: t('rosterPaste.failed'), what: [] },
        'rp-add',
      );
      return;
    }
    if (failure.is('staffing_erased')) {
      onGone(failure.problem.title);
      return;
    }
    press.current = null;
    const title = t('rosterPaste.staleTitle');
    const now = failure.is('staff_batch_changed') ? asStaffPlan(failure.problem.roster) : null;
    if (now != null) {
      const times = staffTimes(event, now.shifts, dateLocale());
      const after = worldOf(now, (from, to) => rangeWords(from, to, times, t));
      const { review: next, why } = reconcile(sent, world, after);
      setWorld(after);
      setReview(openWrong(next, after));
      refuse(
        { title, line: t('rosterPaste.stale'), what: why.map((one) => inWords(one, t)) },
        'first-wrong',
      );
      return;
    }
    const marked = refuseFields(sent, failure.problem.violations ?? []);
    if (marked != null) {
      setReview(openWrong(marked, world));
      setEarly(t('rosterPaste.stopped', { count: openRows(marked, world).length }));
      focusAfter.current = 'first-wrong';
      return;
    }
    const line = failure.is('permission_required')
      ? failure.problem.title
      : (failure.problem.detail ?? failure.problem.title);
    refuse({ title, line, what: [] }, 'rp-add');
  }

  async function add() {
    if (review == null || busy) return;
    const open = openRows(review, world).length;
    const shared = everyoneIssue(review, world.plan) != null;
    setRefused(null);
    if (open > 0 || shared) {
      setEarly(shared ? t('rosterPaste.stoppedAll') : t('rosterPaste.stopped', { count: open }));
      focusAfter.current = 'first-wrong';
      return;
    }
    const people = batchOf(review);
    press.current = importKeyFor(press.current, JSON.stringify(people));
    setBusy(true);
    setEarly(null);
    say(t('rosterPaste.adding'));
    try {
      const added = await api.addStaffBatch(event.id, people, press.current.key);
      if (shown.current) leave(added);
    } catch (failure) {
      if (!shown.current) return;
      setBusy(false);
      refusedBy(failure, review);
    }
  }

  const hint = t('rosterPaste.hint');

  return (
    <>
      <p className="visually-hidden" role="status">
        <span key={live.said}>{live.text}</span>
      </p>
      <Steps at={checking && review != null ? 1 : 0} />
      {!checking || review == null ? (
        <section className="gi-step-body">
          <header className="gi-head">
            <h1 id="rp-title" className="gs-title" tabIndex={-1}>
              {t('rosterPaste.title')}
            </h1>
            <p className="desk-line">{t('rosterPaste.intro')}</p>
            <p className="desk-line is-ink">{t('staffAge.guidance')}</p>
          </header>
          <GuestImportPasteBox
            text={text}
            nothing={wrong != null}
            focusBox
            words={{
              label: t('rosterPaste.label'),
              nothing:
                wrong === 'tooMany'
                  ? t('rosterPaste.tooMany', {
                      count: linesOf(text).length,
                      max: STAFF_BATCH_MAXIMUM,
                    })
                  : t('rosterPaste.nothing'),
              hint:
                review == null
                  ? hint
                  : `${hint}\n${changed ? t('rosterPaste.changed') : t('rosterPaste.same')}`,
              useFile: t('roster.cancel'),
              read: t('rosterPaste.read'),
            }}
            onText={type}
            onRead={read}
            onFile={() => leave(0)}
          />
        </section>
      ) : (
        <Check
          review={review}
          world={world}
          members={members}
          refused={refused}
          early={early}
          busy={busy}
          onChange={change}
          onSettle={settle}
          onBack={() => {
            setChecking(false);
            setRefused(null);
            setEarly(null);
          }}
          onAdd={() => void add()}
        />
      )}
    </>
  );
}

function Crumbs({ event, roster }: { event: OrganisationEvent; roster: string }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const page = `/app/events/${encodeURIComponent(event.id)}`;

  return (
    <div className="ev-crumb-row">
      <nav className="ev-crumb" aria-label={t('roster.crumb')}>
        <ol>
          <li className="ev-crumb-part">
            <Link to="/app/events">{t('roster.events')}</Link>
          </li>
          <Crumb>
            <Link className="ev-crumb-name" to={page}>
              {event.name}
            </Link>
          </Crumb>
          <Crumb>
            <Link className="ev-crumb-name" to={`${page}/staff`}>
              {t('roster.title')}
            </Link>
          </Crumb>
          <Crumb>
            <Link className="ev-crumb-name" to={roster}>
              {t('roster.roster')}
            </Link>
          </Crumb>
          <Crumb current>
            <span className="ev-crumb-name">{t('rosterPaste.title')}</span>
          </Crumb>
        </ol>
      </nav>
      {desk.bell}
    </div>
  );
}

function Crumb({ current = false, children }: { current?: boolean; children: ReactNode }) {
  return (
    <li className="ev-crumb-part" aria-current={current ? 'page' : undefined}>
      <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
      {children}
    </li>
  );
}

function Steps({ at }: { at: number }) {
  const { t } = useTranslation();

  return (
    <div className="gi-bar">
      <ol className="gi-steps" aria-label={t('rosterPaste.steps')}>
        {[t('rosterPaste.stepPaste'), t('rosterPaste.stepCheck')].map((name, index) => {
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
              {done && <span className="visually-hidden">, {t('rosterPaste.stepDone')}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Check({
  review,
  world,
  members,
  refused,
  early,
  busy,
  onChange,
  onSettle,
  onBack,
  onAdd,
}: {
  review: Review;
  world: World;
  members: ReadonlyMap<string, string | null>;
  refused: Refused | null;
  early: string | null;
  busy: boolean;
  onChange: (next: Review) => void;
  onSettle: Settle;
  onBack: () => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const n = kept(review).length;
  const open = openRows(review, world).length;
  const alike = likeCoded(review).length;

  function title(): string {
    if (n === 0) return t('rosterPaste.nothingToAdd');
    if (open === 0) return t('rosterPaste.toAdd', { count: n });

    return t('rosterPaste.checkOpen', {
      count: open,
      rows: t('rosterPaste.rowCount', { count: n }),
    });
  }

  return (
    <section className="gi-step-body">
      <header className="gi-head">
        <h1 id="rp-title" className="gs-title" tabIndex={-1}>
          {title()}
        </h1>
        <p className="desk-line">
          {n === 0 ? t('rosterPaste.nobody') : t('rosterPaste.checkLine')}
        </p>
      </header>
      {refused != null && (
        <div className="gi-refused" role="alert">
          <Glyph name="alert" size={18} weight={2.2} />
          <div className="rp-told">
            <p className="gi-refused-title">{refused.title}</p>
            <p>{refused.line}</p>
            {refused.what.length > 0 && (
              <ul className="rp-what">
                {refused.what.map((one) => (
                  <li key={one}>{one}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      <div className="rp-check" inert={busy}>
        {n > 0 && (
          <Everyone review={review} plan={world.plan} onChange={onChange} onSettle={onSettle} />
        )}
        <ol className="gi-rows" aria-label={t('rosterPaste.rows')}>
          {review.rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              check={checkRow(review, world, row)}
              member={members.get(contactKey(contactOf(row))) ?? null}
              review={review}
              alike={alike}
              world={world}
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
            {t('rosterPaste.back')}
          </button>
          {n > 0 && (
            <button
              id="rp-add"
              type="button"
              className="gs-pill is-primary gi-pill"
              aria-busy={busy || undefined}
              onClick={onAdd}
            >
              {busy ? t('rosterPaste.adding') : t('rosterPaste.go', { count: n })}
            </button>
          )}
        </div>
      </div>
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
  const { t } = useTranslation();
  const { everyone } = review;
  const issue = everyoneIssue(review, plan);

  function settle(what: Act) {
    const job = what === 'noJob' ? '' : everyone.job;
    onSettle({ ...review, everyone: { job, shift: '', lost: null } }, 'rp-everyone');
  }

  return (
    <section className="sn-card" aria-labelledby="rp-everyone">
      <div className="sn-card-names">
        <h2 id="rp-everyone" tabIndex={-1}>
          {t('rosterPaste.everyone')}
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
      {issue != null && <IssueBlock id="rp-all-issue" issue={issue} onAct={settle} />}
    </section>
  );
}

function Pick({
  id,
  label,
  value,
  options,
  wrong,
  describedBy,
  onChange,
}: {
  id: string;
  label: string | undefined;
  value: string;
  options: readonly { value: string; label: string }[];
  wrong: boolean;
  describedBy: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <div className={`desk-box gs-select sn-select${wrong ? ' is-wrong' : ''}`}>
      <span aria-hidden="true">{options.find((one) => one.value === value)?.label}</span>
      <Glyph name="chevdown" size={15} weight={2.4} />
      <select
        id={id}
        value={value}
        aria-label={label}
        aria-invalid={wrong || undefined}
        aria-describedby={describedBy}
        onChange={(change) => onChange(change.target.value)}
      >
        {options.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
      </select>
    </div>
  );
}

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
  const { t } = useTranslation();
  const jobWrong = issue != null && (pair.lost?.why === 'jobGone' || pair.job === '');
  const shiftWrong = issue != null && !jobWrong;
  const label = (field: string) =>
    whose == null ? undefined : t('rosterPaste.fieldFor', { field, name: whose });
  const told = `${id}-issue`;
  const likeAll = (now: string) => ({
    value: AS_EVERYONE,
    label: t('rosterPaste.asEveryone', { now }),
  });
  const allJob = jobName(plan, everyone?.job ?? '') || t('rosterPaste.noJobNow');
  const allShift = shiftAt(plan, everyone?.shift ?? '')?.words ?? t('rosterPaste.noShiftNow');

  return (
    <div className="rp-pair">
      <div className="desk-field">
        <label htmlFor={`${id}-job`} className="desk-label gs-label">
          {t('roster.job')}
          <span className="gs-optional">{t('roster.optional')}</span>
        </label>
        <Pick
          id={`${id}-job`}
          label={label(t('roster.job'))}
          value={row != null && row.job == null ? AS_EVERYONE : pair.job}
          wrong={jobWrong}
          describedBy={jobWrong ? told : undefined}
          onChange={onJob}
          options={[
            ...(row == null ? [] : [likeAll(allJob)]),
            { value: '', label: t('roster.noJob') },
            ...plan.jobs.map((one) => ({ value: one.id, label: one.name })),
          ]}
        />
      </div>
      {pair.job !== '' && (
        <div className="desk-field">
          <label htmlFor={`${id}-shift`} className="desk-label gs-label">
            {t('roster.shift')}
            <span className="gs-optional">{t('roster.optional')}</span>
          </label>
          <Pick
            id={`${id}-shift`}
            label={label(t('roster.shift'))}
            value={row != null && row.shift == null ? AS_EVERYONE : pair.shift}
            wrong={shiftWrong}
            describedBy={shiftWrong ? told : undefined}
            onChange={onShift}
            options={[
              ...(row != null && pair.job === everyone?.job ? [likeAll(allShift)] : []),
              { value: '', label: t('roster.noShift') },
              ...offered(plan, pair.job, pair.shift).map((one) => ({
                value: one.id,
                label: one.words,
              })),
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
  const { t } = useTranslation();
  const paired = issue.part === 'lost' || issue.part === 'over';
  const lines = issue.lines.map((one) => inWords(one, t));

  return (
    <div id={id} className="rp-issue" {...(paired ? {} : { 'data-look': '', tabIndex: -1 })}>
      <div className="rp-issue-words">
        <Glyph name="warn" size={17} weight={2.2} />
        <div>
          <h3>{inWords(issue.title, t)}</h3>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
      {issue.fixes.length > 0 && (
        <div className="gi-fixes rp-fixes">
          {issue.fixes.map((each) => {
            const fix = inWords(each.label, t);

            return (
              <button
                key={fix}
                type="button"
                className="gs-pill is-secondary gi-pill"
                aria-label={
                  whose == null ? undefined : t('rosterPaste.fixFor', { fix, name: whose })
                }
                onClick={() => onAct(each.act)}
              >
                {fix}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Row({
  row,
  check,
  member,
  review,
  alike,
  world,
  onChange,
  onSettle,
}: {
  row: CrewRow;
  check: RowCheck;
  member: string | null;
  review: Review;
  alike: number;
  world: World;
  onChange: (next: Review) => void;
  onSettle: Settle;
}) {
  const { t } = useTranslation();
  const { plan, entries } = world;
  const at = `rp-${row.id}`;
  const name = row.name.trim();
  const number = t('rosterPaste.row', { row: row.id });
  const whose = name === '' ? number : name;
  const title = rowTitle(row.id);
  const edit = (next: Partial<CrewRow>) => onChange(editRow(review, row.id, next));
  const settle = (next: Partial<CrewRow>, focus = title) =>
    onSettle(editRow(review, row.id, next), focus);
  const onAct = (what: Act) => onSettle(act(review, entries, row, what), afterAct(row.id, what));
  const show = (open: boolean, focus: string) => {
    edit({ open });
    window.setTimeout(() => document.getElementById(focus)?.focus(), 0);
  };

  const heading = (
    <h2 id={title} className={name === '' ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
      {name === '' ? t('rosterPaste.noName') : name}
    </h2>
  );
  const pasted = (
    <p className="gi-in-file rp-pasted">
      <span className="gi-in-file-word">{t('rosterPaste.asPasted')}</span>{' '}
      <span className="gi-in-file-value">{row.line}</span>
    </p>
  );

  if (row.removed)
    return (
      <li className="gi-row rp-gone">
        <span className="gi-row-no">{number}</span>
        {heading}
        <span>{t('rosterPaste.removed')}</span>
        <Undo
          id={undoAt(row.id, 'remove')}
          what={whose}
          onUndo={() => settle({ removed: false })}
        />
      </li>
    );

  const remove = (
    <button
      type="button"
      className="desk-text is-red"
      aria-label={t('rosterPaste.removeFor', { name: whose })}
      onClick={() => settle({ removed: true }, undoAt(row.id, 'remove'))}
    >
      {t('rosterPaste.remove')}
    </button>
  );

  if (!row.open)
    return (
      <li className="gi-row rp-row is-closed">
        <div className="rp-line" role="group" aria-labelledby={title}>
          <div className="rp-line-who">
            <span className="visually-hidden">{number}</span>
            {heading}
            {pasted}
          </div>
          <ClosedWhat row={row} everyone={review.everyone} plan={plan} />
          <div className="gi-fixes">
            <button
              id={`${at}-edit`}
              type="button"
              className="desk-text"
              aria-label={t('rosterPaste.editFor', { name: whose })}
              onClick={() => show(true, `${at}-name`)}
            >
              {t('rosterPaste.edit')}
            </button>
            {remove}
          </div>
        </div>
        {member != null && <Member name={member} />}
      </li>
    );

  const paired = check.issues.find((one) => one.part === 'lost' || one.part === 'over') ?? null;
  const contact = check.issues.filter((one) => one !== paired);

  return (
    <li className="gi-row rp-row">
      <div className="rp-group" role="group" aria-labelledby={title}>
        <div className="gi-row-head">
          <span className="gi-row-no">{number}</span>
          {heading}
          <div className="rp-acts">
            {!needsLook(check) && (
              <button
                type="button"
                className="desk-text"
                aria-label={t('rosterPaste.doneFor', { name: whose })}
                onClick={() => show(false, `${at}-edit`)}
              >
                {t('rosterPaste.done')}
              </button>
            )}
            {remove}
          </div>
        </div>
        {pasted}
        <ContactFields
          at={at}
          row={row}
          home={review.home}
          check={check}
          issues={contact}
          onEdit={edit}
        />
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
            code={homeCode(review)}
            alike={one.by === 'code' ? alike : 0}
            onUndo={() => settle(one.undo)}
            onRest={() =>
              onSettle(
                codeRest(review),
                undoAt(row.id, 'code'),
                t('rosterPaste.addedMore', { code: homeCode(review), count: alike }),
              )
            }
          />
        ))}
        {member != null && <Member name={member} />}
        <PairFields
          id={`${at}-own`}
          whose={whose}
          pair={{
            job: jobOfRow(row, review.everyone),
            shift: shiftOfRow(row, review.everyone),
            lost: row.lost,
          }}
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

function ClosedWhat({ row, everyone, plan }: { row: CrewRow; everyone: Pair; plan: CrewPlan }) {
  const { t } = useTranslation();
  const mobile = mobileOfRow(row);
  const email = row.email.trim();
  const job = jobOfRow(row, everyone);
  const shift = shiftAt(plan, shiftOfRow(row, everyone))?.words ?? t('roster.noShift');

  return (
    <>
      <div className="rp-line-what">
        <p>{mobile == null ? t('rosterPaste.noNumber') : formatPhone(mobile)}</p>
        {email !== '' && <p>{email}</p>}
      </div>
      <div className="rp-line-what">
        <p>
          <span className="visually-hidden">{t('rosterPaste.assigned')} </span>
          {job === ''
            ? t('roster.noJob')
            : t('rosterPaste.jobAndShift', { job: jobName(plan, job), shift })}
          {(row.job != null || row.shift != null) && (
            <span className="gs-optional">{t('rosterPaste.own')}</span>
          )}
        </p>
      </div>
    </>
  );
}

function Undo({ id, what, onUndo }: { id: string; what: string; onUndo: () => void }) {
  const { t } = useTranslation();

  return (
    <button
      id={id}
      type="button"
      className="desk-text"
      aria-label={t('rosterPaste.undoFor', { what })}
      onClick={onUndo}
    >
      <Glyph name="undo" size={15} weight={2.4} />
      {t('rosterPaste.undo')}
    </button>
  );
}

function DoneLine({
  id,
  done,
  code,
  alike,
  onUndo,
  onRest,
}: {
  id: string;
  done: Done;
  code: string;
  alike: number;
  onUndo: () => void;
  onRest: () => void;
}) {
  const { t } = useTranslation();
  const words = inWords(done.words, t);

  return (
    <div className="gi-done">
      <Glyph name="tick" size={16} weight={2.6} />
      <span>{words}</span>
      <Undo id={id} what={words} onUndo={onUndo} />
      {alike > 0 && (
        <button type="button" className="desk-text gi-like" onClick={onRest}>
          <Glyph name="copy" size={15} weight={2.4} />
          {t('rosterPaste.addMore', { code, count: alike })}
        </button>
      )}
    </div>
  );
}

function Member({ name }: { name: string }) {
  const { t } = useTranslation();
  const session = useSession();

  return (
    <p className="rp-member">
      <Glyph name="users" size={17} weight={2.2} />
      {t('roster.member', { name, organisation: session.organisation?.name ?? '' })}
    </p>
  );
}

function ContactFields({
  at,
  row,
  home,
  check,
  issues,
  onEdit,
}: {
  at: string;
  row: CrewRow;
  home: string;
  check: RowCheck;
  issues: readonly Issue[];
  onEdit: (next: Partial<CrewRow>) => void;
}) {
  const { t } = useTranslation();
  const countries = useMemo(() => countryChoices(currentLocale()), []);
  const about = issues.filter((one) => one.part !== 'plus').map((one) => `${at}-${one.part}`);
  const told = [...(check.mobile == null ? [] : [`${at}-mobile-error`]), ...about].join(' ');
  const asked = issues.some((one) => one.part === 'noCode' || one.part === 'numbers');
  const code =
    row.country === ''
      ? t('rosterPaste.code')
      : `${row.country} ${callingCode(row.country) ?? ''}`.trim();

  return (
    <div className="rp-fields">
      <TextField
        id={`${at}-name`}
        label={t('roster.name')}
        type="text"
        value={row.name}
        wrong={check.name}
        onType={(typed) => onEdit(typeName(row, typed))}
      />
      <div className="desk-field">
        <label htmlFor={`${at}-mobile`} className="desk-label gs-label">
          {t('roster.mobile')}
          <span className="gs-optional">{t('roster.optional')}</span>
        </label>
        <div className="gs-phone">
          <div className="desk-box gs-country">
            <span aria-hidden="true">{code}</span>
            <Glyph name="chevdown" size={15} weight={2.4} />
            <select
              aria-label={t('rosterPaste.countryOf', { row: row.id })}
              value={row.country}
              onChange={(typed) => onEdit(typeNumber(row, { country: typed.target.value }, home))}
            >
              {row.country === '' && <option value="">{t('rosterPaste.chooseCode')}</option>}
              {countries.map((each) => (
                <option key={each.code} value={each.code}>
                  {codeChoice(each.code, each.name)}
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
              onChange={(typed) => onEdit(typeNumber(row, { number: typed.target.value }, home))}
            />
          </div>
        </div>
        {check.mobile != null && (
          <FieldWrong id={`${at}-mobile-error`}>{said(check.mobile, t)}</FieldWrong>
        )}
      </div>
      <TextField
        id={`${at}-email`}
        label={t('roster.email')}
        type="email"
        value={row.email}
        wrong={check.email}
        onType={(typed) => onEdit(typeEmail(row, typed))}
      />
    </div>
  );
}

function TextField({
  id,
  label,
  type,
  value,
  wrong,
  onType,
}: {
  id: string;
  label: string;
  type: 'text' | 'email';
  value: string;
  wrong: Words | string | null;
  onType: (typed: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="desk-field">
      <label htmlFor={id} className={type === 'email' ? 'desk-label gs-label' : 'desk-label'}>
        {label}
        {type === 'email' && <span className="gs-optional">{t('roster.optional')}</span>}
      </label>
      <div className={wrong == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          id={id}
          type={type}
          value={value}
          autoComplete="off"
          spellCheck={type === 'email' ? false : undefined}
          required={type === 'text'}
          aria-invalid={wrong != null}
          aria-describedby={wrong == null ? undefined : `${id}-error`}
          {...(wrong == null ? {} : { 'data-look': '' })}
          onChange={(typed) => onType(typed.target.value)}
        />
      </div>
      {wrong != null && <FieldWrong id={`${id}-error`}>{said(wrong, t)}</FieldWrong>}
    </div>
  );
}
