import i18next from 'i18next';
import {
  type Dispatch,
  type DragEvent,
  Fragment,
  type KeyboardEvent,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { type Tell, TextAction } from '../components/SettingsParts.tsx';
import { Toast } from '../components/Toast.tsx';
import { DemoBell } from './DemoBell.tsx';
import { AssistantAside, AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { AREA_NAMES, panelStateOf, startOf } from './assistantPanel.ts';
import { RunAside } from './RunningOrder.tsx';
import { runStart, runStateOf } from './runningOrder.ts';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { EVENT_WORDS, type SampleEvent, sampleEvent, shownOf } from './events.ts';
import { EventNotLoaded, KeptBox } from './KeptOffline.tsx';
import { nightAtUrl } from './night.ts';
import { type Kept, clockWords, tabNow, tabStartOf, useKept } from './tabKept.ts';
import { Pill } from './GuestsParts.tsx';
import { clockOfKitchen } from './kitchen.ts';
import { Wrong } from './MenuServed.tsx';
import { keptInbox, waitingLine } from './messages.ts';
import { MENU_EVENT, menuAt } from './menuServed.ts';
import { MoveDialog, MoveSteps } from './RunMove.tsx';
import {
  type MoveMade,
  type MoveStep,
  type NotUndone,
  type Place,
  MW,
  choose,
  moveKey,
  movedCount,
  notUndoneWords,
  placesFor,
  reorder,
  restoreOrder,
  samePlace,
  touchedBy,
  undone,
} from './runMove.ts';
import {
  type Course,
  type Errors,
  type Field,
  type Failure,
  type Form,
  type Item,
  type Mark,
  type NotDismissed,
  type Panel,
  type Reader,
  type ScheduleStart,
  EARLIEST,
  HOME_READER,
  LATEST,
  MAIN,
  MOST_ITEMS,
  RW,
  demoClock,
  SCHEDULE_EVENT,
  TITLE_MAX,
  blankForm,
  check,
  courseLine,
  courseOf,
  dayCount,
  dayName,
  dayOf,
  differences,
  firstWrong,
  formOf,
  fitsOn,
  formPlaces,
  goneOf,
  headingLine,
  holderOf,
  isNextDay,
  itemOf,
  itemsOn,
  lastsCell,
  lastsHelp,
  minutesAt,
  moveWindow,
  placeHelp,
  placeHeadingId,
  SCHEDULE_TITLE,
  placeOf,
  placesOn,
  readerOf,
  restoredAt,
  scheduleStart,
  ownerless,
  startsCell,
  crumbWords,
  tableWords,
  tablesOn,
  timeOf,
  trackOf,
  underLine,
  wallAt,
  windowLine,
  withCourseKept,
  withChanges,
  withTypedStart,
  zoneNamed,
} from './schedule.ts';
import { RW as RUN_WORDS, runViewAt } from './runView.ts';
import { SHOW_WORDS } from './roomScreen.ts';
import { ShowOnScreen } from './ShowOnScreen.tsx';
import { langOf } from './cueLinks.ts';
import { ERASED_CLOCK } from './staffingErased.ts';
import { RefusedPanel } from './SaveRefused.tsx';
import { ScheduleLinks } from './ScheduleLinks.tsx';
import type { Copied } from './StartSchedule.tsx';
import { sampleCopy, startScheduleAt } from './startSchedule.ts';
import { startWords } from './startScheduleWords.ts';
import { useSwitcherStart } from './switcher.ts';
import './guests.css';
import './menu.css';
import './stations.css';
import './dataControl.css';
import './schedule.css';
import './night.css';

/** /demo/events/evt-wed-4/schedule (sc-3893): the event's Schedule at 1280 × 800 and at 40rem and under, by ?state=, ?locale= and ?zone=. */
export function SchedulePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const raw = params.get('state');
  const locale = params.get('locale');
  const zone = params.get('zone');
  const assistant = params.get('assistant');
  useSwitcherStart();

  return (
    <ScheduleAt
      key={`${id ?? ''}|${raw ?? ''}|${locale ?? ''}|${zone ?? ''}|${assistant ?? ''}`}
      id={id}
      raw={raw}
      tab={params.get('tab')}
      reader={readerOf(locale, zone)}
      assistant={assistant}
    />
  );
}

/** Opens on the first day that has a copied item, so the copy never lands on an empty day. */
function withCopy(from: ScheduleStart, items: Item[]): ScheduleStart {
  const day = from.days.find((one) => itemsOn(items, one).length > 0) ?? from.day;

  return { ...from, items, day };
}

function ScheduleAt({
  id,
  raw,
  tab,
  reader,
  assistant,
}: {
  id: string | undefined;
  raw: string | null;
  tab: string | null;
  reader: Reader;
  /** sc-3995: ?assistant=<state> opens sc-3982's panel beside Schedule with the running-order draft. */
  assistant: string | null;
}) {
  const [event] = useState(() => sampleEvent(id));
  const handed = (useLocation().state as Partial<Copied> | null)?.copied;
  const [run] = useState(() => {
    const one = runStateOf(assistant);

    return one == null ? null : runStart(one);
  });
  const [first] = useState(() => {
    const from = scheduleStart(raw);
    const base = from.copy === 'added' ? withCopy(from, handed ?? sampleCopy()) : from;

    return run == null ? base : { ...base, items: run.items, manage: run.manage };
  });
  const [items, setItems] = useState<Item[]>(first.items);
  const [finished, setFinished] = useState(first.terminal === 'finished');
  const kept = useKept(
    id ?? '',
    'schedule',
    clockWords(clockOfKitchen(), event?.timeZone ?? 'UTC'),
    tabStartOf(raw, tab),
  );

  useEffect(() => {
    if (first.terminal !== 'finishing') return;
    const finish = window.setTimeout(() => setFinished(true), FINISHES_AFTER_MS);

    return () => window.clearTimeout(finish);
  }, [first]);

  if (event == null) return <Navigate to="/demo/events" replace />;
  if (event.id !== SCHEDULE_EVENT)
    return <Navigate to={`/demo/events/${event.id}?area=schedule`} replace />;
  if (kept.offline && kept.asOf == null)
    return <EventNotLoaded id={event.id} onRetry={kept.retry} />;

  const shown = endedAs(event, first.terminal === 'calledOff' ? 'calledOff' : finished);
  const now = first.ownersErased || first.staleErased ? ERASED_CLOCK : clockOfKitchen();
  const closed = ['finished', 'calledOff'].includes(shownOf(shown, now));

  const page = (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar
          event={shown}
          area="schedule"
          now={now}
          tell={tell}
          inert={covered}
          waiting={waitingLine(keptInbox())}
        />
      )}
      renderAside={
        run == null
          ? first.running === true
            ? (tell, covered) => (
                <AssistantAside
                  start={startOf('closed')}
                  eventId={event.id}
                  eventName={event.name}
                  areaName={AREA_NAMES.schedule}
                  tell={tell}
                  inert={covered}
                />
              )
            : undefined
          : (tell, covered) => (
              <RunAside
                start={run}
                eventName={event.name}
                reader={reader}
                schedule={{ items, set: setItems }}
                tell={tell}
                inert={covered}
              />
            )
      }
    >
      {(tell) =>
        kept.offline && !kept.areaKept ? (
          <ScheduleNotKept event={event} kept={kept} reader={reader} tell={tell} />
        ) : (
          <ScheduleView
            first={first}
            items={items}
            setItems={setItems}
            event={shown}
            closed={closed}
            reader={reader}
            tell={tell}
            kept={kept}
          />
        )
      }
    </EventsShell>
  );

  if (run == null && first.running !== true) return page;

  return (
    <AssistantProvider start={startOf(run == null ? 'closed' : panelStateOf('empty'))}>
      {page}
    </AssistantProvider>
  );
}

