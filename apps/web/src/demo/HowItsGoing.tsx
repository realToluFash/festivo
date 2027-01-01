import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useDialogKeys } from '../dialogFocus.ts';

import {
  AS_OF,
  type Alert,
  type AlertKind,
  EVENT,
  type KitchenItem,
  NOW,
  type Section,
  type ServiceState,
  type ServiceStateName,
  type Waiter,
  buttonOf,
  candidates,
  closeGive,
  giveLine,
  giveTo,
  kitchenRows,
  lineKind,
  nobodyElse,
  openGive,
  openingView,
  pause,
  queueOf,
  sectionName,
  sectionOrder,
  seed,
  serviceStateOf,
  waitersOn,
} from './howItsGoing.ts';
import { COURSES, OFFLINE_BEFORE_LINE, OFFLINE_LINE } from './serviceFire.ts';
import { SHOW_WORDS, showLangOf, showViews, type ShowLang, type ShowView } from './serviceShow.ts';
import './howItsGoing.css';
import './serviceFire.css';
import { QueueBody } from './Queue.tsx';
import { goOnline, type QueueState, select as selectQueue } from './queue.ts';
import { AskCount, RunOutPanel } from './RunOutPanel.tsx';
import { RunOutRoom } from './RunOutRoom.tsx';
import {
  ITEM,
  type RunOut,
  closePanel as closeRunOut,
  earlierLine,
  kitchenLine,
  lateArrival,
  markRunOutAgain,
  openPanel as openRunOut,
  waiting,
  waitingWord,
  withRunOut,
} from './runOut.ts';
import { type SectionWords, sectionWords } from './sectionWords.ts';
import { DESSERT_SINCE, countsQueue, countsSummary, hasDue } from './sectionCounts.ts';
import {
  BAN_GLYPH,
  CHEVRON_GLYPH,
  OFFLINE_GLYPH,
  INFO_GLYPH,
  FLAG_GLYPH,
  NOBODY_GLYPH,
  BEHIND_GLYPH,
  CLOCK_GLYPH,
  PAUSE_GLYPH,
  DIAMOND_GLYPH,
  HOURGLASS_GLYPH,
  FLAME_GLYPH,
} from './serviceGlyphs.ts';

const TICK_GLYPH = ['M20 6 9 17l-5-5'];

const AREAS = ['Overview', 'Guests', 'Seating', 'Menu', 'Service', 'Messages', 'Reports'];

type View = ShowView;

const ALERT_GLYPH: Record<AlertKind, readonly string[]> = {
  allergy: ['M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0', 'M9 12h6', 'm12 9-3 3 3 3'],
  paused: PAUSE_GLYPH,
  leftBehind: FLAG_GLYPH,
  heldUp: HOURGLASS_GLYPH,
  behind: BEHIND_GLYPH,
  station: NOBODY_GLYPH,
  request: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  nobody: NOBODY_GLYPH,
  runOut: BAN_GLYPH,
};

/** /demo/how-its-going (sc-34107): the floor lead's How it's going at 1280 × 800, by ?state=. */
export function HowItsGoingPage() {
  const [params] = useSearchParams();
  const name = serviceStateOf(params.get('state'));
  const lang = showLangOf(params.get('lang'));

  return <HowItsGoing key={name} name={name} lang={lang} />;
}

