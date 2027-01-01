import {
  ApiError,
  type MeasurementSystem,
  type SeatingTable as Table,
  type OrganisationEvent,
  SEATING_LIMITS,
  SECTION_COLOURS,
  type Seating,
  type SeatingLayout,
  type SeatingPlan,
  type SeatingSection,
  type SeatingRow,
  type SeatingTable,
  type SeatingWithChosen,
  type SeatingMove,
  type SeatingMoved,
  type SeatingRestoredItem,
  type SeatingPlaceKind,
  type SectionColour,
  type SectionContents,
  type SingleSeat,
  type RoomFeature,
  type SeatingNote,
  type SeatingNoteKind,
  type SeatingNotes,
  type SeatingGuest,
  asSeatingNumbers,
  isSeatingNumbers,
  asSeating,
  type ColleagueRing,
  NOBODY_ELSE,
  type OwnChoice,
  type PresenceController,
  type PresenceState,
  plainTimers,
  presenceController,
  subscribersOn,
  colleaguesOf,
  realtimeTopic,
  ringsOf,
  subscribersTopic,
} from '@soirely/api-client';
import {
  ROOM_MAXIMUM_CM,
  ROOM_MINIMUM_CM,
  leastUsedColour,
  readRoomSide,
  holdingName,
  type FloorBox,
  insideRoom,
  isRoundShape,
  keyStep,
  listFormat,
  openFloorRows,
  rowExtent,
  shiftWithin,
  snapToGrid,
  visibleLength,
  withAssistSeats,
  bringsNewGuests,
  keepAccessRequests,
  withoutAccessRequests,
  placeNames,
  FLOOR_UNDO_MS,
} from '@soirely/domain';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { FromLayoutPanel, LayoutPreview, LayoutsPanel } from './SeatingLayouts.tsx';
import { keptKeys, keptLoad, useAnsweredAgain, useKeptAsShown } from '../../../tabKept.ts';
import { useDeskTop } from '../../../deskTop.ts';
import { config } from '../../../config.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask, CardStep, OnCard, Says, TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { meshFor } from '../../../mesh.ts';
import {
  LayersContext,
  focusLost,
  focusWhenFree,
  useDeskLayers,
  useHandOver,
} from '../../../layers.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { canOn, outsideOn, useSession } from '../../../session.ts';
import { steadyTicks } from '../../../steadyTicks.ts';
import { useFontsArrived } from '../../../fontsArrived.ts';
import {
  type Asking,
  BackHead,
  Field,
  Line,
  type Outside,
  type Panel,
  type Placed,
  type PlanApi,
  Refused,
  Said,
  Swatch,
  type TableNote,
} from './SeatingParts.tsx';
import {
  RowDrawing,
  RowPanel,
  SingleSeatDrawing,
  SingleSeatPanel,
  useAddRowAndSeat,
} from './SeatingRows.tsx';
import {
  AddTable,
  ChairPanel,
  type ChairTip,
  ChairTipDrawing,
  FreeTag,
  TableDrawing,
  TablePanel,
} from './SeatingTables.tsx';
import {
  HistoryButtons,
  KeysStrip,
  PlacingBars,
  SaveLine,
  SnapToGrid,
  TableHandles,
  Tip,
} from './SeatingArrange.tsx';
import {
  type FloorItem,
  type Handle,
  type Placement,
  type Placing,
  type SaveState,
  floorItems,
  footprintOf,
  itemName,
  overlappingIds,
  placementOf,
  pressedHandle,
  raceWords,
  withPlacements,
} from './seatingItems.ts';
import { coversAt, landingOn } from './seatingPlacing.ts';
import { type Point } from './seatingLanding.ts';
import { CHOOSE_BOTTOM, fitOf, intoView, roomAddAt, useCamera } from './seatingCamera.ts';
import {
  type TrayFilter,
  peopleIn,
  pickedParty,
  seatedAt,
  seatingName,
  peopleInParties,
  shownParties,
  waitingParties,
} from './seatingGuests.ts';
import { type SeatingView, TablesView, ViewSwitch } from './SeatingCards.tsx';
import { SeatingPrint } from './SeatingPrint.tsx';
import { ListView, SummaryLine } from './SeatingList.tsx';
import { useSeatingNumbers } from './seatingNumbers.ts';
import { floatBoxes, useTools } from './seatingTools.ts';
import { type CancelledPick, pickedPlace } from './seatingPickFocus.ts';
import { keptView, keepView } from './seatingViewKept.ts';
import { MoveAllPop, PlaceGuests, SeatChoicePop, SeatTray } from './SeatingSeat.tsx';
import { type Broken, brokenByPlace, brokenNotes, joining, needId } from './seatingNotes.ts';
import {
  GuestNotes,
  type NoteAdded,
  type NotesApi,
  NotesContext,
  NotesList,
  TraySwitch,
} from './SeatingNotes.tsx';
import { Presence } from './SeatingPresence.tsx';
import { ownChoiceOf, PillsContext, RingsContext } from './seatingRings.ts';
import { nameBox, placePills, ringStacks } from './seatingPills.ts';
import {
  type Fold,
  type GridDraft,
  type SelectionSteps,
  type StepBar,
  ChooseBar,
  DeleteItemsAsk,
  focusField,
  RulesStrip,
  SelectionPanel,
  StepLine,
} from './SeatingSelection.tsx';
import { ShareTables } from './SeatingShare.tsx';
import { type AutoSeatActs, AutoSeatBlock } from './AutoSeat.tsx';
import { SeatFromListEntry } from './SeatFromListParts.tsx';
import { type SavedList, forgetSavedList, listClosed, savedListOf } from './seatFromListArrival.ts';
import { staysOf, undoneWords } from './seatFromListWords.ts';
import { changedWords, inProposal, readyWords, seatedWords as seatedProposal } from './autoSeat.ts';
import { AddToRoom, FeatureLayer, FeaturePanel } from './RoomFeatures.tsx';
import { ProposedRoom } from './ProposedRoom.tsx';
import { questionField } from './useFloorPlan.ts';
import { featureName, notASeatWords } from './roomFeatures.ts';
import {
  COLUMNS_MAX,
  boxOf,
  gridOf,
  inReadingOrder,
  onlyTables,
  outlinesOf,
  readGap,
  readWhole,
  rectOf,
  restoredSeated,
  restoredWith,
  seatingIn,
  touchedBy,
} from './seatingSelection.ts';
import {
  type Act,
  type History,
  type Prepared,
  type Made,
  type PlaceChange,
  type RoomStep,
  type Skip,
  type Way,
  NO_HISTORY,
  dropped,
  madeBack,
  placeStep,
  prepared,
  recorded,
  saw,
  shownBy,
  stepped,
} from './floorHistory.ts';
import {
  type KeptStep,
  afterKeptSave,
  forgetKept,
  forgetStep,
  keepStep,
  keptSteps,
  updateKeptSteps,
  withoutConfirmedSaves,
} from './floorKept.ts';
import {
  CHAIRS_FROM_SCALE,
  SMALL_MAP_FROM_SCALE,
  f,
  percentOf,
  sectionOf,
  turned,
} from './seatingDraw.ts';
import { freeTags, freeTagWords } from './seatingFreeTags.ts';
import { CAPTION_FONT, captionWidth, roomCaption } from './seatingCaption.ts';
import { CHIP_FONT } from './featureChip.ts';
import { lengthField, lengthWords, tableSizeWords } from './seatingUnits.ts';
import { MovedHere } from './MovedHere.tsx';
import { AssistBanner } from './SeatAssist.tsx';
import {
  type SeatingBridge,
  shareBridge,
  sharePlan,
  shareSystem,
  useAssistantShared,
} from './assistantShared.ts';
import '../../../components/SettingsParts.css';
import '../../../components/desk.css';
import './seating.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; seating: Seating };

const PLAN_FONTS = [CAPTION_FONT, CHIP_FONT];
const PIECES = [1, 2, 3, 4, 5, 6];
const RETRY_MS = 5_000;
const RENEW_BEFORE_MS = 60_000;
const PAN_FROM_PX = 4;
const STEP_TRIES = 3;
const STEP_RETRY_MS = 1_000;
const SIZE_STEP_CM = 10;
const FLOAT_MARGINS = 3 * 12;
/** Taller than one row of the save line, Undo and Redo, and Print. */
const ONE_TOOL_ROW = 60;
const ITEM_ATTRIBUTES = ['data-table', 'data-row', 'data-seat'];
const ITEM = ITEM_ATTRIBUTES.map((attribute) => `[${attribute}]`).join(', ');

type Drag =
  | {
      kind: 'move';
      lead: string;
      from: [number, number];
      origins: FloorItem[];
      moved: boolean;
      pointer: number;
      last: Placement[];
    }
  | { kind: 'resize'; table: Table; handle: Handle; pointer: number; last: Placement | null };
const WHEEL_ZOOM = 300;

interface LiveHandlers {
  onSeating: (seating: Seating) => void;
  onNumbers: (raw: unknown) => void;
  onGap: () => void;
  /** Someone added, replaced or removed a seating note; told only to editors (sc-1364). */
  onNotes: () => void;
}

function savedVersion(id: string, plan: SeatingPlan | null): number | null {
  if (plan == null) return null;
  return (
    (
      floorItems(plan).find((item) => item.one.id === id)?.one ??
      plan.features.find((one) => one.id === id)
    )?.version ?? null
  );
}

/** The room as the API holds it, published to every page open on it (sc-3998), carrying who else has it open and what its editors have chosen to the plan's presence (sc-4719). */
function useLiveSeating(
  eventId: string,
  editor: boolean,
  presence: RefObject<PresenceController | null>,
  handlers: LiveHandlers,
) {
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const hub = config().mercureUrl;
    if (hub === '') return;

    const topic = realtimeTopic('EventSeating', eventId);
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const connect = async (): Promise<void> => {
      let subscription;
      try {
        subscription = await api.seatingSubscription(eventId);
      } catch {
        presence.current?.lost();
        if (!stopped) timer = setTimeout(() => void connect(), RETRY_MS);
        return;
      }
      if (stopped) return;

      const url = new URL(hub);
      url.searchParams.append('topic', topic);
      url.searchParams.append('topic', realtimeTopic('EventSeatingChoices', eventId));
      if (editor) url.searchParams.append('topic', realtimeTopic('EventSeatingNotes', eventId));
      url.searchParams.append('topic', subscribersTopic(topic));
      url.searchParams.append('authorization', subscription.token);
      const token = subscription.token;

      source?.close();
      source = new EventSource(url);
      presence.current?.connecting(dropped);
      const opened = source;
      source.onopen = () => {
        presence.current?.opened({
          list: () => subscribersOn(hub, topic, token),
          reconnect: dropped,
        });
        latest.current.onGap();
      };
      source.onmessage = (message: MessageEvent<string>) => {
        let data: unknown = null;
        try {
          data = JSON.parse(message.data);
        } catch {
          data = null;
        }
        if (presence.current?.heard(data) === true) return;
        if (isSeatingNumbers(data)) return latest.current.onNumbers(data);
        if (typeof data === 'object' && data != null && 'notes' in data && data.notes === 'changed')
          return latest.current.onNotes();
        const seating = asSeating(data);
        if (seating == null) latest.current.onGap();
        else latest.current.onSeating(seating);
      };
      source.onerror = () => {
        if (stopped || source !== opened) return;
        dropped();
      };

      const lapses = Date.parse(subscription.expiresAt) - Date.now() - RENEW_BEFORE_MS;
      clearTimeout(timer);
      timer = setTimeout(() => void connect(), Math.max(lapses, RETRY_MS));
    };

    /** Closed rather than left to the browser's retry, which would present a token that may have lapsed with the reader's access. */
    const dropped = (): void => {
      presence.current?.lost();
      source?.close();
      source = null;
      clearTimeout(timer);
      timer = setTimeout(() => void connect(), RETRY_MS);
    };

    void connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      source?.close();
    };
  }, [eventId, editor, presence]);
}

/** The seating notes, for someone with Manage seating alone: null for anyone else, and until the first read answers (sc-1364). */
function useNotesBook(eventId: string, editor: boolean, attempt: number) {
  const [book, setBook] = useState<SeatingNotes | null>(null);

  useEffect(() => {
    if (!editor) return;
    let current = true;

    api.seatingNotes(eventId).then(
      (read) => current && setBook(read),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [eventId, editor, attempt]);

  return [editor ? book : null, setBook] as const;
}

/** Who else has the plan open, and telling them what you have chosen; its beat and watch run on steady ticks, so a hidden tab still says it is here. */
function usePresence(event: OrganisationEvent) {
  const { t } = useTranslation();
  const me = useSession().userId;
  const editor = canOn(event, 'seating.manage');
  const [presence, setPresence] = useState<PresenceState>(NOBODY_ELSE);
  const words = useRef(t);

  useEffect(() => {
    words.current = t;
  });

  const controller = useRef<PresenceController | null>(null);
  const kept = useRef<{
    eventId: string;
    chosen: OwnChoice | null;
    since: string | null;
  } | null>(null);

  useEffect(() => {
    const made = presenceController({
      eventId: event.id,
      me,
      editor,
      chosen: kept.current?.eventId === event.id ? kept.current.chosen : null,
      since: kept.current?.eventId === event.id ? kept.current.since : null,
      choose: (chosen, since) => api.chooseOnPlan(event.id, chosen, since),
      sayHere: () => api.sayHereOnPlan(event.id),
      say: (key, name) => words.current(`seating.${key}`, { name }),
      timers: { every: steadyTicks, after: plainTimers.after },
      update: setPresence,
    });
    controller.current = made;
    const stop = made.start();
    return () => {
      stop();
      kept.current = { eventId: event.id, chosen: made.chosen(), since: made.since() };
      if (controller.current === made) controller.current = null;
    };
  }, [event.id, me, editor]);

  const tell = useCallback((chosen: OwnChoice | null) => controller.current?.tell(chosen), []);

  return {
    controller,
    tell,
    people: colleaguesOf(presence, me),
    rings: ringsOf(presence, me, currentLocale()),
    lost: presence.connection === 'lost',
    spoken: presence.spoken,
  };
}

const LOADING_ROOM = { w: 2400, l: 1800 } as const;
const LOADING_TABLES = [
  [420, 620],
  [810, 620],
  [1200, 620],
  [1590, 620],
  [1980, 620],
  [420, 1020],
  [810, 1020],
  [1200, 1020],
  [1980, 1020],
] as const;

function LoadingRoom({ label }: { label: string }) {
  const [placeCanvas, size] = useCanvasSize();
  const { s, ox, oy } = fitOf(size.w, size.h, LOADING_ROOM);

  return (
    <div className="st-canvas" ref={placeCanvas} role="status" aria-label={label}>
      <svg
        className="st-room"
        width={size.w}
        height={size.h}
        viewBox={`0 0 ${size.w} ${size.h}`}
        aria-hidden="true"
      >
        <rect
          className="st-skeleton-room"
          x={f(ox)}
          y={f(oy)}
          width={f(LOADING_ROOM.w * s)}
          height={f(LOADING_ROOM.l * s)}
          rx="4"
        />
        {LOADING_TABLES.map(([x, y]) => (
          <rect
            key={`${x}-${y}`}
            className="st-skeleton-block"
            x={f(ox + x * s - 25)}
            y={f(oy + y * s - 25)}
            width="50"
            height="50"
            rx="25"
          />
        ))}
      </svg>
    </div>
  );
}

function measureCover(
  node: HTMLDivElement,
  setCover: (next: (now: FloorBox | null) => FloorBox | null) => void,
): void {
  const room = node.parentElement?.getBoundingClientRect();
  const box = node.getBoundingClientRect();
  const next =
    room == null || box.height === 0
      ? null
      : {
          x0: box.left - room.left,
          y0: box.top - room.top,
          x1: box.right - room.left,
          y1: box.bottom - room.top,
        };

  setCover((now) =>
    now != null &&
    next != null &&
    now.x0 === next.x0 &&
    now.y0 === next.y0 &&
    now.x1 === next.x1 &&
    now.y1 === next.y1
      ? now
      : next,
  );
}

/** Where the bar floating over the room covers it, in the room's own pixels, so a chair's label can keep clear of it (sc-5030). */
function useCover(): [(node: HTMLDivElement | null) => void, FloorBox | null] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [cover, setCover] = useState<FloorBox | null>(null);

  // A class change moves the bar without resizing it, so no observer sees it: measure after every render.
  useLayoutEffect(() => {
    if (node != null) measureCover(node, setCover);
  });

  useLayoutEffect(() => {
    if (node == null || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => measureCover(node, setCover));

    watch.observe(node);
    if (node.parentElement != null) watch.observe(node.parentElement);
    return () => watch.disconnect();
  }, [node]);

  return [setNode, cover];
}

function measureChooseBottom(node: HTMLDivElement, setBottom: (bottom: number) => void): void {
  const canvas = node.closest('.st-canvas')?.getBoundingClientRect();
  const box = node.getBoundingClientRect();

  if (canvas != null && box.height > 0) setBottom(Math.round(box.bottom - canvas.top));
}

/** The select bar's bottom in the canvas, kept while the bar is away so the opening view does not jump (sc-115089), and while `held`: a change being saved or tried again, whose longer words can step the bar down for a moment. */
function useChooseBottom(held: boolean): [(node: HTMLDivElement | null) => void, number | null] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [bottom, setBottom] = useState<number | null>(null);

  // The tools above can move the bar without resizing it, so no observer sees it: measure after every render (sc-218861).
  useLayoutEffect(() => {
    if (node != null && !held) measureChooseBottom(node, setBottom);
  });

  useLayoutEffect(() => {
    if (node == null || held || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => measureChooseBottom(node, setBottom));

    watch.observe(node);
    return () => watch.disconnect();
  }, [node, held]);

  return [setNode, bottom];
}