const FINISHES_AFTER_MS = 5000;

function endedAs(event: SampleEvent, how: 'calledOff' | boolean): SampleEvent {
  if (how === false) return event;
  const concludedAt = how === 'calledOff' ? '2026-10-01T09:00:00Z' : event.endsAt;

  return { ...event, status: 'ended', concludedAt };
}

/** The status is empty as the page opens, so what goes into it after is read out. */
const SAY_AFTER_MS = 100;

const FIELD_IDS: Record<Field, string> = {
  title: 'ro-title',
  date: 'ro-date',
  time: 'ro-time',
  lasts: 'ro-lasts',
  owner: 'ro-owner',
  role: 'ro-role',
  note: 'ro-note',
};

/** The crumb row; on the night, once this tab has loaded it, with the switch back to the Run of show (sc-65646). */
function ScheduleCrumbs({
  event,
  reader,
  night,
  tell,
}: {
  event: SampleEvent;
  reader: Reader;
  /** sc-220063: the running day at 320 px shows the switch without the Run of show loaded first, and comes back to itself. */
  night: boolean;
  tell: Tell;
}) {
  const words = crumbWords(reader.locale);
  const [params] = useSearchParams();
  const back = [
    night && 'from=narrowNight',
    (night || params.has('locale')) && `locale=${reader.locale}`,
  ]
    .filter(Boolean)
    .join('&');

  return (
    <div className="ev-crumb-row ro-chrome">
      <nav className="ev-crumb" aria-label={words.crumb}>
        <ol>
          <li className="ev-crumb-part">
            <Link to="/demo/events">{words.events}</Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
              {event.name}
            </Link>
          </li>
          <li className="ev-crumb-part" aria-current="page">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <span className="ev-crumb-name">{words.title}</span>
          </li>
        </ol>
      </nav>
      {(night || tabNow().night != null) && (
        <nav className="nt-switch" aria-label={words.views}>
          <span aria-current="page">{words.title}</span>
          <Link to={nightAtUrl(undefined, back)}>{words.run}</Link>
        </nav>
      )}
      <div className="ap-top">
        <AssistantButton words={words.assistant} />
        <DemoBell tell={tell} />
      </div>
    </div>
  );
}

/** Offline, a Schedule this tab never loaded: the kept event under the box, and the area's own failure line. */
function ScheduleNotKept({
  event,
  kept,
  reader,
  tell,
}: {
  event: SampleEvent;
  kept: Kept;
  reader: Reader;
  tell: Tell;
}) {
  return (
    <div className="desk-page ev-page gs mn sn ro">
      <div className="ev-wide mn-page">
        <KeptBox kept={kept} />
        <ScheduleCrumbs event={event} reader={reader} night={false} tell={tell} />
        <header className="gs-top ro-chrome ro-top">
          <div className="mn-head">
            <h1 className="gs-title">{RW.title}</h1>
          </div>
        </header>
        <div className="desk-failed" role="alert">
          <p className="desk-line">{RW.failed}</p>
          <TextAction label={EVENT_WORDS.retry} onClick={kept.retry} />
        </div>
      </div>
    </div>
  );
}

