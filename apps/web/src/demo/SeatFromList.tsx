import { type MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Ask, type Tell } from '../components/SettingsParts.tsx';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { type SampleEvent, sampleEvent } from './events.ts';
import { clockOfKitchen } from './kitchen.ts';
import { keptInbox, waitingLine } from './messages.ts';
import { CheckList, type SettleChoice } from './SeatFromListCheck.tsx';
import {
  type BoxWrong,
  type Check,
  type Choices,
  type ListRead,
  NO_CHOICES,
  boxWrong,
  checkList,
  choicesMade,
  readList,
} from './seatList.ts';
import { type PlanChange, planChanges } from './seatListPlan.ts';
import {
  LISTS,
  type ListStart,
  type Outcome,
  changeWords,
  changedPlan,
  exampleUi,
  listStart,
  savedUi,
  worldIn,
} from './seatListSample.ts';
import { type ListWords, listWords } from './seatListWords.ts';
import { EVENT_ID, SEATING_AT, isTable } from './seating.ts';
import type { Ui } from './seatingSeed.ts';
import { useSwitcherStart } from './switcher.ts';
import './guests.css';
import './menu.css';
import './stations.css';
import './guestImport.css';
import '../routes/app/events/guestImportPaste.css';
import './rosterPaste.css';
import './seatFromList.css';

const SAVING_MS = 700;

/** /demo/events/evt-wed-4/seating/list (sc-214481): the family's table list onto the plan, by ?state=. */
export function SeatFromListPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const from = (useLocation().state as { seating?: Ui } | null)?.seating ?? null;
  const raw = params.get('state');
  const event = sampleEvent(id);
  useSwitcherStart();

  if (event == null) return <Navigate to="/demo/events" replace />;
  if (event.id !== EVENT_ID) return <Navigate to={`/demo/events/${event.id}/seating`} replace />;
  if (from != null && (from.readOnly || !from.plan.items.some(isTable)))
    return <Navigate to={SEATING_AT} replace state={{ seating: from }} />;

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area="seating"
          now={clockOfKitchen()}
          tell={tell}
          inert={covered}
          waiting={waitingLine(keptInbox())}
        />
      )}
    >
      {(tell) => (
        <SeatFromList key={raw ?? ''} first={listStart(raw, from)} event={event} tell={tell} />
      )}
    </EventsShell>
  );
}

const firstToSettle = (check: Check): string => {
  const open = check.issues.find((issue) => issue.open);

  return open == null ? 'sl-title' : `sl-${open.id}`;
};

function startFocus(first: ListStart): string {
  if (first.screen === 'box' || first.read == null) return 'sl-box';
  if (first.failed) return 'sl-seat';
  if (first.typed != null) return `sl-${first.typed.line}-who`;

  return firstToSettle(checkList(first.read, first.choices, worldIn(first.ui)));
}

