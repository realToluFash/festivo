import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Switch } from '../components/GeneralParts.tsx';
import { measureSaveBar } from '../routes/app/events/costSaveBar.ts';
import { NotFound } from '../routes/public/NotFound.tsx';
import { AssistantAside, AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { panelStateOf, startOf } from './assistantPanel.ts';
import { DemoBell } from './DemoBell.tsx';
import { DemoOffline } from './DemoOffline.tsx';
import { EVENT_CURRENCY } from './dishVariants.ts';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { type SampleEvent, sampleEvent } from './events.ts';
import { clockOfKitchen } from './kitchen.ts';
import { type EvCourse, CW, coursesAt } from './menuCourses.ts';
import {
  type Answer,
  type CostRow,
  type CostsStart,
  type Typed,
  CSW,
  afterChange,
  allRows,
  changedKeys,
  costCourses,
  costsStart,
  fieldId,
  countLine,
  isCostsState,
  nameOf,
  readCost,
  saveCosts,
  savedText,
  showsRow,
  withSavedCosts,
} from './menuCosts.ts';
import { type Lang, LANGS } from './menuLibrary.ts';
import { MENU_EVENT } from './menuServed.ts';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { useSwitcherStart } from './switcher.ts';
import './guests.css';
import './menu.css';
import './menuLibrary.css';
import './menuCourses.css';
import './dishVariants.css';
import './menuCosts.css';

const MENU_AT = coursesAt('menu');

/** sc-164045's Costs (board MenuCosts, page e32): every dish and variant with its Cost, saved together, at a desk and down to 320 px. */
export function CostsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const raw = params.get('state');
  const state = isCostsState(raw) ? raw : 'costs';
  const format = params.get('format');
  const lang: Lang = LANGS.includes(format as Lang) ? (format as Lang) : 'en';
  const allowed = params.get('budget') !== 'no' && params.get('manage') !== 'no';
  useSwitcherStart();
  const event = sampleEvent(id);

  if (event == null) return <Navigate to="/demo/events" replace />;
  if (event.id !== MENU_EVENT)
    return <Navigate to={`/demo/events/${event.id}?area=menu`} replace />;

  return (
    <CostsAt
      key={`${state}|${lang}|${String(allowed)}`}
      event={event}
      first={costsStart(state)}
      lang={lang}
      allowed={allowed}
    />
  );
}

function CostsAt({
  event,
  first,
  lang,
  allowed,
}: {
  event: SampleEvent;
  first: CostsStart;
  lang: Lang;
  allowed: boolean;
}) {
  const [retried, setRetried] = useState(false);
  const [params] = useSearchParams();
  const assistant = params.get('assistant');

  const page = (
    <EventsShell
      renderAside={
        assistant == null
          ? undefined
          : (tell, covered) => (
              <AssistantAside
                start={startOf(panelStateOf(assistant))}
                eventId={event.id}
                eventName={event.name}
                areaName={CSW.title}
                tell={tell}
                inert={covered}
              />
            )
      }
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area="menu"
          now={clockOfKitchen()}
          tell={tell}
          inert={covered}
        />
      )}
    >
      {(tell) => (
        <div className="desk-page ev-page gs mn mc mcost">
          <div className="ev-wide mn-page mn-top">
            <DemoOffline on={first.system === 'offline'} />
            <div className="ev-crumb-row">
              <nav className="ev-crumb" aria-label={CW.crumb}>
                <ol>
                  <li className="ev-crumb-part">
                    <Link to="/demo/events">{CW.events}</Link>
                  </li>
                  {allowed && (
                    <>
                      <li className="ev-crumb-part">
                        <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                        <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
                          {event.name}
                        </Link>
                      </li>
                      <li className="ev-crumb-part">
                        <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                        <Link className="ev-crumb-name" to={MENU_AT}>
                          {CSW.menu}
                        </Link>
                      </li>
                      <li className="ev-crumb-part" aria-current="page">
                        <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                        <span className="ev-crumb-name">{CSW.title}</span>
                      </li>
                    </>
                  )}
                </ol>
              </nav>
              <AssistantButton />
              <DemoBell tell={tell} />
            </div>
            {!allowed ? (
              <NotFound />
            ) : first.system === 'cannotReach' && !retried ? (
              <>
                <header className="gs-top">
                  <div className="mn-head">
                    <h1 className="gs-title">{CSW.title}</h1>
                  </div>
                </header>
                <div className="desk-card mc-refusal" role="alert">
                  <h2>{CSW.cannotReach}</h2>
                  <p className="mn-quiet">{CSW.cannotReachBody}</p>
                  <button
                    type="button"
                    className="gs-pill is-secondary"
                    onClick={() => setRetried(true)}
                  >
                    {CSW.tryAgain}
                  </button>
                </div>
              </>
            ) : first.system === 'loading' ? (
              <Loading />
            ) : (
              <Costs event={event} first={first} lang={lang} />
            )}
          </div>
        </div>
      )}
    </EventsShell>
  );

  return assistant == null ? (
    page
  ) : (
    <AssistantProvider start={startOf(panelStateOf(assistant))}>{page}</AssistantProvider>
  );
}