function ScheduleView({
  first,
  items,
  setItems,
  event,
  closed,
  reader,
  tell,
  kept,
}: {
  first: ScheduleStart;
  /** Held above the page, so sc-3995's panel beside it saves to the same list. */
  items: Item[];
  setItems: Dispatch<SetStateAction<Item[]>>;
  event: SampleEvent;
  /** Finished or called off: every shared link has stopped, so Schedule links goes too (sc-212706). */
  closed: boolean;
  reader: Reader;
  tell: Tell;
  kept: Kept;
}) {
  const [day, setDay] = useState(first.day);
  const [panel, setPanel] = useState<Panel>(first.panel);
  const [form, setForm] = useState<Form | null>(first.form);
  const [pressed, setPressed] = useState(first.pressed);
  const [limit, setLimit] = useState(first.limit);
  const [conflict, setConflict] = useState<Item | null>(first.conflict);
  const [stale, setStale] = useState(first.conflict != null);
  const [asking, setAsking] = useState(first.asking);
  const [deleted, setDeleted] = useState<Item | null>(first.deleted);
  const [deletedAt, setDeletedAt] = useState(-1);
  const [unrestored, setUnrestored] = useState(first.unrestored);
  const [picking, setPicking] = useState(first.picking);
  const [failed, setFailed] = useState(first.failed);
  const [picked, setPicked] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [screens, setScreens] = useState(first.screens);
  const [cues, setCues] = useState(first.cues);
  const [courseOpen, setCourseOpen] = useState(first.courseOpen);
  const [moveTo, setMoveTo] = useState(first.moveTo);
  const [unlinked, setUnlinked] = useState(first.unlinked);
  const [notDismissed, setNotDismissed] = useState<Line[]>(() =>
    first.notDismissed.map((one) => ({ ...one, press: 0 })),
  );
  const [failsNext, setFailsNext] = useState(first.failsNext);
  const [moving, setMoving] = useState(first.moving);
  const [deletedNext, setDeletedNext] = useState(first.deletedNext);
  const [staleNext, setStaleNext] = useState(first.staleNext);
  const [marksNext, setMarksNext] = useState(first.marksNext);
  const [offlineNext, setOfflineNext] = useState(first.offlineNext);
  const [moved, setMoved] = useState<MoveMade | null>(() =>
    first.moved == null
      ? null
      : {
          id: first.movedId ?? '',
          title: first.items.find((one) => one.id === first.movedId)?.title ?? '',
          changes: first.moved,
          no: 0,
        },
  );
  const [orderBefore, setOrderBefore] = useState<string[] | null>(null);
  const [changedSince, setChangedSince] = useState(first.changedSince);
  const [undoOffline, setUndoOffline] = useState(first.undoOffline);
  const [notUndone, setNotUndone] = useState<NotUndone | null>(null);
  const [marks, setMarks] = useState(first.marks);
  const [ownersErased, setOwnersErased] = useState(first.ownersErased);
  const [refused, setRefused] = useState(false);
  const clock = first.clock;
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<string | null>(null);
  const presses = useRef(0);
  const courses = first.courses;
  const focusAfter = useRef<string | null>(null);
  const added = useRef(0);
  const manage = first.manage;
  const acts = manage && !refused;
  const copyWords = startWords(reader.locale);
  const days = first.days;

  useEffect(() => {
    const at =
      first.focus === 'limit'
        ? 'ro-limit'
        : first.focus === 'conflict'
          ? 'ro-conflict'
          : first.focus === 'failed'
            ? FAILED_IDS[first.failed ?? 'save']
            : first.focus === 'ask'
              ? 'ro-keep'
              : first.focus === 'course'
                ? COURSE_FIRST
                : first.focus === 'dismiss'
                  ? noticeId(first.notDismissed.at(-1)?.title ?? '')
                  : first.focus === 'move'
                    ? 'ro-move-cancel'
                    : first.focus == null
                      ? null
                      : FIELD_IDS[first.focus];
    if (at == null) return;
    const there = document.getElementById(at);
    (first.focus === 'dismiss' ? there?.querySelector('button') : there)?.focus();
  }, [first]);

  useEffect(() => {
    if (closed && cues != null) document.getElementById(SCHEDULE_TITLE)?.focus();
  }, [closed, cues]);

  useEffect(() => {
    if (first.copy == null) return;
    document.getElementById(first.copy === 'added' ? SCHEDULE_TITLE : 'ro-copy-refused')?.focus();
    if (first.copy === 'refused') return;
    const say = window.setTimeout(
      () => setSaid(startWords(reader.locale).added(first.items.length)),
      SAY_AFTER_MS,
    );

    return () => window.clearTimeout(say);
  }, [first, reader.locale]);

  useEffect(() => {
    if (focusAfter.current == null) return;
    const at =
      focusAfter.current === AFTER_NOTICES
        ? afterNotices()
        : document.getElementById(focusAfter.current);
    at?.focus();
    focusAfter.current = null;
  });

  const editing =
    panel?.kind === 'edit' ? (items.find((one) => one.id === panel.id) ?? null) : null;
  const errors: Errors = form != null && pressed ? check(form, reader) : {};
  const tables = tablesOn(items, day);
  const places = tables.map((table) => table.place);
  const shownPlace = picked != null && places.includes(picked) ? picked : (places[0] ?? MAIN);
  const line = headingLine(items, day, reader);
  const dayWord = dayName(day, reader);
  const movingItem = moving == null ? null : (items.find((one) => one.id === moving.id) ?? null);
  const movingTrack = movingItem == null ? [] : trackOf(items, movingItem, marks);
  const moveStep: MoveStep | null =
    moving?.gone != null
      ? { kind: 'deleted', title: moving.gone.title }
      : moving == null || movingItem == null
        ? null
        : moving.place == null
          ? { kind: 'places', changed: moving.stale }
          : withOffline(
              choose(
                movingTrack,
                moving.id,
                moving.place,
                fitsOn(dayOf(movingItem.starts)),
                moving.stale,
                moving.read == null ? Number.NEGATIVE_INFINITY : minutesAt(moving.read),
              ),
              moving.offline === true,
            );
  const time = (minutes: number) => timeOf(wallAt(minutes), reader);

  function placesOf(one: Item): Place[] {
    return placesFor(trackOf(items, one, marks), one.id);
  }

  /** Where a dragged row lands: After the row it is over, To the end over the track's last row, or To the start over the table's head, when Move offers that place. */
  function dropPlace(key: string): Place | null {
    const held = dragging == null ? null : items.find((one) => one.id === dragging);
    if (held == null) return null;
    const over = key === 'start' ? null : items.find((one) => one.id === key);
    const want: Place =
      over == null
        ? { kind: 'start' }
        : over.id !== held.id && trackOf(items, held, marks).at(-1)?.id === over.id
          ? { kind: 'end' }
          : { kind: 'after', id: over.id, title: over.title };

    return placesOf(held).find((place) => samePlace(place, want)) ?? null;
  }

  function openMove(one: Item, place: Place | null) {
    setMoving({ id: one.id, place, stale: false, read: clock });
    setNotUndone(null);
    setDragging(null);
    setDropAt(null);
  }

  function cancelMove() {
    const was = moving;
    setMoving(null);
    if (was == null) return;
    const grip = `ro-grip-${was.id}`;
    focusAfter.current =
      was.gone?.back ?? (document.getElementById(grip) == null ? `ro-open-${was.id}` : grip);
  }

  /** A 412, a 409 or a live update: the list again while its place is still offered, else the places, both under the amber line. */
  function afterChange(nextItems: Item[], nextMarks: Readonly<Record<string, Mark>>) {
    if (moving?.place == null || movingItem == null) return;
    setItems(nextItems);
    setMarks(nextMarks);
    const place = moving.place;
    const still = placesFor(trackOf(nextItems, movingItem, nextMarks), moving.id).some((one) =>
      samePlace(one, place),
    );
    setMoving({ id: moving.id, place: still ? place : null, stale: true, read: clock });
  }

  function applyMove() {
    if (moving == null || moving.place == null || movingItem == null) return;
    if (moveStep?.kind !== 'changes') return;
    if (offlineNext) {
      setOfflineNext(false);
      setMoving({ ...moving, offline: true });
      return;
    }
    if (deletedNext) {
      setDeletedNext(false);
      setItems(items.filter((one) => one.id !== moving.id));
      setMoving({ ...moving, place: null, stale: true, gone: goneOf(items, movingItem, marks) });
      return;
    }
    if (staleNext != null || marksNext != null) {
      afterChange(staleNext ?? items, marksNext ?? marks);
      setStaleNext(null);
      setMarksNext(null);
      return;
    }
    const place = moving.place;
    setOrderBefore(items.map((one) => one.id));
    setItems((was) => reorder(withChanges(was, moveStep.changes), moving.id, place, movingTrack));
    setMoved({
      id: moving.id,
      title: movingItem.title,
      changes: moveStep.changes,
      no: (moved?.no ?? 0) + 1,
    });
    setChangedSince(null);
    setSaid('');
    setMoving(null);
    focusAfter.current = `ro-grip-${moving.id}`;
  }

  function undoMove() {
    if (moved == null) return;
    if (undoOffline) {
      setUndoOffline(false);
      setNotUndone('offline');
      focusAfter.current = 'ro-not-undone';
      return;
    }
    if (changedSince != null) {
      setNotUndone(changedSince);
      setChangedSince(null);
      setMoved(null);
      focusAfter.current = 'ro-not-undone';
      return;
    }
    setNotUndone(null);
    setItems((was) => {
      const back = withChanges(was, undone(moved.changes));

      return orderBefore == null ? back : restoreOrder(back, orderBefore);
    });
    setSaid(MW.undone);
    setMoved(null);
    focusAfter.current = `ro-grip-${moved.id}`;
  }

  function openAdd() {
    setPanel({ kind: 'add' });
    setForm(blankForm(day));
    reset();
    focusAfter.current = 'ro-panel-title';
  }

  function openEdit(one: Item) {
    setPanel({ kind: 'edit', id: one.id });
    setForm(formOf(one));
    reset();
    focusAfter.current = 'ro-panel-title';
  }

  function reset() {
    setPressed(false);
    setLimit(false);
    setConflict(null);
    setAsking(false);
    setFailed(null);
    setCourseOpen(false);
    setMoveTo(null);
  }

  function pickCourse(id: string | null) {
    setCourseOpen(false);
    if (form == null) return;
    const holder = id == null ? null : holderOf(id, items, editing?.id ?? null);
    if (holder != null && id !== form.course) {
      setMoveTo(id);
      focusAfter.current = 'ro-move-cancel';
      return;
    }
    setForm({ ...form, course: id });
    focusAfter.current = 'ro-course';
  }

  function moveCourse() {
    if (form != null && moveTo != null) setForm({ ...form, course: moveTo });
    setMoveTo(null);
    focusAfter.current = 'ro-course';
  }

  function close(back?: string) {
    const was = panel;
    setPanel(null);
    setForm(null);
    reset();
    const there = was?.kind === 'edit' && items.some((one) => one.id === was.id);
    focusAfter.current = back ?? (there ? `ro-open-${was.id}` : 'ro-add');
  }

  /** A move's Undo restores nothing once one of its items has changed since (sc-3894). */
  function touch(id: string, deleted = false) {
    const title = touchedBy(moved, id);
    if (title != null) setChangedSince((was) => was ?? { title, deleted });
  }

  function keep(saved: Item, words: string) {
    touch(saved.id);
    setItems((was) => withCourseKept(was, saved));
    setDay(dayOf(saved.starts));
    setPicked(placeOf(saved));
    setSaid(words);
    setUnrestored(null);
    endNotice(editing?.title);
    close(`ro-open-${saved.id}`);
  }

  function save() {
    if (form == null) return;
    const adding = panel?.kind === 'add' || failed === 'gone';
    if (adding && items.length >= MOST_ITEMS) {
      setLimit(true);
      focusAfter.current = 'ro-limit';
      return;
    }
    const wrong = firstWrong(check(form, reader));
    if (wrong != null) {
      setPressed(true);
      focusAfter.current = FIELD_IDS[wrong];
      return;
    }
    if (first.staleErased && !ownersErased) {
      if (form.owner.trim() !== '') {
        setRefused(true);
        return;
      }
      readErased();
    }
    if (stale && first.conflict != null) {
      setConflict(first.conflict);
      focusAfter.current = 'ro-conflict';
      return;
    }
    if (panel?.kind === 'edit' && !adding) {
      keep(itemOf(panel.id, form, formPlaces(items, form)), RW.saved(form.title.trim()));
      return;
    }
    added.current += 1;
    keep(
      itemOf(`added-${added.current}`, form, formPlaces(items, form)),
      RW.added(form.title.trim()),
    );
  }

  /** The schedule as the API has it once its owners' names are gone. */
  function readErased() {
    setOwnersErased(true);
    setItems(ownerless);
  }

  function closeRefused() {
    setRefused(false);
    readErased();
    close(SCHEDULE_TITLE);
  }

  function useTheirs() {
    if (conflict == null) return;
    touch(conflict.id);
    setForm(formOf(conflict));
    setItems((was) => was.map((one) => (one.id === conflict.id ? conflict : one)));
    setConflict(null);
    setStale(false);
    focusAfter.current = 'ro-title';
  }

  function keepMine() {
    if (form == null || panel?.kind !== 'edit') return;
    const wrong = firstWrong(check(form, reader));
    if (wrong != null) {
      setPressed(true);
      focusAfter.current = FIELD_IDS[wrong];
      return;
    }
    keep(itemOf(panel.id, form, formPlaces(items, form)), RW.saved(form.title.trim()));
  }

  function remove() {
    if (editing == null) return;
    touch(editing.id, true);
    setDeletedAt(items.findIndex((one) => one.id === editing.id));
    setItems((was) => was.filter((one) => one.id !== editing.id));
    setDeleted(editing);
    setUnrestored(null);
    endNotice(editing.title);
    setSaid('');
    close('ro-add');
  }

  function endNotice(title: string | undefined) {
    if (title == null) return;
    setUnlinked((was) => was.filter((one) => one !== title));
    setNotDismissed((was) => was.filter((one) => one.title !== title));
  }

  function dismiss(title: string) {
    const [why, ...later] = failsNext;
    if (why != null) {
      presses.current += 1;
      const line = { title, why, press: presses.current };
      setNotDismissed((was) => [...was.filter((one) => one.title !== title), line]);
      setFailsNext(later);
      return;
    }
    const after = unlinked[unlinked.indexOf(title) + 1];
    endNotice(title);
    focusAfter.current = after != null ? noticeId(after) : AFTER_NOTICES;
  }

  function undo() {
    if (deleted == null) return;
    const back = deleted;
    setItems((was) => restoredAt(was, back, deletedAt));
    setDay(dayOf(back.starts));
    setDeleted(null);
    setSaid(RW.restored(back.title));
    focusAfter.current = `ro-open-${back.id}`;
  }

  function onDayKey(change: KeyboardEvent<HTMLButtonElement>, at: number) {
    const by = change.key === 'ArrowRight' ? 1 : change.key === 'ArrowLeft' ? -1 : 0;
    if (by === 0) return;
    change.preventDefault();
    const next = days[(at + by + days.length) % days.length] as string;
    setDay(next);
    setPicked(null);
    focusAfter.current = `ro-day-${next}`;
  }

  return (
    <div
      className={['desk-page ev-page gs mn sn ro', panel != null && 'is-form']
        .filter(Boolean)
        .join(' ')}
    >
      <div className="ev-wide mn-page">
        <KeptBox kept={kept} />
        <ScheduleCrumbs event={event} reader={reader} night={first.running === true} tell={tell} />
        <header className="gs-top ro-chrome ro-top">
          <div className="mn-head">
            <h1 id={SCHEDULE_TITLE} className="gs-title" tabIndex={-1}>
              {`${RW.title} · ${dayWord}`}
            </h1>
            {line != null && <p className="mn-sub">{line}</p>}
            {clock != null && <p className="ro-demo-clock">{demoClock(timeOf(clock, reader))}</p>}
          </div>
          {items.length > 0 && (
            <Link
              className="gs-pill is-secondary ro-run"
              to={runViewAt(ownersErased ? 'ownersErased' : undefined, !manage)}
            >
              <Glyph name="clock" size={17} weight={2.2} />
              {RUN_WORDS.openRun}
            </Link>
          )}
          {acts && items.length > 0 && (
            <button
              id="ro-screens"
              type="button"
              className="gs-pill is-secondary ro-run"
              onClick={() => setScreens('list')}
            >
              <Glyph name="device" size={17} weight={2.2} />
              {SHOW_WORDS.open}
            </button>
          )}
          {acts && !closed && items.length > 0 && (
            <button
              id="ro-cues"
              type="button"
              className="gs-pill is-secondary ro-run"
              onClick={() => setCues('list')}
            >
              <Glyph name="link" size={17} weight={2.2} />
              {i18next.getFixedT(langOf(reader.locale))('scheduleLinks.open')}
            </button>
          )}
          {acts && (
            <button
              id="ro-add"
              type="button"
              className="gs-pill is-primary ro-add"
              onClick={openAdd}
            >
              <Glyph name="plus" size={17} weight={2.4} />
              {RW.addItem}
            </button>
          )}
        </header>
        <div className="sn-tabs ro-days ro-chrome" role="tablist" aria-label={RW.days}>
          {days.map((one, at) => {
            const on = one === day;
            const count = itemsOn(items, one).length;
            return (
              <button
                key={one}
                id={`ro-day-${one}`}
                type="button"
                role="tab"
                className="sn-tab ro-day"
                aria-selected={on}
                aria-controls="ro-tables"
                tabIndex={on ? 0 : -1}
                onKeyDown={(change) => onDayKey(change, at)}
                onClick={() => {
                  setDay(one);
                  setPicked(null);
                  setPicking(false);
                }}
              >
                <span>{dayName(one, reader)}</span>
                <span className="ro-day-sep">{' · '}</span>
                <span className="ro-day-count">{dayCount(count, reader.locale)}</span>
              </button>
            );
          })}
        </div>
        {!manage && (
          <p className="mn-lock ro-chrome">
            <Glyph name="lock" size={16} weight={2.2} />
            {RW.lock}
          </p>
        )}
        <p className="mn-said ro-chrome" role="status">
          {said !== '' && (
            <>
              <Glyph name="tick" size={17} weight={2.6} />
              {said}
            </>
          )}
        </p>
        {first.copy === 'refused' && (
          <div
            id="ro-copy-refused"
            className="sn-alert ro-gone ro-chrome"
            role="alert"
            tabIndex={-1}
          >
            <Glyph name="warn" size={18} weight={2.2} />
            <p>{copyWords.filled}</p>
          </div>
        )}
        {notUndone != null && (
          <p id="ro-not-undone" className="ro-limit ro-unsaid ro-chrome" role="alert" tabIndex={-1}>
            <Broken />
            {notUndoneWords(notUndone)}
          </p>
        )}
        {unrestored != null && (
          <p id="ro-unsaid" className="ro-limit ro-unsaid ro-chrome" role="alert" tabIndex={-1}>
            <Broken />
            {RW.notRestored(unrestored)}
          </p>
        )}
        {manage &&
          unlinked.map((title) => {
            const line = notDismissed.find((one) => one.title === title);
            return (
              <div
                key={title}
                id={noticeId(title)}
                className="sn-alert ro-unlinked ro-chrome"
                role="status"
                aria-atomic="false"
                tabIndex={-1}
              >
                <Glyph name="warn" size={18} weight={2.2} />
                <div className="ro-unlinked-words">
                  <p className="ro-unlinked-title">{RW.unlinked(title)}</p>
                  <p className="desk-help">{RW.unlinkedWhy}</p>
                  {line != null && (
                    <p key={line.press} className="desk-error ro-not-dismissed" role="alert">
                      <Glyph name="alert" size={15} weight={2.2} />
                      {RW.notDismissed[line.why]}
                    </p>
                  )}
                </div>
                <TextAction label={RW.dismiss} onClick={() => dismiss(title)} />
              </div>
            );
          })}
        <div className="mn-split">
          <div
            id="ro-tables"
            className="mn-list ro-tables"
            role="tabpanel"
            aria-labelledby={`ro-day-${day}`}
          >
            {tables.length === 0 ? (
              <section className="sn-card ro-empty" aria-labelledby="ro-empty">
                <Glyph name="clock" size={28} weight={2} />
                <h2 id="ro-empty" tabIndex={-1}>
                  {RW.empty}
                </h2>
                <p className="mn-sub">{RW.emptyLine}</p>
                {acts && (
                  <div className="ro-empty-acts">
                    <Pill label={RW.addItem} primary onClick={openAdd} />
                    {items.length === 0 && first.earlier && (
                      <Link
                        className="gs-pill is-secondary"
                        to={startScheduleAt(
                          undefined,
                          reader.locale === HOME_READER.locale ? '' : `locale=${reader.locale}`,
                        )}
                      >
                        {copyWords.title}
                      </Link>
                    )}
                  </div>
                )}
              </section>
            ) : (
              <>
                {tables.length > 1 && (
                  <PlacePicker
                    places={places}
                    counts={tables.map((table) => table.items.length)}
                    shown={shownPlace}
                    open={picking}
                    onOpen={() => setPicking(!picking)}
                    onPick={(place) => {
                      setPicked(place);
                      setPicking(false);
                      focusAfter.current = 'ro-picker';
                    }}
                  />
                )}
                {tables.map((table) => (
                  <PlaceTable
                    key={table.place}
                    place={table.place}
                    items={table.items}
                    day={day}
                    reader={reader}
                    manage={acts}
                    ownersErased={ownersErased}
                    courses={courses}
                    lit={editing?.id ?? null}
                    shown={table.place === shownPlace}
                    single={tables.length === 1}
                    onOpen={openEdit}
                    move={
                      manage
                        ? {
                            mark: (one) => marks[one.id] ?? null,
                            can: (one) => acts && placesOf(one).length > 0,
                            dragging,
                            dropAt,
                            dropWord:
                              dropAt == null
                                ? null
                                : dropAt === 'start'
                                  ? MW.placeFirst
                                  : dropPlace(dropAt)?.kind === 'end'
                                    ? MW.toEnd
                                    : MW.placeAfter,
                            onMove: (one) => openMove(one, null),
                            onDrag: (one) => setDragging(one?.id ?? null),
                            onOver: (key) => {
                              const place = dropPlace(key);
                              setDropAt(place == null ? null : key);
                              return place != null;
                            },
                            onDrop: (key) => {
                              const held = items.find((one) => one.id === dragging);
                              const place = dropPlace(key);
                              if (held != null && place != null) openMove(held, place);
                            },
                          }
                        : null
                    }
                  />
                ))}
              </>
            )}
          </div>
          {refused && (
            <RefusedPanel
              className="ro-refused"
              title={editing == null ? RW.addItem : RW.editItem}
              onClose={closeRefused}
            />
          )}
          {manage && panel != null && form != null && !refused && (
            <ItemPanel
              items={items}
              form={form}
              editing={editing}
              errors={errors}
              reader={reader}
              ownersErased={ownersErased}
              limit={limit}
              conflict={conflict}
              asking={asking}
              failed={failed}
              course={
                first.menuRead
                  ? {
                      courses,
                      open: courseOpen,
                      moveTo,
                      onOpen: () => {
                        setCourseOpen(!courseOpen);
                        setMoveTo(null);
                        focusAfter.current = courseOpen ? 'ro-course' : COURSE_FIRST;
                      },
                      onShut: () => {
                        setCourseOpen(false);
                        focusAfter.current = 'ro-course';
                      },
                      onPick: pickCourse,
                      onMove: moveCourse,
                      onCancelMove: () => {
                        setMoveTo(null);
                        focusAfter.current = 'ro-course';
                      },
                    }
                  : null
              }
              onChange={(next) => setForm({ ...form, ...next })}
              onSave={save}
              onClose={() => close()}
              onTheirs={useTheirs}
              onMine={keepMine}
              onAsk={() => {
                setFailed(null);
                setAsking(true);
                focusAfter.current = 'ro-keep';
              }}
              onKeep={() => {
                setAsking(false);
                focusAfter.current = 'ro-delete';
              }}
              onDelete={remove}
            />
          )}
        </div>
      </div>
      {screens != null && (
        <ShowOnScreen
          start={screens}
          onClose={() => {
            setScreens(null);
            focusAfter.current = 'ro-screens';
          }}
        />
      )}
      {cues != null && !closed && (
        <ScheduleLinks
          start={cues}
          items={items}
          locale={reader.locale}
          onClose={() => {
            setCues(null);
            focusAfter.current = 'ro-cues';
          }}
        />
      )}
      {moving != null && moveStep != null && (
        <MoveDialog title={moving.gone?.title ?? movingItem?.title ?? ''} onCancel={cancelMove}>
          <MoveSteps
            title={moving.gone?.title ?? movingItem?.title ?? ''}
            lead={false}
            places={movingItem == null ? [] : placesOf(movingItem)}
            step={moveStep}
            time={time}
            window={moveWindow(reader)}
            leave={MW.cancel}
            onPlace={(place) => setMoving({ id: moving.id, place, stale: false, read: clock })}
            onMove={applyMove}
            onCancel={cancelMove}
          />
        </MoveDialog>
      )}
      {moved != null && deleted == null && (
        <Toast
          key={moveKey(moved)}
          words={MW.moved(movedCount(moved.changes, moved.id))}
          counted={{ said: MW.undoOpen }}
          onUndo={undoMove}
          onClose={() => setMoved(null)}
        />
      )}
      {deleted != null && (
        <Toast
          key={deleted.id}
          words={RW.deleted(deleted.title)}
          counted={{ said: RW.undoOpen }}
          onUndo={undo}
          onClose={() => setDeleted(null)}
        />
      )}
    </div>
  );
}