function HowItsGoing({ name, lang }: { name: ServiceStateName; lang: ShowLang }) {
  const [state, setState] = useState(() => seed(name));
  const [queue, setQueue] = useState(() => queueOf(name));
  const [view, setView] = useState<View>(() => openingView(name));
  const [note, setNote] = useState('');
  const [round, setRound] = useState(0);
  const focusTo = useRef('');

  useEffect(() => {
    if (focusTo.current === '') return;
    const first = focusTo.current
      .split(' | ')
      .map((selector) => document.querySelector<HTMLElement>(selector))
      .find((node) => node != null);
    first?.focus();
    focusTo.current = '';
  });

  function setFocusTo(selector: string): void {
    focusTo.current = selector;
  }

  const views = showViews(state.manage);
  const words = SHOW_WORDS[lang];
  const showing = views.includes(view) ? view : 'plan';

  function act(next: ServiceState): void {
    setNote('');
    setState(next);
  }

  const access = { online: state.online, manage: state.manage };
  const ro = state.runOut;

  function actRunOut(next: RunOut): void {
    if (ro?.panel === true && !next.panel) setFocusTo(afterPanel(ro, next));
    act({ ...state, runOut: next });
  }

  function choose(from: 'choose' | 'kitchen'): void {
    if (ro != null) actRunOut(openRunOut(ro, from, access));
  }

  return (
    <div className="hig-page">
      <div className="hig-desk">
        <nav className="hig-side" aria-label="Event">
          <div className="hig-org">
            <span className="hig-org-mark" aria-hidden="true">
              IE
            </span>
            <span>Ire Events</span>
          </div>
          <Link className="hig-side-link" to="/demo">
            ‹ All states in the demo
          </Link>
          <div className="hig-event">
            <strong>{EVENT}</strong>
            <span className="hig-live-pill">Live · today</span>
          </div>
          <ul className="hig-areas">
            {AREAS.map((area) => (
              <li
                key={area}
                className="hig-area"
                aria-current={area === 'Service' ? 'page' : undefined}
              >
                {area}
              </li>
            ))}
          </ul>
        </nav>
        <main id="content" className="hig-main">
          <header className="hig-header">
            <div>
              <h1>Service</h1>
              <p className="hig-meta">{EVENT}</p>
            </div>
            <div className="hig-status" role="status" data-offline={!state.online || undefined}>
              {state.online ? (
                <>
                  <span className="hig-status-dot" aria-hidden="true" />
                  <span>Connected · up to date at {NOW}</span>
                </>
              ) : (
                <>
                  <Glyph paths={OFFLINE_GLYPH} size={16} />
                  <span>No connection · as of {AS_OF}</span>
                </>
              )}
            </div>
          </header>
          {!state.started && (
            <ServiceNotStarted
              key={`${round}-${state.online}-${state.manage}`}
              manage={state.manage}
              online={state.online}
              className="hig-service-line"
            />
          )}
          {state.started && (
            <ServiceUnderWay
              key={`${round}-${state.online}-${state.manage}-${state.summary.course.name}`}
              course={state.summary.course.name}
              since={state.summary.course.name === 'Dessert' ? DESSERT_SINCE : undefined}
              number={state.summary.earlier.length + 1}
              manage={state.manage}
              online={state.online}
              className="hig-service-line"
            />
          )}
          <div className="hig-views" role="group" aria-label={words.show}>
            {views.map((v) => (
              <button
                key={v}
                type="button"
                className="hig-view"
                aria-pressed={showing === v}
                onClick={() => setView(v)}
              >
                {words[v]}
              </button>
            ))}
          </div>
          <div className="hig-scroll">
            {showing === 'team' ? (
              <section className="hig-card hig-placeholder" aria-label={words.team}>
                <h2 className="hig-card-title">{words.team}</h2>
                <p className="hig-meta">
                  Team is sc-36034’s, drawn on its own board. It is unchanged here.
                </p>
                <Link className="button" to="/demo/team">
                  Open Team’s demo
                </Link>
              </section>
            ) : showing !== 'going' ? (
              ro != null ? (
                <>
                  {ro.refused !== '' && !ro.panel && (
                    <RunOutRefused ro={ro} online={state.online} />
                  )}
                  <RunOutRoom
                    view={showing}
                    ro={ro}
                    manage={state.manage}
                    online={state.online}
                    onChoose={() => choose('choose')}
                  />
                </>
              ) : (
                <section className="hig-card hig-placeholder" aria-label={words[showing]}>
                  <h2 className="hig-card-title">{words[showing]}</h2>
                  <p className="hig-meta">
                    {SHOW_WORDS.en[showing]} is sc-4026’s, drawn on its own board. It is unchanged
                    here.
                  </p>
                </section>
              )
            ) : !state.started ? (
              queue != null && <QueueBody state={queue} onChange={setQueue} withList />
            ) : (
              <Going
                state={state}
                act={act}
                queue={queue}
                setQueue={setQueue}
                note={note}
                setNote={setNote}
                choose={choose}
                words={sectionWords(lang)}
              />
            )}
          </div>
        </main>
        {ro?.panel === true && (
          <RunOutPanel
            ro={ro}
            access={access}
            strip={
              state.online ? `Connected · up to date at ${NOW}` : `No connection · as of ${AS_OF}`
            }
            act={actRunOut}
            close={() => actRunOut(closeRunOut(ro))}
          />
        )}
      </div>
      {state.give != null && (
        <GiveDialog state={state} act={act} setNote={setNote} setFocusTo={setFocusTo} />
      )}
      <div className="visually-hidden" aria-live="polite">
        {state.say}
      </div>
      <div className="visually-hidden" aria-live="polite">
        {ro?.say ?? ''}
      </div>
      <div className="visually-hidden" aria-live="polite">
        {queue?.say ?? ''}
      </div>
      <section className="hig-demo" aria-labelledby="hig-demo-heading">
        <h2 id="hig-demo-heading" className="hig-label">
          Try it · the board’s own switches, not in the product
        </h2>
        <div className="hig-demo-buttons">
          <button
            className="button demo-dense"
            type="button"
            onClick={() => {
              act(seed(name));
              setQueue(queueOf(name));
              setView(openingView(name));
              setRound((n) => n + 1);
            }}
          >
            Start again
          </button>
          <button
            className="button demo-dense"
            type="button"
            onClick={() => {
              act({
                ...state,
                online: !state.online,
                refused: '',
                say: '',
                runOut:
                  ro == null
                    ? null
                    : { ...ro, refused: '', unloaded: state.online ? ro.unloaded : false },
              });
              if (queue != null) setQueue(goOnline(queue, !state.online));
            }}
          >
            {state.online ? 'Go offline' : 'Back online'}
          </button>
          <button
            className="button demo-dense"
            type="button"
            onClick={() => act({ ...state, teamLanded: !state.teamLanded })}
          >
            {state.teamLanded ? 'Before sc-36034 lands' : 'After sc-36034 lands'}
          </button>
          <button
            className="button demo-dense"
            type="button"
            onClick={() => {
              act({ ...state, manage: !state.manage });
              setView(state.manage ? 'plan' : 'going');
            }}
          >
            {state.manage ? 'View without service.manage' : 'View with service.manage'}
          </button>
          {name === 'sectionServed' && state.summary.course.name === 'Mains' && (
            <button
              className="button demo-dense"
              type="button"
              onClick={() => {
                act({ ...state, summary: countsSummary('Dessert') });
                setQueue(countsQueue('Dessert', queue));
              }}
            >
              Everyone has had Mains, and the room moves to Dessert
            </button>
          )}
        </div>
        {ro != null && (
          <div className="hig-demo-buttons" role="group" aria-label="Elsewhere in the room">
            <button
              className="button demo-dense"
              type="button"
              onClick={() => actRunOut(lateArrival(ro))}
            >
              A guest arrives late and starts waiting
            </button>
            {ro.available ? (
              <button
                className="button demo-dense"
                type="button"
                onClick={() => actRunOut(markRunOutAgain(ro))}
              >
                {ITEM} is marked run out again on the Grill
              </button>
            ) : (
              <button
                className="button demo-dense"
                type="button"
                aria-pressed={ro.race === 'sm'}
                onClick={() => actRunOut({ ...ro, race: ro.race === 'sm' ? null : 'sm' })}
              >
                Sola Martins’s plate goes Dishing before a new choice lands
              </button>
            )}
            {!ro.available && (
              <button className="button demo-dense" type="button" onClick={() => choose('choose')}>
                Open the choice panel by link
              </button>
            )}
          </div>
        )}
        {ro?.earlier != null && state.manage && (
          <p className="hig-meta">
            In the product, {earlierLine(ro.earlier)} opens {ro.earlier.item}’s own choice panel,
            with the {ro.earlier.course}’s items, as {ITEM}’s line opens {ITEM}’s. The demo plays{' '}
            {ITEM}’s.
          </p>
        )}
      </section>
    </div>
  );
}