function Loading() {
  return (
    <>
      <header className="gs-top">
        <div className="mn-head">
          <h1 className="gs-title">{CSW.title}</h1>
        </div>
      </header>
      <div className="lib-loading" aria-busy="true">
        <p className="lib-loading-words" role="status">
          {CSW.loading}
        </p>
        {[0, 1, 2].map((one) => (
          <div key={one} className="lib-bone mc-bone" aria-hidden="true" />
        ))}
      </div>
    </>
  );
}

interface Page {
  courses: EvCourse[];
  typed: Typed;
  errors: Typed;
  status: string;
  /** A save that got no answer: its line stays after a removal's line. */
  lost: string | null;
  currency: string;
  /** The currency changed meanwhile: the line above the list, until a save in it. */
  stale: string | null;
  answer: Answer;
}

/** The whole field when it fits; when it does not (320 px, a refusal over two lines), the input and its refusal, giving up the caption. */
function reveal(field: Element) {
  field.scrollIntoView?.({ block: 'nearest' });
  const error = field.querySelector('.mcost-error');
  const input = field.querySelector('input');
  if (error == null || input == null) return;
  const cut = () => input.getBoundingClientRect().top < 0;
  error.scrollIntoView?.({ block: cut() ? 'end' : 'nearest' });
  if (cut()) input.scrollIntoView?.({ block: 'start' });
}