function SeatFromList({
  first,
  event,
  tell,
}: {
  first: ListStart;
  event: SampleEvent;
  tell: Tell;
}) {
  const navigate = useNavigate();
  const L = listWords(first.lang);
  const W = L.words;
  const [ui, setUi] = useState(first.ui);
  const [text, setText] = useState(first.text);
  const [readText, setReadText] = useState(first.text);
  const [read, setRead] = useState<ListRead | null>(first.read);
  const [checking, setChecking] = useState(first.screen === 'check');
  const [choices, setChoices] = useState<Choices>(first.choices);
  const [wrong, setWrong] = useState<BoxWrong | null>(first.wrong);
  const [changes, setChanges] = useState<readonly PlanChange[]>(first.changes);
  const [failed, setFailed] = useState(first.failed);
  const [busy, setBusy] = useState(first.busy);
  const [asking, setAsking] = useState(first.asking);
  const [outcome, setOutcome] = useState<Outcome>(first.outcome);
  const [live, setLive] = useState({ words: '', said: 0 });
  const focusAfter = useRef<string | null>(first.asking ? null : startFocus(first));
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (focusAfter.current == null) return;
    document.getElementById(focusAfter.current)?.focus();
    focusAfter.current = null;
  });

  const say = (words: string) => setLive((was) => ({ words, said: was.said + 1 }));
  const world = worldIn(ui);
  const check = read == null ? null : checkList(read, choices, world);
  const same = text === readText;

  function toSeating(seating: Ui) {
    void navigate(SEATING_AT, { state: { seating } });
  }

  function close(press?: MouseEvent) {
    press?.preventDefault();
    if (busy) return;
    if (choicesMade(choices) > 0) setAsking(true);
    else toSeating({ ...ui, tab: 'seat', focus: 'list-entry' });
  }

  function readIt() {
    const next = read != null && same ? read : readList(text, world);
    const kept = next === read ? choices : NO_CHOICES;
    const no = boxWrong(next);

    setWrong(no);
    if (no != null) {
      focusAfter.current = 'sl-box';
      return;
    }
    const checked = checkList(next, kept, world);
    setRead(next);
    setReadText(text);
    setChoices(kept);
    setChecking(true);
    setChanges([]);
    setFailed(false);
    say(checked.open > 0 ? `${L.many('look', checked.open)}.` : W.checkSub);
    focusAfter.current = firstToSettle(checked);
  }

  const settle: SettleChoice = (next, focus, words = '') => {
    if (read == null) return;
    setChoices(next);
    const open = checkList(read, next, world).open;
    say(`${words} ${open > 0 ? L.many('left', open) : W.checkSub}`.trim());
    if (focus != null) focusAfter.current = focus;
  };

  function seat() {
    if (read == null || check == null || busy) return;
    if (check.open > 0 || check.changed.length === 0) return;
    setBusy(true);
    setFailed(false);
    setChanges([]);
    say(L.many('seatingNow', check.changed.length));
    timer.current = window.setTimeout(() => {
      setBusy(false);
      setOutcome('ok');
      if (outcome === 'fails') {
        setFailed(true);
        focusAfter.current = 'sl-seat';
        return;
      }
      const after = outcome === 'changed' ? refusedBy(ui, text, read, choices) : null;
      if (after == null) {
        toSeating(savedUi(ui, check));
        return;
      }
      setUi(after.ui);
      setRead(after.read);
      setChanges(after.changes);
      focusAfter.current = firstToSettle(after.check);
    }, SAVING_MS);
  }

  return (
    <div className="desk-page ev-page gs mn sn gi rp sl" lang={first.lang}>
      <div className="ev-wide gi-page">
        <Crumbs event={event} tell={tell} L={L} onSeating={close} />
        <p className="visually-hidden" role="status">
          <span key={live.said}>{live.words}</span>
        </p>
        <Steps at={checking ? 1 : 0} L={L} busy={busy} onClose={close} />
        {!checking || read == null || check == null ? (
          <Box
            L={L}
            text={text}
            wrong={wrong}
            again={read == null ? null : same ? W.same : W.other}
            onText={(typed) => {
              setText(typed);
              setWrong(null);
            }}
            onRead={readIt}
          />
        ) : (
          <CheckList
            L={L}
            ui={ui}
            world={world}
            header={read.header}
            check={check}
            choices={choices}
            typed={first.typed}
            changes={changes.map(changeWords)}
            failed={failed}
            busy={busy}
            onSettle={settle}
            onBack={() => {
              setChecking(false);
              setChanges([]);
              setFailed(false);
              focusAfter.current = 'sl-box';
            }}
            onSeat={seat}
          />
        )}
        {checking && read != null && check != null ? (
          <Outcomes
            can={refusedBy(ui, text, read, choices) != null}
            chosen={outcome}
            onChoose={setOutcome}
          />
        ) : (
          <DemoLists
            onPick={(typed) => {
              setText(typed);
              setWrong(null);
            }}
            onExample={() => {
              setUi(exampleUi());
              setRead(null);
              setChoices(NO_CHOICES);
              setText(LISTS.example);
              setWrong(null);
            }}
          />
        )}
      </div>
      {asking && (
        <Ask
          title={W.askT}
          line={L.many('askP', choicesMade(choices))}
          keep={W.keep}
          go={W.leave}
          red={false}
          wraps
          onKeep={() => {
            setAsking(false);
            focusAfter.current = 'sl-close';
          }}
          onGo={() => toSeating({ ...ui, tab: 'seat', focus: 'list-entry' })}
        />
      )}
    </div>
  );
}

/** The save against a plan a colleague changed; null when nothing this list touches changed, so it still fits. */
function refusedBy(ui: Ui, text: string, read: ListRead, choices: Choices) {
  const next = changedPlan(ui);
  const world = worldIn(next);
  const again = readList(text, world);
  const check = checkList(again, choices, world);
  const changes = planChanges(read, checkList(read, choices, worldIn(ui)), check);

  return changes.length === 0 ? null : { ui: next, read: again, check, changes };
}

function Crumbs({
  event,
  tell,
  L,
  onSeating,
}: {
  event: SampleEvent;
  tell: Tell;
  L: ListWords;
  onSeating: (press: MouseEvent) => void;
}) {
  const W = L.words;

  return (
    <div className="ev-crumb-row">
      <nav className="ev-crumb" aria-label={W.breadcrumb}>
        <ol>
          <li className="ev-crumb-part">
            <Link to="/demo/events">{W.events}</Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
              {event.name}
            </Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={SEATING_AT} onClick={onSeating}>
              {W.seating}
            </Link>
          </li>
          <li className="ev-crumb-part" aria-current="page">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <span className="ev-crumb-name">{W.title}</span>
          </li>
        </ol>
      </nav>
      <DemoBell tell={tell} />
    </div>
  );
}