/** The service line before Start service, as the product's Service page draws it: How it's going and the room both use this one. */
export function ServiceNotStarted({
  manage,
  online,
  className,
}: {
  manage: boolean;
  online: boolean;
  className?: string;
}) {
  const [pressed, setPressed] = useState<'online' | 'offline' | null>(null);
  const offProps = online ? {} : { 'aria-disabled': true, 'data-off': true };
  return (
    <div className={className == null ? 'sf-bar' : `sf-bar ${className}`}>
      <div className="sf-bar-row">
        <p className="sf-line" data-phase="notStarted">
          <span className="sf-phase" data-phase="notStarted" aria-hidden="true" />
          <span>Service hasn’t started</span>
        </p>
        {manage && (
          <div className="sf-controls">
            <button
              type="button"
              className="button button-primary sf-control"
              {...offProps}
              onClick={() => setPressed(online ? 'online' : 'offline')}
            >
              Start service
            </button>
          </div>
        )}
      </div>
      {manage && !online && (
        <p className="sf-offline" data-tried={pressed === 'offline' || undefined}>
          <Glyph paths={OFFLINE_GLYPH} size={16} />
          <span>{OFFLINE_BEFORE_LINE}</span>
        </p>
      )}
      <div className="visually-hidden" aria-live="polite">
        {pressed === 'offline' && !online ? OFFLINE_BEFORE_LINE : ''}
      </div>
      {pressed === 'online' && online && (
        <p className="hig-note" role="status">
          Starting service and firing are sc-4009’s.
        </p>
      )}
    </div>
  );
}