const dayOf = (at: string): string =>
  new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${at.slice(0, 10)}T00:00Z`));

function pressed(page: Page, lang: Lang): { page: Page; focus: string | null } {
  const rows = allRows(costCourses(page.courses));
  const outcome = saveCosts(rows, page.typed, {
    lang,
    currency: page.currency,
    answer: page.answer,
  });
  const next: Page = { ...page, answer: { kind: 'ok' }, lost: null };
  if (outcome.kind === 'none')
    return { page: { ...page, status: outcome.status, lost: null }, focus: null };
  if (outcome.kind === 'refused')
    return {
      page: {
        ...(outcome.sent ? next : page),
        status: outcome.status,
        lost: outcome.lost ? outcome.status : null,
        errors: outcome.errors,
      },
      focus: outcome.focus,
    };
  if (outcome.kind === 'currency')
    return {
      page: { ...next, status: outcome.status, currency: outcome.code, stale: outcome.code },
      focus: outcome.focus,
    };

  return {
    page: {
      ...next,
      courses: withSavedCosts(page.courses, outcome.costs),
      typed: {},
      errors: {},
      stale: null,
      status: outcome.status,
    },
    focus: null,
  };
}

/** The page as the state opens it: some states open as though Save costs had been pressed once. */
function opened(first: CostsStart, lang: Lang): { page: Page; focus: string | null } {
  const page: Page = {
    courses: first.courses,
    typed: first.typed,
    errors: {},
    status: '',
    lost: null,
    currency: EVENT_CURRENCY,
    stale: null,
    answer: first.answer,
  };
  if (!first.pressed) return { page, focus: null };
  const done = pressed(page, lang);

  return { page: done.page, focus: done.focus == null ? null : fieldId(done.focus) };
}

function Costs({ event, first, lang }: { event: SampleEvent; first: CostsStart; lang: Lang }) {
  const navigate = useNavigate();
  const [opening] = useState(() => opened(first, lang));
  const focusAfter = useRef<string | null>(opening.focus);
  const [unpricedOnly, setUnpricedOnly] = useState(first.unpricedOnly);
  const [leaving, setLeaving] = useState(first.leaving);
  const [page, setPage] = useState<Page>(opening.page);
  const courses = costCourses(page.courses);
  const rows = allRows(courses);
  const dirty = changedKeys(rows, page.typed, lang).length > 0;
  const away = useLeaveAsk(dirty);

  const form = useRef<HTMLFormElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const hasBar = rows.length > 0;

  useLayoutEffect(() => {
    const held = bar.current;
    const room = form.current;
    if (held == null || room == null) return undefined;
    let height = 0;
    const measure = () => {
      const nextHeight = measureSaveBar(room, held);
      const growth = height === 0 ? 0 : nextHeight - height;
      height = nextHeight;
      if (growth === 0) return;

      const field = document.activeElement?.closest('.mcost-field');
      if (field == null || !room.contains(field)) return;
      const barTop = held.getBoundingClientRect().top;
      const { top, bottom } = field.getBoundingClientRect();
      const was =
        growth > 0 ? bottom > barTop && bottom <= barTop + growth : bottom > 0 && top < barTop;
      if (was) reveal(field);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(held);

    return () => watch.disconnect();
  }, [hasBar]);

  useEffect(() => {
    const at = focusAfter.current;
    if (at == null) return;
    focusAfter.current = null;
    const target = document.getElementById(at);
    const field = target?.closest('.mcost-field');
    if (target == null || field == null) {
      target?.focus();

      return;
    }
    target.focus({ preventScroll: true });
    reveal(field);
  });

  useEffect(() => {
    const timers = first.live.map((step) =>
      window.setTimeout(() => {
        setPage((now) => {
          const before = allRows(costCourses(now.courses));
          const courses = step.change(now.courses);
          const arrived = afterChange(before, allRows(costCourses(courses)), now.typed, lang);

          return {
            ...now,
            courses,
            typed: arrived.typed,
            status:
              arrived.status == null
                ? now.status
                : [arrived.status, now.lost].filter(Boolean).join(' '),
          };
        });
      }, step.after),
    );

    return () => timers.forEach((one) => window.clearTimeout(one));
  }, [first.live, lang]);

  function type(row: CostRow, value: string) {
    setPage((now) => {
      const errors = { ...now.errors };
      if (row.key in errors && readCost(value, lang, now.currency) !== 'wrong')
        delete errors[row.key];

      return { ...now, typed: { ...now.typed, [row.key]: value }, errors };
    });
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const done = pressed(page, lang);
    focusAfter.current = done.focus == null ? null : fieldId(done.focus);
    setPage(done.page);
  }

  function leave() {
    if (away.blocked) {
      away.go();

      return;
    }
    away.release();
    void navigate(MENU_AT);
  }

  const shown = courses
    .map((course) => ({
      ...course,
      rows: course.rows.filter((row) => showsRow(row, unpricedOnly, page.errors)),
    }))
    .filter((course) => course.rows.length > 0);

  return (
    <form
      ref={form}
      className="mcost-form"
      noValidate
      onSubmit={save}
      onFocus={(event) => {
        const field = event.target.closest('.mcost-field');
        if (field != null) reveal(field);
      }}
    >
      <Link id="mcost-back" className="mcost-back" to={MENU_AT}>
        <Glyph name="back" size={16} weight={2.4} />
        {CSW.backToMenu}
      </Link>
      <header className="gs-top mc-top">
        <div className="mn-head">
          <h1 className="gs-title">{CSW.title}</h1>
          <p className="mn-course-line">
            {CSW.eventLine(event.name, dayOf(event.startsAt), page.currency)}
          </p>
        </div>
      </header>
      <p className="mn-lock">
        <Glyph name="lock" size={16} weight={2.2} />
        {CSW.lock}
      </p>
      {page.stale != null && (
        <p className="mcost-stale" role="alert">
          <span className="mc-ring is-warn is-empty" aria-hidden="true">
            !
          </span>
          {CSW.currencyNow(page.stale)}
        </p>
      )}
      {rows.length === 0 ? (
        <div className="desk-card lib-empty mc-empty mcost-empty">
          <p>{CSW.empty}</p>
          <Link className="gs-pill is-secondary" to={MENU_AT}>
            {CSW.backToMenu}
          </Link>
        </div>
      ) : (
        <>
          <div className="mcost-tools">
            <p className="mcost-count">{countLine(rows)}</p>
            <div className="mcost-switch">
              <span id="mcost-only" aria-hidden="true">
                {CSW.showUnpriced}
              </span>
              <Switch
                on={unpricedOnly}
                label={CSW.showUnpriced}
                words={{ on: 'On', off: 'Off' }}
                onChange={setUnpricedOnly}
              />
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="desk-card mcost-none">{CSW.allPriced}</p>
          ) : (
            <ol className="mcost-courses">
              {shown.map((course) => (
                <li
                  key={course.id}
                  className="mcost-course"
                  aria-labelledby={`mcost-c-${course.id}`}
                >
                  <h2 id={`mcost-c-${course.id}`} className="mcost-band">
                    {course.name}
                  </h2>
                  <ul className="mcost-rows">
                    {course.rows.map((row) => (
                      <CostLine
                        key={row.key}
                        row={row}
                        lang={lang}
                        currency={page.currency}
                        value={page.typed[row.key] ?? savedText(row, lang)}
                        error={page.errors[row.key] ?? null}
                        onType={(value) => type(row, value)}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {hasBar && (
        <div ref={bar} className="mcost-bar">
          <p id="mcost-said" className="mcost-said" role="status" aria-live="polite">
            {page.status}
          </p>
          <button type="submit" className="gs-pill is-primary mcost-save">
            {CSW.saveCosts}
          </button>
        </div>
      )}
      {(leaving || away.blocked) && (
        <ConfirmDialog
          id="mcost-leave"
          title={CSW.leaveTitle}
          keep={CSW.keepEditing}
          go={CSW.leave}
          pending={false}
          opensPage
          onKeep={() => {
            setLeaving(false);
            away.stay();
            focusAfter.current = 'mcost-back';
          }}
          onGo={leave}
        >
          <p>{CSW.leaveBody}</p>
        </ConfirmDialog>
      )}
    </form>
  );
}

function CostLine({
  row,
  lang,
  currency,
  value,
  error,
  onType,
}: {
  row: CostRow;
  lang: Lang;
  currency: string;
  value: string;
  error: string | null;
  onType: (value: string) => void;
}) {
  const id = fieldId(row.key);
  const blank = value.trim() === '';

  return (
    <li className="mcost-row">
      <div className="mcost-words">
        <p className="mcost-name">
          {row.dish}
          {row.variant != null && (
            <>
              {' · '}
              <span className="mcost-variant">{row.variant}</span>
            </>
          )}
        </p>
        {(row.children || blank) && (
          <p className="mcost-tags">
            {row.children && <span className="mcost-chip">{CSW.childrenOnly}</span>}
            {blank && (
              <span id={`${id}-none`} className="mcost-none-yet">
                <span className="mc-ring is-empty mcost-ring" aria-hidden="true" />
                {CSW.noCostYet}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="mcost-field">
        <span id={`${id}-cap`} className="mcost-caption">
          {row.variant == null ? CSW.costPerCover : CSW.cost}
        </span>
        <div className="vr-cost mcost-cost">
          <span id={`${id}-code`} className="vr-currency">
            {currency}
          </span>
          <div className={error == null ? 'desk-box mcost-box' : 'desk-box mcost-box is-wrong'}>
            <input
              id={id}
              type="text"
              inputMode="decimal"
              lang={lang}
              value={value}
              placeholder={CSW.noCostYet}
              autoComplete="off"
              aria-label={nameOf(row)}
              aria-invalid={error != null}
              aria-describedby={[
                error != null && `${id}-error`,
                `${id}-cap`,
                `${id}-code`,
                blank && `${id}-none`,
              ]
                .filter(Boolean)
                .join(' ')}
              onChange={(event) => onType(event.target.value)}
            />
          </div>
        </div>
        {error != null && (
          <p id={`${id}-error`} className="desk-error mcost-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {error}
          </p>
        )}
      </div>
    </li>
  );
}