function useCanvasSize(): [(node: HTMLDivElement | null) => void, { w: number; h: number }] {
  const [size, setSize] = useState({ w: 718, h: 719 });
  const observer = useRef<ResizeObserver | null>(null);
  const place = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (node == null || typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(([entry]) => {
      if (entry == null) return;
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.current.observe(node);
  }, []);

  return [place, size];
}

export function SeatingArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [fromLayout, setFromLayout] = useState(false);
  const answeredAgain = useAnsweredAgain();
  /** Counted where each seating arrives, not when it renders: a held move's answer can land before a push's render (sc-122138). */
  const arrived = useRef(0);
  const take = (seating: Seating) => {
    arrived.current += 1;
    setLoad({ kind: 'loaded', seating });
  };

  usePageTitle(pageTitle(t, [t('seating.area'), event.name]));

  useEffect(() => {
    let current = true;
    const found = arrived.current;

    keptLoad(keptKeys.seating(event.id), api.seating(event.id)).then(
      (seating) => {
        if (!current) return;
        if (arrived.current !== found) {
          setAttempt((n) => n + 1);
          return;
        }
        arrived.current += 1;
        setLoad({ kind: 'loaded', seating });
      },
      () => current && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain]);

  useKeptAsShown(keptKeys.seating(event.id), load.kind === 'loaded' ? load.seating : null);

  const presence = usePresence(event);

  const [numbers, takeNumbers] = useSeatingNumbers(event.id, attempt);

  const editor = canOn(event, 'seating.manage');
  const readsAccessRequests = editor && canOn(event, 'guests.manage');
  const [notes, setNotes] = useNotesBook(event.id, editor, attempt);

  const comingSeen = useRef<number | null>(null);
  const comingNow = numbers?.people.coming ?? null;
  useEffect(() => {
    if (comingNow != null) comingSeen.current = comingNow;
  }, [comingNow]);

  useLiveSeating(event.id, editor, presence.controller, {
    onSeating: (seating) => {
      arrived.current += 1;
      setLoad((was) => ({
        kind: 'loaded',
        seating: keepAccessRequests(seating, was.kind === 'loaded' ? was.seating : null),
      }));
      const shown = load.kind === 'loaded' ? load.seating : null;
      if (readsAccessRequests && bringsNewGuests(seating, shown)) setAttempt((n) => n + 1);
    },
    onNumbers: (raw) => {
      takeNumbers(raw);
      const now = asSeatingNumbers(raw);
      if (now == null) return;
      const before = comingSeen.current;
      comingSeen.current = now.people.coming;
      if (before != null && before !== now.people.coming) setAttempt((n) => n + 1);
    },
    onGap: () => setAttempt((n) => n + 1),
    onNotes: () => void api.seatingNotes(event.id).then(setNotes, () => undefined),
  });

  const band = (summary: ReactNode) => (
    <header className="st-top">
      <nav className="st-crumb" aria-label={t('seating.crumb')}>
        <ol>
          <li>
            <Link to="/app/events">{t('seating.events')}</Link>
          </li>
          <li className="st-crumb-event">
            <Glyph name="chevron" size={14} weight={2.3} />
            <Link to={`/app/events/${encodeURIComponent(event.id)}`}>
              <span className="st-crumb-name">{event.name}</span>
            </Link>
          </li>
          <li aria-current="page">
            <Glyph name="chevron" size={14} weight={2.3} />
            <h1 tabIndex={-1}>{t('seating.area')}</h1>
          </li>
        </ol>
      </nav>
      {summary}
      <Presence people={presence.people} lost={presence.lost} spoken={presence.spoken} />
      {desk.bell}
    </header>
  );
  const crumb = (
    <>
      {band(null)}
      <MovedHere />
    </>
  );

  if (load.kind === 'loading')
    return (
      <div className="desk st">
        {crumb}
        <div className="st-main">
          <LoadingRoom label={t('seating.loading')} />
          <div className="st-panel is-skeleton" aria-hidden="true">
            {[44, 24, 18, 44, 24, 52, 52, 52, 52].map((h, index) => (
              <span key={index} className={`st-sunk is-${h} n${index}`} />
            ))}
          </div>
        </div>
      </div>
    );

  if (load.kind === 'failed')
    return (
      <div className="desk st">
        {crumb}
        <div className="st-main">
          <div className="st-canvas is-failed">
            <div className="st-failed" role="alert">
              <Glyph name="cloudOff" size={32} weight={1.9} />
              <h2>{t('seating.failed')}</h2>
              <p>{t('seating.failedLine')}</p>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setLoad({ kind: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('seating.tryAgain')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );

  return (
    <div className="desk st">
      {load.seating.plan != null && !fromLayout ? (
        <>
          {band(<SummaryLine numbers={numbers} />)}
          <MovedHere />
        </>
      ) : (
        crumb
      )}
      <Plan
        event={event}
        seating={load.seating}
        onSeating={take}
        arrived={() => arrived.current}
        reload={() => setAttempt((n) => n + 1)}
        rings={presence.rings}
        onChosen={presence.tell}
        notes={notes}
        onNotes={setNotes}
        onFromLayout={setFromLayout}
      />
    </div>
  );
}

function Plan({
  event,
  seating: given,
  onSeating: lift,
  arrived,
  reload,
  rings,
  onChosen,
  notes: book,
  onNotes,
  onFromLayout,
}: {
  event: OrganisationEvent;
  seating: Seating;
  onSeating: (seating: Seating) => void;
  arrived: () => number;
  reload: () => void;
  rings: Record<string, ColleagueRing[]>;
  onChosen: (chosen: OwnChoice | null) => void;
  notes: SeatingNotes | null;
  onNotes: (notes: SeatingNotes) => void;
  onFromLayout: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  /** The plan as Move everyone to… found it, drawn until its answer or the person's own next change: the live push lands first and would take its opener away before Undo is there to take focus (sc-109521). */
  const [heldSeating, setHeldSeating] = useState<Seating | null>(null);
  const seating = heldSeating ?? given;
  const onSeating = (next: Seating) => {
    setHeldSeating(null);
    lift(next);
  };
  useFontsArrived(PLAN_FONTS);
  const { layers, covered, setHost } = useDeskLayers();
  const [panel, setPanel] = useState<Panel | null>(null);
  const opener = useRef<string | null>(null);
  const newest = useRef(seating.plan);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pressedStep = useRef(0);
  const runningStep = useRef(0);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState<TableNote | null>(null);
  const [sectionsRefused, setSectionsRefused] = useState(false);
  const [reloads, setReloads] = useState(0);
  const [outside, setOutside] = useState<Outside | null>(null);
  const [placeCanvas, size] = useCanvasSize();
  const [start, setStart] = useState({ name: '', width: '', length: '' });
  const fromLayout = panel?.kind === 'fromLayout';
  const readsAccessRequests = canOn(event, 'seating.manage') && canOn(event, 'guests.manage');
  const plan = useMemo(
    () =>
      fromLayout ? null : readsAccessRequests ? seating.plan : withoutAccessRequests(seating.plan),
    [fromLayout, readsAccessRequests, seating.plan],
  );
  useEffect(() => onFromLayout(fromLayout), [fromLayout, onFromLayout]);
  const system = seating.measurementSystem;
  const readOnly = !canOn(event, 'seating.manage');
  const session = useSession();
  const userId = session.userId;
  const [sitting] = useState(stepToken);
  const fromOutside = outsideOn(session, event.id) != null;
  const [kept, setKept] = useState<KeptStep[]>(() => (readOnly ? [] : keptSteps(event.id, userId)));
  const [checkingKept, setCheckingKept] = useState(() => kept.some((step) => step.sitting != null));
  const [restoringKept, setRestoringKept] = useState(false);
  useEffect(() => {
    if (readOnly) forgetKept(event.id, userId);
  }, [readOnly, event.id, userId]);
  const [seatingView, setSeatingView] = useState<SeatingView>(keptView);
  /** Until Restore or Discard is chosen, the plan's items are held (sc-5029). */
  const held = !readOnly && kept.length > 0 && plan != null && seatingView === 'plan';
  const locked = readOnly || held;
  const layouts = !readOnly && !fromOutside;
  const locale = currentLocale();
  const [save, setSave] = useState<SaveState>('saved');
  const [placeChoose, chooseBottom] = useChooseBottom(save === 'saving' || save === 'retrying');
  const empty =
    plan == null || plan.counts.tables + plan.counts.rows + plan.counts.singleSeats === 0;
  const [crowded, setCrowded] = useState(false);
  const [roomAddUp, setRoomAddUp] = useState(false);
  const reserveChooseSpace = !readOnly && !empty;
  const camera = useCamera(
    event.id,
    plan == null ? null : { w: plan.widthCm, l: plan.lengthCm },
    size,
    reserveChooseSpace ? (chooseBottom ?? CHOOSE_BOTTOM) : null,
    locked ? null : roomAddAt(roomAddUp, crowded),
  );
  const canvasNode = useRef<HTMLDivElement | null>(null);
  const [placeTools, tools] = useTools();
  const placeCanvasNode = useCallback(
    (node: HTMLDivElement | null) => {
      canvasNode.current = node;
      placeCanvas(node);
      placeTools(node);
    },
    [placeCanvas, placeTools],
  );
  const [placeFloat, cover] = useCover();
  const [placeBanner, bannerBox] = useCover();
  const press = useRef<{
    from: [number, number];
    moved: boolean;
    fingers: boolean;
    pointer: number;
  } | null>(null);
  const panned = useRef(false);
  const [several, setSeveral] = useState<string[]>([]);
  const [placements, setPlacements] = useState<Record<string, Placement>>({});
  const [snap, setSnap] = useState(true);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [another, setAnother] = useState(true);
  /** Where the pointer is over the plan while placing, in the canvas's own pixels. */
  const [pointed, setPointed] = useState<Point | null>(null);
  /** Placed by a click and not yet in the plan: the next one keeps clear of them. */
  const [landed, setLanded] = useState<FloorItem[]>([]);
  const pressPlaced = useRef(false);
  const [tip, setTip] = useState<{ id: string; words: string } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const [heard, setHeard] = useState('');
  const unsaved = useRef<UnsavedStep | null>(null);
  const queued = useRef<Record<string, Placement>>({});
  const waitingToSave = useRef(new Set<string>());
  const sentFor = useRef<Map<string, number> | null>(null);
  const [histShown, setHistShown] = useState<{ of: string | null; h: History }>({
    of: null,
    h: NO_HISTORY,
  });
  const hist = useRef(histShown);
  const histNow = () =>
    hist.current.of === (newest.current?.id ?? null) ? hist.current.h : NO_HISTORY;
  const setHist = (h: History) => {
    hist.current = { of: newest.current?.id ?? null, h };
    setHistShown(hist.current);
  };
  const stepping = useRef(false);
  /** Any change of the host's ends what Redo held; a colleague's does not (sc-5029). */
  const hostSeated = (now: Seating) => {
    onSeating(now);
    setHist({ ...histNow(), future: [] });
  };
  const ownSteps = useRef(new Map<string, number>());
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);
  const { card: assistCard, floor: floorCard } = useAssistantShared(event.id);
  const assisted = useMemo(
    () => (plan == null ? null : withAssistSeats(plan, assistCard)),
    [plan, assistCard],
  );
  const shown = useMemo(
    () => (assisted == null ? null : withPlacements(assisted, placements)),
    [assisted, placements],
  );
  const { s: scale, ox: left, oy: top } = camera;
  const landingFor = useMemo(
    () =>
      placing == null || shown == null || locked
        ? null
        : landingOn({
            t,
            placing,
            items: [...floorItems(shown), ...landed],
            plan: shown,
            system,
            snap,
            s: scale,
            view: { ox: left, oy: top, w: size.w, h: size.h, tools },
          }),
    [t, placing, shown, locked, landed, system, snap, scale, left, top, size.w, size.h, tools],
  );
  const overlaps = shown == null ? new Set<string>() : overlappingIds(shown);
  const where = useRef({ s: 1, ox: 0, oy: 0, snap: true });
  const [adding, setAdding] = useState(false);
  const [kindMenu, setKindMenu] = useState(false);
  const [fold, setFold] = useState<Fold | null>(null);
  const [grid, setGrid] = useState<GridDraft>({ columns: '3', gap: '1' });
  const navigate = useNavigate();
  const location = useLocation();
  const [savedList] = useState(() => (readOnly ? null : savedListOf(event.id)));
  const [fromList] = useState(() => savedList != null || listClosed(location.state));
  const undoSaved = useRef<(list: SavedList) => unknown>(() => undefined);
  const [bar, setBar] = useState<StepBar | null>(() =>
    savedList == null
      ? null
      : {
          tone: 'undo',
          words: savedList.words,
          long: true,
          undo: () => undoSaved.current(savedList),
        },
  );
  useEffect(() => {
    if (!fromList) return;
    forgetSavedList();
    focusWhenFree(() =>
      document.querySelector<HTMLElement>(
        savedList == null ? '[data-focus="list-entry"]' : '.st-bar [data-said="bar"]',
      ),
    );
  }, [fromList, savedList]);
  const shownHist = histShown.of === (given.plan?.id ?? null) ? histShown.h : NO_HISTORY;
  const canUndo =
    !locked &&
    (save === 'notSaved' || (bar?.undo != null && bar.room !== true) || shownHist.past.length > 0);
  const canRedo = !locked && shownHist.future.length > 0;
  const [picked, setPicked] = useState<SeatingLayout | null>(null);
  const handOver = useHandOver();
  /** The message whose Undo is saving, kept on screen with focus on its Undo until the answer (sc-109521). */
  const [heldBar, setHeldBar] = useState<StepBar | null>(null);
  const undoing = useRef(false);
  useEffect(() => {
    const gone = bar?.gone;

    if (gone == null) return;
    const out = setTimeout(() => {
      const held = document.activeElement?.closest('.st-bar') != null;

      setBar((was) => (was === bar ? null : was));
      if (held) handOver(questionField);
    }, FLOOR_UNDO_MS);

    return () => {
      clearTimeout(out);
      if (!undoing.current) gone();
    };
  }, [bar, handOver]);
  /** An act in the List, or Move everyone to… on any view, hands focus to its message's Undo, or to the message when it refuses (sc-108939, sc-109521). */
  const barTakesFocus = useRef(false);
  useLayoutEffect(() => {
    if (bar == null || !barTakesFocus.current) return;
    barTakesFocus.current = false;
    (
      document.querySelector<HTMLElement>('.st-bar [data-act="undo"]') ??
      document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')
    )?.focus();
  }, [bar]);
  /** An Undo that ends with no message to take focus, as when its save runs out of tries, hands it to the save line's Try again (sc-109521). */
  const undoEnded = useRef(false);
  useLayoutEffect(() => {
    if (heldBar != null || !undoEnded.current) return;
    undoEnded.current = false;
    if (!barTakesFocus.current) return;
    barTakesFocus.current = false;
    handOver(() => (focusLost() ? document.querySelector<HTMLElement>('.st-save button') : null), {
      committed: true,
    });
  }, [heldBar, handOver]);
  // The guest list's Change and Choose a seat open the plan with that guest picked (sc-4025).
  const [asked] = useState(() => new URLSearchParams(window.location.search).get('guest'));
  const [tab, setTab] = useState<'arrange' | 'seat'>(
    (asked == null && !fromList) || readOnly ? 'arrange' : 'seat',
  );
  const [pickedGuest, setPickedGuest] = useState<string | null>(asked);
  const [pointedAt, setPointedAt] = useState<string | null>(null);
  const [choice, setChoice] = useState<SeatChoice | null>(null);
  const choiceFrom = useRef<Element | null>(null);
  /** Where the product last put focus, so the plan pans to it as it does for Tab (sc-115743). */
  const placed = useRef<Element | null>(null);
  const placeFocus = (to: () => HTMLElement | SVGElement | null) =>
    focusWhenFree(() => {
      const at = to();

      placed.current = at;
      return at;
    });
  const [focusBack, setFocusBack] = useState<{ from: SVGElement; at: string } | null>(null);
  const [chairTip, setChairTip] = useState<{ pick: string; tip: ChairTip } | null>(null);
  const [moveFrom, setMoveFrom] = useState<string | null>(null);
  /** A Move everyone to… still saving: its opener holds focus and opens nothing until the answer (sc-109521). */
  const movingAll = useRef(false);
  const openMoveAll = (item: FloorItem) => {
    if (!movingAll.current) setMoveFrom(item.one.id);
  };
  const [rowDown, setRowDown] = useState(false);
  const [toolsWrapped, setToolsWrapped] = useState(false);

  useLayoutEffect(() => {
    const views = canvasNode.current?.querySelector<HTMLElement>('.st-views');
    const right = canvasNode.current?.querySelector<HTMLElement>('.st-top-right');

    setRowDown(
      views != null &&
        right != null &&
        views.getBoundingClientRect().width + right.getBoundingClientRect().width + FLOAT_MARGINS >
          size.w,
    );
    setToolsWrapped(right != null && right.getBoundingClientRect().height > ONE_TOOL_ROW);
  }, [size.w, save, seatingView, readOnly, plan, t]);

  // `tools` changes when a label's own width does: another language, or its font arriving.
  useLayoutEffect(() => {
    const add = canvasNode.current?.querySelector<HTMLElement>('.rf-add')?.getBoundingClientRect();
    const zoom = canvasNode.current
      ?.querySelector<HTMLElement>('.st-zoom')
      ?.getBoundingClientRect();

    if (add == null && placing != null) return;
    setRoomAddUp(
      add != null &&
        zoom != null &&
        zoom.height > ONE_TOOL_ROW &&
        add.width + zoom.width + FLOAT_MARGINS > size.w,
    );
  }, [size.w, seatingView, placing, locked, plan, tools, t]);

  const [cardSection, setCardSection] = useState<string | null>(null);
  const [notesShown, setNotesShown] = useState<'without' | 'notes'>('without');
  const [notesGuest, setNotesGuest] = useState<string | null>(null);
  /** A Notes entry chosen: its table or tables, chosen and centred once the press has rendered. */
  const [showingNote, setShowingNote] = useState<Broken | null>(null);
  const notesPlan = plan == null || book == null ? null : plan;
  const reading = useMemo(() => ({ system, locale }), [system, locale]);
  const brokenAt = useMemo(
    () => (notesPlan == null || book == null ? null : brokenByPlace(t, notesPlan, book, reading)),
    [t, notesPlan, book, reading],
  );
  const brokenIds = useMemo(
    () =>
      notesPlan == null || book == null
        ? null
        : brokenNotes(t, notesPlan, book, reading).map((one) => one.id),
    [t, notesPlan, book, reading],
  );
  const brokenBefore = useRef<string[] | null>(null);

  useEffect(() => {
    const was = brokenBefore.current;

    brokenBefore.current = brokenIds;
    if (was == null || brokenIds == null || book == null) return;
    const held = (id: string) =>
      book.notes.some((note) => note.id === id) ||
      book.guests.some((guest) => guest.access.some((need) => needId(need, guest.id) === id));
    const mended = was.filter((id) => !brokenIds.includes(id) && held(id)).length;
    const broke = brokenIds.filter((id) => !was.includes(id)).length;
    const words = [
      mended > 0 ? t('seating.notesMended', { count: mended }) : null,
      broke > 0 ? t('seating.notesNewlyBroken', { count: broke }) : null,
    ].filter(Boolean);

    if (words.length > 0) setHeard(words.join(' '));
  }, [brokenIds, book, t]);
  const [tray, setTray] = useState<TrayFilter>({ unsure: false, search: '', groups: [] });
  const party = plan == null || locked ? null : pickedParty(plan, pickedGuest);
  const dropChoice = () => {
    choiceFrom.current = null;
    setChoice(null);
  };
  const closeChoice = () => {
    const back = choiceFrom.current;
    const at = choice == null ? null : `.st-room [${choice.attribute}="${choice.id}"]`;

    dropChoice();
    placeFocus(() =>
      back instanceof SVGElement && back.closest('.st-room') != null
        ? back
        : at == null
          ? null
          : document.querySelector<SVGElement>(at),
    );
  };
  const movingFrom = party?.lead.seat ?? null;
  /** A chair that takes the keyboard but not the pointer is drawn only while a guest is picked, so focus on it waits for the render that drops the pick before choosing between it and its place. */
  const focusAfterPick = (from: Element | null, at: string | null) => {
    if (!(from instanceof SVGElement) || from.closest('.st-room') == null || at == null) return;
    setFocusBack({ from, at });
  };
  useEffect(() => {
    if (focusBack == null) return;
    focusWhenFree(() =>
      focusBack.from.isConnected
        ? focusBack.from
        : document.querySelector<SVGElement>(focusBack.at),
    );
  }, [focusBack]);
  const dropPick = () => {
    const from = document.activeElement;
    const place = from?.closest(ITEM);
    const attribute = ITEM_ATTRIBUTES.find((one) => place?.hasAttribute(one));

    if (place !== from && attribute != null)
      focusAfterPick(from, `.st-room [${attribute}="${place?.getAttribute(attribute)}"]`);
    clearPick();
  };
  const clearPick = () => {
    setChoice(null);
    setPickedGuest(null);
    setBar((was) => (was?.tone === 'undo' ? was : null));
  };
  const [cancelled, setCancelled] = useState<CancelledPick | null>(null);
  useEffect(() => {
    if (cancelled != null) placeFocus(() => pickedPlace(cancelled));
  }, [cancelled]);
  const [boxDrawn, setBoxDrawn] = useState<FloorBox | null>(null);
  const boxing = useRef<{
    from: [number, number];
    at: [number, number];
    base: string[];
    before: { panel: Panel | null; several: string[] };
    moved: boolean;
    pointer: number;
  } | null>(null);
  const spaceHeld = useRef(false);
  const spacePanned = useRef(false);
  const spaceOn = useRef<{ id: string; shift: boolean; chair?: number } | null>(null);
  const touches = useRef(new Set<number>());

  useEffect(() => {
    where.current = { s: camera.s, ox: camera.ox, oy: camera.oy, snap };
  });

  const gone =
    (panel?.kind === 'sectionEdit' && !plan?.sections.some((one) => one.id === panel.id)) ||
    ((panel?.kind === 'table' || panel?.kind === 'chair') &&
      !plan?.tables.some((one) => one.id === panel.id)) ||
    (panel?.kind === 'row' && !plan?.rows.some((one) => one.id === panel.id)) ||
    (panel?.kind === 'seat' && !plan?.singleSeats.some((one) => one.id === panel.id)) ||
    (panel?.kind === 'feature' && !plan?.features.some((one) => one.id === panel.id));
  const startsPlan = panel?.kind === 'start' || panel?.kind === 'fromLayout';
  const shownPanel = gone || (plan == null && !startsPlan) ? null : panel;
  const chosenItem =
    shownPanel?.kind === 'table' ||
    shownPanel?.kind === 'chair' ||
    shownPanel?.kind === 'row' ||
    shownPanel?.kind === 'seat'
      ? shownPanel.id
      : null;
  const chosenAttribute = shownPanel == null ? null : itemAttribute(shownPanel.kind);

  const single =
    chosenItem != null && shownPanel?.kind !== 'chair' && several.length < 2 ? [chosenItem] : [];
  const chosenIds = several.length > 1 ? several : single;
  const itemOf = (id: string, from: SeatingPlan | null = shown): FloorItem | null =>
    from == null ? null : (floorItems(from).find((item) => item.one.id === id) ?? null);
  const chosenItems = several.length > 1 ? several.flatMap((id) => itemOf(id) ?? []) : [];
  const ownLead = shownPanel?.kind === 'chair' ? null : (chosenIds[0] ?? null);
  const ownKind = ownLead == null ? null : (itemOf(ownLead)?.kind ?? null);
  const ownChoice = ownChoiceOf(
    shownPanel,
    ownLead == null || ownKind == null ? null : { id: ownLead, kind: ownKind },
  );
  const ownKey = JSON.stringify(ownChoice);
  const tellChosen = useEffectEvent(() => onChosen(ownChoice));

  useEffect(() => tellChosen(), [ownKey]);

  const dropRefusal = () => setBar((was) => (was?.tone === 'amber' ? null : was));
  const tell = (words: string) => setBar({ tone: 'undo', words });
  const open = (next: Panel | null, onItem = false) => {
    if (held && onItem) return;
    if (next == null) {
      const back = opener.current;
      const item = chosenAttribute == null ? null : `[${chosenAttribute}="${chosenItem}"]`;

      opener.current = null;
      focusWhenFree(
        () =>
          (item == null ? null : document.querySelector<SVGElement>(`.st-room ${item}`)) ??
          [
            ...document.querySelectorAll<HTMLElement | SVGElement>(
              '.st-panel button, .st-room [role="button"]',
            ),
          ].find((button) => back != null && nameOf(button) === back) ??
          document.querySelector('.st-top h1'),
      );
    } else {
      const active = document.activeElement;

      if (panel == null && (active instanceof HTMLElement || active instanceof SVGElement))
        opener.current = nameOf(active);
      const id = onItem && 'id' in next ? next.id : null;
      const attribute = id == null ? null : itemAttribute(next.kind);
      const item = attribute == null ? null : `.st-room [${attribute}="${id}"]`;

      focusWhenFree(() =>
        document.querySelector<HTMLElement | SVGElement>(item ?? '.st-panel [data-focus="title"]'),
      );
    }
    setPanel(next);
    setNotesGuest(null);
    setSeveral([]);
    setNotice(null);
    dropRefusal();
    setNote(null);
    setSectionsRefused(false);
    setOutside(null);
  };

  const choose = (next: Panel | null, many: string[] = []) => {
    setPanel(next);
    setSeveral(many);
    setNotice(null);
    dropRefusal();
    setOutside(null);
    setKindMenu(false);
  };

  /** Chooses these without moving the focus, as a box, Select all and the kind menu do. */
  const pick = (ids: string[]) => {
    const only = ids.length === 1 ? itemOf(ids[0]!, newest.current) : null;

    choose(only == null ? null : { kind: only.kind, id: only.one.id }, ids.length > 1 ? ids : []);
  };

  /** The guest's table is chosen first: an unchosen table's chairs are out of the keyboard's reach. */
  const cancelPick = () => {
    if (party == null) return;
    const seat = party.lead.seat;

    clearPick();
    if (seat != null && !chosenIds.includes(seat.id)) choose({ kind: seat.kind, id: seat.id });
    setCancelled({ guestId: party.lead.id, seat });
  };

  useEffect(() => {
    newest.current = given.plan;
  }, [given.plan]);

  const showConfirmedPlan = useEffectEvent((now: Seating) => {
    newest.current = now.plan;
    onSeating(now);
  });
  useEffect(() => {
    if (!held || !checkingKept) return;
    let active = true;
    const before = newest.current;

    void confirmKept(event.id, kept).then((confirmed) => {
      if (!active) return;
      if (confirmed != null && confirmed.saves.size > 0) {
        const remaining = (steps: readonly KeptStep[]) =>
          withoutConfirmedSaves(steps, confirmed.saves);
        updateKeptSteps(event.id, userId, remaining);
        setKept(remaining(kept));
        if (newest.current === before) showConfirmedPlan(confirmed.seating);
      }
      setCheckingKept(false);
    });

    return () => {
      active = false;
    };
  }, [checkingKept, event.id, held, kept, userId]);

  const hasRoom = plan != null;
  const { zoomTo, panBy, view, centreOn } = camera;

  const showNote = useEffectEvent((one: Broken) => {
    const [first] = one.places;

    if (first == null) return;
    pick(one.places.map((item) => item.one.id));
    centreOn(first.one.xCm, first.one.yCm);
    document
      .querySelector<HTMLElement>(`[data-card="${first.one.id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  });

  useEffect(() => {
    if (showingNote != null) showNote(showingNote);
  }, [showingNote]);

  useEffect(() => {
    const node = canvasNode.current;

    if (node == null || !hasRoom || seatingView !== 'plan') return;
    const wheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest('.st-pop.is-move-all') != null)
        return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const box = node.getBoundingClientRect();

        zoomTo(view.current.s * Math.exp(-event.deltaY / WHEEL_ZOOM), [
          event.clientX - box.left,
          event.clientY - box.top,
        ]);
      } else panBy(event.deltaX, event.deltaY);
    };

    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [hasRoom, seatingView, zoomTo, panBy, view]);

  const keepClear = useCallback(
    (target: Element) => {
      const node = canvasNode.current;

      if (node == null) return;
      const box = node.getBoundingClientRect();
      const at = target.getBoundingClientRect();

      const [dx, dy] = intoView(
        {
          x0: at.left - box.left,
          y0: at.top - box.top,
          x1: at.right - box.left,
          y1: at.bottom - box.top,
        },
        view.current.size.w,
        view.current.size.h,
        floatBoxes(node, ':scope > .st-float'),
      );

      if (dx !== 0 || dy !== 0) panBy(-dx, -dy);
    },
    [panBy, view],
  );

  const keyed = useRef<string | null>(null);
  const keysShown =
    keyboard && focusId != null && chosenIds.includes(focusId) && !locked && !adding;
  const focusedItem = useCallback((): Element | null => {
    const active = document.activeElement;

    return active != null &&
      canvasNode.current?.contains(active) === true &&
      active.matches('[data-table], [data-row], [data-seat]')
      ? active
      : null;
  }, []);

  useLayoutEffect(() => {
    const id = keyed.current;

    keyed.current = null;
    if (id == null) return;
    const target = focusedItem();

    if (target == null) return;
    if (['data-table', 'data-row', 'data-seat'].some((one) => target.getAttribute(one) === id))
      keepClear(target);
  });

  useLayoutEffect(() => {
    const target = keysShown ? focusedItem() : null;

    if (target != null) keepClear(target);
  }, [keysShown, focusedItem, keepClear]);

  const keyFocus = keyboard && focusId != null;

  useEffect(() => {
    const node = canvasNode.current;

    if (!keyFocus || node == null || typeof ResizeObserver === 'undefined') return;
    const tall = new WeakMap<Element, number>();
    let frame = 0;
    const clearSettled = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const target = focusedItem();

        if (target != null) keepClear(target);
      });
    };
    const grows = new ResizeObserver((entries) => {
      const grew = entries.some((entry) => {
        const was = tall.get(entry.target);
        const now = entry.target.getBoundingClientRect().height;

        tall.set(entry.target, now);
        return was != null && now > was;
      });

      if (grew) clearSettled();
    });
    const watch = () =>
      node.querySelectorAll(`:scope > ${BY_KEYS_BAR}`).forEach((bar) => grows.observe(bar));
    const shows = new MutationObserver((changes) => {
      watch();
      const shown = changes.some((change) =>
        [...change.addedNodes].some((one) => one instanceof Element && one.matches(BY_KEYS_BAR)),
      );

      if (shown) clearSettled();
    });

    watch();
    shows.observe(node, { childList: true });
    return () => {
      cancelAnimationFrame(frame);
      grows.disconnect();
      shows.disconnect();
    };
  }, [keyFocus, focusedItem, keepClear]);

  useEffect(() => {
    const node = canvasNode.current;

    if (node == null || !hasRoom) return;
    let byKey = false;
    /** Focus the product moved while the ring was hidden, panned to by the first key press that shows it (sc-115743). */
    let owed: Element | null = null;
    const key = (event: KeyboardEvent) => {
      byKey = event.key === 'Tab';
      const target = owed;

      if (target == null || byKey) return;
      window.setTimeout(() => {
        if (owed !== target || document.activeElement !== target) return;
        if (!target.matches(':focus-visible')) return;
        owed = null;
        keepClear(target);
      }, 0);
    };
    const point = () => {
      byKey = false;
      owed = null;
      placed.current = null;
    };
    const follow = (event: FocusEvent) => {
      const target = event.target;
      const byProduct = target != null && placed.current === target;

      placed.current = null;
      owed = null;
      if (!(target instanceof Element) || target.closest('.st-room') == null) return;
      if (byKey || (byProduct && target.matches(':focus-visible'))) keepClear(target);
      else if (byProduct) owed = target;
    };
    const leave = () => {
      owed = null;
    };

    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', point, true);
    node.addEventListener('focusin', follow);
    node.addEventListener('focusout', leave);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', point, true);
      node.removeEventListener('focusin', follow);
      node.removeEventListener('focusout', leave);
    };
  }, [hasRoom, keepClear]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const now = press.current;

      if (now == null || now.pointer !== event.pointerId) return;
      const dx = event.clientX - now.from[0];
      const dy = event.clientY - now.from[1];

      if (!now.moved && Math.hypot(dx, dy) < PAN_FROM_PX) return;
      if (!now.moved && spaceHeld.current) {
        spacePanned.current = true;
        const focused = document.activeElement;

        if (focused instanceof HTMLElement && focused.closest('.st-canvas svg') == null)
          focused.blur();
      }
      now.moved = true;
      now.from = [event.clientX, event.clientY];
      panBy(-dx, -dy);
    };
    const up = (event: PointerEvent) => {
      if (press.current?.pointer !== event.pointerId) return;
      panned.current = event.type === 'pointerup' && (press.current.moved || press.current.fingers);
      press.current = null;
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [panBy]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered) return;
    if (event.key === ' ' && plan != null && !typing(event.target) && !event.defaultPrevented) {
      spaceHeld.current = true;
      if (!control(event.target)) event.preventDefault();
    }
    if (
      (event.key === 'a' || event.key === 'A') &&
      (event.metaKey || event.ctrlKey) &&
      !typing(event.target) &&
      plan != null &&
      !locked &&
      placing == null &&
      asking == null
    ) {
      event.preventDefault();
      pick(floorItems(plan).map((item) => item.one.id));
      return;
    }
    if (event.key !== 'Escape') return;
    if (choice != null) {
      event.preventDefault();
      closeChoice();
    } else if (moveFrom != null) {
      event.preventDefault();
      setMoveFrom(null);
      handOver(() => (focusLost() ? moveAllOpener(t('seating.moveAll')) : null));
    } else if (pickedGuest != null) {
      event.preventDefault();
      dropPick();
    } else if (placing != null) {
      event.preventDefault();
      setPlacing(null);
    } else if (kindMenu) {
      event.preventDefault();
      setKindMenu(false);
    } else if (event.defaultPrevented || asking != null) return;
    else if (adding) {
      event.preventDefault();
      setAdding(false);
    } else if (several.length > 1) {
      event.preventDefault();
      setSeveral([]);
    } else if (chosenAttribute != null) {
      event.preventDefault();
      open(null);
    }
  });

  const attempt = <A,>(
    change: () => Promise<A>,
    seatingOf: (answer: A) => Seating,
    field?: string,
    refusal?: (error: ApiError) => string | null,
  ): Promise<{ answer: A } | { refused: string | null }> => {
    const turn = queue.current.then(() => attemptNow(change, seatingOf, field, refusal));

    queue.current = turn;
    return turn;
  };

  const attemptNow = async <A,>(
    change: () => Promise<A>,
    seatingOf: (answer: A) => Seating,
    field?: string,
    refusal?: (error: ApiError) => string | null,
  ): Promise<{ answer: A } | { refused: string | null }> => {
    try {
      sentFor.current = new Map();
      const sent = change();
      const reads = sentFor.current;
      const read = [...reads.keys()];

      sentFor.current = null;
      const answer = await sent;
      const now = seatingOf(answer);

      rememberSavedVersions(reads, now.plan);
      newest.current = now.plan;
      onSeating(now);
      setHist({ ...saw(histNow(), read, now.plan), future: [] });
      setNotice(null);
      return { answer };
    } catch (error) {
      sentFor.current = null;
      if (error instanceof ApiError && error.status === 412) {
        const name = error.problem.changedBy;

        setNotice(name == null ? t('seating.notSaved') : t(changedKey(panel), { name }));
        setReloads((n) => n + 1);
        setNote(null);
        reload();
        return { refused: null };
      }
      if (error instanceof ApiError && error.is('seating_section_limit')) {
        setPanel(null);
        setSectionsRefused(true);
        return { refused: null };
      }
      const said = error instanceof ApiError ? (refusal?.(error) ?? null) : null;

      if (said != null) return { refused: said };
      if (error instanceof ApiError && error.is('seating_guests_seated')) {
        const line = error.problem.detail ?? t('seating.notSaved');

        if (field != null) return { refused: line };
        setNotice(line);
        return { refused: null };
      }
      if (error instanceof ApiError && field != null) {
        const refused = error.fieldErrors()[field];

        if (refused != null) return { refused };
      }
      setNotice(t('seating.notSaved'));
      return { refused: null };
    }
  };

  const seatingOf = (answer: Seating | Placed): Seating =>
    'seating' in answer ? answer.seating : answer;

  const send: PlanApi['send'] = async (change, field, refusal) => {
    const result = await attempt(change, seatingOf, field, refusal);

    return 'answer' in result ? null : result.refused;
  };

  const place: PlanApi['place'] = async (change) => {
    const result = await attempt(change, (answer) => answer.seating);
    const made = 'answer' in result ? placedIn(result.answer) : null;

    if (made != null) record({ kind: 'add', made: madeOf([made.id]) });
    return made;
  };

  const remove: PlanApi['remove'] = async (change, id) => {
    const item = id == null ? null : itemOf(id, newest.current);
    const removed = 'answer' in (await attempt(change, (answer) => answer));

    if (removed && item != null)
      record({
        kind: 'delete',
        made: [{ id: item.one.id, name: itemName(t, item), item: restoredSeated(item) }],
      });
    return removed;
  };

  const newestOf: PlanApi['newest'] = <
    T extends SeatingPlan | SeatingSection | SeatingTable | SeatingRow | SingleSeat | RoomFeature,
  >(
    item: T,
  ) => {
    const found =
      [
        ...(newest.current == null ? [] : [newest.current]),
        ...(newest.current?.sections ?? []),
        ...(newest.current?.tables ?? []),
        ...(newest.current?.rows ?? []),
        ...(newest.current?.singleSeats ?? []),
        ...(newest.current?.features ?? []),
      ].find((one): one is T => one.id === item.id) ?? item;

    sentFor.current?.set(item.id, found.version);
    return found;
  };

  const nameById = (id: string): string => {
    const item = itemOf(id, newest.current);
    const feature = newest.current?.features.find((one) => one.id === id);

    return item != null ? itemName(t, item) : feature != null ? featureName(t, feature) : '';
  };

  const madeOf = (ids: readonly string[], freed: readonly SeatingMove[] = []): Made[] =>
    ids.flatMap((id) => {
      const item = itemOf(id, newest.current);

      return item == null ? [] : [{ id, name: itemName(t, item), item: restoredWith(item, freed) }];
    });

  const record = (step: RoomStep | null) => {
    if (step == null) return;
    setHist(recorded(histNow(), step, newest.current));
    setBar((was) => (was?.givesWay === true ? null : was));
  };

  const lengths = (cm: number, display: 'short' | 'long' = 'short') =>
    lengthWords(t, locale, cm, system, { display });

  const settle = (items: Placement[]) => {
    for (const item of items) if (queued.current[item.id] === item) delete queued.current[item.id];
    setPlacements((was) => {
      const next = { ...was };

      for (const item of items) if (next[item.id] === item) delete next[item.id];
      return next;
    });
  };

  const baseOf = (item: Pick<Placement, 'id' | 'version'>): number => {
    let version = item.version;

    for (let to = ownSteps.current.get(`${item.id}@${version}`); to != null;) {
      version = to;
      to = ownSteps.current.get(`${item.id}@${version}`);
    }
    return version;
  };

  const withSavedVersion = <I extends Pick<Placement, 'id' | 'version'>>(item: I): I => ({
    ...item,
    version: baseOf(item),
  });

  const rememberSavedVersions = (
    sent: Iterable<readonly [string, number]>,
    plan: SeatingPlan | null,
    savedToken?: string,
    exact?: ReadonlyMap<string, number>,
  ) => {
    for (const [id, version] of sent) {
      const saved = exact == null ? savedVersion(id, plan) : exact.get(id);

      if (saved != null && saved !== version) ownSteps.current.set(`${id}@${version}`, saved);
    }
    if (savedToken == null && waitingToSave.current.size === 0) return;
    updateKeptSteps(event.id, userId, (steps) =>
      steps
        .filter((step) => step.token !== savedToken)
        .map((step) =>
          waitingToSave.current.has(step.token)
            ? { ...step, items: step.items.map(withSavedVersion) }
            : step,
        ),
    );
  };

  const showPlacements = (items: Placement[], token: string) => {
    keepStep(event.id, userId, { token, sitting, items: items.map(withSavedVersion) });
    setPlacements((was) => ({ ...was, ...Object.fromEntries(items.map((one) => [one.id, one])) }));
  };

  const sendStep = async (
    items: Placement[],
    tool: boolean,
    onSaved: (() => void) | undefined,
    ofUndo: boolean,
    step: RoomStep | null,
    token: string,
    room = false,
  ): Promise<void> => {
    const versioned = items.map(withSavedVersion);
    const forget = () => forgetStep(event.id, userId, token);

    waitingToSave.current.delete(token);
    for (let tries = 1; ; tries += 1) {
      try {
        const now = await api.arrangeSeating(event.id, versioned, token);
        const exact =
          now.arrangement == null
            ? undefined
            : new Map(now.arrangement.versions.map(({ id, version }) => [id, version]));

        rememberSavedVersions(
          versioned.map(({ id, version }) => [id, version] as const),
          now.plan,
          token,
          exact,
        );
        newest.current = now.plan;
        onSeating(now);
        setHist(
          step == null
            ? saw(
                histNow(),
                versioned.map((one) => one.id),
                now.plan,
                exact,
              )
            : recorded(histNow(), step, now.plan, exact),
        );
        settle(items);
        setNote((was) => (was != null && items.some((item) => item.id === was.id) ? null : was));
        setSave('saved');
        if (onSaved == null) barTakesFocus.current = false;
        else onSaved();
        return;
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) forget();
        if (error instanceof ApiError && error.status === 412 && tool) {
          settle(items);
          setSave('saved');
          staleStep(error, room);
          return;
        }
        if (error instanceof ApiError && error.status === 412) {
          const stale = error.problem.stale?.[0];
          const item = stale == null ? '' : nameById(stale);
          const name = error.problem.changedBy;

          settle(items);
          setSave('saved');
          refuseStep(
            name == null || item === ''
              ? t('seating.notSaved')
              : t('seating.stepRefused', { name, item }),
          );
          setReloads((n) => n + 1);
          setNote(null);
          reload();
          return;
        }
        if (error instanceof ApiError && error.status < 500) {
          const said = Object.values(error.fieldErrors())[0] ?? t('seating.notSaved');

          settle(items);
          setSave('saved');
          if (tool) refuseStep(said);
          else setNotice(said);
          return;
        }
        if (tries >= STEP_TRIES) {
          unsaved.current = { items, tool, onSaved, ofUndo, step, token, room };
          if (!undoing.current) barTakesFocus.current = false;
          if (onSaveWords()) {
            handOver(() =>
              focusLost() || onSaveWords()
                ? document.querySelector<HTMLElement>('.st-save button')
                : null,
            );
          }
          setSave('notSaved');
          return;
        }
        setSave('retrying');
        await new Promise((done) => setTimeout(done, STEP_RETRY_MS * tries));
      }
    }
  };

  const arrange = (
    items: Placement[],
    tool = false,
    onSaved?: () => void,
    ofUndo = undoing.current,
    given: RoomStep | null | undefined = undefined,
    token = stepToken(),
    room = false,
  ) => {
    if (items.length === 0) return queue.current;
    const onScreen = newest.current == null ? null : withPlacements(newest.current, queued.current);
    const step = given === undefined ? placeStep(onScreen, items, nameById) : given;

    for (const item of items) queued.current[item.id] = item;
    waitingToSave.current.add(token);
    showPlacements(items, token);
    unsaved.current = null;
    setSave('saving');
    if (tool) setBar(null);
    else dropRefusal();
    if (step != null) setBar((was) => (was?.givesWay === true ? null : was));
    const mine = tool ? (pressedStep.current += 1) : 0;

    queue.current = queue.current.then(() => {
      runningStep.current = mine;
      return sendStep(items, tool, onSaved, ofUndo, step, token, room);
    });
    return queue.current;
  };

  /** Try again keeps the step's own ending, so an Undo saved on a retry ends as an Undo; meanwhile focus waits on the save line's words (sc-109521). */
  const tryAgain = () => {
    const step = unsaved.current;

    if (step == null) return;
    if (document.activeElement?.closest('.st-save') != null)
      handOver(() =>
        focusLost() ? document.querySelector<HTMLElement>('.st-save [data-said="save"]') : null,
      );
    if (step.ofUndo) barTakesFocus.current = true;
    arrange(step.items, step.tool, step.onSaved, step.ofUndo, step.step, step.token, step.room);
  };
  const saveLine = (print: ReactNode) => (
    <SaveLine state={save} onTryAgain={tryAgain} readOnly={readOnly}>
      {!readOnly && seatingView === 'plan' && plan != null && (
        <HistoryButtons
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={() => pressUndo('button')}
          onRedo={() => stepRoom('redo', 'button')}
        />
      )}
      {print}
    </SaveLine>
  );

  const toggle = (id: string) => {
    const next = chosenIds.includes(id)
      ? chosenIds.filter((one) => one !== id)
      : [...chosenIds, id];
    const only = next.length === 1 ? itemOf(next[0]!) : null;

    if (only != null) open({ kind: only.kind, id: only.one.id }, true);
    else if (next.length === 0) open(null);
    else {
      setPanel(null);
      setSeveral(next);
      setNotice(null);
    }
  };

  const versionNow = (id: string): number => itemOf(id, newest.current)?.one.version ?? 0;
  const refNow = (kind: FloorItem['kind'], id: string) => ({ kind, id, version: versionNow(id) });

  const stepDone = (words: string, undo: () => unknown, room = false) => {
    if (runningStep.current === pressedStep.current) setBar({ tone: 'undo', words, undo, room });
    setHeard(words);
  };
  const roomDone = (words: string) => stepDone(words, () => stepRoom('undo', 'bar'), true);
  const refuseStep = (words: string) => {
    setBar({ tone: 'amber', words });
    setHeard('');
  };
  /** The message stays and says Undone; it takes focus only from the Undo that has gone, never from where the person has since put it (sc-109521). */
  const undone = (words = t('seating.undone'), long = false) => {
    barTakesFocus.current = false;
    setBar({ tone: 'undo', words, long });
    setHeard('');
    handOver(() =>
      focusLost() || onSaveWords()
        ? document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')
        : null,
    );
  };
  const undo = () => {
    const back = bar?.undo;

    if (undoing.current || back == null) return;
    undoing.current = true;
    barTakesFocus.current = true;
    setHeldBar(bar);
    setBar(null);
    void Promise.resolve()
      .then(back)
      .finally(() => {
        undoing.current = false;
        undoEnded.current = true;
        setHeldBar(null);
      });
  };

  const skipWords = (way: Way, skipped: readonly Skip[]): string => {
    const [one] = skipped;

    if (skipped.length !== 1 || one == null)
      return t(`seating.${way}SkippedMany`, { count: skipped.length });
    if (one.gone) return t(`seating.${way}SkippedGone`, { table: one.name });
    return one.by == null
      ? t(`seating.${way}Skipped`, { table: one.name })
      : t(`seating.${way}SkippedBy`, { name: one.by, table: one.name });
  };

  const versionOf = (id: string): number =>
    itemOf(id, newest.current)?.one.version ??
    newest.current?.features.find((one) => one.id === id)?.version ??
    0;

  const sendActs = async (acts: readonly Act[]) => {
    const renamed: Record<string, string> = {};
    const remade: Record<string, SeatingRestoredItem> = {};

    for (const act of acts) {
      let now: Seating;

      if (act.act === 'place')
        now = await api.arrangeSeating(
          event.id,
          act.items.map((one) => ({ ...one, version: versionOf(one.id) })),
        );
      else if (act.act === 'name')
        now = await api.renameSeatingTables(
          event.id,
          act.items.map((one) => ({ ...one, version: versionOf(one.id) })),
        );
      else if (act.act === 'section')
        now = await api.sectionSeatingItems(
          event.id,
          act.items.map((one) => ({ ...one, version: versionOf(one.id) })),
        );
      else if (act.act === 'remove') {
        const items = act.items.flatMap((one) => itemOf(one.id, newest.current) ?? []);
        const moved = await api.deleteSeatingItems(
          event.id,
          items.map((item) => refNow(item.kind, item.one.id)),
          act.emptyOnly,
        );

        for (const item of items) remade[item.one.id] = restoredWith(item, moved.moves);
        now = moved.seating;
      } else {
        const back = await api.restoreSeatingItems(
          event.id,
          act.items.map(({ item }) => {
            if (act.guests) return item;
            const { guests: _guests, ...rest } = item;

            return rest;
          }),
        );

        act.items.forEach((one, at) => {
          const id = back.chosen[at];

          if (id != null) renamed[one.id] = id;
        });
        now = back.seating;
      }
      newest.current = now.plan;
      onSeating(now);
    }
    return { renamed, remade };
  };

  const finishRoom = (
    ready: Extract<Prepared, { kind: 'send' }>,
    from: 'bar' | 'button' | 'key',
    renamed: Readonly<Record<string, string>> = {},
    remade: Readonly<Record<string, SeatingRestoredItem>> = {},
  ) => {
    const ids = shownBy(ready.step, ready.way).map((id) => renamed[id] ?? id);
    const words = t(ready.way === 'undo' ? 'seating.undone' : 'seating.redone');
    const cameBack = ids.length > 0 && madeBack(ready.step);
    const removed = ids.length === 0 && madeBack(ready.step);
    const firstItem = () =>
      [...document.querySelectorAll<SVGElement>(`.st-room :is(${ITEM})`)].find((item) =>
        ITEM_ATTRIBUTES.some((name) => ids.includes(item.getAttribute(name) ?? '')),
      ) ?? null;

    setHist(stepped(histNow(), ready, newest.current, renamed, remade));
    setNote(null);
    pick(ids);
    if (ready.skipped.length > 0) {
      barTakesFocus.current = false;
      refuseStep(skipWords(ready.way, ready.skipped));
    } else if (cameBack) {
      barTakesFocus.current = false;
      setBar({ tone: 'undo', words });
      setHeard(words);
    } else undone(words);
    focusWhenFree(() => {
      const first = firstItem();

      if (first != null) keepClear(first);
      if (removed) return document.querySelector<HTMLElement>('.st-bar [data-said="bar"]');
      if (from !== 'bar' && !focusLost()) return null;
      if (first != null && (cameBack || ready.skipped.length > 0)) return first;
      return ready.skipped.length > 0
        ? document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')
        : null;
    });
  };

  /** One step back or forward through the room's history, after the saves before it; a 412 leaves the step where it was. */
  const stepRoom = (way: Way, from: 'bar' | 'button' | 'key'): Promise<unknown> => {
    if (readOnly || stepping.current) return queue.current;
    stepping.current = true;
    if (from !== 'bar') setBar(null);
    const refused = (words: string) => {
      refuseStep(words);
      if (from === 'bar' || focusLost())
        focusWhenFree(() => document.querySelector<HTMLElement>('.st-bar [data-said="bar"]'));
    };

    queue.current = queue.current.then(async () => {
      const ready = prepared(histNow(), way, newest.current);

      try {
        if (ready.kind === 'none') return;
        if (ready.kind === 'skippedAll') {
          setHist(ready.history);
          refused(skipWords(way, ready.skipped));
          return;
        }
        if (ready.kind === 'seatsChanged') {
          setHist(ready.history);
          refused(t('seating.undoRefused'));
          return;
        }
        const [only] = ready.acts;

        if (ready.acts.length === 1 && only?.act === 'place') {
          const items = only.items.map((one) => ({ ...one, version: versionOf(one.id) }));
          const token = stepToken();

          showPlacements(items, token);
          unsaved.current = null;
          setSave('saving');
          await sendStep(
            items,
            true,
            () => finishRoom(ready, from),
            undoing.current,
            null,
            token,
            true,
          );
          return;
        }
        setSave('saving');
        const { renamed, remade } = await sendActs(ready.acts);

        setSave('saved');
        finishRoom(ready, from, renamed, remade);
      } catch (error) {
        setSave('saved');
        if (error instanceof ApiError && error.status === 412) staleStep(error, true);
        else if (
          error instanceof ApiError &&
          (error.is('seating_undo_stale') || error.is('seating_guests_seated'))
        ) {
          setHist(dropped(histNow(), way));
          refused(t('seating.undoRefused'));
        } else refused(t('seating.notSaved'));
      } finally {
        stepping.current = false;
      }
    });
    return queue.current;
  };

  /** A step never saved comes off the plan and sends nothing; a seating's Undo on the status line is pressed by its own rule (sc-4013). */
  const discardKept = () => {
    forgetKept(event.id, userId);
    setKept([]);
  };

  /** The kept steps saved in the order they were made, against the versions they were made on, each one after the next carrying the version the one before it saved; Restore is then one step in the history. */
  const restoreKept = () => {
    setRestoringKept(true);
    queue.current = queue.current.then(async () => {
      const made = new Map<string, PlaceChange>();
      const savedVersions = new Map<string, number>();
      const ids: string[] = [];
      let saved = 0;
      let lost = 0;
      let rest = kept;

      setSave('saving');
      const before = newest.current;
      const confirmed = await confirmKept(event.id, rest);
      if (confirmed != null) {
        if (newest.current === before) {
          newest.current = confirmed.seating.plan;
          onSeating(confirmed.seating);
        }
        const remaining = (steps: readonly KeptStep[]) =>
          withoutConfirmedSaves(steps, confirmed.saves);
        updateKeptSteps(event.id, userId, remaining);
        rest = remaining(rest);
      }

      while (rest.length > 0) {
        const one = rest[0]!;
        const forget = () => {
          forgetStep(event.id, userId, one.token);
          rest = rest.slice(1);
        };
        const there = (id: string) => savedVersion(id, newest.current) != null;

        if (!one.items.every((item) => there(item.id))) {
          lost += 1;
          forget();
          continue;
        }
        const step = placeStep(newest.current, one.items, nameById);
        try {
          const now = await api.arrangeSeating(
            event.id,
            [...one.items],
            one.sitting == null ? undefined : one.token,
          );

          newest.current = now.plan;
          onSeating(now);
          const versions =
            now.arrangement?.versions ??
            one.items.map(({ id }) => ({ id, version: versionOf(id) }));
          const remaining = (steps: readonly KeptStep[]) =>
            afterKeptSave(steps, one.token, versions);
          updateKeptSteps(event.id, userId, remaining);
          rest = remaining(rest);
          if (now.arrangement?.replayed === true) continue;

          saved += 1;
          for (const { id, version } of versions) savedVersions.set(id, version);
          for (const change of step?.kind === 'place' ? step.changes : [])
            made.set(change.id, {
              ...change,
              before: made.get(change.id)?.before ?? change.before,
            });
          ids.push(...one.items.map((item) => item.id));
        } catch (error) {
          if (error instanceof ApiError && error.status < 500) {
            lost += 1;
            forget();
            continue;
          }
          break;
        }
      }
      setSave('saved');
      setKept(rest);
      setRestoringKept(false);
      const restored = made.size > 0;

      if (restored)
        setHist(
          recorded(
            histNow(),
            { kind: 'place', changes: [...made.values()] },
            newest.current,
            savedVersions,
          ),
        );
      if (rest.length > 0) {
        setNotice(t('seating.notSaved'));
        return;
      }
      if (saved === 0 && lost === 0) return;

      const words =
        lost === 0
          ? t('seating.keptRestored', { count: saved })
          : saved === 0
            ? t('seating.keptNoneRestored', { count: lost })
            : `${t('seating.keptRestored', { count: saved })} ${t('seating.keptDropped', { count: lost })}`;

      barTakesFocus.current = false;
      pick([...new Set(ids)]);
      setBar(
        restored
          ? {
              tone: lost === 0 ? 'undo' : 'amber',
              words,
              undo: () => stepRoom('undo', 'bar'),
              room: true,
            }
          : { tone: 'amber', words },
      );
      focusWhenFree(() => {
        const first =
          [...document.querySelectorAll<SVGElement>(`.st-room :is(${ITEM})`)].find((item) =>
            ITEM_ATTRIBUTES.some((name) => ids.includes(item.getAttribute(name) ?? '')),
          ) ?? null;

        if (first != null) keepClear(first);
        return focusLost()
          ? document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')
          : null;
      });
    });
  };
  const pressUndo = (from: 'button' | 'key') => {
    const never = unsaved.current;

    if (never != null && save === 'notSaved') {
      unsaved.current = null;
      forgetStep(event.id, userId, never.token);
      settle(never.items);
      setSave('saved');
      setBar({ tone: 'undo', words: t('seating.undone') });
      return;
    }
    if (bar?.undo != null && bar.room !== true) {
      undo();
      return;
    }
    stepRoom('undo', from);
  };

  const onHistoryKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered || event.defaultPrevented) return;
    const redoKey = (event.key === 'y' || event.key === 'Y') && event.ctrlKey && !event.metaKey;
    const undoKey = (event.key === 'z' || event.key === 'Z') && (event.metaKey || event.ctrlKey);

    if (
      (undoKey || redoKey) &&
      !typing(event.target) &&
      seatingView === 'plan' &&
      plan != null &&
      !locked &&
      placing == null &&
      asking == null
    ) {
      event.preventDefault();
      if (undoKey && !event.shiftKey) {
        if (canUndo) pressUndo('key');
      } else if (canRedo) stepRoom('redo', 'key');
    }
  });
  useEffect(() => {
    const keys = (event: KeyboardEvent) => onHistoryKey(event);

    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);

  const pickGuest = (id: string | null) => {
    setPickedGuest(id);
    if (id != null) setNotesGuest(null);
    setMoveFrom(null);
    setBar(null);
  };
  /** In Seat, a guest on a chair is picked from it, to move them; true when there was one. */
  const pickFrom = (item: FloorItem, seat: number): boolean => {
    const there =
      tab === 'seat' && !readOnly && plan != null ? seatedAt(plan, item.one.id, seat) : null;

    if (there == null) return false;
    pickGuest(there.id);
    return true;
  };
  /** On Tables, a taken chair picks who sits there with nothing picked; their own chair again drops them. */
  const pickSeated = (item: FloorItem, seat: number) => {
    const there = readOnly || plan == null ? null : seatedAt(plan, item.one.id, seat);

    if (there == null) return;
    setTab('seat');
    if (pickedGuest === there.id) dropPick();
    else pickGuest(there.id);
  };
  const listAct = (act: () => void) => {
    barTakesFocus.current = seatingView === 'list';
    act();
  };
  const unseatAll = (item: FloorItem) => {
    const place = itemName(t, item);

    setBar(null);
    api.unseatGuests(event.id, { kind: item.kind, placeId: item.one.id }).then(
      (moved) => {
        hostSeated(moved.seating);
        stepDone(t('seating.tableEmpty', { table: place }), () => undoMoves(moved.moves));
      },
      () => refuseStep(t('seating.notSaved')),
    );
  };
  const rename = (item: FloorItem) => {
    setTab('arrange');
    open({ kind: item.kind, id: item.one.id }, true);
    focusField(item.kind === 'row' ? 'label' : 'name');
  };
  const moveAll = (from: FloorItem, to: FloorItem) => {
    const place = itemName(t, to);

    barTakesFocus.current = true;
    movingAll.current = true;
    setHeldSeating(seating);
    const found = arrived();
    setMoveFrom(null);
    setBar(null);
    handOver(() => (movingAll.current && focusLost() ? moveAllOpener(t('seating.moveAll')) : null));
    return api
      .moveEveryone(
        event.id,
        { kind: from.kind, id: from.one.id },
        { kind: to.kind, id: to.one.id },
      )
      .then(
        (moved) => {
          setHist({ ...histNow(), future: [] });
          if (arrived() === found) onSeating(moved.seating);
          else {
            /** A push or the person's own change landed during the hold, so the answer may be older than what the API has now (sc-122138). */
            setHeldSeating(null);
            reload();
          }
          stepDone(t('seating.movedAll', { count: moved.moves.length, table: place }), () =>
            undoMoves(moved.moves),
          );
        },
        (error: unknown) => {
          setHeldSeating(null);
          refuseStep(
            error instanceof ApiError &&
              (error.is('seating_table_full') || error.is('seating_table_short'))
              ? t('seating.tableFull', { table: place })
              : t('seating.notSaved'),
          );
        },
      )
      .finally(() => {
        movingAll.current = false;
      });
  };
  const undoMoves = (moves: SeatingMove[], after?: () => void) =>
    api.undoSeating(event.id, moves).then(
      (moved) => {
        onSeating(moved.seating);
        barTakesFocus.current = false;
        undone();
        after?.();
      },
      (error: unknown) =>
        refuseStep(
          error instanceof ApiError && error.is('seating_undo_stale')
            ? t('seating.undoRefused')
            : t('seating.notSaved'),
        ),
    );
  /** One Undo for a whole pasted list (sc-214481): kept with its message when no answer comes back. */
  const undoList = (list: SavedList) =>
    api.undoAssignTable(event.id, list.moves).then(
      (answer) => {
        const after = answer.seating.plan;
        const stays = staysOf(
          list.world,
          list.moves,
          answer,
          after,
          after == null ? {} : placeNames(t, after),
        );

        onSeating(answer.seating);
        undone(undoneWords(t, answer.moves.length, stays), true);
      },
      () => {
        setBar({ tone: 'amber', words: t('seating.notSaved'), undo: () => undoList(list) });
        setHeard('');
      },
    );
  useEffect(() => {
    undoSaved.current = undoList;
  });
  const tableNames = (ids: readonly string[]) =>
    ids.map((id) => plan?.tables.find((one) => one.id === id)?.name ?? '');
  const autoSeatActs: AutoSeatActs = {
    onPropose: () => {
      setBar(null);
      api.proposeSeating(event.id).then(
        ({ seating: next, proposed }) => {
          onSeating(next);
          setHeard(readyWords(t, proposed));
        },
        () => refuseStep(t('autoSeat.notSaved')),
      );
    },
    onAccept: (tableIds) => {
      setBar(null);
      api.acceptProposal(event.id, tableIds).then(
        (done) => {
          hostSeated(done.seating);
          if (done.accepted.length === 0) {
            refuseStep(changedWords(t, tableNames(done.refused), locale));
            return;
          }
          const words = [
            seatedProposal(t, done.moves.length, done.accepted.length),
            done.refused.length > 0 ? changedWords(t, tableNames(done.refused), locale) : null,
          ]
            .filter(Boolean)
            .join(' ');

          setBar({ tone: 'undo', words, undo: () => undoMoves(done.moves) });
          setHeard(words);
        },
        (error: unknown) =>
          refuseStep(
            error instanceof ApiError && error.is('seating_proposal_changed')
              ? changedWords(t, tableNames(tableIds ?? []), locale)
              : t('seating.notSaved'),
          ),
      );
    },
    onDiscard: (tableIds) => {
      setBar(null);
      api.discardProposal(event.id, tableIds).then(
        (next) => {
          onSeating(next);
          const words =
            tableIds?.length === 1
              ? t('autoSeat.discarded', { table: tableNames(tableIds)[0] })
              : t('autoSeat.discardedAll');

          setBar({ tone: 'undo', words });
          setHeard(words);
        },
        () => refuseStep(t('seating.notSaved')),
      );
    },
  };
  const lent = useRef<SeatingBridge | null>(null);
  useEffect(() => {
    lent.current = {
      take: hostSeated,
      seated: (words, moves, after) => {
        setBar({ tone: 'undo', words, undo: () => undoMoves(moves, after) });
        setHeard(words);
      },
      added: (words, back, gone) => {
        setBar({ tone: 'undo', words, undo: back, gone });
        setHeard(words);
      },
      undone: () => {
        barTakesFocus.current = false;
        undone();
      },
      refuse: refuseStep,
      clear: () => setBar(null),
    };
  });
  useEffect(() => {
    shareBridge(event.id, {
      take: (next) => lent.current?.take(next),
      seated: (words, moves, after) => lent.current?.seated(words, moves, after),
      added: (words, back, gone) => lent.current?.added(words, back, gone),
      undone: () => lent.current?.undone(),
      refuse: (words) => lent.current?.refuse(words),
      clear: () => lent.current?.clear(),
    });

    return () => shareBridge(event.id, null);
  }, [event.id]);
  useEffect(() => sharePlan(event.id, plan), [event.id, plan]);
  useEffect(() => shareSystem(event.id, system), [event.id, system]);
  useEffect(() => () => sharePlan(event.id, null), [event.id]);
  const seatedWords = (name: string, others: number, apart: boolean, place: string) =>
    others === 0
      ? t('seating.seatedOne', { name, table: place })
      : t(apart ? 'seating.seatedApart' : 'seating.seatedParty', {
          name,
          count: others,
          table: place,
        });
  const focusAfterSeat = (item: FloorItem, from: Element | null) =>
    focusAfterPick(from, `.st-room [${itemAttribute(item.kind) ?? 'data-table'}="${item.one.id}"]`);
  /** The picked guest takes `there`'s chair; `there` takes theirs, or goes to Without a seat. */
  const swapAt = (item: FloorItem, there: SeatingGuest, from: Element | null) => {
    if (party == null || there.id === party.lead.id) {
      barTakesFocus.current = false;
      return;
    }
    const name = seatingName(t, party.lead);
    const place = itemName(t, item);

    setBar(null);
    api.swapGuests(event.id, party.lead.id, there.id).then(
      (moved) => {
        hostSeated(moved.seating);
        setPickedGuest(null);
        stepDone(seatedWords(name, 0, false, place), () => undoMoves(moved.moves));
        focusAfterSeat(item, from);
      },
      (error: unknown) => refuseStep(raceWords(t, error, name)),
    );
  };
  /** Frees this one chair: the guest's companions keep theirs (sc-108939). */
  const unseatOne = (item: FloorItem, seat: number) => {
    const there = readOnly || plan == null ? null : seatedAt(plan, item.one.id, seat);

    if (there?.fullName == null) {
      barTakesFocus.current = false;
      return;
    }
    const name = there.fullName;

    setBar(null);
    api.unseatGuests(event.id, { guestIds: [there.id] }).then(
      (moved) => {
        hostSeated(moved.seating);
        stepDone(t('seating.unseatedOne', { name }), () => undoMoves(moved.moves));
      },
      () => refuseStep(t('seating.notSaved')),
    );
  };
  const sitOn = (item: FloorItem, seat: number): void => {
    if (party != null) seatAt(item, seat);
    else if (!pickFrom(item, seat))
      open(
        item.kind === 'table'
          ? { kind: 'chair', id: item.one.id, seat }
          : { kind: 'row', id: item.one.id, seat },
      );
  };

  const holdSpaceOn = (
    id: string,
    repeat: boolean,
    pressed: { shift: boolean; chair?: number },
  ): void => {
    spaceHeld.current = true;
    if (!repeat) spaceOn.current = { id, ...pressed };
  };

  const seatAt = (item: FloorItem, seat: number | null = null, justGuest = false): void => {
    if (party == null || plan == null) {
      barTakesFocus.current = false;
      return;
    }
    const from = (choice == null ? null : choiceFrom.current) ?? document.activeElement;

    choiceFrom.current = null;
    const lead = party.lead;
    const name = seatingName(t, lead);
    const place = itemName(t, item);
    const kind: SeatingPlaceKind = item.kind;
    const there = seat == null ? null : seatedAt(plan, item.one.id, seat);
    const ask = (kind: SeatChoice['kind'], words: string, go: SeatChoice['go']) => {
      if (seatingView !== 'plan') {
        const cancel = { label: t('seating.cancel'), run: () => setBar(null) };
        const yes = {
          ...go,
          run: () => {
            setBar(null);
            barTakesFocus.current = seatingView === 'list';
            go.run();
          },
        };

        setBar({
          tone: kind === 'short' ? 'amber' : 'pick',
          words,
          acts: kind === 'short' ? [cancel, yes] : [yes, cancel],
        });
        return;
      }
      choiceFrom.current = document.activeElement;
      setChoice({
        kind,
        id: item.one.id,
        attribute: itemAttribute(item.kind) ?? 'data-table',
        name: place,
        words,
        go: {
          ...go,
          run: () => {
            dropChoice();
            go.run();
          },
        },
      });
    };

    if (there?.id === lead.id) {
      barTakesFocus.current = false;
      dropPick();
      return;
    }
    if (there != null) {
      const theirs = there.fullName ?? '';

      ask('swap', t('seating.swapLine', { table: place, n: seat, name: theirs }), {
        label: t('seating.swapWith', { name: theirs }),
        run: () => swapAt(item, there, from),
      });
      return;
    }
    setBar(null);
    dropChoice();
    api.seatGuest(event.id, lead.id, { kind, id: item.one.id }, { seat, justGuest }).then(
      (moved) => {
        hostSeated(moved.seating);
        if (moved.moves.length === 0) {
          barTakesFocus.current = false;
          return;
        }
        setPickedGuest(null);
        const words = seatedWords(name, moved.moves.length - 1, moved.apart, place);

        setBar({ tone: 'undo', words, undo: () => undoMoves(moved.moves), lit: item.one.id });
        setHeard(words);
        focusAfterSeat(item, from);
      },
      (error: unknown) => {
        if (!(error instanceof ApiError)) refuseStep(t('seating.notSaved'));
        else if (error.is('seating_table_full'))
          refuseStep(t('seating.tableFull', { table: place }));
        else if (error.is('seating_table_short'))
          ask(
            'short',
            t('seating.tableShort', {
              table: place,
              count: error.problem.free ?? 0,
              name,
              party: error.problem.party ?? party.companions.length + 1,
            }),
            { label: t('seating.seatJust', { name }), run: () => seatAt(item, seat, true) },
          );
        else if (error.is('seating_seat_taken')) refuseStep(raceWords(t, error, name));
        else refuseStep(t('seating.notSaved'));
      },
    );
  };

  const onSpaceUp = useEffectEvent((event: KeyboardEvent) => {
    const on = spaceOn.current;

    spaceOn.current = null;
    if (on == null || spacePanned.current) return;
    const focused = document.activeElement;

    if (on.chair != null) {
      const item = itemOf(on.id);

      if (item != null && focused?.getAttribute('data-chair') === `${on.id}:${on.chair}`)
        sitOn(item, on.chair);
      return;
    }
    if (!ITEM_ATTRIBUTES.some((attribute) => focused?.getAttribute(attribute) === on.id)) return;
    const item = itemOf(on.id);

    if (item == null || held) return;
    if ((on.shift || event.shiftKey || adding) && !readOnly) toggle(on.id);
    else open({ kind: item.kind, id: on.id }, true);
  });

  useEffect(() => {
    const keys = (event: KeyboardEvent) => onKey(event);
    const lift = (event: KeyboardEvent) => {
      if (event.key !== ' ') return;
      if (spacePanned.current || (spaceHeld.current && !control(event.target)))
        event.preventDefault();
      onSpaceUp(event);
      spaceHeld.current = false;
      spacePanned.current = false;
    };

    window.addEventListener('keydown', keys);
    window.addEventListener('keyup', lift);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('keyup', lift);
    };
  }, []);

  /** A tool's 412 says the choice changed under it; an Undo or Redo's says sc-5028's words (sc-5029). */
  const staleStep = (error: ApiError, room = false) => {
    const stale = error.problem.stale?.[0];
    const item = stale == null ? '' : nameById(stale);
    const name = error.problem.changedBy;

    refuseStep(
      name == null || item === ''
        ? t('seating.notSaved')
        : room
          ? t('seating.stepRefused', { name, item })
          : t('seating.stepChanged', { name, table: item }),
    );
    setReloads((n) => n + 1);
    reload();
  };

  /** One step through the queue, all or nothing; a 412 keeps the choice and says who changed what.
   *  Queuing it takes the last step's Undo down, which would otherwise act on a plan this step changes,
   *  and an earlier step saved while this one waits puts no Undo up. */
  const runStep = <A extends Seating | SeatingWithChosen | SeatingMoved>(
    change: () => Promise<A> | null,
    done: (answer: A) => void,
    refused?: () => void,
  ) => {
    setSave('saving');
    setBar(null);
    const mine = (pressedStep.current += 1);

    queue.current = queue.current.then(async () => {
      runningStep.current = mine;
      try {
        const sending = change();

        if (sending == null) {
          setSave('saved');
          return;
        }
        const answer = await sending;
        const now = seatingIn(answer);

        newest.current = now.plan;
        onSeating(now);
        setSave('saved');
        done(answer);
      } catch (error) {
        setSave('saved');
        if (error instanceof ApiError && error.status === 412) staleStep(error);
        else {
          refuseStep(
            error instanceof ApiError && error.is('seating_undo_stale')
              ? t('seating.undoRefused')
              : error instanceof ApiError
                ? (Object.values(error.fieldErrors())[0] ?? t('seating.notSaved'))
                : t('seating.notSaved'),
          );
          refused?.();
        }
      }
    });
    return queue.current;
  };

  const moveStep = (moved: Placement[], words: string) => {
    arrange(moved, true, () => roomDone(words));
  };

  const renameStep = (names: { id: string; name: string }[], words: string) => {
    const before = names.flatMap((one) => {
      const table = plan?.tables.find((other) => other.id === one.id);

      return table == null ? [] : [{ id: table.id, name: table.name }];
    });
    const rename = (list: { id: string; name: string }[], done: () => void) =>
      runStep(
        () =>
          api.renameSeatingTables(
            event.id,
            list.map((one) => ({ id: one.id, name: one.name, version: versionNow(one.id) })),
          ),
        done,
      );

    rename(names, () => {
      record({
        kind: 'name',
        changes: names.flatMap((one) => {
          const was = before.find((other) => other.id === one.id);

          return was == null || was.name === one.name
            ? []
            : [{ id: one.id, name: was.name, before: was.name, after: one.name }];
        }),
      });
      roomDone(words);
    });
  };

  const sectionStep = (sectionId: string | null, words: string) => {
    const before = chosenItems.map((item) => ({
      kind: item.kind,
      id: item.one.id,
      sectionId: item.one.sectionId,
    }));
    const section = (list: typeof before, done: () => void) =>
      runStep(
        () =>
          api.sectionSeatingItems(
            event.id,
            list.map((one) => ({ ...refNow(one.kind, one.id), sectionId: one.sectionId })),
          ),
        done,
      );

    section(
      before.map((one) => ({ ...one, sectionId })),
      () => {
        record({
          kind: 'section',
          changes: chosenItems.flatMap((item) =>
            item.one.sectionId === sectionId
              ? []
              : [
                  {
                    id: item.one.id,
                    kind: item.kind,
                    name: itemName(t, item),
                    before: item.one.sectionId,
                    after: sectionId,
                  },
                ],
          ),
        });
        roomDone(words);
      },
    );
  };

  const duplicateStep = () => {
    const items = chosenItems;

    runStep(
      () =>
        api.duplicateSeatingItems(
          event.id,
          items.map((item) => refNow(item.kind, item.one.id)),
        ),
      (answer) => {
        pick(answer.chosen);
        record({ kind: 'add', made: madeOf(answer.chosen) });
        roomDone(t('seating.duplicatedMany', { count: answer.chosen.length }));
      },
    );
  };

  const deleteStep = (items: FloorItem[]) => {
    runStep(
      () =>
        api.deleteSeatingItems(
          event.id,
          items.map((item) => refNow(item.kind, item.one.id)),
        ),
      (answer) => {
        const freed = answer.moves;
        const tables = onlyTables(items);

        pick([]);
        record({
          kind: 'delete',
          made: items.map((item) => ({
            id: item.one.id,
            name: itemName(t, item),
            item: restoredWith(item, freed),
          })),
        });
        roomDone(
          [
            t(tables ? 'seating.deletedEmptyTables' : 'seating.deletedEmptyItems', {
              count: items.length,
            }),
            ...(freed.length === 0 ? [] : [t('seating.movedToTrayDone', { count: freed.length })]),
          ].join(' '),
        );
        focusWhenFree(() => document.querySelector<HTMLButtonElement>('.st-bar [data-act="undo"]'));
      },
    );
  };

  const steps: SelectionSteps = {
    move: moveStep,
    refuse: refuseStep,
    rename: renameStep,
    section: sectionStep,
    duplicate: duplicateStep,
    askDelete: () =>
      setAsking({ kind: 'deleteItems', ids: chosenItems.map((item) => item.one.id) }),
  };

  const startPlacing = (next: Placing) => {
    setPanel(null);
    setSeveral([]);
    setNotice(null);
    setPointed(null);
    setPlacing(next);
  };

  const placeAt = async (at: Point): Promise<void> => {
    const kind = placing;
    const landing = landingFor?.(at) ?? null;

    setPointed(null);
    if (kind == null || landing == null) return;
    if (!another) setPlacing(null);
    setLanded((was) => [...was, landing]);
    const added = await place(() =>
      kind.kind === 'table'
        ? api.addSeatingTable(event.id, kind.shape)
        : kind.kind === 'row'
          ? api.addSeatingRow(event.id)
          : api.addSingleSeat(event.id),
    );

    setLanded((was) => was.filter((one) => one !== landing));
    const item = added == null ? null : itemOf(added.id, newest.current);

    if (item == null) return;
    const { xCm, yCm } = landing.one;

    arrange([{ ...placementOf(item), xCm, yCm }], false, undefined, undoing.current, null);
    if (!another) open({ kind: item.kind, id: item.one.id });
  };

  const duplicate = (item: FloorItem) => {
    if (item.kind === 'seat') return;
    const copying =
      item.kind === 'table'
        ? () => api.duplicateSeatingTable(event.id, item.one.id, newestOf(item.one).version)
        : () => api.duplicateSeatingRow(event.id, item.one.id, newestOf(item.one).version);

    void place(copying).then((copy) => {
      if (copy == null) return;
      open(
        {
          kind: item.kind,
          id: copy.id,
          said: t('seating.duplicated', {
            name: item.kind === 'row' ? t('seating.rowName', { label: copy.name }) : copy.name,
            of: itemName(t, item),
          }),
        },
        true,
      );
    });
  };

  const onItemKey = (event: ReactKeyboardEvent<SVGGElement>, item: FloorItem) => {
    if (locked || plan == null) return;
    const target = event.target as Element;

    if (!target.matches(ITEM)) return;
    const id = item.one.id;
    const chosen = chosenIds.includes(id);
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const arrow = arrows[event.key];

    if (arrow != null && party != null) {
      event.preventDefault();
      const order = inReadingOrder(floorItems(plan));
      const back = arrow[0] + arrow[1] < 0;
      const at = order.findIndex((one) => one.one.id === id);
      const next =
        at < 0
          ? order.at(back ? -1 : 0)
          : order[(at + (back ? -1 : 1) + order.length) % order.length];

      if (next != null)
        document
          .querySelector<SVGElement>(`.st-room [${itemAttribute(next.kind)}="${next.one.id}"]`)
          ?.focus();
      return;
    }
    if (arrow != null) {
      if (!chosen) return;
      event.preventDefault();
      const step = keyStep(system, event.shiftKey);
      const moving = chosenIds.flatMap((one) => itemOf(one) ?? []);
      const [mx, my] = shiftWithin(moving.map(footprintOf), plan, [
        arrow[0] * step,
        arrow[1] * step,
      ]);

      if (mx === 0 && my === 0) {
        keepClear(target);
        return;
      }
      keyed.current = id;
      arrange(
        moving.map((one) => ({
          ...placementOf(one),
          xCm: Math.round(one.one.xCm + mx),
          yCm: Math.round(one.one.yCm + my),
        })),
      );
      setHeard(
        t('seating.movedTo', {
          name: itemName(t, item),
          across: lengths(Math.round(item.one.xCm + mx)),
          down: lengths(Math.round(item.one.yCm + my)),
        }),
      );
      return;
    }
    if ((event.key === 'r' || event.key === 'R') && !event.metaKey && !event.ctrlKey) {
      if (!chosen || chosenIds.length !== 1 || item.kind === 'seat') return;
      if (item.kind === 'table' && isRoundShape(item.one.shape)) return;
      event.preventDefault();
      const rotation = (item.one.rotation + SEATING_LIMITS.rotationStep) % 360;

      if (!insideRoom({ ...footprintOf(item), rotation }, plan)) {
        setNotice(t('seating.outside', { name: itemName(t, item) }));
        keepClear(target);
        return;
      }
      keyed.current = id;
      arrange([{ ...placementOf(item), rotation }]);
      setHeard(t('seating.turnedTo', { name: itemName(t, item), degrees: rotation }));
      return;
    }
    if ((event.key === 'd' || event.key === 'D') && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (chosen && chosenIds.length === 1) duplicate(item);
      else if (chosen && chosenIds.length > 1) duplicateStep();
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && chosen && chosenIds.length > 1) {
      event.preventDefault();
      setAsking({ kind: 'deleteItems', ids: chosenIds });
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && chosen && chosenIds.length === 1) {
      event.preventDefault();
      setAsking({
        kind:
          item.kind === 'table' ? 'deleteTable' : item.kind === 'row' ? 'deleteRow' : 'deleteSeat',
        id,
      });
    }
  };

  const panWith = (event: ReactPointerEvent<Element>) => {
    const box = boxing.current;
    const fingers = touches.current.size > 1;

    if (box != null && fingers) {
      boxing.current = null;
      setBoxDrawn(null);
      setPanel(box.before.panel);
      setSeveral(box.before.several);
    }
    press.current = {
      from: [event.clientX, event.clientY],
      moved: false,
      fingers,
      pointer: event.pointerId,
    };
  };

  const joinsBox = (event: ReactPointerEvent<Element>) => {
    if (event.pointerType !== 'touch' || boxing.current == null || touches.current.size === 0)
      return false;
    touches.current.add(event.pointerId);
    dragged.current = true;
    panWith(event);
    return true;
  };

  const onItemDown = (event: ReactPointerEvent<Element>, item: FloorItem) => {
    if (joinsBox(event)) return;
    if (locked || placing != null || pickedGuest != null || event.button !== 0) return;
    dragged.current = false;
    const id = item.one.id;
    const ids = chosenIds.includes(id) && !event.shiftKey && !adding ? chosenIds : [id];

    drag.current = {
      kind: 'move',
      lead: id,
      from: [event.clientX, event.clientY],
      origins: ids.flatMap((one) => itemOf(one) ?? []),
      moved: false,
      pointer: event.pointerId,
      last: [],
    };
  };

  const onHandleDown = (
    event: ReactPointerEvent<SVGRectElement>,
    table: Table,
    pressed: Handle,
  ) => {
    if (joinsBox(event) || event.button !== 0) return;
    const at = toCm(event.clientX, event.clientY);
    const handle =
      at == null
        ? pressed
        : pressedHandle(
            table,
            pressed,
            turned([at[0] - table.xCm, at[1] - table.yCm], -table.rotation),
          );

    if (handle == null) onItemDown(event, { kind: 'table', one: table });
    else drag.current = { kind: 'resize', table, handle, pointer: event.pointerId, last: null };
  };

  const toCm = (clientX: number, clientY: number): [number, number] | null => {
    const box = canvasNode.current?.getBoundingClientRect();
    const { s, ox, oy } = where.current;

    return box == null ? null : [(clientX - box.left - ox) / s, (clientY - box.top - oy) / s];
  };

  useEffect(() => {
    const move = (pointer: PointerEvent) => {
      const now = drag.current;

      if (now == null || now.pointer !== pointer.pointerId || plan == null) return;
      if (now.kind === 'move') {
        const dx = pointer.clientX - now.from[0];
        const dy = pointer.clientY - now.from[1];
        const lead = now.origins.find((one) => one.one.id === now.lead);

        if (lead == null || (!now.moved && Math.hypot(dx, dy) < PAN_FROM_PX)) return;
        now.moved = true;
        const { s, snap: snapping } = where.current;
        const [mx, my] = shiftWithin(now.origins.map(footprintOf), plan, [
          snapToGrid(lead.one.xCm + dx / s, system, snapping) - lead.one.xCm,
          snapToGrid(lead.one.yCm + dy / s, system, snapping) - lead.one.yCm,
        ]);

        now.last = now.origins.map((one) => ({
          ...placementOf(one),
          xCm: Math.round(one.one.xCm + mx),
          yCm: Math.round(one.one.yCm + my),
        }));
        setPlacements((was) => ({
          ...was,
          ...Object.fromEntries(now.last.map((one) => [one.id, one])),
        }));
        setTip({
          id: now.lead,
          words: t('seating.tip', {
            across: lengths(Math.round(lead.one.xCm + mx)),
            down: lengths(Math.round(lead.one.yCm + my)),
          }),
        });
        return;
      }
      const at = toCm(pointer.clientX, pointer.clientY);

      if (at == null) return;
      const table = now.table;
      const [lx, ly] = turned([at[0] - table.xCm, at[1] - table.yCm], -table.rotation);
      const sized = (cm: number) =>
        Math.min(
          SEATING_LIMITS.tableSizeMaximumCm,
          Math.max(SEATING_LIMITS.tableSizeMinimumCm, Math.round(cm / SIZE_STEP_CM) * SIZE_STEP_CM),
        );
      const round = isRoundShape(table.shape);
      const across = now.handle.includes('e') || now.handle.includes('w');
      const along = now.handle.includes('n') || now.handle.includes('s');
      const widthCm = round
        ? sized(2 * Math.max(Math.abs(lx), Math.abs(ly)))
        : across
          ? sized(2 * Math.abs(lx))
          : table.widthCm;
      const lengthCm = round ? widthCm : along ? sized(2 * Math.abs(ly)) : table.lengthCm;
      const resized = { ...table, widthCm, lengthCm };

      if (!insideRoom(footprintOf({ kind: 'table', one: resized }), plan)) return;
      const placement: Placement = {
        ...placementOf({ kind: 'table', one: table }),
        widthCm,
        lengthCm,
      };

      now.last = placement;
      setPlacements((was) => ({ ...was, [table.id]: placement }));
      setTip({ id: table.id, words: tableSizeWords(t, locale, resized, system) });
    };
    const up = (pointer: PointerEvent) => {
      const now = drag.current;

      if (now == null || now.pointer !== pointer.pointerId) return;
      drag.current = null;
      setTip(null);
      if (now.kind === 'resize') {
        if (now.last != null) arrange([now.last]);
        return;
      }
      if (!now.moved) return;
      dragged.current = true;
      arrange(now.last);
      const lead = now.origins.find((one) => one.one.id === now.lead);

      if (lead != null && now.origins.length === 1 && !chosenIds.includes(now.lead))
        open({ kind: lead.kind, id: lead.one.id }, true);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });

  useEffect(() => {
    const move = (pointer: PointerEvent) => {
      const now = boxing.current;

      if (now == null || now.pointer !== pointer.pointerId || shown == null) return;
      if (
        !now.moved &&
        Math.hypot(pointer.clientX - now.at[0], pointer.clientY - now.at[1]) < PAN_FROM_PX
      )
        return;
      now.moved = true;
      const to = toCm(pointer.clientX, pointer.clientY);

      if (to == null) return;
      const box = rectOf(now.from, to);
      const hits = touchedBy(floorItems(shown), box);

      setBoxDrawn(box);
      pick([...now.base, ...hits.filter((id) => !now.base.includes(id))]);
    };
    const up = (pointer: PointerEvent) => {
      touches.current.delete(pointer.pointerId);
      const now = boxing.current;

      if (now == null || now.pointer !== pointer.pointerId) return;
      boxing.current = null;
      if (!now.moved) return;
      panned.current = true;
      setBoxDrawn(null);
      setHeard(t('seating.chosenCount', { count: chosenIds.length }));
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });

  useEffect(() => {
    const keys = () => setKeyboard(true);
    const pointer = () => setKeyboard(false);

    window.addEventListener('keydown', keys);
    window.addEventListener('pointerdown', pointer);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('pointerdown', pointer);
    };
  }, []);

  const ctx: PlanApi = {
    event,
    system,
    plan,
    readOnly,
    layouts,
    send,
    newest: newestOf,
    place,
    remove,
    adopt: onSeating,
    reloads,
    notice,
    note,
    keepNote: setNote,
    open,
    ask: setAsking,
    showOutside: setOutside,
    arrange,
    startPlacing,
  };
  const { addRow, addSeat } = useAddRowAndSeat(ctx);

  let canvas: ReactNode = null;
  let cards: ReactNode = null;

  if (plan != null) {
    const { s, ox, oy } = camera;
    const rw = plan.widthCm * s;
    const rl = plan.lengthCm * s;
    const step = 100 * s;
    const lines: ReactNode[] = [];

    if (step >= 6) {
      for (let i = 1; i < plan.widthCm / 100; i += 1)
        lines.push(
          <line
            key={`x${i}`}
            className={i % 5 === 0 ? 'st-grid is-five' : 'st-grid'}
            x1={ox + i * step}
            y1={oy}
            x2={ox + i * step}
            y2={oy + rl}
          />,
        );
      for (let j = 1; j < plan.lengthCm / 100; j += 1)
        lines.push(
          <line
            key={`y${j}`}
            className={j % 5 === 0 ? 'st-grid is-five' : 'st-grid'}
            x1={ox}
            y1={oy + j * step}
            x2={ox + rw}
            y2={oy + j * step}
          />,
        );
    }
    const words = { width: lengths(plan.widthCm), roomLength: lengths(plan.lengthCm) };
    const banner =
      empty &&
      !readOnly &&
      placing == null &&
      (bar ?? heldBar) == null &&
      openFloorRows(floorCard).length === 0;
    const bannerTop = banner && plan.features.length > 0;
    const caption = roomCaption(
      plan.roomName,
      {
        line: (name) =>
          name == null
            ? t('seating.roomLineUnnamed', words)
            : t('seating.roomLine', { name, ...words }),
        cut: (name) => t('seating.roomNameCut', { name }),
      },
      ox,
      size.w,
      {
        clear: {
          y: oy - 14,
          banner:
            bannerTop && bannerBox != null
              ? { left: bannerBox.x0, top: bannerBox.y0, bottom: bannerBox.y1 }
              : null,
        },
      },
    );
    const drawn = shown ?? plan;
    const seatChosenOn = (item: FloorItem): number | null =>
      shownPanel?.kind === 'chair' && shownPanel.id === item.one.id
        ? shownPanel.seat
        : shownPanel?.kind === 'row' && shownPanel.id === item.one.id
          ? (shownPanel.seat ?? null)
          : null;
    const litOn = (item: FloorItem) =>
      chosenIds.includes(item.one.id) || chosenItem === item.one.id;
    const ordered = inReadingOrder(floorItems(drawn));
    const ghost =
      pointed == null
        ? null
        : (landingFor?.([(pointed[0] - ox) / s, (pointed[1] - oy) / s]) ?? null);
    const over =
      drawn.features.length === 0
        ? []
        : coversAt(t, [...ordered, ...landed, ...(ghost == null ? [] : [ghost])], s);
    const pills = placePills(
      ordered.flatMap((item) =>
        ringStacks(
          item,
          rings[item.one.id] ?? [],
          s,
          ox,
          oy,
          litOn(item) && (item.kind === 'seat' || seatChosenOn(item) == null),
        ),
      ),
      { x0: 0, y0: 0, x1: size.w, y1: size.h },
      tools,
      [
        {
          x0: caption.x,
          y0: oy - 14 - 9,
          x1: caption.x + captionWidth(caption.text),
          y1: oy - 14 + 9,
        },
        ...ordered.flatMap(
          (item) =>
            nameBox(
              item,
              item.kind === 'row' ? t('seating.rowName', { label: item.one.label }) : item.one.name,
              s,
              ox,
              oy,
              party == null,
              size.w,
            ) ?? [],
        ),
      ],
    );
    const handled =
      !readOnly &&
      placing == null &&
      tab === 'arrange' &&
      shownPanel?.kind === 'table' &&
      several.length < 2
        ? (drawn.tables.find((one) => one.id === shownPanel.id) ?? null)
        : null;
    const tipped = tip == null ? null : itemOf(tip.id, drawn);
    const columns = readWhole(grid.columns, COLUMNS_MAX);
    const gap = readGap(grid.gap, system, locale);
    const gridOutlines =
      fold === 'grid' && chosenItems.length > 1 && columns != null && gap != null && !readOnly
        ? outlinesOf(drawn, chosenItems, gridOf(chosenItems, columns, gap).moved)
        : [];

    const showChairTip = (shownTip: ChairTip | null) =>
      setChairTip(
        party == null || shownTip == null ? null : { pick: party.lead.id, tip: shownTip },
      );
    const pickBar: StepBar | null =
      party == null
        ? null
        : {
            tone: 'pick',
            words:
              party.companions.length === 0
                ? t('seating.pickOne', { name: seatingName(t, party.lead) })
                : t('seating.pickParty', {
                    name: seatingName(t, party.lead),
                    count: party.companions.length,
                  }),
            acts: [{ label: t('seating.cancel'), run: cancelPick }],
          };
    const shownBar = bar ?? heldBar ?? pickBar;
    const movingItem = moveFrom == null ? null : itemOf(moveFrom);

    cards = (
      <>
        <div className="st-view-wrap">
          {(shownBar != null || movingItem != null) && (
            <div className="st-view-top">
              {shownBar != null && <StepLine bar={shownBar} onUndo={undo} />}
              {movingItem != null && (
                <MoveAllPop
                  plan={plan}
                  from={movingItem}
                  onMove={(to) => moveAll(movingItem, to)}
                  inline
                />
              )}
            </div>
          )}
          {seatingView === 'list' && <AssistBanner plan={assisted ?? plan} />}
          {seatingView === 'list' ? (
            <ListView
              plan={assisted ?? plan}
              readOnly={readOnly}
              picking={party == null ? null : peopleIn(party)}
              picked={party?.lead.id ?? null}
              canSwap={party != null && (movingFrom != null || peopleIn(party) === 1)}
              moving={movingFrom}
              onPick={pickSeated}
              onCancel={cancelPick}
              onSeat={(item, seat) =>
                listAct(() => seatAt(item, seat ?? (item.kind === 'seat' ? 1 : null)))
              }
              onSwap={(item, there) => listAct(() => swapAt(item, there, null))}
              onUnseat={(item, seat) => listAct(() => unseatOne(item, seat))}
              onUnseatAll={(item) => listAct(() => unseatAll(item))}
              onMoveAll={openMoveAll}
            />
          ) : (
            <TablesView
              plan={assisted ?? plan}
              section={cardSection}
              onSection={setCardSection}
              lit={(item) => chosenIds.includes(item.one.id) || shownBar?.lit === item.one.id}
              picking={party != null}
              moving={movingFrom}
              readOnly={readOnly}
              onCard={(item) =>
                party != null
                  ? seatAt(item, item.kind === 'seat' ? 1 : null)
                  : open({ kind: item.kind, id: item.one.id }, true)
              }
              onChair={(item, seat) =>
                party != null ? seatAt(item, seat) : pickSeated(item, seat)
              }
            />
          )}
        </div>
        {plan != null ? (
          <SeatingPrint eventId={event.id} readOnly={readOnly} around={saveLine} />
        ) : (
          saveLine(null)
        )}
      </>
    );

    canvas = (
      <>
        {banner ? (
          <div
            ref={placeBanner}
            className={`st-float st-bar is-tint is-floor${bannerTop ? ' is-top' : ''}`}
            role="status"
            aria-live="polite"
          >
            <Glyph name="info" size={17} weight={2.2} />
            <p>{t('seating.firstItem')}</p>
          </div>
        ) : (
          <div className="st-float st-under-views" ref={placeFloat}>
            {!locked && !empty && placing == null && party == null && (
              <ChooseBar
                measure={placeChoose}
                plan={plan}
                adding={adding}
                kindMenu={kindMenu}
                onChoose={pick}
                onAdding={(on) => {
                  setAdding(on);
                  setKindMenu(false);
                }}
                onKindMenu={setKindMenu}
              />
            )}
            {held
              ? !checkingKept &&
                !restoringKept && (
                  <KeptAsk count={kept.length} onDiscard={discardKept} onRestore={restoreKept} />
                )
              : shownBar != null && <StepLine bar={shownBar} onUndo={undo} />}
          </div>
        )}
        {moveFrom != null && itemOf(moveFrom) != null && (
          <MoveAllPop
            plan={plan}
            from={itemOf(moveFrom)!}
            onMove={(to) => moveAll(itemOf(moveFrom)!, to)}
          />
        )}
        {party != null && choice != null && itemOf(choice.id) != null && (
          <SeatChoicePop
            kind={choice.kind}
            name={choice.name}
            words={choice.words}
            go={choice.go}
            left={Math.max(16, ox + itemOf(choice.id)!.one.xCm * s - 165)}
            top={oy + boxOf(itemOf(choice.id)!).y1 * s + 12}
            onCancel={closeChoice}
          />
        )}
        <svg
          className="st-room"
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          role="group"
          onMouseDown={(event) => {
            if (spaceHeld.current || placing != null || pressPlaced.current) event.preventDefault();
          }}
          onPointerMove={(event) => {
            const box = canvasNode.current?.getBoundingClientRect();

            if (placing == null || box == null || event.pointerType === 'touch') return;
            setPointed([event.clientX - box.left, event.clientY - box.top]);
          }}
          onPointerLeave={() => setPointed(null)}
          onClickCapture={(event) => {
            if (pressPlaced.current && event.detail > 0) event.stopPropagation();
            pressPlaced.current = false;
          }}
          onPointerDown={(event) => {
            panned.current = false;
            pressPlaced.current = false;
            if (event.button !== 0) return;
            if (placing != null) {
              const at = toCm(event.clientX, event.clientY);

              pressPlaced.current = true;
              if (at != null) void placeAt(at);
              return;
            }
            if (!isFloor(event.target)) return;
            if (event.pointerType === 'touch') touches.current.add(event.pointerId);
            const at = toCm(event.clientX, event.clientY);

            if (!locked && !spaceHeld.current && touches.current.size < 2 && at != null) {
              boxing.current = {
                from: at,
                at: [event.clientX, event.clientY],
                base: event.shiftKey || adding ? chosenIds : [],
                before: { panel, several },
                moved: false,
                pointer: event.pointerId,
              };
              return;
            }
            panWith(event);
          }}
          aria-label={
            plan.roomName == null
              ? t('seating.roomGroupUnnamed', {
                  width: lengths(plan.widthCm, 'long'),
                  roomLength: lengths(plan.lengthCm, 'long'),
                })
              : t('seating.roomGroup', {
                  name: plan.roomName,
                  width: lengths(plan.widthCm, 'long'),
                  roomLength: lengths(plan.lengthCm, 'long'),
                })
          }
        >
          <rect
            className="st-floor"
            x={ox}
            y={oy}
            width={rw}
            height={rl}
            onClick={() => {
              if (panned.current) panned.current = false;
              else if (adding) setKindMenu(false);
              else if (several.length > 1) setSeveral([]);
              else if (chosenAttribute != null) open(null);
            }}
          />
          {lines}
          <rect className="st-walls" x={ox} y={oy} width={rw} height={rl} />
          <text
            className="st-room-line"
            x={caption.x}
            y={oy - 14}
            dominantBaseline="central"
            aria-hidden="true"
          >
            {caption.text}
          </text>
          {outside != null &&
            (outside.side === 'width' ? (
              <line
                className="st-new-wall"
                x1={ox + outside.cm * s}
                y1={oy}
                x2={ox + outside.cm * s}
                y2={oy + rl}
              />
            ) : (
              <line
                className="st-new-wall"
                x1={ox}
                y1={oy + outside.cm * s}
                x2={ox + rw}
                y2={oy + outside.cm * s}
              />
            ))}
          <FeatureLayer
            plan={drawn}
            system={system}
            s={s}
            ox={ox}
            oy={oy}
            chosen={shownPanel?.kind === 'feature' ? shownPanel.id : null}
            readOnly={locked}
            picking={party != null}
            placing={placing != null}
            over={over}
            toCm={toCm}
            onChoose={(feature) => {
              if (held) return;
              if (party != null) refuseStep(notASeatWords(t, feature));
              else {
                setTab('arrange');
                open({ kind: 'feature', id: feature.id }, true);
              }
            }}
            onArrange={(placement) => arrange([placement])}
            onRefused={refuseStep}
          />
          <ProposedRoom card={floorCard} plan={drawn} s={s} ox={ox} oy={oy} />
          <PillsContext value={pills}>
            {ordered.map((item) => {
              const id = item.one.id;
              const lit = litOn(item);
              const outlined = (outside?.ids.includes(id) ?? false) || overlaps.has(id);
              const drawing =
                item.kind === 'table' ? (
                  <TableDrawing
                    plan={drawn}
                    table={item.one}
                    s={s}
                    ox={ox}
                    oy={oy}
                    chosen={lit}
                    chosenSeat={
                      shownPanel?.kind === 'chair' && shownPanel.id === id ? shownPanel.seat : null
                    }
                    outside={outlined}
                    picking={party != null}
                    tinted={party != null && pointedAt === id}
                    onChairTip={showChairTip}
                    onChoose={() =>
                      party != null ? seatAt(item) : open({ kind: 'table', id }, true)
                    }
                    onChair={(seat) => sitOn(item, seat)}
                    onChairSpace={(seat, repeat) =>
                      holdSpaceOn(id, repeat, { shift: false, chair: seat })
                    }
                  />
                ) : item.kind === 'row' ? (
                  <RowDrawing
                    plan={drawn}
                    row={item.one}
                    s={s}
                    ox={ox}
                    oy={oy}
                    chosen={lit}
                    chosenSeat={
                      shownPanel?.kind === 'row' && shownPanel.id === id
                        ? (shownPanel.seat ?? null)
                        : null
                    }
                    outside={outlined}
                    picking={party != null}
                    tinted={party != null && pointedAt === id}
                    onChairTip={showChairTip}
                    onChoose={() =>
                      party != null ? seatAt(item) : open({ kind: 'row', id }, true)
                    }
                    onChair={(seat) => sitOn(item, seat)}
                    onChairSpace={(seat, repeat) =>
                      holdSpaceOn(id, repeat, { shift: false, chair: seat })
                    }
                  />
                ) : (
                  <SingleSeatDrawing
                    plan={drawn}
                    seat={item.one}
                    s={s}
                    ox={ox}
                    oy={oy}
                    width={size.w}
                    chosen={lit}
                    outside={outlined}
                    onChoose={() =>
                      party != null
                        ? seatAt(item, 1)
                        : pickFrom(item, 1) || open({ kind: 'seat', id }, true)
                    }
                  />
                );

              return (
                <g
                  key={id}
                  className={locked ? undefined : 'st-movable'}
                  onPointerDown={(event) => onItemDown(event, item)}
                  onPointerEnter={() => setPointedAt(id)}
                  onPointerLeave={() => setPointedAt((now) => (now === id ? null : now))}
                  onClickCapture={(event) => {
                    if (dragged.current) {
                      dragged.current = false;
                      event.stopPropagation();
                    } else if ((event.shiftKey || adding) && !locked) {
                      event.stopPropagation();
                      toggle(id);
                    }
                  }}
                  onKeyDownCapture={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    if (!(event.target as Element).matches(ITEM)) return;
                    if (event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      holdSpaceOn(id, event.repeat, { shift: event.shiftKey });
                      return;
                    }
                    if ((event.shiftKey || adding) && !locked) {
                      event.preventDefault();
                      event.stopPropagation();
                      toggle(id);
                    }
                  }}
                  onKeyDown={(event) => onItemKey(event, item)}
                  onFocus={(event) => {
                    if ((event.target as Element).matches(ITEM)) setFocusId(id);
                  }}
                  onBlur={() => setFocusId(null)}
                >
                  {drawing}
                </g>
              );
            })}
          </PillsContext>
          {ghost != null && (
            <g className="st-placing" aria-hidden="true">
              <ItemPreview plan={drawn} item={ghost} s={s} ox={ox} oy={oy} />
            </g>
          )}
          {gridOutlines.map((one) => (
            <rect
              key={`${one.x0}-${one.y0}`}
              className={one.amber ? 'st-outline is-amber' : 'st-outline'}
              x={ox + one.x0 * s}
              y={oy + one.y0 * s}
              width={(one.x1 - one.x0) * s}
              height={(one.y1 - one.y0) * s}
              aria-hidden="true"
            />
          ))}
          {boxDrawn != null && (
            <rect
              className="st-box-drawn"
              x={ox + boxDrawn.x0 * s}
              y={oy + boxDrawn.y0 * s}
              width={(boxDrawn.x1 - boxDrawn.x0) * s}
              height={(boxDrawn.y1 - boxDrawn.y0) * s}
              aria-hidden="true"
            />
          )}
          {handled != null && (
            <TableHandles
              table={handled}
              s={s}
              ox={ox}
              oy={oy}
              onDown={(event, handle) => onHandleDown(event, handled, handle)}
            />
          )}
          {party != null &&
            freeTags(drawn, floorItems(drawn), s, ox, oy, (n) => freeTagWords(t, n)).map((tag) => (
              <FreeTag key={`free-${tag.id}`} x={tag.x} y={tag.y} n={tag.n} />
            ))}
          {party != null && chairTip?.pick === party.lead.id && s >= CHAIRS_FROM_SCALE && (
            <ChairTipDrawing tip={chairTip.tip} width={size.w} cover={cover} />
          )}
          {tipped != null && tip != null && (
            <Tip
              x={ox + tipped.one.xCm * s + 26}
              y={oy + tipped.one.yCm * s + 30}
              words={tip.words}
            />
          )}
        </svg>
        {plan != null ? (
          <SeatingPrint eventId={event.id} readOnly={readOnly} around={saveLine} />
        ) : (
          saveLine(null)
        )}
        {placing != null && (
          <PlacingBars
            placing={placing}
            snap={snap}
            another={another}
            onAnother={setAnother}
            onCentre={() =>
              void placeAt([
                Math.min(Math.max((size.w / 2 - ox) / s, 0), plan.widthCm),
                Math.min(Math.max((size.h / 2 - oy) / s, 0), plan.lengthCm),
              ])
            }
            onStop={() => setPlacing(null)}
          />
        )}
        {keysShown && <KeysStrip system={system} />}
        {adding && !locked && <RulesStrip />}
        <p className="visually-hidden" aria-live="polite">
          {heard}
        </p>
        {!locked && (
          <AddTable
            ctx={ctx}
            floor={size.w}
            placing={placing != null}
            crowded={crowded}
            onCrowded={setCrowded}
            onRow={addRow}
            onSeat={addSeat}
          />
        )}
        {!locked && placing == null && (
          <AddToRoom
            ctx={ctx}
            onAdded={(feature, atCentre) => {
              const name = featureName(t, feature);

              setTab('arrange');
              open({ kind: 'feature', id: feature.id });
              setBar({
                tone: 'undo',
                words: t(atCentre ? 'seating.featureAddedCentre' : 'seating.featureAddedNearest', {
                  name,
                  context: feature.kind,
                }),
                undo: () =>
                  void remove(() => {
                    const now = newestOf(feature);

                    return api.deleteRoomFeature(event.id, now.id, now.version);
                  }).then((done) => {
                    if (done) undone();
                  }),
                givesWay: true,
              });
            }}
          />
        )}
        <ZoomControls camera={camera} />
        {s >= SMALL_MAP_FROM_SCALE - 1e-9 && (
          <SmallMap plan={plan} view={{ x: -ox / s, y: -oy / s, w: size.w / s, h: size.h / s }} />
        )}
      </>
    );
  } else if (shownPanel?.kind === 'start') {
    const width = readRoomSide(start.width, system, locale);
    const length = readRoomSide(start.length, system, locale);

    if (width.kind === 'cm' && length.kind === 'cm') {
      const { s, ox, oy } = fitOf(size.w, size.h, { w: width.cm, l: length.cm });

      canvas = (
        <svg
          className="st-room"
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          aria-hidden="true"
        >
          <rect className="st-floor" x={ox} y={oy} width={width.cm * s} height={length.cm * s} />
          <rect className="st-walls" x={ox} y={oy} width={width.cm * s} height={length.cm * s} />
        </svg>
      );
    } else
      canvas = (
        <div className="st-start-hint">
          <p>{t('seating.startHint')}</p>
        </div>
      );
  }

  if (plan == null && shownPanel?.kind === 'fromLayout')
    canvas = <LayoutPreview layout={picked} system={system} />;

  if (plan == null && shownPanel?.kind !== 'start' && shownPanel?.kind !== 'fromLayout')
    return (
      <div className="st-main is-none">
        <div className="st-no-plan lay-no-plan">
          <section className="desk-card st-plan-card">
            <span
              className={`st-card-mesh today-cover is-${meshFor(event.id)}`}
              aria-hidden="true"
            />
            <span className="st-card-scrim" aria-hidden="true" />
            {PIECES.map((piece) => (
              <span key={piece} className={`desk-piece p${piece}`} aria-hidden="true" />
            ))}
            <div className="desk-card-inner">
              <Says>{t('seating.noPlan')}</Says>
              <OnCard>{t('seating.noPlanLine')}</OnCard>
              {!readOnly && (
                <CardStep
                  label={t('seating.startPlan')}
                  onClick={() => {
                    setStart({ name: '', width: '', length: '' });
                    setTab('arrange');
                    open({ kind: 'start' });
                  }}
                />
              )}
              {layouts && (
                <CardStep
                  label={t('seating.layouts.startFrom')}
                  onClick={() => {
                    setPicked(null);
                    setTab('arrange');
                    open({ kind: 'fromLayout' });
                  }}
                />
              )}
            </div>
          </section>
        </div>
      </div>
    );

  let body: ReactNode;

  if (shownPanel?.kind === 'start')
    body = (
      <StartForm
        ctx={ctx}
        draft={start}
        onDraft={setStart}
        onStarted={() => {
          open(null);
        }}
      />
    );
  else if (shownPanel?.kind === 'fromLayout')
    body = <FromLayoutPanel ctx={ctx} chosen={picked} onChosen={setPicked} onTold={tell} />;
  else if (plan == null) body = null;
  else if (shownPanel?.kind === 'room') body = <RoomSettings key={reloads} ctx={ctx} plan={plan} />;
  else if (shownPanel?.kind === 'layouts')
    body = <LayoutsPanel ctx={ctx} plan={plan} onTold={tell} />;
  else if (shownPanel?.kind === 'sectionAdd')
    body = (
      <>
        <RoomHead ctx={ctx} plan={plan} />
        <SectionForm ctx={ctx} plan={plan} id={null} />
      </>
    );
  else if (shownPanel?.kind === 'sectionEdit')
    body = (
      <SectionForm key={`${shownPanel.id}-${reloads}`} ctx={ctx} plan={plan} id={shownPanel.id} />
    );
  else if (several.length > 1)
    body = (
      <>
        {notice != null && <Said>{notice}</Said>}
        <SelectionPanel
          plan={shown ?? plan}
          system={system}
          items={chosenItems}
          adding={adding}
          fold={fold}
          onFold={setFold}
          grid={grid}
          onGrid={setGrid}
          steps={steps}
        />
      </>
    );
  else if (shownPanel?.kind === 'table' || shownPanel?.kind === 'chair') {
    const table = (shown ?? plan).tables.find((one) => one.id === shownPanel.id);

    body =
      table == null ? null : shownPanel.kind === 'table' ? (
        <TablePanel
          key={`${table.id}-${reloads}`}
          ctx={ctx}
          plan={shown ?? plan}
          table={table}
          said={shownPanel.said}
        />
      ) : (
        <ChairPanel ctx={ctx} plan={plan} table={table} seat={shownPanel.seat} />
      );
  } else if (shownPanel?.kind === 'row') {
    const row = (shown ?? plan).rows.find((one) => one.id === shownPanel.id);

    body =
      row == null ? null : (
        <RowPanel
          key={`${row.id}-${reloads}`}
          ctx={ctx}
          plan={shown ?? plan}
          row={row}
          said={shownPanel.said}
          seat={shownPanel.seat ?? null}
        />
      );
  } else if (shownPanel?.kind === 'feature') {
    const feature = (shown ?? plan).features.find((one) => one.id === shownPanel.id);

    body =
      feature == null ? null : (
        <FeaturePanel
          key={`${feature.id}-${reloads}`}
          ctx={ctx}
          plan={shown ?? plan}
          feature={feature}
          onDeleted={(words) => {
            open(null);
            setBar({ tone: 'undo', words });
          }}
        />
      );
  } else if (shownPanel?.kind === 'seat') {
    const seat = (shown ?? plan).singleSeats.find((one) => one.id === shownPanel.id);

    body =
      seat == null ? null : (
        <SingleSeatPanel
          key={`${seat.id}-${reloads}`}
          ctx={ctx}
          plan={shown ?? plan}
          seat={seat}
          said={shownPanel.said}
        />
      );
  } else
    body = (
      <>
        <RoomHead ctx={ctx} plan={plan} />
        <ShareTables ctx={ctx} plan={plan} />
        {notice != null && <Said>{notice}</Said>}
        {readOnly ? (
          <Line>{t('seating.readOnly')}</Line>
        ) : (
          <SnapToGrid on={snap} onChange={setSnap} />
        )}
        <SectionsBlock
          ctx={ctx}
          plan={plan}
          refused={sectionsRefused}
          onRefused={() => setSectionsRefused(true)}
        />
      </>
    );

  const addNote = async (
    guestId: string,
    otherGuestId: string,
    kind: SeatingNoteKind,
    replace: boolean,
  ): Promise<NoteAdded> => {
    try {
      onNotes(await api.addSeatingNote(event.id, { guestId, otherGuestId, kind, replace }));
      return { kind: 'added' };
    } catch (error) {
      if (!(error instanceof ApiError)) return { kind: 'failed' };
      if (!error.is('seating_note_same') && !error.is('seating_note_replaces'))
        return { kind: 'failed' };
      const fresh = await api.seatingNotes(event.id).catch(() => null);

      if (fresh == null) return { kind: 'failed' };
      onNotes(fresh);
      const held = joining(fresh, guestId, otherGuestId);

      if (error.is('seating_note_same')) return { kind: 'same' };
      return held == null ? { kind: 'failed' } : { kind: 'replaces', held };
    }
  };
  const removeNote = async (note: SeatingNote): Promise<boolean> => {
    try {
      onNotes(await api.removeSeatingNote(event.id, note.id));
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        await api.seatingNotes(event.id).then(onNotes, () => undefined);
        return true;
      }
      return false;
    }
  };
  const notesApi: NotesApi | null =
    readOnly || plan == null || book == null || brokenAt == null
      ? null
      : {
          book,
          plan,
          reading,
          byPlace: brokenAt,
          shown: notesShown,
          onShown: setNotesShown,
          guest: notesGuest,
          onGuest: (id) => {
            setNotesGuest(id);
            if (id == null)
              focusWhenFree(() =>
                document.querySelector('.st-panel .st-tabs [aria-selected="true"]'),
              );
            else focusWhenFree(() => document.querySelector('.st-panel [data-focus="title"]'));
          },
          add: addNote,
          remove: removeNote,
          onShow: setShowingNote,
          entry: showingNote?.id ?? null,
        };

  function seatBody(plan: SeatingPlan) {
    const trayOf = (chips: boolean, proposal = false) => (
      <SeatTray
        plan={plan}
        filter={tray}
        onFilter={setTray}
        picked={pickedGuest}
        onPick={pickGuest}
        readOnly={readOnly}
        chips={chips}
        leaveOut={proposal ? inProposal(plan) : undefined}
        proposalTray={proposal ? autoSeatActs : undefined}
      />
    );
    const shownPlace =
      party == null &&
      (shownPanel?.kind === 'table' || shownPanel?.kind === 'chair' || shownPanel?.kind === 'row')
        ? shownPanel.id
        : null;
    const item = itemOf(movingFrom?.id ?? shownPlace ?? '');

    if (notesApi != null && notesShown === 'notes' && party == null)
      return (
        <div className="st-stack is-tray">
          <TraySwitch without={peopleInParties(shownParties(waitingParties(plan.guests), tray))} />
          <NotesList chosen={chosenIds} />
        </div>
      );
    if (item == null || item.kind === 'seat')
      return readOnly ? (
        trayOf(true)
      ) : (
        <>
          <AutoSeatBlock plan={plan} acts={autoSeatActs}>
            {plan.tables.length > 0 && (
              <SeatFromListEntry
                onOpen={() =>
                  void navigate(`/app/events/${encodeURIComponent(event.id)}/seating/list`)
                }
              />
            )}
          </AutoSeatBlock>
          {trayOf(true, true)}
        </>
      );
    return (
      <PlaceGuests
        plan={plan}
        item={item}
        readOnly={readOnly}
        movingSeat={movingFrom?.seat ?? null}
        onPickSeated={pickSeated}
        tray={trayOf(false)}
        onUnseatAll={unseatAll}
        onMoveAll={openMoveAll}
        onRename={rename}
      />
    );
  }

  return (
    <NotesContext value={notesApi}>
      <LayersContext value={layers}>
        <RingsContext value={rings}>
          <div className="st-main" inert={covered}>
            <div
              className={`${
                seatingView === 'list' && plan != null
                  ? 'st-canvas is-list'
                  : seatingView !== 'plan' && plan != null
                    ? 'st-canvas is-tables'
                    : 'st-canvas is-plan'
              }${rowDown ? ' is-row-down' : ''}${toolsWrapped ? ' is-tools-wrapped' : ''}${roomAddUp ? ' is-room-add-up' : ''}`}
              ref={placeCanvasNode}
            >
              {plan != null && (
                <ViewSwitch
                  view={seatingView}
                  onView={(view) => {
                    dropChoice();
                    keepView(view);
                    setSeatingView(view);
                  }}
                />
              )}
              {seatingView !== 'plan' && plan != null ? cards : canvas}
            </div>
            <aside className="st-panel" aria-label={t('seating.panel')}>
              {plan != null && shownPanel?.kind !== 'start' && (
                <div className="st-tabs" role="tablist" aria-label={t('seating.panel')}>
                  {(['arrange', 'seat'] as const).map((one) => (
                    <button
                      key={one}
                      type="button"
                      role="tab"
                      id={`st-tab-${one}`}
                      aria-selected={tab === one}
                      aria-controls="st-panel-body"
                      className={tab === one ? 'st-tab is-on' : 'st-tab'}
                      onClick={() => {
                        setTab(one);
                        if (one === 'arrange') dropPick();
                      }}
                    >
                      {t(one === 'arrange' ? 'seating.arrangeTab' : 'seating.seatTab')}
                    </button>
                  ))}
                </div>
              )}
              <div
                className="st-panel-body"
                id="st-panel-body"
                role={plan != null && shownPanel?.kind !== 'start' ? 'tabpanel' : undefined}
                aria-labelledby={
                  plan != null && shownPanel?.kind !== 'start' ? `st-tab-${tab}` : undefined
                }
              >
                {notesApi != null && notesGuest != null && shownPanel?.kind !== 'start' ? (
                  <GuestNotes key={notesGuest} guestId={notesGuest} />
                ) : tab === 'seat' && plan != null && shownPanel?.kind !== 'start' ? (
                  seatBody(plan)
                ) : (
                  body
                )}
              </div>
            </aside>
          </div>
          <div ref={setHost} className="desk-layers" />
          {asking?.kind === 'deleteItems' && plan != null && (
            <DeleteItemsAsk
              items={asking.ids.flatMap((id) => itemOf(id) ?? [])}
              onKeep={() => setAsking(null)}
              onGo={(items) => {
                setAsking(null);
                deleteStep(items);
              }}
            />
          )}
          {asking != null && asking.kind !== 'deleteItems' && plan != null && (
            <AskFor
              ctx={ctx}
              plan={plan}
              asking={asking}
              onDone={() => {
                setAsking(null);
                open(null);
              }}
              onKeep={() => setAsking(null)}
            />
          )}
        </RingsContext>
      </LayersContext>
    </NotesContext>
  );
}

/** A short party or a taken chair waiting on the host's answer under its table (sc-5030). */
interface SeatChoice {
  kind: 'short' | 'swap';
  id: string;
  attribute: string;
  name: string;
  words: string;
  go: { label: string; run: () => void };
}

function itemAttribute(kind: Panel['kind']): string | null {
  return kind === 'table' || kind === 'chair'
    ? 'data-table'
    : kind === 'row'
      ? 'data-row'
      : kind === 'seat'
        ? 'data-seat'
        : kind === 'feature'
          ? 'data-feature'
          : null;
}

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, textarea, select') != null;
}

function control(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a[href], [role="menuitem"], [role="option"], summary') != null
  );
}

function ItemPreview({
  item,
  ...room
}: {
  plan: SeatingPlan;
  item: FloorItem;
  s: number;
  ox: number;
  oy: number;
}) {
  const drawing = { ...room, preview: true, chosen: false, outside: false, onChoose: () => {} };

  if (item.kind === 'seat') return <SingleSeatDrawing {...drawing} seat={item.one} />;
  return item.kind === 'row' ? (
    <RowDrawing {...drawing} row={item.one} chosenSeat={null} onChair={() => {}} />
  ) : (
    <TableDrawing {...drawing} table={item.one} chosenSeat={null} onChair={() => {}} />
  );
}

function isFloor(target: EventTarget): boolean {
  return (
    target instanceof SVGElement &&
    ['st-room', 'st-floor', 'st-grid', 'st-walls'].some((name) => target.classList.contains(name))
  );
}

/** +, − and Fit the room: the steps stop at 25% and 400%, and a button at its limit stays in the Tab order. */
function ZoomControls({ camera }: { camera: ReturnType<typeof useCamera> }) {
  const { t } = useTranslation();
  const pct = percentOf(camera.s);

  return (
    <div
      className="st-float st-zoom"
      role="group"
      aria-label={t('seating.zoomIs', { share: pct / 100 })}
    >
      <button
        type="button"
        className="st-round-button"
        aria-label={t('seating.zoomOut')}
        aria-disabled={camera.atSmallest}
        onClick={() => {
          if (!camera.atSmallest) camera.step(-1);
        }}
      >
        <Glyph name="minus" size={19} weight={2.2} />
      </button>
      <span className="st-pct" role="status">
        {t('seating.percent', { share: pct / 100 })}
      </span>
      <button
        type="button"
        className="st-round-button"
        aria-label={t('seating.zoomIn')}
        aria-disabled={camera.atLargest}
        onClick={() => {
          if (!camera.atLargest) camera.step(1);
        }}
      >
        <Glyph name="plus" size={19} weight={2.2} />
      </button>
      <button type="button" className="st-tool" onClick={camera.fitRoom}>
        <Glyph name="fit" size={18} weight={2.2} />
        {t('seating.fit')}
      </button>
    </div>
  );
}

/** The bars whose showing or growing pans the plan for a focused item: the small map comes only with a zoom, and a zoom never pans (sc-61042). */
const BY_KEYS_BAR = '.st-float:not(.st-minimap)';

const SMALL_MAP_WIDTH = 160;
const SMALL_MAP_SEAT_CM = 44;

/** From 200%, the whole room small at the bottom right, with the part on screen as a rectangle. */
function SmallMap({
  plan,
  view,
}: {
  plan: SeatingPlan;
  view: { x: number; y: number; w: number; h: number };
}) {
  const s = SMALL_MAP_WIDTH / plan.widthCm;
  const h = Math.round(plan.lengthCm * s);
  const shape = (
    item: { id: string; sectionId: string | null; xCm: number; yCm: number; rotation: number },
    w: number,
    l: number,
    round: boolean,
  ) => {
    const section = sectionOf(plan, item);
    const className = section == null ? 'st-body is-out' : `st-body is-out is-${section.colour}`;
    const x = item.xCm * s;
    const y = item.yCm * s;

    return round ? (
      <circle
        key={item.id}
        className={className}
        cx={f(x)}
        cy={f(y)}
        r={f(Math.max(1.5, (w / 2) * s))}
      />
    ) : (
      <g key={item.id} transform={`translate(${f(x)} ${f(y)}) rotate(${item.rotation})`}>
        <rect
          className={className}
          x={f((-w / 2) * s)}
          y={f((-l / 2) * s)}
          width={f(w * s)}
          height={f(Math.max(1.5, l * s))}
        />
      </g>
    );
  };

  return (
    <div className="st-float st-minimap" aria-hidden="true">
      <svg
        className="st-small-map"
        width={SMALL_MAP_WIDTH}
        height={h}
        viewBox={`0 0 ${SMALL_MAP_WIDTH} ${h}`}
        focusable="false"
      >
        <rect className="st-floor" width={SMALL_MAP_WIDTH} height={h} />
        {plan.tables.map((one) => shape(one, one.widthCm, one.lengthCm, isRoundShape(one.shape)))}
        {plan.rows.map((one) => {
          const [ex, ey] = rowExtent(one);

          return shape(one, 2 * ex, 2 * ey, false);
        })}
        {plan.singleSeats.map((one) =>
          shape({ ...one, rotation: 0 }, SMALL_MAP_SEAT_CM, SMALL_MAP_SEAT_CM, true),
        )}
        <rect
          className="st-walls is-thin"
          x="0.75"
          y="0.75"
          width={SMALL_MAP_WIDTH - 1.5}
          height={h - 1.5}
        />
        <rect
          className="st-view-box"
          x={f(view.x * s)}
          y={f(view.y * s)}
          width={f(view.w * s)}
          height={f(view.h * s)}
        />
      </svg>
    </div>
  );
}

/** Who changed it first, said of what the panel shows. */
function changedKey(panel: Panel | null): string {
  if (panel?.kind === 'table' || panel?.kind === 'chair') return 'seating.changedTable';
  if (panel?.kind === 'row') return 'seating.changedRow';
  if (panel?.kind === 'seat') return 'seating.changedSeat';
  return 'seating.changedFirst';
}

function placedIn(answer: Placed): { id: string; name: string; seats: number } | null {
  const plan = answer.seating.plan;

  if ('tableId' in answer) {
    const table = plan?.tables.find((one) => one.id === answer.tableId);

    return table == null ? null : { id: table.id, name: table.name, seats: table.seats };
  }
  if ('rowId' in answer) {
    const row = plan?.rows.find((one) => one.id === answer.rowId);

    return row == null ? null : { id: row.id, name: row.label, seats: row.seats };
  }
  const seat = plan?.singleSeats.find((one) => one.id === answer.seatId);

  return seat == null ? null : { id: seat.id, name: seat.name, seats: 1 };
}

/** The restore question on the status line, while the plan's items are held (sc-5029). */
function KeptAsk({
  count,
  onDiscard,
  onRestore,
}: {
  count: number;
  onDiscard: () => void;
  onRestore: () => void;
}) {
  const { t } = useTranslation();

  return (
    <StepLine
      bar={{
        tone: 'amber',
        words: t('seating.keptAsk', { count }),
        acts: [
          { label: t('seating.discard'), run: onDiscard },
          { label: t('seating.restore'), run: onRestore },
        ],
      }}
      onUndo={() => undefined}
    />
  );
}

type UnsavedStep = {
  items: Placement[];
  tool: boolean;
  onSaved: (() => void) | undefined;
  ofUndo: boolean;
  step: RoomStep | null;
  token: string;
  room: boolean;
};

function stepToken(): string {
  return crypto.randomUUID();
}

async function confirmKept(eventId: string, steps: readonly KeptStep[]) {
  const tokens = steps.filter((step) => step.sitting != null).map((step) => step.token);
  if (tokens.length === 0) return null;

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, 3_000);
  });

  try {
    return await Promise.race([
      api.confirmSeatingArrangements(eventId, tokens, controller.signal),
      deadline,
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function onSaveWords(): boolean {
  return document.activeElement?.closest('.st-save [data-said="save"]') != null;
}

/** Esc gives focus back to the Move everyone to… that opened the chooser; Safari never focused it on click, so it is looked up rather than remembered (sc-109521). */
function moveAllOpener(label: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>('button')].find(
      (one) => one.textContent === label && one.closest('.is-move-all') == null,
    ) ?? null
  );
}

/** A panel's buttons are drawn again as it closes, so the one that opened it is found again by its name. */
function nameOf(element: Element): string {
  return element.getAttribute('aria-label') ?? element.textContent ?? '';
}

/** Blank, unreadable or out of range, said beside the field in the organisation's units. */
function useRoomSide(system: MeasurementSystem) {
  const { t } = useTranslation();
  const locale = currentLocale();

  return (text: string, side: 'width' | 'length'): { cm: number } | { refused: string } => {
    const read = readRoomSide(text, system, locale);

    if (read.kind === 'cm') return { cm: read.cm };
    if (read.kind === 'blank')
      return { refused: t(side === 'width' ? 'seating.enterWidth' : 'seating.enterLength') };
    return {
      refused: t('seating.roomRange', {
        min: lengthWords(t, locale, ROOM_MINIMUM_CM, system, { grouping: false, rounding: 'up' }),
        max: lengthWords(t, locale, ROOM_MAXIMUM_CM, system, { grouping: false, rounding: 'down' }),
      }),
    };
  };
}

function unitsLine(
  t: ReturnType<typeof useTranslation>['t'],
  event: OrganisationEvent,
  system: MeasurementSystem,
  organisation: string,
): string {
  const venue = event.venue?.name ?? null;
  const city = event.venue?.address?.city ?? null;
  const base = system === 'us' ? 'seating.unitsUs' : 'seating.unitsMetric';

  if (venue == null) return t(base, { organisation });
  if (city == null) return t(`${base}At`, { organisation, venue });
  return t(`${base}AtCity`, { organisation, venue, city });
}

function StartForm({
  ctx,
  draft,
  onDraft,
  onStarted,
}: {
  ctx: PlanApi;
  draft: { name: string; width: string; length: string };
  onDraft: (draft: { name: string; width: string; length: string }) => void;
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const side = useRoomSide(ctx.system);
  const [errors, setErrors] = useState<{
    name?: string | undefined;
    width?: string | undefined;
    length?: string | undefined;
  }>({});
  const [failed, setFailed] = useState(false);

  async function begin(): Promise<void> {
    const width = side(draft.width, 'width');
    const length = side(draft.length, 'length');
    const refused = {
      ...('refused' in width ? { width: width.refused } : {}),
      ...('refused' in length ? { length: length.refused } : {}),
    };

    setErrors(refused);
    if ('refused' in width || 'refused' in length) {
      document
        .querySelector<HTMLElement>(
          `[data-focus="${'refused' in width ? 'startWidth' : 'startLength'}"]`,
        )
        ?.focus();
      return;
    }
    const name = draft.name.trim();

    setFailed(false);
    try {
      ctx.adopt(
        await api.startSeatingPlan(ctx.event.id, {
          roomName: name === '' ? null : name,
          widthCm: width.cm,
          lengthCm: length.cm,
        }),
      );
      onStarted();
    } catch (error) {
      const fields = error instanceof ApiError ? error.fieldErrors() : {};

      if (Object.keys(fields).length > 0)
        setErrors({ name: fields.roomName, width: fields.widthCm, length: fields.lengthCm });
      else if (error instanceof ApiError && error.is('seating_plan_exists')) {
        ctx.adopt(await api.seating(ctx.event.id));
        onStarted();
      } else setFailed(true);
    }
  }

  const unit = ctx.system === 'us' ? undefined : 'm';

  return (
    <form
      className="st-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void begin();
      }}
    >
      <div className="st-title">
        <h2 data-focus="title" tabIndex={-1}>
          {t('seating.startPlan')}
        </h2>
        <p>{unitsLine(t, ctx.event, ctx.system, session.organisation?.name ?? '')}</p>
      </div>
      <StartField
        label={t('seating.roomName')}
        optional
        value={draft.name}
        error={errors.name}
        onChange={(text) => onDraft({ ...draft, name: text })}
        fieldKey="startName"
      />
      <div className="st-two">
        <StartField
          label={t('seating.width')}
          unit={unit}
          value={draft.width}
          error={errors.width}
          onChange={(text) => {
            onDraft({ ...draft, width: text });
            setErrors((now) => ({ ...now, width: undefined }));
          }}
          fieldKey="startWidth"
        />
        <StartField
          label={t('seating.length')}
          unit={unit}
          value={draft.length}
          error={errors.length}
          onChange={(text) => {
            onDraft({ ...draft, length: text });
            setErrors((now) => ({ ...now, length: undefined }));
          }}
          fieldKey="startLength"
        />
      </div>
      {ctx.system === 'us' && <Line>{t('seating.usHint')}</Line>}
      {failed && <Said>{t('seating.notSaved')}</Said>}
      <button type="submit" className="button button-primary st-wide">
        {t('seating.startPlan')}
      </button>
    </form>
  );
}

function StartField({
  label,
  value,
  unit,
  optional = false,
  error,
  fieldKey,
  onChange,
}: {
  label: string;
  value: string;
  unit?: string | undefined;
  optional?: boolean;
  error?: string | undefined;
  fieldKey: string;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="st-field">
      <label htmlFor={id} className="st-label">
        {label}
        {optional && <span className="st-optional">{t('seating.optional')}</span>}
      </label>
      <div className={error == null ? 'st-box' : 'st-box is-wrong'}>
        <input
          id={id}
          data-focus={fieldKey}
          type="text"
          inputMode={optional ? 'text' : 'decimal'}
          value={value}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        />
        {unit != null && (
          <span className="st-unit" aria-hidden="true">
            {unit}
          </span>
        )}
      </div>
      {error != null && (
        <p id={`${id}-error`} className="st-field-error">
          <Glyph name="alert" size={15} weight={2.2} />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

function RoomHead({ ctx, plan }: { ctx: PlanApi; plan: SeatingPlan }) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const words = {
    width: lengthWords(t, locale, plan.widthCm, ctx.system),
    roomLength: lengthWords(t, locale, plan.lengthCm, ctx.system),
  };

  return (
    <div className="st-block">
      <div className="st-head lay-head">
        <h2>{t('seating.room')}</h2>
        {!ctx.readOnly && (
          <span className="lay-head-acts">
            <TextAction
              label={t('seating.roomSettings')}
              onClick={() => ctx.open({ kind: 'room' })}
            />
            {ctx.layouts && (
              <TextAction
                label={t('seating.layouts.layouts')}
                onClick={() => ctx.open({ kind: 'layouts' })}
              />
            )}
          </span>
        )}
      </div>
      <Line tone="big">
        {plan.roomName == null
          ? t('seating.roomLineUnnamed', words)
          : t('seating.roomLine', { name: plan.roomName, ...words })}
      </Line>
    </div>
  );
}

function RoomSettings({ ctx, plan }: { ctx: PlanApi; plan: SeatingPlan }) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const side = useRoomSide(ctx.system);
  const unit = ctx.system === 'us' ? undefined : 'm';

  function resize(key: 'widthCm' | 'lengthCm', text: string): Promise<string | null> | string {
    const read = side(text, key === 'widthCm' ? 'width' : 'length');

    if ('refused' in read) return read.refused;
    ctx.showOutside(null);
    return ctx.send(
      () => api.changeSeatingRoom(ctx.event.id, { [key]: read.cm }, ctx.newest(plan).version),
      key,
      (error) => {
        if (!error.is('seating_items_outside')) return null;
        const ids = error.problem.outside ?? [];
        const width = key === 'widthCm' ? read.cm : plan.widthCm;
        const length = key === 'lengthCm' ? read.cm : plan.lengthCm;

        ctx.showOutside({ ids, side: key === 'widthCm' ? 'width' : 'length', cm: read.cm });
        return t('seating.itemsOutside', {
          count: ids.length,
          width: lengthWords(t, locale, width, ctx.system),
          roomLength: lengthWords(t, locale, length, ctx.system),
        });
      },
    );
  }

  return (
    <>
      <BackHead
        title={t('seating.roomSettings')}
        line={t('seating.appliesOnLeave')}
        onClose={() => ctx.open(null)}
      />
      {ctx.notice != null && <Said>{ctx.notice}</Said>}
      <Field
        fieldKey="roomName"
        label={t('seating.roomName')}
        optional
        value={plan.roomName ?? ''}
        onCommit={(text) => {
          const name = text.trim();

          return ctx.send(
            () =>
              api.changeSeatingRoom(
                ctx.event.id,
                { roomName: name === '' ? null : name },
                ctx.newest(plan).version,
              ),
            'roomName',
          );
        }}
      />
      <div className="st-two">
        <Field
          fieldKey="roomWidth"
          label={t('seating.width')}
          unit={unit}
          inputMode="decimal"
          value={lengthField(t, locale, plan.widthCm, ctx.system)}
          onCommit={(text) => resize('widthCm', text)}
        />
        <Field
          fieldKey="roomLength"
          label={t('seating.length')}
          unit={unit}
          inputMode="decimal"
          value={lengthField(t, locale, plan.lengthCm, ctx.system)}
          onCommit={(text) => resize('lengthCm', text)}
        />
      </div>
      {ctx.system === 'us' && <Line>{t('seating.usHint')}</Line>}
      <div className="st-red">
        <TextAction
          label={t('seating.deletePlan')}
          red
          onClick={() => ctx.ask({ kind: 'deletePlan' })}
        />
        <Line>{t('seating.deletePlanLine')}</Line>
      </div>
    </>
  );
}

function sectionLine(
  t: ReturnType<typeof useTranslation>['t'],
  colour: SectionColour | null,
  { tables, rows, singleSeats, seats }: SectionContents,
): string {
  return [
    colour == null ? null : t(`seating.colours.${colour}`),
    tables > 0 || colour != null ? t('seating.countTables', { count: tables }) : null,
    rows > 0 ? t('seating.countRows', { count: rows }) : null,
    singleSeats > 0 ? t('seating.countSingleSeats', { count: singleSeats }) : null,
    seats > 0 ? t('seating.countSeats', { count: seats }) : null,
  ]
    .filter((part): part is string => part != null)
    .join(' · ');
}

function SectionsBlock({
  ctx,
  plan,
  refused,
  onRefused,
}: {
  ctx: PlanApi;
  plan: SeatingPlan;
  refused: boolean;
  onRefused: () => void;
}) {
  const { t } = useTranslation();
  const full = plan.sections.length >= SEATING_LIMITS.sectionsMaximum;
  const { tables, rows, singleSeats } = plan.withoutSection;
  const unsorted = tables + rows + singleSeats > 0;

  return (
    <section className="st-block" aria-labelledby="st-sections">
      {refused && <Refused>{t('seating.sectionLimit')}</Refused>}
      <div className="st-head">
        <h2 id="st-sections">
          {full
            ? t('seating.sectionsCount', { count: plan.sections.length })
            : t('seating.sections')}
        </h2>
        {!ctx.readOnly && (
          <TextAction
            label={t('seating.addASection')}
            before="plus"
            onClick={() => (full ? onRefused() : ctx.open({ kind: 'sectionAdd' }))}
          />
        )}
      </div>
      {plan.sections.length === 0 && !unsorted ? (
        <Line>{t('seating.noSections')}</Line>
      ) : (
        <ul className="st-rows">
          {plan.sections.map((section) => (
            <li key={section.id} className="st-row">
              <Swatch colour={section.colour} />
              <span className="st-row-words">
                <span className="st-row-name">{section.name}</span>
                <span className="st-row-line">{sectionLine(t, section.colour, section)}</span>
              </span>
              {!ctx.readOnly && (
                <button
                  type="button"
                  className="desk-text"
                  aria-label={t('seating.editNamed', { name: section.name })}
                  onClick={() => ctx.open({ kind: 'sectionEdit', id: section.id })}
                >
                  {t('seating.edit')}
                </button>
              )}
            </li>
          ))}
          {unsorted && (
            <li className="st-row">
              <Swatch colour={null} />
              <span className="st-row-words">
                <span className="st-row-name">{t('seating.noSection')}</span>
                <span className="st-row-line">{sectionLine(t, null, plan.withoutSection)}</span>
              </span>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function SectionForm({ ctx, plan, id }: { ctx: PlanApi; plan: SeatingPlan; id: string | null }) {
  const { t } = useTranslation();
  const section = id == null ? null : (plan.sections.find((one) => one.id === id) ?? null);
  const [colour, setColour] = useState<SectionColour>(
    section?.colour ??
      leastUsedColour(
        SECTION_COLOURS,
        plan.sections.map((one) => one.colour),
      ),
  );
  const [addError, setAddError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const group = useId();
  const nameId = useId();

  function refusal(text: string): string | null {
    const name = text.trim();

    if (name === '') return t('seating.sectionBlank');
    if (visibleLength(name) > SEATING_LIMITS.sectionNameMaximum) return t('seating.sectionLong');
    const holder = holdingName(plan.sections, name, id);

    return holder == null ? null : t('seating.sectionTaken', { name: holder.name });
  }

  async function add(): Promise<void> {
    const name = typed.trim();
    const refused = refusal(name);

    if (refused != null) {
      setAddError(refused);
      document.querySelector<HTMLElement>('[data-focus="sectionName"]')?.focus();
      return;
    }
    const said = await ctx.send(
      () => api.addSeatingSection(ctx.event.id, { name, colour }),
      'name',
    );

    if (said != null) setAddError(said);
    else ctx.open(null);
  }

  const colours = (
    <fieldset className="st-colours">
      <legend className="st-label">{t('seating.colour')}</legend>
      {SECTION_COLOURS.map((one) => (
        <label key={one} className="st-colour">
          <input
            type="radio"
            name={group}
            checked={(section?.colour ?? colour) === one}
            onChange={() => {
              setColour(one);
              if (section != null)
                void ctx.send(() =>
                  api.changeSeatingSection(
                    ctx.event.id,
                    section.id,
                    { colour: one },
                    ctx.newest(section).version,
                  ),
                );
            }}
          />
          <Swatch colour={one} size={16} />
          {t(`seating.colours.${one}`)}
        </label>
      ))}
    </fieldset>
  );

  if (section == null)
    return (
      <>
        <BackHead title={t('seating.addASection')} onClose={() => ctx.open(null)} />
        {ctx.notice != null && <Said>{ctx.notice}</Said>}
        <div className="st-field">
          <label htmlFor={nameId} className="st-label">
            {t('seating.name')}
          </label>
          <div className={addError == null ? 'st-box' : 'st-box is-wrong'}>
            <input
              id={nameId}
              data-focus="sectionName"
              type="text"
              value={typed}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={addError != null}
              aria-describedby={addError == null ? undefined : `${nameId}-error`}
              onChange={(event) => {
                setTyped(event.target.value);
                setAddError(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                void add();
              }}
            />
          </div>
          {addError != null && (
            <p id={`${nameId}-error`} className="st-field-error">
              <Glyph name="alert" size={15} weight={2.2} />
              <span>{addError}</span>
            </p>
          )}
        </div>
        {colours}
        <div className="st-pair">
          <button type="button" className="button" onClick={() => ctx.open(null)}>
            {t('seating.cancel')}
          </button>
          <button type="button" className="button button-primary" onClick={() => void add()}>
            {t('seating.addSection')}
          </button>
        </div>
      </>
    );

  return (
    <>
      <BackHead title={section.name} onClose={() => ctx.open(null)} />
      <Line>{t('seating.appliesOnLeaveOrPick')}</Line>
      {ctx.notice != null && <Said>{ctx.notice}</Said>}
      <Field
        fieldKey="sectionName"
        label={t('seating.name')}
        value={section.name}
        onCommit={(text) => {
          const refused = refusal(text);

          if (refused != null) return refused;
          return ctx.send(
            () =>
              api.changeSeatingSection(
                ctx.event.id,
                section.id,
                { name: text.trim() },
                ctx.newest(section).version,
              ),
            'name',
          );
        }}
      />
      {colours}
      <div className="st-red">
        <TextAction
          label={t('seating.deleteSectionDots')}
          red
          onClick={() => ctx.ask({ kind: 'deleteSection', id: section.id })}
        />
        <Line>{t('seating.sectionStays')}</Line>
      </div>
    </>
  );
}

/** The furniture named as one list, each kind counted, zeros left out, joined with no serial comma; both delete asks read from it (sc-54060). */
function furnitureList(
  t: ReturnType<typeof useTranslation>['t'],
  locale: string,
  {
    sections = 0,
    tables,
    rows,
    singleSeats,
  }: Pick<SectionContents, 'tables' | 'rows' | 'singleSeats'> & { sections?: number },
): string | undefined {
  const parts = [
    sections > 0 ? t('seating.countSections', { count: sections }) : null,
    tables > 0 ? t('seating.countTables', { count: tables }) : null,
    rows > 0 ? t('seating.countRows', { count: rows }) : null,
    singleSeats > 0 ? t('seating.countSingleSeats', { count: singleSeats }) : null,
  ].filter((part): part is string => part != null);

  if (parts.length === 0) return undefined;
  return listFormat(locale, { style: 'long', type: 'conjunction' }).format(parts);
}

/** Deleting a section names each kind of furniture it leaves with no section, the verb from their total; an empty section says nothing (sc-54060). */
export function sectionDeleteWords(
  t: ReturnType<typeof useTranslation>['t'],
  locale: string,
  contents: SectionContents,
): string | undefined {
  const counts = furnitureList(t, locale, contents);

  if (counts == null) return undefined;
  return t('seating.sectionDeleteBody', {
    count: contents.tables + contents.rows + contents.singleSeats,
    counts,
  });
}

/** Delete the plan's ask (pm, 8 Nov 2026): what it deletes, sections counted, then who loses a seat; a sentence with nothing to say is left out. */
export function deletePlanWords(
  t: ReturnType<typeof useTranslation>['t'],
  locale: string,
  counts: SeatingPlan['counts'],
): string {
  const listed = furnitureList(t, locale, counts);
  const guests =
    counts.seatedGuests === 0
      ? t('seating.deletePlanNobody')
      : t('seating.deletePlanSeated', { count: counts.seatedGuests });

  if (listed == null) return guests;
  return `${t('seating.deletePlanDeletes', { counts: listed })} ${guests}`;
}

/** What a delete does to the guests seated in what it deletes (sc-4013). */
function seatedHereWords(
  t: ReturnType<typeof useTranslation>['t'],
  seated: readonly { guestId: string }[],
): string {
  return seated.length === 0
    ? t('seating.nobodyHere')
    : t('seating.seatedHereGoBack', { count: seated.length });
}

function AskFor({
  ctx,
  plan,
  asking,
  onDone,
  onKeep,
}: {
  ctx: PlanApi;
  plan: SeatingPlan;
  asking: Asking;
  onDone: () => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  if (asking.kind === 'deleteItems') return null;
  if (asking.kind === 'deletePlan')
    return (
      <Ask
        title={t('seating.deletePlanAsk')}
        line={deletePlanWords(t, currentLocale(), plan.counts)}
        keep={t('seating.keepPlan')}
        go={t('seating.deletePlan')}
        busy={busy ? t('seating.deletePlan') : undefined}
        onKeep={onKeep}
        onGo={() => {
          setBusy(true);
          void ctx
            .remove(() => api.deleteSeatingPlan(ctx.event.id))
            .then((deleted) => (deleted ? onDone() : onKeep()));
        }}
      />
    );

  if (asking.kind === 'deleteTable') {
    const table = plan.tables.find((one) => one.id === asking.id);

    if (table == null) return null;
    return (
      <Ask
        title={t('seating.deleteNamed', { name: table.name })}
        line={seatedHereWords(t, table.seated)}
        keep={t('seating.keepIt')}
        go={t('seating.deleteNamedGo', { name: table.name })}
        busy={busy ? t('seating.deleteNamedGo', { name: table.name }) : undefined}
        onKeep={onKeep}
        onGo={() => {
          setBusy(true);
          void ctx
            .remove(
              () => api.deleteSeatingTable(ctx.event.id, table.id, ctx.newest(table).version),
              table.id,
            )
            .then((deleted) => (deleted ? onDone() : onKeep()));
        }}
      />
    );
  }

  if (asking.kind === 'deleteRow' || asking.kind === 'deleteSeat') {
    const row = asking.kind === 'deleteRow' ? plan.rows.find((one) => one.id === asking.id) : null;
    const seat =
      asking.kind === 'deleteSeat' ? plan.singleSeats.find((one) => one.id === asking.id) : null;
    const name =
      row != null ? t('seating.rowName', { label: row.label }) : seat != null ? seat.name : null;

    if (name == null) return null;
    return (
      <Ask
        title={t('seating.deleteNamed', { name })}
        line={seatedHereWords(t, (row ?? seat)?.seated ?? [])}
        keep={t('seating.keepIt')}
        go={t('seating.deleteNamedGo', { name })}
        busy={busy ? t('seating.deleteNamedGo', { name }) : undefined}
        onKeep={onKeep}
        onGo={() => {
          setBusy(true);
          void ctx
            .remove(
              () =>
                row != null
                  ? api.deleteSeatingRow(ctx.event.id, row.id, ctx.newest(row).version)
                  : api.deleteSingleSeat(
                      ctx.event.id,
                      seat?.id ?? '',
                      seat == null ? 0 : ctx.newest(seat).version,
                    ),
              (row ?? seat)?.id,
            )
            .then((deleted) => (deleted ? onDone() : onKeep()));
        }}
      />
    );
  }

  const section = plan.sections.find((one) => one.id === asking.id);

  if (section == null) return null;

  return (
    <Ask
      title={t('seating.deleteNamed', { name: section.name })}
      line={sectionDeleteWords(t, currentLocale(), section)}
      keep={t('seating.keepIt')}
      go={t('seating.deleteSection')}
      busy={busy ? t('seating.deleteSection') : undefined}
      onKeep={onKeep}
      onGo={() => {
        setBusy(true);
        void ctx
          .remove(() => api.deleteSeatingSection(ctx.event.id, section.id))
          .then((deleted) => (deleted ? onDone() : onKeep()));
      }}
    />
  );
}