const MAINS_FIRED_AT = '20:12';

/** The service line once started, as the product's Service page draws it: Fire and Next course, End service on the last one, for service.manage only, both off offline with the line saying why. */
export function ServiceUnderWay({
  course,
  number,
  since = MAINS_FIRED_AT,
  manage,
  online,
  className,
}: {
  course: string;
  number: number;
  since?: string | undefined;
  manage: boolean;
  online: boolean;
  className?: string;
}) {
  const [pressed, setPressed] = useState<'online' | 'offline' | null>(null);
  const offProps = online ? {} : { 'aria-disabled': true, 'data-off': true };
  const press = () => setPressed(online ? 'online' : 'offline');
  return (
    <div className={className == null ? 'sf-bar' : `sf-bar ${className}`}>
      <div className="sf-bar-row">
        <p className="sf-line" data-phase="on">
          <span className="sf-phase" data-phase="on" aria-hidden="true" />
          <span>{`Service · ${course} · course ${number} of ${COURSES.length} since ${since}`}</span>
        </p>
        {manage && (
          <div className="sf-controls">
            <button
              type="button"
              className="button button-primary sf-control"
              {...offProps}
              onClick={press}
            >
              <Glyph paths={FLAME_GLYPH} size={18} />
              <span>Fire {course.toLowerCase()}</span>
            </button>
            <button type="button" className="button sf-control" {...offProps} onClick={press}>
              {number < COURSES.length ? 'Next course' : 'End service…'}
            </button>
          </div>
        )}
      </div>
      {manage && !online && (
        <p className="sf-offline" data-tried={pressed === 'offline' || undefined}>
          <Glyph paths={OFFLINE_GLYPH} size={16} />
          <span>{OFFLINE_LINE}</span>
        </p>
      )}
      <div className="visually-hidden" aria-live="polite">
        {pressed === 'offline' && !online ? OFFLINE_LINE : ''}
      </div>
      {pressed === 'online' && online && (
        <p className="hig-note" role="status">
          Firing, moving the room on and ending service are sc-4009’s, in their own demo
          (/demo/service-fire).
        </p>
      )}
    </div>
  );
}

