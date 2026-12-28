import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { type Tell } from '../components/SettingsParts.tsx';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { type SampleEvent, sampleEvent } from './events.ts';
import { clockOfKitchen } from './kitchen.ts';
import { keptInbox, waitingLine } from './messages.ts';
import { CheckList, type SettleChoice } from '../routes/app/events/SeatFromListCheck.tsx';
import { AskToClose, ListBox, ListSteps } from '../routes/app/events/SeatFromListParts.tsx';
import { changeWords } from '../routes/app/events/seatFromListWords.ts';
import {
  type ListBoxWrong as BoxWrong,
  type ListCheck as Check,
  type ListChoices as Choices,
  type ListRead,
  NO_LIST_CHOICES as NO_CHOICES,
  listBoxWrong as boxWrong,
  checkList,
  listChoicesMade as choicesMade,
  readList,
  listSettled as settled,
} from '@soirely/domain';
import { type PlanChange, brokenByList, seatedFromList } from './seatListPlan.ts';
import {
  LISTS,
  type ListStart,
  type Outcome,
  exampleUi,
  listStart,
  refusedBy,
  savedUi,
  worldIn,
} from './seatListSample.ts';
import { listWords } from './seatListWords.ts';
import { EVENT_ID, SEATING_AT, isTable } from './seating.ts';
import type { Ui } from './seatingSeed.ts';
import { useSwitcherStart } from './switcher.ts';
import './guests.css';
import './menu.css';
import './stations.css';
import './guestImport.css';
import '../routes/app/events/guestImportPaste.css';
import './rosterPaste.css';
import '../routes/app/events/seatFromList.css';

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
      {(tell) => <InWords key={raw ?? ''} first={listStart(raw, from)} event={event} tell={tell} />}
    </EventsShell>
  );
}

const firstToSettle = (check: Check): string => {
  const open = check.issues.find((issue) => issue.open);

  return open == null ? 'sl-title' : `sl-${open.id}`;
};

/** What Good to know says of the plan as this list would leave it. */
function notesIn(ui: Ui, check: Check) {
  const after = seatedFromList(ui.plan, ui.tray, check).plan;

  return {
    broken: brokenByList(after, check, ui.notes.list, ui.needs),
    proposalBy: ui.auto.by,
    shared: ui.share.shared != null,
  };
}

function startFocus(first: ListStart): string {
  if (first.screen === 'box' || first.read == null) return 'sl-box';
  if (first.failed) return 'sl-seat';
  if (first.typed != null) return `sl-${first.typed.line}-who`;

  return firstToSettle(checkList(first.read, first.choices, worldIn(first.ui)));
}

interface PageProps {
  first: ListStart;
  event: SampleEvent;
  tell: Tell;
}

function InWords(props: PageProps) {
  const [words] = useState(() => listWords(props.first.lang));

  return (
    <I18nextProvider i18n={words}>
      <SeatFromList {...props} />
    </I18nextProvider>
  );
}

function SeatFromList({ first, event, tell }: PageProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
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
    (document.getElementById(focusAfter.current) ?? document.getElementById('sl-title'))?.focus();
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
    say(
      checked.open > 0
        ? t('seatFromList.lookSaid', { count: checked.open })
        : t('seatFromList.checkSub'),
    );
    focusAfter.current = firstToSettle(checked);
  }

  const settle: SettleChoice = (chosen, focus, words = '') => {
    if (read == null) return;
    const next = settled(read, world, choices, chosen);
    setChoices(next);
    const open = checkList(read, next, world).open;
    say(
      `${words} ${open > 0 ? t('seatFromList.left', { count: open }) : t('seatFromList.checkSub')}`.trim(),
    );
    if (focus != null) focusAfter.current = focus;
  };

  function seat() {
    if (read == null || check == null || busy) return;
    if (check.open > 0 || check.changed.length === 0) return;
    setBusy(true);
    setFailed(false);
    setChanges([]);
    say(t('seatFromList.seating', { count: check.changed.length }));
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
      setChoices(after.choices);
      setChanges(after.changes);
      focusAfter.current = firstToSettle(after.check);
    }, SAVING_MS);
  }

  return (
    <div className="desk-page ev-page gs mn sn gi rp sl" lang={first.lang}>
      <div className="ev-wide gi-page">
        <Crumbs event={event} tell={tell} onSeating={close} />
        <p className="visually-hidden" role="status">
          <span key={live.said}>{live.words}</span>
        </p>
        <ListSteps at={checking ? 1 : 0} busy={busy} onClose={close} />
        {!checking || read == null || check == null ? (
          <ListBox
            text={text}
            wrong={wrong}
            again={read == null ? null : same ? 'same' : 'other'}
            onText={(typed) => {
              setText(typed);
              setWrong(null);
            }}
            onRead={readIt}
          />
        ) : (
          <CheckList
            notes={notesIn(ui, check)}
            world={world}
            header={read.header}
            check={check}
            choices={choices}
            typed={first.typed}
            changes={changes.length === 0 ? null : changes.map((one) => changeWords(t, one))}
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
        <AskToClose
          choices={choices}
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

function Crumbs({
  event,
  tell,
  onSeating,
}: {
  event: SampleEvent;
  tell: Tell;
  onSeating: (press: MouseEvent) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="ev-crumb-row">
      <nav className="ev-crumb" aria-label={t('seating.crumb')}>
        <ol>
          <li className="ev-crumb-part">
            <Link to="/demo/events">{t('seating.events')}</Link>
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
              {t('seating.area')}
            </Link>
          </li>
          <li className="ev-crumb-part" aria-current="page">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <span className="ev-crumb-name">{t('seatFromList.title')}</span>
          </li>
        </ol>
      </nav>
      <DemoBell tell={tell} />
    </div>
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