function Steps({
  at,
  L,
  busy,
  onClose,
}: {
  at: 0 | 1;
  L: ListWords;
  busy: boolean;
  onClose: () => void;
}) {
  const W = L.words;

  return (
    <div className="gi-bar">
      <ol className="gi-steps" aria-label={W.steps}>
        {[W.stepPaste, W.stepCheck].map((name, index) => {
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
              {done && <span className="visually-hidden">, {W.stepDone}</span>}
            </li>
          );
        })}
      </ol>
      <button
        id="sl-close"
        type="button"
        className="desk-text"
        disabled={busy}
        onClick={() => onClose()}
      >
        {W.close}
      </button>
    </div>
  );
}

function Box({
  L,
  text,
  wrong,
  again,
  onText,
  onRead,
}: {
  L: ListWords;
  text: string;
  wrong: BoxWrong | null;
  again: string | null;
  onText: (text: string) => void;
  onRead: () => void;
}) {
  const id = useId();
  const W = L.words;
  const words =
    wrong == null
      ? null
      : wrong.why === 'nothing'
        ? W.nothing
        : L.say(W[wrong.why], { count: wrong.count });
  const told = [
    words != null && `${id}-error`,
    `${id}-hint`,
    `${id}-privacy`,
    again != null && `${id}-again`,
  ];

  return (
    <section className="gi-step-body">
      <header className="gi-head">
        <h1 id="sl-title" className="gs-title" tabIndex={-1}>
          {W.title}
        </h1>
        <p className="desk-line">{W.intro}</p>
      </header>
      <div className="desk-field gi-paste">
        <label htmlFor="sl-box" className="desk-label gs-label">
          {W.label}
        </label>
        <div className={words == null ? 'desk-box gi-paste-box' : 'desk-box gi-paste-box is-wrong'}>
          <textarea
            id="sl-box"
            className="gi-paste-text"
            rows={9}
            value={text}
            spellCheck={false}
            required
            aria-invalid={words != null}
            aria-describedby={told.filter(Boolean).join(' ')}
            onChange={(typed) => onText(typed.target.value)}
          />
        </div>
        {words != null && (
          <p id={`${id}-error`} className="desk-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {words}
          </p>
        )}
        <p id={`${id}-hint`} className="desk-help">
          {W.hint}
        </p>
        <p id={`${id}-privacy`} className="gi-note">
          <Glyph name="lock" size={15} weight={2.2} />
          {W.privacy}
        </p>
        {again != null && (
          <p id={`${id}-again`} className="sl-again" role="status">
            {again}
          </p>
        )}
      </div>
      <div className="gi-foot">
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onRead}>
          {W.read}
        </button>
      </div>
    </section>
  );
}

function DemoLists({
  onPick,
  onExample,
}: {
  onPick: (text: string) => void;
  onExample: () => void;
}) {
  return (
    <div className="gi-demo-only">
      <p>In the demo only: what to paste. Nothing is read from your clipboard.</p>
      <div className="gi-demo-pills">
        {(
          [
            ['A chat list', LISTS.main],
            ['Two spreadsheet columns', LISTS.header],
            ['Several lines to look at', LISTS.all],
            ['Four columns', LISTS.columns],
            ['1,204 people', LISTS.tooMany],
          ] as const
        ).map(([name, list]) => (
          <button key={name} type="button" className="gi-filter" onClick={() => onPick(list)}>
            {name}
          </button>
        ))}
        <button type="button" className="gi-filter" onClick={onExample}>
          The worked example, on its own plan
        </button>
      </div>
    </div>
  );
}

function Outcomes({
  can,
  chosen,
  onChoose,
}: {
  can: boolean;
  chosen: Outcome;
  onChoose: (next: Outcome) => void;
}) {
  const all: readonly [Outcome, string][] = [
    ['ok', 'Everyone is seated'],
    ...(can ? [['changed', 'A colleague changed the plan'] as [Outcome, string]] : []),
    ['fails', 'No answer comes back'],
  ];

  return (
    <div className="gi-demo-only">
      <p>In the demo only: what happens at Seat.</p>
      <div className="gi-demo-pills">
        {all.map(([one, name]) => (
          <button
            key={one}
            type="button"
            className="gi-filter"
            aria-pressed={one === chosen}
            onClick={() => onChoose(one)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