function Going({
  state,
  act,
  queue,
  setQueue,
  note,
  setNote,
  choose,
  words,
}: {
  state: ServiceState;
  act: (next: ServiceState) => void;
  queue: QueueState | null;
  setQueue: (next: QueueState) => void;
  note: string;
  setNote: (n: string) => void;
  choose: (from: 'choose' | 'kitchen') => void;
  words: SectionWords;
}) {
  const ro = state.runOut;
  const s = withRunOut(state.summary, ro);
  const c = s.course;
  const counts = [
    ...(c.choice == null || c.choice === 0
      ? []
      : [{ key: 'choice', word: 'Waiting for a choice', n: c.choice }]),
    { key: 'tray', word: 'On a tray', n: c.onTray },
    { key: 'kitchen', word: 'Waiting on the kitchen', n: c.kitchen },
    { key: 'serve', word: 'To serve', n: c.toServe },
    { key: 'served', word: 'Served', n: c.served },
  ];

  return (
    <>
      {state.refused !== '' && (
        <div className="hig-refused" role="status">
          <Glyph paths={state.online ? INFO_GLYPH : OFFLINE_GLYPH} size={18} />
          <span>{state.refused}</span>
        </div>
      )}
      {note !== '' && (
        <p className="hig-note" role="status">
          {note}
        </p>
      )}
      {ro != null && ro.refused !== '' && !ro.panel && (
        <RunOutRefused ro={ro} online={state.online} />
      )}
      <div
        className={s.earlier.length > 0 ? 'hig-grid' : 'hig-grid hig-grid-first'}
        data-queue={queue != null || undefined}
      >
        <section className="hig-card hig-course" aria-labelledby="hig-course-line">
          <h2 id="hig-course-line" className="hig-course-line">
            {c.served} of {c.due} guests have had {c.name}
          </h2>
          <Bar parts={[...counts].reverse()} />
          <div className="hig-counts">
            <ul className="hig-count-list">
              {counts.map((x) => (
                <li key={x.key} className="hig-count" data-kind={x.key}>
                  {x.key === 'choice' ? (
                    <Glyph paths={BAN_GLYPH} size={16} />
                  ) : (
                    <span className="hig-swatch" data-kind={x.key} aria-hidden="true" />
                  )}
                  <span className="hig-count-word">{x.word}</span>
                  <span className="hig-count-n">{x.n}</span>
                </li>
              ))}
            </ul>
            <div className="hig-not-here">
              <span className="hig-count-word">Not here yet</span>
              <span className="hig-count-n">{c.notHere}</span>
            </div>
          </div>
        </section>

        <section className="hig-card hig-sections" aria-labelledby="hig-sections-heading">
          <h2 id="hig-sections-heading" className="hig-card-title">
            {words.heading}
          </h2>
          <p className="hig-meta">{words.meta}</p>
          <ul className="hig-rows">
            {[...s.sections].sort(sectionOrder).map((sec) => (
              <SectionRow
                key={sec.id}
                sec={sec}
                state={state}
                act={act}
                selected={queue == null ? null : sec.id === queue.selected}
                onSelect={() => queue != null && setQueue(selectQueue(queue, sec.id))}
                words={words}
              />
            ))}
          </ul>
        </section>

        {queue != null && (
          <div className="hig-queue">
            <QueueBody state={queue} onChange={setQueue} withList={false} />
          </div>
        )}

        <section className="hig-card hig-kitchen" aria-labelledby="hig-kitchen-heading">
          <h2 id="hig-kitchen-heading" className="hig-card-title" tabIndex={-1}>
            The kitchen
          </h2>
          <ul className="hig-rows">
            {kitchenRows(s)
              .filter((k) => k.station != null)
              .map((k) =>
                ro?.earlier != null && k.course != null ? (
                  <EarlierKitchenRow key={k.item} line={earlierLine(ro.earlier)} n={k.waiting} />
                ) : ro != null && !ro.available && k.item === ITEM ? (
                  <RunOutKitchenRow
                    key={k.item}
                    ro={ro}
                    manage={state.manage}
                    onOpen={() => choose('kitchen')}
                  />
                ) : (
                  <KitchenRow key={k.item} k={k} />
                ),
              )}
          </ul>
          {kitchenRows(s).some((k) => k.station == null) && (
            <>
              <h3 className="hig-sub">No station</h3>
              <ul className="hig-rows">
                {kitchenRows(s)
                  .filter((k) => k.station == null)
                  .map((k) => (
                    <li key={k.item} className="hig-kitchen-row">
                      <strong>{k.item}</strong>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </section>

        <section className="hig-card hig-alerts" aria-labelledby="hig-alerts-heading">
          <h2 id="hig-alerts-heading" className="hig-card-title">
            Alerts
          </h2>
          {s.alerts.length === 0 ? (
            <p className="hig-meta">Nothing needs you.</p>
          ) : (
            <ul className="hig-rows">
              {s.alerts.map((a) => (
                <AlertRow
                  key={a.id}
                  a={a}
                  state={state}
                  act={act}
                  setNote={setNote}
                  choose={choose}
                />
              ))}
            </ul>
          )}
        </section>

        {s.earlier.length > 0 && (
          <section className="hig-card hig-earlier" aria-labelledby="hig-earlier-heading">
            <h2 id="hig-earlier-heading" className="hig-card-title">
              Earlier courses
            </h2>
            <ul className="hig-rows">
              {s.earlier.map((e) => (
                <li key={e.course} className="hig-earlier-row">
                  {e.course} · {e.served} of {e.due} served · {e.minutes} min
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function SectionRow({
  sec,
  state,
  act,
  selected,
  onSelect,
  words,
}: {
  sec: Section;
  state: ServiceState;
  act: (next: ServiceState) => void;
  /** Whether Queue shows this section; null when Queue is not on the page. */
  selected: boolean | null;
  onSelect: () => void;
  words: SectionWords;
}) {
  const nobody = sec.people === 0;
  const title = words.title(sec.name, sec.people);

  return (
    <li className="hig-section" data-selected={selected === true || undefined}>
      <span className="hig-tile" data-nobody={nobody || undefined} aria-hidden="true">
        {sec.id}
      </span>
      <div className="hig-section-body">
        <div className="hig-section-head">
          <div className="hig-section-words">
            <div className="hig-title">
              {selected == null ? (
                <strong>{title}</strong>
              ) : (
                <button
                  className="hig-select"
                  type="button"
                  aria-pressed={selected}
                  aria-label={words.show(sec.name)}
                  onClick={onSelect}
                >
                  {title}
                </button>
              )}
              {selected === true && (
                <span className="hig-chip hig-selected">
                  <Glyph paths={TICK_GLYPH} size={12} />
                  {words.selected}
                </span>
              )}
              {nobody && (
                <span className="hig-chip">
                  <Glyph paths={NOBODY_GLYPH} size={12} />
                  {words.nobody}
                </span>
              )}
              {sec.behind && (
                <span className="hig-chip">
                  <Glyph paths={BEHIND_GLYPH} size={12} />
                  {words.behind}
                </span>
              )}
            </div>
            {hasDue(sec) && <span className="hig-meta">{words.served(sec.served, sec.due)}</span>}
          </div>
          {!nobody && hasDue(sec) && (
            <span className="hig-left">{words.leftEach(sec.leftEach)}</span>
          )}
        </div>
        {waitersOn(state.summary, sec.id).length > 0 && (
          <ul className="hig-waiters">
            {waitersOn(state.summary, sec.id).map((w) => (
              <WaiterRow key={w.name} w={w} sec={sec} state={state} act={act} words={words} />
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function WaiterRow({
  w,
  sec,
  state,
  act,
  words,
}: {
  w: Waiter;
  sec: Section;
  state: ServiceState;
  act: (next: ServiceState) => void;
  words: SectionWords;
}) {
  const kind = lineKind(w);

  return (
    <li className="hig-waiter" data-line={`${sec.id}:${w.name}`} tabIndex={-1}>
      <span className="hig-initials" aria-hidden="true">
        {initials(w.name)}
      </span>
      <span className="hig-waiter-line">
        {words.waiter(w)}
        {w.asWell === sec.id && <span className="hig-tag">{words.asWell}</span>}
        {kind === 'paused' && (
          <span className="hig-chip hig-paused">
            <Glyph paths={PAUSE_GLYPH} size={12} />
            {words.paused}
          </span>
        )}
      </span>
      {kind === 'started' && (
        <button
          className="hig-text-button"
          type="button"
          aria-label={words.pauseLabel(w.name, w.tray?.table ?? '')}
          onClick={() => act(pause(state, w.name))}
        >
          {words.pause}
        </button>
      )}
    </li>
  );
}

function KitchenRow({ k }: { k: KitchenItem }) {
  const nobody = k.people === '';

  return (
    <li className="hig-kitchen-row">
      <span className="hig-initials" data-nobody={nobody || undefined} aria-hidden="true">
        {nobody ? '!' : initials(k.people)}
      </span>
      <div className="hig-kitchen-words">
        <div className="hig-title">
          <strong>
            {k.item} · {k.station} · {nobody ? `Nobody on ${k.station ?? ''}` : k.people}
          </strong>
          {k.state === 'Ready' && (
            <span className="hig-chip hig-ready">
              <Glyph paths={DIAMOND_GLYPH} size={10} />
              Ready
            </span>
          )}
          {k.state === 'Preparing' && (
            <span className="hig-chip">
              <Glyph paths={CLOCK_GLYPH} size={12} />
              Preparing
            </span>
          )}
          {k.heldUpMin != null && (
            <span className="hig-chip hig-held-up">
              <Glyph paths={HOURGLASS_GLYPH} size={12} />
              Held up · {k.heldUpMin} min
            </span>
          )}
        </div>
        {k.readyIn != null && <span className="hig-meta">Ready in about {k.readyIn} min</span>}
        {k.waiting > 0 && <span className="hig-waiting">{k.waiting} waiting</span>}
      </div>
    </li>
  );
}

function RunOutKitchenRow({
  ro,
  manage,
  onOpen,
}: {
  ro: RunOut;
  manage: boolean;
  onOpen: () => void;
}) {
  const n = waiting(ro).length;
  const words = (
    <span className="hig-kitchen-words">
      <span className="hig-title rout-kitchen-title">
        <strong>{kitchenLine()}</strong>
      </span>
      {n > 0 && <span className="hig-waiting">{waitingWord(n)}</span>}
    </span>
  );

  return (
    <li className="hig-kitchen-row rout-kitchen-row">
      {manage ? (
        <button className="rout-kitchen-line" type="button" data-run-out="kitchen" onClick={onOpen}>
          <span className="hig-alert-icon" aria-hidden="true">
            <Glyph paths={BAN_GLYPH} size={18} />
          </span>
          {words}
          <Glyph paths={CHEVRON_GLYPH} size={18} />
        </button>
      ) : (
        <>
          <span className="hig-alert-icon rout-kitchen-icon" aria-hidden="true">
            <Glyph paths={BAN_GLYPH} size={18} />
          </span>
          {words}
        </>
      )}
    </li>
  );
}

function EarlierKitchenRow({ line, n }: { line: string; n: number }) {
  return (
    <li className="hig-kitchen-row rout-kitchen-row">
      <span className="hig-alert-icon rout-kitchen-icon" aria-hidden="true">
        <Glyph paths={BAN_GLYPH} size={18} />
      </span>
      <span className="hig-kitchen-words">
        <span className="hig-title">
          <strong>{line}</strong>
        </span>
        {n > 0 && <span className="hig-waiting">{waitingWord(n)}</span>}
      </span>
    </li>
  );
}

function RunOutRefused({ ro, online }: { ro: RunOut; online: boolean }) {
  return (
    <div className="hig-refused" role="status">
      <Glyph paths={online ? INFO_GLYPH : OFFLINE_GLYPH} size={18} />
      <span>{ro.refused}</span>
    </div>
  );
}

/** Focus goes back to what opened the panel, or to the kitchen line, or to the kitchen's heading. */
function afterPanel(before: RunOut, after: RunOut): string {
  const opener = `[data-run-out="${before.openedFrom}"]`;
  const still = after.available ? '' : opener;
  return [still, after.available ? '' : '[data-run-out="kitchen"]', '#hig-kitchen-heading']
    .filter((x) => x !== '')
    .join(' | ');
}

function AlertRow({
  a,
  state,
  act,
  setNote,
  choose,
}: {
  a: Alert;
  state: ServiceState;
  act: (next: ServiceState) => void;
  setNote: (n: string) => void;
  choose: (from: 'choose' | 'kitchen') => void;
}) {
  const button = buttonOf(state, a);
  const teamFor =
    a.kind === 'nobody' ? 'Section C' : a.kind === 'station' ? 'the Fryer' : 'the Grill';

  return (
    <li className="hig-alert">
      <span className="hig-alert-icon" data-kind={a.kind} aria-hidden="true">
        <Glyph paths={ALERT_GLYPH[a.kind]} size={18} />
      </span>
      <div className="hig-alert-words">
        <strong>{a.title}</strong>
        <span className="hig-meta">{a.sub}</span>
        {a.kind === 'runOut' && state.runOut != null && <AskCount ro={state.runOut} />}
        {a.flag !== '' && (
          <span className="hig-flag">
            <Glyph paths={FLAG_GLYPH} size={12} />
            {a.flag}
          </span>
        )}
      </div>
      {button === 'Give to…' && (
        <button
          className="button button-primary hig-alert-button"
          type="button"
          data-give={a.id}
          onClick={() => act(openGive(state, a.id))}
        >
          Give to…
        </button>
      )}
      {button === 'Choose' && (
        <button
          className="button button-primary hig-alert-button"
          type="button"
          data-run-out="choose"
          onClick={() => choose('choose')}
        >
          Choose
        </button>
      )}
      {button === 'Go to table' && (
        <button
          className="button hig-alert-button"
          type="button"
          onClick={() => setNote(`Opens ${a.table}’s panel (sc-4026).`)}
        >
          Go to table
        </button>
      )}
      {button === 'Team' && (
        <button
          className="button hig-alert-button"
          type="button"
          onClick={() => setNote(`Opens Team on ${teamFor} (sc-36034).`)}
        >
          Team
        </button>
      )}
    </li>
  );
}

function GiveDialog({
  state,
  act,
  setNote,
  setFocusTo,
}: {
  state: ServiceState;
  act: (next: ServiceState) => void;
  setNote: (n: string) => void;
  setFocusTo: (selector: string) => void;
}) {
  const give = state.give;
  const box = useRef<HTMLDivElement>(null);
  const opener = give == null ? '' : `[data-give="paused:${give.table}"]`;
  const close = () => {
    act(closeGive(state));
    setFocusTo(opener);
  };

  useDialogKeys(box, close, false);
  useEffect(() => box.current?.focus(), []);

  if (give == null) return null;
  const list = candidates(state.summary, give);
  const section = sectionName(state.summary, give.section);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog hig-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hig-give-title"
        tabIndex={-1}
      >
        <h2 id="hig-give-title" className="hig-dialog-title">
          Give {give.table}’s tray to…
        </h2>
        <p className="hig-meta">{giveLine(state.summary, give)}</p>
        {state.refused !== '' && (
          <div className="hig-refused" role="status">
            <Glyph paths={state.online ? INFO_GLYPH : OFFLINE_GLYPH} size={18} />
            <span>{state.refused}</span>
          </div>
        )}
        {list.length === 0 ? (
          <div className="hig-nobody-else">
            <p>{nobodyElse(section)}</p>
            <button
              className="button hig-alert-button"
              type="button"
              onClick={() => {
                close();
                setNote(`Opens Team on ${section} (sc-36034). Nobody is moved from here.`);
              }}
            >
              Team
            </button>
          </div>
        ) : (
          <ul className="hig-candidates">
            {list.map((c) => (
              <li key={c.name}>
                <button
                  className="hig-candidate"
                  type="button"
                  onClick={() => {
                    const next = giveTo(state, c.name);
                    act(next);
                    if (next.give == null) setFocusTo(`[data-line="${give.section}:${c.name}"]`);
                  }}
                >
                  <span className="hig-initials" aria-hidden="true">
                    {initials(c.name)}
                  </span>
                  <span className="hig-candidate-words">
                    <span className="hig-title">
                      <strong>{c.name}</strong>
                      {c.asWell && <span className="hig-tag">As well</span>}
                    </span>
                    <span className="hig-meta">{c.inHand}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="hig-text-button hig-cancel" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </>
  );
}

function Bar({ parts }: { parts: readonly { key: string; n: number }[] }) {
  return (
    <div className="hig-bar" aria-hidden="true">
      {parts
        .filter((part) => part.n > 0)
        .map((part) => (
          <span
            key={part.key}
            className="hig-bar-part"
            data-kind={part.key}
            ref={(node) => node?.style.setProperty('flex-grow', String(part.n))}
          />
        ))}
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2);
}

export function Glyph({ paths, size }: { paths: readonly string[]; size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="hig-glyph">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