function PlacePicker({
  places,
  counts,
  shown,
  open,
  onOpen,
  onPick,
}: {
  places: readonly string[];
  counts: readonly number[];
  shown: string;
  open: boolean;
  onOpen: () => void;
  onPick: (place: string) => void;
}) {
  return (
    <div className="ro-picker">
      <button
        id="ro-picker"
        type="button"
        className="ro-picker-pill"
        aria-label={RW.placePicker(shown)}
        aria-expanded={open}
        aria-controls="ro-picker-list"
        onClick={onOpen}
      >
        <span>{shown}</span>
        <Glyph name="chevdown" size={16} weight={2.4} />
      </button>
      {open && (
        <ul id="ro-picker-list" className="ro-picker-list">
          {places.map((place, at) => (
            <li key={place}>
              <button
                type="button"
                className="ro-picker-row"
                aria-current={place === shown || undefined}
                onClick={() => onPick(place)}
              >
                <span className="ro-picker-name">{place}</span>
                <span className="ro-picker-count">{RW.items(counts[at] ?? 0)}</span>
                {place === shown && <Glyph name="tick" size={17} weight={2.6} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PlaceTable({
  place,
  items,
  day,
  reader,
  manage,
  ownersErased,
  courses,
  lit,
  shown,
  single,
  onOpen,
  move,
}: {
  place: string;
  items: readonly Item[];
  day: string;
  reader: Reader;
  manage: boolean;
  ownersErased: boolean;
  courses: readonly Course[];
  lit: string | null;
  shown: boolean;
  single: boolean;
  onOpen: (one: Item) => void;
  move: RowMove | null;
}) {
  const id = placeHeadingId(place);
  const words = tableWords(reader.locale);
  const over = (key: string) =>
    move == null
      ? {}
      : {
          onDragOver: (event: DragEvent) => {
            if (move.dragging == null || !move.onOver(key)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
          },
          onDrop: (event: DragEvent) => {
            event.preventDefault();
            move.onDrop(key);
          },
        };
  const dropWords = (key: string) =>
    move?.dropAt === key && (
      <span className="ro-drop" aria-hidden="true">
        {move.dropWord}
      </span>
    );

  return (
    <section
      className={['sn-card ro-table-card', shown && 'is-shown', single && 'is-single']
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={id}
    >
      <div className="sn-card-top">
        <h2 id={id} className="ro-place" tabIndex={-1}>
          {place}
        </h2>
        <p className="mn-sub ro-place-count">{RW.items(items.length)}</p>
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls sideways, so a keyboard has to reach it (WCAG 2.2 §2.1.1). */}
      <div className="ro-fit" tabIndex={0} role="group" aria-labelledby={id}>
        <table className="ro-table" aria-labelledby={id}>
          <thead>
            <tr className={move?.dropAt === 'start' ? 'is-drop' : undefined} {...over('start')}>
              {move != null && (
                <th scope="col" className="ro-handle">
                  <span className="visually-hidden">{words.move}</span>
                </th>
              )}
              <th scope="col" className="ro-starts">
                {words.starts}
                {dropWords('start')}
              </th>
              <th scope="col" className="ro-wide ro-lasts">
                {words.lasts}
              </th>
              <th scope="col">{words.item}</th>
              <th scope="col" className="ro-wide ro-owner">
                {ownersErased ? words.role : words.owner}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((one) => {
              const course = courseOf(one.course, courses);
              return (
                <tr
                  key={one.id}
                  className={
                    [
                      lit === one.id && 'is-lit',
                      move?.dragging === one.id && 'is-dragged',
                      move?.dropAt === one.id && 'is-drop',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  {...over(one.id)}
                >
                  {move != null && (
                    <td className="ro-handle">
                      <MoveCell one={one} move={move} words={words} />
                    </td>
                  )}
                  <td className={isNextDay(one, day) ? 'ro-starts is-next-day' : 'ro-starts'}>
                    {startsCell(one, day, reader)}
                    {dropWords(one.id)}
                  </td>
                  <td className="ro-wide ro-lasts">{lastsCell(one)}</td>
                  <td>
                    <div className="ro-item">
                      <span className="ro-title-line">
                        {manage ? (
                          <button
                            id={`ro-open-${one.id}`}
                            type="button"
                            className="ro-open"
                            onClick={() => onOpen(one)}
                          >
                            {one.title}
                          </button>
                        ) : (
                          <span className="ro-plain">{one.title}</span>
                        )}
                        {course != null && (
                          <span className="ro-course" title={course.name}>
                            {words.courseTag(course.name)}
                          </span>
                        )}
                      </span>
                      <span className="ro-under">
                        <Words text={underLine(one, ownersErased)} />
                      </span>
                      {(one.fixed || one.guests) && (
                        <span className="ro-pills">
                          {one.fixed && (
                            <span className="ro-pill">
                              <Glyph name="lock" size={13} weight={2.4} />
                              {words.fixed}
                            </span>
                          )}
                          {one.guests && (
                            <span className="ro-pill">
                              <Glyph name="eye" size={13} weight={2.4} />
                              {words.shown}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="ro-wide ro-owner">
                    {ownersErased ? (
                      one.role
                    ) : one.owner == null ? (
                      <>
                        <span className="ro-quiet">{RW.noOwner}</span>
                        {one.role != null && <span className="ro-quiet">{one.role}</span>}
                      </>
                    ) : (
                      <>
                        <span className="ro-owner-name">
                          <Words text={one.owner} />
                        </span>
                        {one.role != null && <span className="ro-quiet">{one.role}</span>}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** sc-3894's row controls: the handle is the Move button, so a pointer drags it onto a row and a key or a tap opens the places (WCAG 2.2 §2.5.7). */
interface RowMove {
  mark: (one: Item) => Mark | null;
  can: (one: Item) => boolean;
  dragging: string | null;
  dropAt: string | null;
  /** The drop pill's words: Move after this, To the start over the head, To the end over the track's last row. */
  dropWord: string | null;
  onMove: (one: Item) => void;
  onDrag: (one: Item | null) => void;
  /** Whether a drop here is a place Move offers; it lights the row when it is. */
  onOver: (key: string) => boolean;
  onDrop: (key: string) => void;
}

const MARK_GLYPH = { done: 'tick', running: 'clock', skipped: 'slash' } as const;

function MoveCell({
  one,
  move,
  words: { marks, move: word, moveOf },
}: {
  one: Item;
  move: RowMove;
  words: ReturnType<typeof tableWords>;
}) {
  const mark = move.mark(one);
  if (mark != null)
    return (
      <span className="ro-mark">
        <Glyph name={MARK_GLYPH[mark]} size={14} weight={2.4} />
        {marks[mark]}
      </span>
    );
  if (!move.can(one)) return null;

  return (
    <button
      id={`ro-grip-${one.id}`}
      type="button"
      className="ro-grip"
      aria-label={moveOf(one.title)}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', one.id);
        move.onDrag(one);
      }}
      onDragEnd={() => move.onDrag(null)}
      onClick={() => move.onMove(one)}
    >
      <Glyph name="updown" size={15} weight={2.4} />
      <span className="ro-grip-word">{word}</span>
    </button>
  );
}

/** Each word of an owner's name on one line, wrapping at its spaces only: "Okonkwo-Williams" is one word (sc-63743). */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((word, at) => (
        <Fragment key={at}>
          {at > 0 && ' '}
          <span className="ro-word">{word}</span>
        </Fragment>
      ))}
    </>
  );
}

function ItemPanel({
  items,
  form,
  editing,
  errors,
  reader,
  ownersErased,
  limit,
  conflict,
  asking,
  failed,
  course,
  onChange,
  onSave,
  onClose,
  onTheirs,
  onMine,
  onAsk,
  onKeep,
  onDelete,
}: {
  items: readonly Item[];
  form: Form;
  editing: Item | null;
  errors: Errors;
  reader: Reader;
  ownersErased: boolean;
  limit: boolean;
  conflict: Item | null;
  asking: boolean;
  failed: Failure | null;
  course: CourseControls | null;
  onChange: (next: Partial<Form>) => void;
  onSave: () => void;
  onClose: () => void;
  onTheirs: () => void;
  onMine: () => void;
  onAsk: () => void;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const zone = zoneNamed(reader);
  const placeLine = placeHelp(items, form, editing);
  const formDay =
    form.date === '' ? null : dayOf(`${form.date}T${form.time === '' ? '12:00' : form.time}`);
  const dayPlaces = formDay == null ? [] : placesOn(items, formDay);
  const startsWrong = errors.date ?? errors.time ?? null;
  const ends = lastsHelp(form, reader);
  const title = editing == null && failed !== 'gone' ? RW.addItem : RW.editItem;

  return (
    <aside className="mn-panel ro-panel" aria-labelledby="ro-panel-title">
      <div className="mn-panel-top">
        <button type="button" className="desk-text ro-back" onClick={onClose}>
          <Glyph name="back" size={17} weight={2.4} />
          {RW.back}
        </button>
        <div className="mn-panel-names">
          <h2 id="ro-panel-title" tabIndex={-1}>
            {title}
          </h2>
        </div>
        <button
          type="button"
          className="ev-round mn-close ro-x"
          aria-label={RW.close}
          onClick={onClose}
        >
          <Glyph name="clear" size={16} weight={2.4} />
        </button>
      </div>
      <div className="mn-panel-body">
        {limit && (
          <div id="ro-limit" className="ro-limit" role="alert" tabIndex={-1}>
            <Broken />
            <p>{RW.limit}</p>
          </div>
        )}
        {(failed === 'save' || failed === 'delete') && (
          <div id="ro-failed" className="ro-limit" role="alert" tabIndex={-1}>
            <Broken />
            <p>{failed === 'save' ? RW.notSaved : RW.notDeleted}</p>
          </div>
        )}
        {failed === 'gone' && (
          <div id="ro-gone" className="sn-alert ro-gone" role="alert" tabIndex={-1}>
            <Glyph name="warn" size={18} weight={2.2} />
            <p>{RW.gone}</p>
          </div>
        )}
        {conflict != null && (
          <div id="ro-conflict" className="sn-alert ro-conflict" role="alert" tabIndex={-1}>
            <Glyph name="warn" size={18} weight={2.2} />
            <div>
              <p>{RW.conflict}</p>
              <table className="ro-diff">
                <thead>
                  <tr>
                    <th scope="col">{RW.field}</th>
                    <th scope="col">{RW.theirs}</th>
                    <th scope="col">{RW.yours}</th>
                  </tr>
                </thead>
                <tbody>
                  {differences(conflict, form, reader).map((row) => (
                    <tr key={row.field}>
                      <th scope="row">{row.field}</th>
                      <td>{row.theirs}</td>
                      <td>{row.yours}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="ro-conflict-acts">
                <Pill label={RW.useTheirs} onClick={onTheirs} />
                <Pill label={RW.keepMine} onClick={onMine} />
              </div>
            </div>
          </div>
        )}
        <TextField
          id="ro-title"
          label={RW.titleLabel}
          value={form.title}
          error={errors.title}
          help={RW.count(form.title.trim().length, TITLE_MAX)}
          onChange={(title) => onChange({ title })}
        />
        <fieldset className="ro-starts-set">
          <legend className="desk-label gs-label">{RW.starts}</legend>
          <div className="ro-pair">
            <div className="desk-field">
              <label htmlFor="ro-date" className="desk-label ro-sublabel">
                {RW.date}
              </label>
              <div className={errors.date == null ? 'desk-box' : 'desk-box is-wrong'}>
                <input
                  id="ro-date"
                  type="date"
                  value={form.date}
                  min={EARLIEST.slice(0, 10)}
                  max={LATEST.slice(0, 10)}
                  aria-invalid={errors.date != null}
                  aria-describedby={startsWrong == null ? 'ro-starts-help' : 'ro-starts-error'}
                  onChange={(change) => onChange({ date: change.target.value })}
                />
              </div>
            </div>
            <div className="desk-field">
              <label htmlFor="ro-time" className="desk-label ro-sublabel">
                {RW.time}
              </label>
              <div className={errors.time == null ? 'desk-box' : 'desk-box is-wrong'}>
                <input
                  id="ro-time"
                  type="time"
                  value={form.time}
                  aria-invalid={errors.time != null}
                  aria-describedby={startsWrong == null ? 'ro-starts-help' : 'ro-starts-error'}
                  onChange={(change) => onChange({ time: change.target.value })}
                />
              </div>
            </div>
          </div>
          {startsWrong !== windowLine(reader) && (
            <p id="ro-starts-help" className="desk-help">
              {windowLine(reader)}
            </p>
          )}
          {startsWrong != null && <Wrong id="ro-starts-error">{startsWrong}</Wrong>}
          {zone != null && <p className="desk-help">{RW.zoneLine(zone)}</p>}
        </fieldset>
        <TextField
          id="ro-lasts"
          label={RW.lastsLabel}
          value={form.lasts}
          error={errors.lasts}
          help={ends ?? undefined}
          optional
          numeric
          onChange={(lasts) => onChange({ lasts })}
        />
        <div className="desk-field">
          <label htmlFor="ro-place" className="desk-label gs-label">
            {RW.place}
            <Optional />
          </label>
          <div className="desk-box">
            <input
              id="ro-place"
              type="text"
              value={form.place}
              placeholder={MAIN}
              autoComplete="off"
              aria-describedby={placeLine == null ? undefined : 'ro-place-help'}
              onChange={(change) => onChange({ place: change.target.value })}
            />
          </div>
          {dayPlaces.length > 0 && (
            <div className="ro-chips" role="group" aria-label="Places on this day">
              {dayPlaces.map((place) => {
                const on = (form.place.trim() === '' ? MAIN : form.place.trim()) === place;
                return (
                  <button
                    key={place}
                    type="button"
                    className={on ? 'gs-chip is-on' : 'gs-chip'}
                    aria-pressed={on}
                    onClick={() => onChange({ place: place === MAIN ? '' : place })}
                  >
                    {on && <Glyph name="tick" size={15} weight={2.6} />}
                    {place}
                  </button>
                );
              })}
            </div>
          )}
          {placeLine != null && (
            <p id="ro-place-help" className="desk-help">
              {placeLine}
            </p>
          )}
        </div>
        {!ownersErased && (
          <TextField
            id="ro-owner"
            label={RW.ownerLabel}
            value={form.owner}
            error={errors.owner}
            optional
            onChange={(owner) => onChange({ owner })}
          />
        )}
        <TextField
          id="ro-role"
          label={RW.role}
          value={form.role}
          error={errors.role}
          optional
          onChange={(role) => onChange({ role })}
        />
        <div className="desk-field">
          <label htmlFor="ro-note" className="desk-label gs-label">
            {ownersErased ? RW.noteAlone : RW.note}
            <Optional />
          </label>
          <div className={errors.note == null ? 'desk-box ro-area' : 'desk-box ro-area is-wrong'}>
            <textarea
              id="ro-note"
              rows={3}
              value={form.note}
              aria-invalid={errors.note != null}
              aria-describedby={errors.note == null ? 'ro-note-help' : 'ro-note-help ro-note-error'}
              onChange={(change) => onChange({ note: change.target.value })}
            />
          </div>
          <p id="ro-note-help" className="desk-help">
            {ownersErased ? RW.noteAloneHelp(form.note.length) : RW.noteHelp(form.note.length)}
          </p>
          {errors.note != null && <Wrong id="ro-note-error">{errors.note}</Wrong>}
        </div>
        {course != null && (
          <CourseField
            controls={course}
            chosen={form.course}
            items={withTypedStart(items, editing?.id ?? null, form)}
            editingId={editing?.id ?? null}
            reader={reader}
          />
        )}
        <Switch
          id="ro-fixed"
          label={RW.fixed}
          line={RW.fixedLine}
          on={form.fixed}
          onChange={(fixed) => onChange({ fixed })}
        />
        <Switch
          id="ro-guests"
          label={RW.showToGuests}
          line={RW.guestsLine}
          on={form.guests}
          onChange={(guests) => onChange({ guests })}
        />
      </div>
      <div className="mn-panel-foot">
        {asking && editing != null ? (
          <div className="ro-ask">
            <p className="ro-ask-words">{RW.deleteAsk(editing.title)}</p>
            <div className="ro-ask-acts">
              <button id="ro-keep" type="button" className="desk-text is-wraps" onClick={onKeep}>
                {RW.keepIt}
              </button>
              <button type="button" className="gs-pill is-secondary" onClick={onDelete}>
                {RW.deleteItem}
              </button>
            </div>
          </div>
        ) : (
          <div className="mn-panel-acts ro-acts">
            {editing != null && (
              <button
                id="ro-delete"
                type="button"
                className="gs-pill is-secondary ro-delete"
                onClick={onAsk}
              >
                {`${RW.deleteItem}…`}
              </button>
            )}
            <div className="ro-acts-end">
              <button type="button" className="desk-text ro-cancel" onClick={onClose}>
                {RW.cancel}
              </button>
              <button type="button" className="gs-pill is-primary ro-save" onClick={onSave}>
                {failed === 'gone' ? RW.addAgain : RW.save}
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

const COURSE_FIRST = 'ro-course-first';

interface CourseControls {
  courses: readonly Course[];
  open: boolean;
  moveTo: string | null;
  onOpen: () => void;
  onShut: () => void;
  onPick: (id: string | null) => void;
  onMove: () => void;
  onCancelMove: () => void;
}

/** sc-3898: Course, a list of the event's menu courses in menu order, docked under the field and a sheet at 40rem and under. */
function CourseField({
  controls,
  chosen,
  items,
  editingId,
  reader,
}: {
  controls: CourseControls;
  chosen: string | null;
  items: readonly Item[];
  editingId: string | null;
  reader: Reader;
}) {
  const { courses, open, moveTo, onOpen, onShut, onPick, onMove, onCancelMove } = controls;
  const current = courseOf(chosen, courses);
  const holder = current == null ? null : holderOf(current.id, items, editingId);
  const asked = courseOf(moveTo, courses);
  const askedHolder = asked == null ? null : holderOf(asked.id, items, editingId);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (press: globalThis.KeyboardEvent) => {
      if (press.key === 'Escape') onShut();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onShut]);

  return (
    <div className="desk-field ro-course-field">
      <span id="ro-course-label" className="desk-label gs-label">
        {RW.course}
        <Optional />
      </span>
      <button
        id="ro-course"
        type="button"
        className="desk-box ro-course-box"
        aria-labelledby="ro-course-label ro-course"
        aria-describedby="ro-course-help"
        aria-expanded={open}
        aria-controls="ro-course-list"
        onClick={onOpen}
      >
        <span className={current == null ? 'ro-course-none' : 'ro-course-name'}>
          {current?.name ?? RW.noCourse}
        </span>
        <Glyph name={open ? 'chevup' : 'chevdown'} size={16} weight={2.4} />
      </button>
      <p id="ro-course-help" className="desk-help">
        {holder != null ? RW.moving(holder.title) : RW.courseHelp}
      </p>
      {open && (
        <>
          <div className="ro-sheet-scrim" aria-hidden="true" />
          <div
            id="ro-course-list"
            className="ro-course-list"
            role="group"
            aria-labelledby="ro-course-list-title"
          >
            <div className="ro-course-list-top">
              <h3 id="ro-course-list-title">{RW.courseList}</h3>
              <button
                type="button"
                className="ev-round ro-course-x"
                aria-label={RW.close}
                onClick={onShut}
              >
                <Glyph name="clear" size={16} weight={2.4} />
              </button>
            </div>
            {courses.length === 0 ? (
              <div className="ro-course-empty">
                <p className="ro-course-empty-title">{RW.noCourses}</p>
                <p className="desk-help">{RW.noCoursesLine}</p>
                <Link id={COURSE_FIRST} className="desk-text" to={menuAt(MENU_EVENT)}>
                  {RW.openMenu}
                  <Glyph name="chevron" size={16} weight={2.4} />
                </Link>
              </div>
            ) : (
              <ul className="ro-course-rows">
                {[null, ...courses].map((one, at) => {
                  const on = (one?.id ?? null) === chosen;
                  const line = one == null ? null : courseLine(one, items, editingId, reader);
                  return (
                    <li key={one?.id ?? 'none'}>
                      <button
                        id={at === 0 ? COURSE_FIRST : undefined}
                        type="button"
                        className="ro-course-row"
                        aria-current={on || undefined}
                        onClick={() => onPick(one?.id ?? null)}
                      >
                        <span className="ro-course-words">
                          <span className="ro-course-row-name">{one?.name ?? RW.noCourse}</span>
                          {line != null && (
                            <>
                              {' '}
                              <span className="ro-course-row-line">{line}</span>
                            </>
                          )}
                        </span>
                        {on && <Glyph name="tick" size={17} weight={2.6} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
      {asked != null && askedHolder != null && (
        <div className="ro-move" role="group" aria-labelledby="ro-move-ask">
          <p id="ro-move-ask" className="ro-ask-words">
            {RW.moveAsk(asked.name, askedHolder.title)}
          </p>
          <p className="desk-help">{RW.moveLine(askedHolder.title)}</p>
          <div className="ro-ask-acts">
            <button
              id="ro-move-cancel"
              type="button"
              className="desk-text is-wraps"
              onClick={onCancelMove}
            >
              {RW.keepOn(askedHolder.title)}
            </button>
            <button type="button" className="gs-pill is-secondary" onClick={onMove}>
              {RW.moveIt}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Where focus goes once the lowest notice is dismissed: the first table's name, or the empty card's (sc-128238). */
const AFTER_NOTICES = 'ro-after-notices';

function afterNotices(): HTMLElement | null {
  const picker = document.getElementById('ro-picker');
  if (picker != null && picker.getClientRects().length > 0) return picker;
  return document.querySelector<HTMLElement>('#ro-tables h2');
}

/** A failed Dismiss's line, keyed by its press so each failure is read once (sc-134826). */
type Line = NotDismissed & { press: number };

const noticeId = (title: string) => `ro-unlinked-${title.replace(/\W+/g, '-').toLowerCase()}`;

const FAILED_IDS: Record<Failure, string> = {
  save: 'ro-failed',
  delete: 'ro-failed',
  undo: 'ro-unsaid',
  gone: 'ro-gone',
};

function Broken() {
  return (
    <span className="ro-ring" aria-hidden="true">
      <Glyph name="clear" size={14} weight={2.6} />
    </span>
  );
}

function Optional() {
  return <span className="gs-optional">{RW.optional}</span>;
}

function TextField({
  id,
  label,
  value,
  error,
  help,
  optional = false,
  numeric = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error?: string | undefined;
  help?: string | undefined;
  optional?: boolean;
  numeric?: boolean;
  onChange: (value: string) => void;
}) {
  const told = [help == null ? null : `${id}-help`, error == null ? null : `${id}-error`]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label gs-label">
        {label}
        {optional && <Optional />}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          id={id}
          type="text"
          inputMode={numeric ? 'numeric' : undefined}
          value={value}
          autoComplete="off"
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(change) => onChange(change.target.value)}
        />
      </div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {error != null && <Wrong id={`${id}-error`}>{error}</Wrong>}
    </div>
  );
}

function Switch({
  id,
  label,
  line,
  on,
  onChange,
}: {
  id: string;
  label: string;
  line: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="ro-switch-row">
      <div className="ro-switch-words">
        <span id={`${id}-label`} className="desk-label">
          {label}
        </span>
        <span id={`${id}-line`} className="desk-help">
          {line}
        </span>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        className="dc-switch ro-switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-line`}
        onClick={() => onChange(!on)}
      >
        <span className="dc-switch-track" aria-hidden="true">
          <span className="dc-switch-knob" />
        </span>
      </button>
    </div>
  );
}

function withOffline(step: MoveStep, offline: boolean): MoveStep {
  return step.kind === 'changes' && offline ? { ...step, offline } : step;
}
