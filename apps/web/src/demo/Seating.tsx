import {
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';

import { KeptArea, KeptHere } from './KeptOffline.tsx';
import { NO_HISTORY, isPlaceEdit, logged } from './floorHistory.ts';
import { undoWords } from './floorUndo.ts';
import { discardOn, redoOn, restoreOn, undoOn } from './floorUndoSeed.ts';
import { clockWords } from './tabKept.ts';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { clockOf, sampleEvent, type SampleEvent } from './events.ts';
import { Icon, type IconName } from './SeatingGlyph.tsx';
import { keptInbox, waitingLine } from './messages.ts';
import { browserPlatform, onApple } from './search.ts';
import {
  type Item,
  type Kind,
  type Party,
  type Person,
  type Plan,
  type Point,
  AT_100,
  CHOOSE_BOTTOM,
  CRUMB_WORDS,
  LARGEST_SCALE,
  type CrumbLang,
  EVENT_ID,
  LONG_NAME,
  QA_NAME,
  PRIYA,
  SMALLEST_SCALE,
  SW,
  YOU,
  ZOOMS,
  bounds,
  clampScale,
  copyOf,
  crumbOf,
  deletePlanWords,
  detailOf,
  filled,
  firstFree,
  freedFrom,
  freedParty,
  fitOf,
  ROOM_ADD_TOP,
  fitTop,
  focusReach,
  free,
  intoView,
  isTable,
  itemName,
  lengthOf,
  listed,
  many,
  nearestFree,
  planFitOf,
  newItem,
  overlap,
  peopleIn,
  splitFirst,
  firstOf,
  percentOf,
  percentWritten,
  planSummary,
  readRoom,
  readingOrder,
  say,
  seatAt as seatChairs,
  seatingStateOf,
  sectionDeleteWords,
  sectionLine,
  snapTo,
  turn,
  turns,
  usable,
} from './seating.ts';
import { tidied } from './autoSeat.ts';
import { AddToRoomButton, AddToRoomFloats, FeatureLayer, leftFeature } from './RoomFeatures.tsx';
import { FW, brokenNeeds } from './roomFeatures.ts';
import { NEEDS_MOVE, tagsWithNeeds } from './roomNeeds.ts';
import { LIVE_MOVE, brokenNotes, many as noteMany, movedInto } from './seatingNotes.ts';
import { undoneUi } from './seatListSample.ts';
import { SeatingContext, type SeatingApi, useSeating } from './seatingContext.ts';
import {
  MOVING,
  type Pop,
  type Ui,
  freshUi,
  movedSeat,
  pickWords,
  addedWords,
  placingWords,
  seated,
  seatedWords,
  seedOf,
  swappedSeats,
} from './seatingSeed.ts';
import { SeatingPanel, ShapeTile } from './SeatingPanel.tsx';
import { PaperPage, PrintPanel } from './SeatingPrint.tsx';
import { type Box, type Handle, type Look, MiniMap, RoomDrawing } from './SeatingRoom.tsx';
import { type Pointed, clearanceAt, featureNames, ghostAt, landingIn } from './placingClear.ts';
import { floatBoxes, useTools } from '../routes/app/events/seatingTools.ts';
import { ListView, TablesView } from './SeatingViews.tsx';
import {
  focusChoice,
  focusPicked,
  focusRoomAdd,
  focusUndo,
  moveAllOpener,
  takePlaced,
} from './seatingFocus.ts';
import { ChooseBar, RulesStrip } from './SeatingSelection.tsx';
import {
  type Outline,
  chosenItems,
  gridOf,
  outlinesOf,
  readColumns,
  readGap,
  rectOf,
  seatedOf,
  thingsOf,
  touched,
} from './selection.ts';
import { DemoBell } from './DemoBell.tsx';
import { AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { startOf } from './assistantPanel.ts';
import { ProposedBanner, SeatAside } from './SeatAssist.tsx';
import { seatStateOf, tableProposedWords } from './seatAssist.ts';
import { ClearProposalAsk, FloorAside, ProposedLayer } from './FloorPlan.tsx';
import { undoneThings } from './floorPlan.ts';
import { floorSeedOf, floorStateOf } from './floorPlanSeed.ts';
import { ASKER, seatSeedOf } from './seatAssistSeed.ts';
import { Ask, CardStep, Mark, OnCard, Says } from '../components/SettingsParts.tsx';
import { useSwitcherStart } from './switcher.ts';
import type { Tell } from '../components/SettingsParts.tsx';
import { LayoutAsk, LayoutPreview } from './SeatingLayouts.tsx';
import { LW } from './seatingLayouts.ts';
import './seating.css';

const SAVE_MS = 700;
const LOAD_MS = 1800;
const PRINT_MS = 1500;
const ARRIVES_MS = 1500;
const STAYS_MS = 6000;
const DEFAULT_SIZE = { w: 718, h: 719 };
const FLOAT_MARGINS = 3 * 12;
/** Saved, Undo, Redo and Print on one row are 52 px tall, and the zoom bar 48; taller is two rows. */
const ONE_ROW = 60;
/** What the room gains at the foot when Add to the room stands above the zoom bar (deskReflow.css, --stAddStep). */
const ADD_STEP = { zoomDown: 56, zoomUp: 140 } as const;

/** Seating at a desk in A · The room (page e31, Seating-A-Desk-1 to -4): the room is the page, the panel at its right. */
export function SeatingPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const from = (useLocation().state as { seating?: Ui } | null)?.seating ?? null;
  const raw = params.get('state');
  useSwitcherStart();

  return <SeatingAt key={`${id ?? ''}|${raw ?? ''}`} id={id} raw={raw} from={from} />;
}

function SeatingAt({
  id,
  raw,
  from,
}: {
  id: string | undefined;
  raw: string | null;
  /** sc-214481: Seating as it was left for Seat from a list, or as the list saved it. */
  from: Ui | null;
}) {
  const [event] = useState(() => sampleEvent(id));
  const state = seatingStateOf(raw);
  const [seat] = useState(() => {
    const one = seatStateOf(raw);
    const floor = floorStateOf(raw);

    if (floor != null) return { ui: floorSeedOf(floor), start: ASKER };

    if (state === 'companionsLeft') return { ui: seedOf(state), start: ASKER };
    return one == null ? null : seatSeedOf(one);
  });
  const [api, setApi] = useState<SeatingApi | null>(null);
  const [first] = useState<Ui>(() => {
    const seeded = seat?.ui ?? (raw == null ? from : null) ?? seedOf(seatingStateOf(raw));

    return event?.id === EVENT_ID
      ? seeded
      : { ...freshUi(), plan: { room: null, items: [], sections: [] }, tray: [], people: [] };
  });

  if (event == null) return <Navigate to="/demo/events" replace />;
  if (first.paper != null)
    return <PaperPage paper={first.paper} plan={first.plan} tray={first.tray} />;
  if (state === 'crumbWidths')
    return (
      <CrumbFrames id={event.id} title={SW.widthsTitle} line={SW.widthsLine} frames={WIDTHS} />
    );
  if (state === 'crumbFocus')
    return (
      <CrumbFrames
        id={event.id}
        title={SW.focusTitle}
        line={SW.focusLine}
        frames={ringFrames(event.name)}
      />
    );
  const named = crumbOf(state, event.name);

  const page = (
    <KeptArea eventId={event.id} area="seating" at={clockWords(clockOf(null), event.timeZone)}>
      <EventsShell
        renderSide={(tell, covered) => (
          <EventSidebar
            event={event}
            area="seating"
            now={clockOf(null)}
            tell={tell}
            inert={covered}
            waiting={event.id === EVENT_ID ? waitingLine(keptInbox()) : null}
          />
        )}
        renderAside={
          seat == null
            ? undefined
            : (tell, covered) =>
                api == null ? null : (
                  <SeatingContext value={api}>
                    {seat.ui.floor == null ? (
                      <SeatAside
                        start={seat.start}
                        eventName={event.name}
                        tell={tell}
                        inert={covered}
                      />
                    ) : (
                      <FloorAside eventName={event.name} tell={tell} inert={covered} />
                    )}
                  </SeatingContext>
                )
        }
      >
        {(tell) => (
          <Seating
            first={first}
            event={event}
            named={named}
            tell={tell}
            onApi={seat == null ? undefined : setApi}
          />
        )}
      </EventsShell>
    </KeptArea>
  );

  /** sc-3993: Seating with sc-3982's panel open beside it, the panel reading the plan the page holds; companionsLeft's closed, its Assistant in the top as the product's (sc-177723 #185312). */
  return seat == null ? (
    page
  ) : (
    <AssistantProvider start={startOf(state === 'companionsLeft' ? 'closed' : 'empty')}>
      {page}
    </AssistantProvider>
  );
}

type Named = { name: string; lang: CrumbLang };
type Ring = 'events' | 'name';

/** Events › the event › Seating (sc-55300): only the event name gives way, cut short with an ellipsis; its link keeps the full name. */
function SeatingCrumb({ id, named, ring }: { id: string; named: Named; ring?: Ring | undefined }) {
  const words = CRUMB_WORDS[named.lang];
  const ringOn = (link: Ring) => (ring === link ? 'is-ring' : undefined);

  return (
    <nav className="st-crumb" aria-label={words.crumb} lang={named.lang}>
      <ol>
        <li>
          <Link to="/demo/events" className={ringOn('events')}>
            {words.events}
          </Link>
        </li>
        <li className="st-crumb-event">
          <Icon name="chevron" size={14} weight={2.3} />
          <Link to={`/demo/events/${id}`} className={ringOn('name')}>
            <span className="st-crumb-name">{named.name}</span>
          </Link>
        </li>
        <li aria-current="page">
          <Icon name="chevron" size={14} weight={2.3} />
          <h1 tabIndex={-1}>{words.area}</h1>
        </li>
      </ol>
    </nav>
  );
}

type Frame = { w: 320 | 375 | 1280; named: Named; label: string; ring?: Ring | undefined };

const WIDTHS: readonly Frame[] = [
  { w: 320, named: { name: LONG_NAME, lang: 'en' }, label: SW.longLabel },
  { w: 375, named: { name: LONG_NAME, lang: 'en' }, label: SW.longLabel },
  { w: 320, named: { name: LONG_NAME, lang: 'fr' }, label: SW.longLabel },
  { w: 375, named: { name: LONG_NAME, lang: 'fr' }, label: SW.longLabel },
  { w: 375, named: { name: QA_NAME, lang: 'fr' }, label: QA_NAME },
];

/** sc-57088's frames: each link focused at 1280 on a name that fits, then at 375 and 320 on the 120-character one, and the French QA name at 375. */
function ringFrames(name: string): Frame[] {
  const narrow = ([375, 320] as const).flatMap((w) =>
    (['en', 'fr'] as const).flatMap((lang) =>
      (['events', 'name'] as const).map((ring) => ({
        w,
        named: { name: LONG_NAME, lang },
        label: SW.longLabel,
        ring,
      })),
    ),
  );

  return [
    { w: 1280, named: { name, lang: 'en' }, label: name, ring: 'events' },
    { w: 1280, named: { name, lang: 'en' }, label: name, ring: 'name' },
    { w: 1280, named: { name, lang: 'fr' }, label: name, ring: 'events' },
    { w: 1280, named: { name, lang: 'fr' }, label: name, ring: 'name' },
    ...narrow,
    { w: 375, named: { name: QA_NAME, lang: 'fr' }, label: QA_NAME, ring: 'name' },
  ];
}

/** ?state=crumbWidths and ?state=crumbFocus: the header band in a window of each width, the narrow ones inside the page's 16 px gutters as the product draws them, since the demo's desk keeps its sidebar there. */
function CrumbFrames({
  id,
  title,
  line,
  frames,
}: {
  id: string;
  title: string;
  line: string;
  frames: readonly Frame[];
}) {
  return (
    <main className="desk st-widths">
      <h1>{title}</h1>
      <p className="st-widths-line">{line}</p>
      {frames.map(({ w, named, label, ring }) => {
        const lang = named.lang === 'fr' ? SW.french : SW.english;
        const link = ring === 'events' ? CRUMB_WORDS[named.lang].events : SW.theName;

        return (
          <figure key={`${w}|${named.lang}|${label}|${ring ?? ''}`} className={`st-width is-${w}`}>
            <figcaption>
              {ring == null
                ? say(SW.widthAt, { w: String(w), lang, name: label })
                : say(SW.ringAt, { w: String(w), lang, name: label, link })}
            </figcaption>
            <div className="st-window">
              <header className="st-top">
                <SeatingCrumb id={id} named={named} ring={ring} />
              </header>
            </div>
          </figure>
        );
      })}
    </main>
  );
}

/** sc-115089 */
function useChooseBottom(): [(node: HTMLDivElement | null) => void, number | null] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [bottom, setBottom] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (node == null) return;
    const measure = () => {
      const canvas = node.closest('.st-canvas')?.getBoundingClientRect();
      const box = node.getBoundingClientRect();

      if (canvas != null && box.height > 0) setBottom(Math.round(box.bottom - canvas.top));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);

    watch.observe(node);
    return () => watch.disconnect();
  });

  return [setNode, bottom];
}

/** Where the bar floating over the room covers it, in the room's own pixels (sc-5030). */
function useCover(): [(node: HTMLDivElement | null) => void, Box | null] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [cover, setCover] = useState<Box | null>(null);

  useLayoutEffect(() => {
    if (node == null) return;
    const measure = () => {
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
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);

    watch.observe(node);
    return () => watch.disconnect();
  });

  return [setNode, cover];
}

function useSize(): [(node: HTMLDivElement | null) => void, { w: number; h: number }] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState(DEFAULT_SIZE);

  useLayoutEffect(() => {
    if (node == null) return;
    const measure = () => {
      const box = node.getBoundingClientRect();

      if (box.width > 0 && box.height > 0)
        setSize({ w: Math.round(box.width), h: Math.round(box.height) });
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);

    watch.observe(node);
    return () => watch.disconnect();
  }, [node]);

  return [setNode, size];
}

type Press =
  | {
      kind: 'drag';
      ids: string[];
      lead: string;
      from: Point;
      origins: Record<string, Point>;
      moved: boolean;
      shift: boolean;
      pointer: number;
    }
  | { kind: 'resize'; id: string; handle: Handle; item: Item; moved: boolean; pointer: number }
  | {
      kind: 'pan';
      from: Point;
      cx: number;
      cy: number;
      moved: boolean;
      fingers: boolean;
      pointer: number;
    }
  | { kind: 'click'; id: string; shift: boolean; pointer: number }
  | {
      kind: 'box';
      from: Point;
      at: Point;
      base: string[];
      before: Pick<Ui, 'chosen' | 'chair' | 'panel' | 'notice' | 'tab'>;
      moved: boolean;
      pointer: number;
    }
  | { kind: 'seat'; id: string; pointer: number };

function keyStep(units: 'metric' | 'us', big: boolean): number {
  if (units === 'us') return big ? 30.48 : 7.62;
  return big ? 100 : 10;
}

/** A guest seated by hand leaves Auto-seat's proposal, and a proposal with nothing left in it is gone (sc-4019). */
function withTidyProposal(ui: Ui): Ui {
  const next = tidied(ui.plan, ui.tray, ui.auto);

  return next.plan === ui.plan && next.auto === ui.auto ? ui : { ...ui, ...next };
}

/** A seated guest picked and a table or chair tapped (sc-4013): they move, and only they; a taken chair asks Swap with; their own chair drops the pick. */
function moveTo(now: Ui, tableId: string, chair?: number): Ui {
  const from = now.moving;
  const item = now.plan.items.find((one) => one.id === tableId);

  if (from == null || item == null) return now;
  const at = chair == null ? null : item.chairs[chair];

  if (tableId === from.table && chair === from.chair)
    return { ...now, picked: null, moving: null, hoverChair: null, bar: null };
  if (chair != null && at?.state === 'taken')
    return { ...now, hover: tableId, pop: { kind: 'swap', table: tableId, chair, party: MOVING } };
  if (chair == null && tableId === from.table) return now;
  const next = movedSeat(now.plan, from, tableId, chair);

  if (next == null)
    return chair == null
      ? { ...now, hover: null, bar: { kind: 'amber', words: say(SW.full, { table: item.name }) } }
      : now;
  return afterMove(
    now,
    next.plan,
    tableId,
    say(SW.seatedOne, { name: next.name, table: item.name }),
  );
}

function swapMoving(now: Ui, tableId: string, chair: number): Ui {
  const from = now.moving;
  const item = now.plan.items.find((one) => one.id === tableId);
  const name = now.plan.items.find((one) => one.id === from?.table)?.chairs[from?.chair ?? -1]?.who;

  if (from == null || item == null || name == null) return now;
  return afterMove(
    now,
    swappedSeats(now.plan, from, { table: tableId, chair }),
    tableId,
    say(SW.seatedOne, { name, table: item.name }),
  );
}

function afterMove(now: Ui, plan: Plan, tableId: string, words: string): Ui {
  return {
    ...now,
    plan,
    picked: null,
    moving: null,
    hoverChair: null,
    pop: null,
    hover: tableId,
    save: now.save === 'retrying' ? 'retrying' : 'saving',
    undo: { plan: now.plan, tray: now.tray },
    bar: { kind: 'undo', words, does: 'undo' },
  };
}

function Seating({
  first,
  event,
  named,
  tell,
  onApi,
}: {
  first: Ui;
  event: SampleEvent;
  named: Named;
  tell: Tell;
  /** sc-3993: hands the plan to the assistant panel beside the page. */
  onApi?: ((api: SeatingApi) => void) | undefined;
}) {
  const [ui, setUi] = useState<Ui>(first);
  const [setCanvas, size] = useSize();
  const [setFloat, cover] = useCover();
  const [setChoose, chooseBottom] = useChooseBottom();
  const [setBanner, bannerBox] = useCover();
  const canvas = useRef<HTMLDivElement | null>(null);
  const [setTools, tools] = useTools();
  const [crowded, setCrowded] = useState(false);
  const [rowMet, setRowMet] = useState(false);
  const [toolsWrapped, setToolsWrapped] = useState(false);
  const [roomAddUp, setRoomAddUp] = useState(false);
  const press = useRef<Press | null>(null);
  const held = useRef<string | null>(null);
  const spaceHeld = useRef(false);
  const spacePanned = useRef(false);
  const spaceOn = useRef<{ id: string; shift: boolean; chair?: number } | null>(null);
  const touches = useRef(new Set<number>());
  const [focusId, setFocusId] = useState<string | null>(null);
  const keyed = useRef<string | null>(null);
  const [keyboard, setKeyboard] = useState(first.focus?.startsWith('item:') === true);
  const [placingAt, setPlacingAt] = useState<Pointed | null>(
    first.ghost != null && first.placing != null ? { cm: [first.ghost.x, first.ghost.y] } : null,
  );
  const ui$ = useRef(ui);

  ui$.current = ui;
  const room = ui.plan.room;
  const choosing = !ui.readOnly && ui.plan.items.length > 0;
  const zoomUp = !ui.readOnly && (ui.zoomStep || crowded);
  const stepped = zoomUp ? 'zoomUp' : 'zoomDown';
  const addStep = roomAddUp ? ADD_STEP[stepped] : 0;
  const fit =
    room == null
      ? { s: 0.3, ox: 0, oy: 0 }
      : planFitOf(
          size.w,
          size.h - addStep,
          room,
          fitTop(choosing ? (chooseBottom ?? CHOOSE_BOTTOM) : null),
          ui.readOnly || ui.kept != null
            ? null
            : ROOM_ADD_TOP[roomAddUp ? stepped : 'usual'] - addStep,
        );
  const fitView = {
    s: fit.s,
    cx: (size.w / 2 - fit.ox) / fit.s,
    cy: (size.h / 2 - fit.oy) / fit.s,
  };
  const lastFit = useRef({ choosing, camera: fitView });

  useLayoutEffect(() => {
    const was = lastFit.current;

    lastFit.current = { choosing, camera: { s: fitView.s, cx: fitView.cx, cy: fitView.cy } };
    if (was.choosing === choosing || room == null) return;
    setUi((now) => (now.camera != null ? now : { ...now, camera: was.camera }));
  }, [choosing, fitView.s, fitView.cx, fitView.cy, room]);
  const s = ui.camera?.s ?? fit.s;
  const ox = ui.camera == null ? fit.ox : size.w / 2 - ui.camera.cx * s;
  const oy = ui.camera == null ? fit.oy : size.h / 2 - ui.camera.cy * s;
  const inView = { ox, oy, w: size.w, h: size.h, tools };
  const detail = detailOf(s);
  const set = useCallback(
    (change: (now: Ui) => Ui) => setUi((now) => leftFeature(now, withTidyProposal(change(now)))),
    [],
  );
  const placeCanvas = useCallback(
    (node: HTMLDivElement | null) => {
      canvas.current = node;
      setCanvas(node);
      setTools(node);
    },
    [setCanvas, setTools],
  );

  useEffect(() => {
    if (ui.save !== 'saving') return;
    const done = window.setTimeout(
      () => set((now) => (now.save === 'saving' ? { ...now, save: 'saved' } : now)),
      SAVE_MS,
    );

    return () => window.clearTimeout(done);
  }, [ui.save, ui.plan, set]);

  useEffect(() => {
    if (ui.load !== 'loading') return;
    const done = window.setTimeout(
      () => set((now) => ({ ...now, load: 'ready', people: [PRIYA] })),
      LOAD_MS,
    );

    return () => window.clearTimeout(done);
  }, [ui.load, set]);

  useEffect(() => {
    const making = (Object.keys(ui.print.docs) as (keyof Ui['print']['docs'])[]).filter(
      (key) => ui.print.docs[key] === 'preparing',
    );

    if (making.length === 0 || ui.print.docs === first.print.docs) return;
    const done = window.setTimeout(
      () =>
        set((now) => ({
          ...now,
          print: {
            ...now.print,
            docs: {
              ...now.print.docs,
              ...Object.fromEntries(
                making.map((key) => [
                  key,
                  now.print.tooDense && key.startsWith('floor') ? 'refused' : 'done',
                ]),
              ),
            },
          },
        })),
      PRINT_MS,
    );

    return () => window.clearTimeout(done);
  }, [ui.print.docs, first.print.docs, set]);

  useEffect(() => {
    const colleague = ui.colleague;

    if (colleague == null) return;
    const arrive = window.setTimeout(
      () =>
        set((now) => ({
          ...now,
          colleague: null,
          rings: { ...now.rings, [colleague.id]: [{ who: PRIYA }] },
          plan: {
            ...now.plan,
            items: now.plan.items.map((item) =>
              item.id === colleague.id ? { ...item, x: colleague.at[0], y: colleague.at[1] } : item,
            ),
          },
        })),
      ARRIVES_MS,
    );

    return () => window.clearTimeout(arrive);
  }, [ui.colleague, set]);

  useEffect(() => {
    if (!ui.notes.live) return;
    const arrive = window.setTimeout(
      () =>
        set((now) => {
          const move = Object.keys(now.needs).length > 0 ? NEEDS_MOVE : LIVE_MOVE;
          const plan = movedInto(now.plan, move.name, move.to);
          const counted = (one: Plan) =>
            brokenNotes(one, now.notes.list).length + brokenNeeds(one, now.needs).length;
          const mended = counted(now.plan) - counted(plan);

          return {
            ...now,
            plan,
            notes: { ...now.notes, live: false },
            rings: { ...now.rings, [move.to]: [{ who: PRIYA }] },
            spoken: mended > 0 ? noteMany('mended', mended) : now.spoken,
          };
        }),
      ARRIVES_MS,
    );

    return () => window.clearTimeout(arrive);
  }, [ui.notes.live, set]);

  useEffect(() => {
    const target = first.focus;

    if (target == null) return;
    window.setTimeout(() => {
      const selector = target.startsWith('item:')
        ? `[data-item="${target.slice(5)}"]`
        : `[data-focus="${target}"]`;

      document.querySelector<HTMLElement | SVGElement>(selector)?.focus();
    }, 0);
  }, [first.focus]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Tab') setKeyboard(true);
    };
    const pointer = () => setKeyboard(false);

    window.addEventListener('keydown', down);
    window.addEventListener('pointerdown', pointer);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('pointerdown', pointer);
    };
  }, []);

  const say$ = useCallback(
    (words: string) => {
      set((now) => ({ ...now, spoken: '' }));
      window.setTimeout(() => set((now) => ({ ...now, spoken: words })), 60);
    },
    [set],
  );

  useEffect(() => {
    const coming = ui.joining;

    if (coming == null) return;
    const join = window.setTimeout(() => {
      set((now) => ({ ...now, joining: null, people: [...now.people, coming] }));
      say$(say(SW.joined, { name: coming.name }));
    }, ARRIVES_MS);

    return () => window.clearTimeout(join);
  }, [ui.joining, set, say$]);

  useEffect(() => {
    const going = ui.leaves ? ui.people[0] : undefined;

    if (going == null) return;
    const leave = window.setTimeout(() => {
      set((now) => ({
        ...now,
        leaves: false,
        onPlanOpen: false,
        people: now.people.filter((one) => one !== going),
      }));
      say$(say(SW.left, { name: going.name }));
    }, STAYS_MS);

    return () => window.clearTimeout(leave);
  }, [ui.leaves, ui.people, set, say$]);

  const commit = useCallback<SeatingApi['commit']>(
    (id, change, after = {}, step = {}) =>
      set((now) => {
        if (now.readOnly || now.kept != null) return now;
        const contest = now.contest;

        // presenceBoth: Priya Shah's save lands first, so your next change to Table 7 is refused (sc-4719).
        if (id != null && contest?.id === id) {
          const item = now.plan.items.find((one) => one.id === id);

          return {
            ...now,
            contest: null,
            ghost: null,
            tip: null,
            bar: {
              kind: 'amber',
              words: say(SW.moved, { name: contest.by, table: item?.name ?? '' }),
            },
            plan: {
              ...now.plan,
              items: now.plan.items.map((one) =>
                one.id === id
                  ? {
                      ...one,
                      x: contest.at[0],
                      y: contest.at[1],
                      version: (one.version ?? 1) + 1,
                      changedBy: contest.by,
                    }
                  : one,
              ),
            },
          };
        }
        const next: Ui = {
          ...now,
          plan: change(now.plan),
          save: now.save === 'retrying' ? 'retrying' : 'saving',
          bar: now.bar?.kind === 'undo' || now.bar?.kind === 'amber' ? null : now.bar,
          undo: null,
          ghost: null,
          tip: null,
          ...after,
        };

        // sc-5029: starting a room, or deleting the plan, starts the history again.
        if (now.plan.room == null || next.plan.room == null) return { ...next, hist: NO_HISTORY };
        return step === false ? next : logged(now, next, YOU.name, step.was);
      }),
    [set],
  );

  const edit = useCallback<SeatingApi['edit']>(
    (id, change, after) =>
      commit(
        id,
        (plan) => ({
          ...plan,
          items: plan.items.map((item) => (item.id === id ? { ...item, ...change } : item)),
        }),
        { notice: null, note: null, ...after },
        isPlaceEdit(change) ? {} : false,
      ),
    [commit],
  );

  const choose = useCallback(
    (ids: string[]) =>
      set((now) => ({
        ...now,
        chosen: ids,
        chair: null,
        panel: null,
        seed: null,
        notice: null,
        note: null,
        menu: false,
        pop: null,
        sectionsRefused: false,
        bar: now.bar?.kind === 'amber' && now.bar.does !== 'restore' ? null : now.bar,
      })),
    [set],
  );

  const pick = useCallback(
    (id: string | null) =>
      set((now) => {
        const party = now.tray.find((one) => one.id === id);

        return {
          ...now,
          picked: party?.id ?? null,
          moving: null,
          hoverChair: null,
          chosen: [],
          chair: null,
          pop: null,
          hover: null,
          chairLabel: null,
          bar: party == null ? null : { kind: 'tint', words: pickWords(party), does: 'pick' },
        };
      }),
    [set],
  );

  const cancelPick = useCallback(() => {
    const { moving, picked } = ui$.current;

    pick(null);
    if (moving != null) set((now) => ({ ...now, chosen: [moving.table] }));
    focusPicked(
      moving != null
        ? { table: moving.table, chair: moving.chair }
        : picked != null && picked !== MOVING
          ? { party: picked }
          : null,
    );
  }, [pick, set]);

  const pickSeated = useCallback(
    (tableId: string, chair: number) =>
      set((now) => {
        const who = now.plan.items.find((one) => one.id === tableId)?.chairs[chair];
        const again = now.moving?.table === tableId && now.moving.chair === chair;

        if (now.readOnly || who?.state !== 'taken' || who.who == null) return now;
        return {
          ...now,
          picked: again ? null : MOVING,
          moving: again ? null : { table: tableId, chair },
          hoverChair: null,
          chosen: [],
          chair: null,
          pop: null,
          hover: null,
          bar: again
            ? null
            : { kind: 'tint', words: say(SW.pickOne, { name: who.who }), does: 'pick' },
        };
      }),
    [set],
  );

  const seatAt = useCallback(
    (tableId: string, chair?: number) =>
      set((now) => {
        if (now.moving != null) return moveTo(now, tableId, chair);
        const party = now.tray.find((one) => one.id === now.picked);
        const item = now.plan.items.find((one) => one.id === tableId);

        if (party == null || item == null) return now;
        const n = peopleIn(party);
        const at = chair == null ? null : item.chairs[chair];

        if (at != null && at.state === 'taken' && n === 1 && chair != null)
          return { ...now, pop: { kind: 'swap', table: tableId, chair, party: party.id } };
        if (free(item) === 0)
          return {
            ...now,
            hover: null,
            bar: { kind: 'amber', words: say(SW.full, { table: item.name }) },
          };
        if (free(item) < n)
          return {
            ...now,
            hover: tableId,
            pop: { kind: 'short', table: tableId, party: party.id },
          };
        let next: { plan: Plan; tray: Party[]; apart: boolean };

        if (chair != null && at?.state === 'empty') {
          const chairs = firstFree(item, n, chair);

          next = {
            plan: {
              ...now.plan,
              items: now.plan.items.map((one) =>
                one.id === tableId ? seatChairs(one, party, chairs) : one,
              ),
            },
            tray: now.tray.filter((one) => one.id !== party.id),
            apart: chairs.some(
              (index, k) => k > 0 && index !== (chairs[k - 1]! + 1) % item.chairs.length,
            ),
          };
        } else next = seated(now.plan, now.tray, party.id, tableId);
        return {
          ...now,
          plan: next.plan,
          tray: next.tray,
          picked: null,
          hoverChair: null,
          pop: null,
          hover: tableId,
          save: now.save === 'retrying' ? 'retrying' : 'saving',
          undo: { plan: now.plan, tray: now.tray },
          bar: { kind: 'undo', words: seatedWords(party, item.name, next.apart), does: 'undo' },
        };
      }),
    [set],
  );

  const seatJust = useCallback(
    (partyId: string, tableId: string) =>
      set((now) => {
        const party = now.tray.find((one) => one.id === partyId);
        const item = now.plan.items.find((one) => one.id === tableId);

        if (party == null || item == null) return now;
        const { first: lead, rest } = splitFirst(party);

        return {
          ...now,
          plan: {
            ...now.plan,
            items: now.plan.items.map((one) =>
              one.id === tableId ? seatChairs(one, lead, firstFree(one, 1)) : one,
            ),
          },
          tray: now.tray.flatMap((one) =>
            one.id !== partyId ? [one] : rest == null ? [] : [rest],
          ),
          picked: null,
          pop: null,
          save: 'saving',
          undo: { plan: now.plan, tray: now.tray },
          bar: {
            kind: 'undo',
            words: say(SW.seatedOne, { name: firstOf(party), table: item.name }),
            does: 'undo',
          },
        };
      }),
    [set],
  );

  const swap = useCallback(
    (tableId: string, chair: number, partyId: string) =>
      set((now) => {
        if (partyId === MOVING) return swapMoving(now, tableId, chair);
        const party = now.tray.find((one) => one.id === partyId);
        const item = now.plan.items.find((one) => one.id === tableId);
        const was = item?.chairs[chair];

        if (party == null || item == null || was?.who == null) return now;
        const moved = freedParty(was.who);

        return {
          ...now,
          plan: {
            ...now.plan,
            items: now.plan.items.map((one) =>
              one.id === tableId ? seatChairs(one, party, [chair]) : one,
            ),
          },
          tray: [...now.tray.filter((one) => one.id !== partyId), moved],
          picked: null,
          hoverChair: null,
          pop: null,
          hover: tableId,
          save: 'saving',
          undo: { plan: now.plan, tray: now.tray },
          bar: {
            kind: 'undo',
            words: say(SW.seatedOne, { name: party.name, table: item.name }),
            does: 'undo',
          },
        };
      }),
    [set],
  );

  const unseatOne = useCallback(
    (tableId: string, chair: number) =>
      set((now) => {
        const item = now.plan.items.find((one) => one.id === tableId);
        const was = item?.chairs[chair];

        if (now.readOnly || item == null || was?.state !== 'taken' || was.who == null) return now;
        const words = say(SW.unseatedOne, { name: was.who });

        return {
          ...now,
          plan: {
            ...now.plan,
            items: now.plan.items.map((one) =>
              one.id === tableId
                ? {
                    ...one,
                    chairs: one.chairs.map((at, index) =>
                      index === chair ? { state: 'empty' } : at,
                    ),
                  }
                : one,
            ),
          },
          tray:
            was.state === 'taken' && was.who != null
              ? [...now.tray, freedParty(was.who)]
              : now.tray,
          save: now.save === 'retrying' ? 'retrying' : 'saving',
          hover: tableId,
          undo: { plan: now.plan, tray: now.tray },
          bar: { kind: 'undo', words, does: 'undo' },
        };
      }),
    [set],
  );

  const unseatAll = useCallback(
    (tableId: string) =>
      set((now) => {
        const item = now.plan.items.find((one) => one.id === tableId);

        if (item == null) return now;
        const back = freedFrom([item]);

        return {
          ...now,
          plan: {
            ...now.plan,
            items: now.plan.items.map((one) =>
              one.id === tableId
                ? {
                    ...one,
                    chairs: one.chairs.map((chair) =>
                      chair.state === 'taken' || chair.state === 'held'
                        ? { state: 'empty' }
                        : chair,
                    ),
                  }
                : one,
            ),
          },
          tray: [...now.tray, ...back],
          save: 'saving',
          hover: tableId,
          undo: { plan: now.plan, tray: now.tray },
          bar: { kind: 'undo', words: say(SW.tableEmpty, { table: item.name }), does: 'undo' },
        };
      }),
    [set],
  );

  const moveAll = useCallback(
    (from: string, to: string) =>
      set((now) => {
        const source = now.plan.items.find((one) => one.id === from);
        const target = now.plan.items.find((one) => one.id === to);

        if (source == null || target == null) return now;
        const who = source.chairs.filter(
          (chair) => chair.state === 'taken' || chair.state === 'held',
        );
        const places = firstFree(target, who.length);

        return {
          ...now,
          plan: {
            ...now.plan,
            items: now.plan.items.map((one) =>
              one.id === from
                ? {
                    ...one,
                    chairs: one.chairs.map((chair) =>
                      chair.state === 'taken' || chair.state === 'held'
                        ? { state: 'empty' }
                        : chair,
                    ),
                  }
                : one.id === to
                  ? {
                      ...one,
                      chairs: one.chairs.map((chair, index) =>
                        places.includes(index) ? (who[places.indexOf(index)] ?? chair) : chair,
                      ),
                    }
                  : one,
            ),
          },
          pop: null,
          hover: to,
          save: 'saving',
          undo: { plan: now.plan, tray: now.tray },
          bar: {
            kind: 'undo',
            words: many('movedAll', who.length, { table: target.name }),
            does: 'undo',
          },
        };
      }),
    [set],
  );

  const duplicate = useCallback(
    (id: string) =>
      set((now) => {
        const item = now.plan.items.find((one) => one.id === id);

        if (item == null || now.plan.room == null || now.readOnly) return now;
        const copy = copyOf(item, now.plan.items, now.plan.room);
        const words = say(SW.duplicated, { name: copy.name, of: item.name });

        window.setTimeout(
          () => document.querySelector<SVGElement>(`[data-item="${copy.id}"]`)?.focus(),
          0,
        );
        return logged(
          now,
          {
            ...now,
            plan: { ...now.plan, items: [...now.plan.items, copy] },
            chosen: [copy.id],
            chair: null,
            notice: { tone: 'green', words },
            spoken: words,
            save: 'saving',
          },
          YOU.name,
        );
      }),
    [set],
  );

  const markChair = useCallback(
    (id: string, index: number) =>
      set((now) => {
        const item = now.plan.items.find((one) => one.id === id);
        const chair = item?.chairs[index];

        if (item == null || chair == null) return now;
        if (chair.state === 'taken' || chair.state === 'held')
          return {
            ...now,
            notice: { tone: 'amber', words: say(SW.chairTaken, { name: chair.who ?? SW.held }) },
          };
        return {
          ...now,
          notice: null,
          save: 'saving',
          plan: {
            ...now.plan,
            items: now.plan.items.map((one) =>
              one.id === id
                ? {
                    ...one,
                    chairs: one.chairs.map((each, k) =>
                      k === index
                        ? { state: chair.state === 'unusable' ? 'empty' : 'unusable' }
                        : each,
                    ),
                  }
                : one,
            ),
          },
        };
      }),
    [set],
  );

  const focusField = useCallback((key: string) => {
    window.setTimeout(
      () => document.querySelector<HTMLElement>(`[data-focus="${key}"]`)?.focus(),
      0,
    );
  }, []);

  /** A field refused as a press on the room left it: that press keeps the item chosen (sc-5033, 8 Nov 2026). */
  const hold = useCallback((key: string) => {
    held.current = press.current != null && ui$.current.chosen.length > 0 ? key : null;
  }, []);

  const steps = useRef({ undoNow, redoNow, restoreNow, discardNow });

  steps.current = { undoNow, redoNow, restoreNow, discardNow };
  const api = useMemo<SeatingApi>(
    () => ({
      ui,
      set,
      commit,
      edit,
      choose,
      hold,
      undo: () => steps.current.undoNow(),
      redo: () => steps.current.redoNow(),
      restore: () => steps.current.restoreNow(),
      discard: () => steps.current.discardNow(),
      open: (mode) =>
        set((now) => ({
          ...now,
          panel: mode,
          chosen: [],
          chair: null,
          seed: null,
          sectionsRefused: false,
          shrink: null,
          menu: false,
        })),
      ask: (asking) => set((now) => ({ ...now, asking })),
      pick,
      cancelPick,
      pickSeated,
      seatAt,
      seatJust,
      swap,
      unseatOne,
      unseatAll,
      moveAll,
      duplicate,
      markChair,
      focusField,
      tell,
    }),
    [
      ui,
      set,
      commit,
      edit,
      choose,
      pick,
      cancelPick,
      pickSeated,
      seatAt,
      seatJust,
      swap,
      unseatOne,
      unseatAll,
      moveAll,
      duplicate,
      markChair,
      focusField,
      hold,
      tell,
    ],
  );

  function toCm(clientX: number, clientY: number): Point {
    const box = canvas.current?.getBoundingClientRect();

    return [(clientX - (box?.left ?? 0) - ox) / s, (clientY - (box?.top ?? 0) - oy) / s];
  }

  function place(at: Point): void {
    set((now) => {
      const item = landingIn(now, at, s, inView);

      if (now.placing == null || item == null) return now;

      return logged(
        now,
        {
          ...now,
          plan: { ...now.plan, items: [...now.plan.items, item] },
          chosen: [item.id],
          notice: { tone: 'green', words: addedWords(item) },
          save: 'saving',
          placing: now.placing.another ? now.placing : null,
          bar: now.placing.another ? now.bar : null,
          ghost: null,
        },
        YOU.name,
      );
    });
    setPlacingAt(null);
  }

  function placeAtCentre(): void {
    setPlacingAt(null);
    set((now) => {
      if (now.placing == null || now.plan.room == null) return now;
      const centre: Point = [now.plan.room.w / 2, now.plan.room.l / 2];
      const draft = newItem(now.placing.kind, now.plan.items, centre);
      const [x, y] = nearestFree(
        draft,
        now.plan.items,
        now.plan.room,
        centre,
        undefined,
        clearanceAt(s, now.plan, now.plan.room),
      );
      const item = { ...draft, x, y };

      return logged(
        now,
        {
          ...now,
          plan: { ...now.plan, items: [...now.plan.items, item] },
          chosen: [item.id],
          notice: { tone: 'green', words: addedWords(item) },
          save: 'saving',
          placing: now.placing.another ? now.placing : null,
          bar: now.placing.another ? now.bar : null,
          ghost: null,
        },
        YOU.name,
      );
    });
  }

  function startPlacing(kind: Kind): void {
    setPlacingAt(null);
    set((now) => ({
      ...now,
      menu: false,
      placing: { kind, another: true },
      chosen: [],
      chair: null,
      panel: null,
      tab: 'arrange',
      bar: { kind: 'tint', words: placingWords(kind, now.snap), does: 'placing' },
    }));
  }

  function stopPlacing(): void {
    setPlacingAt(null);
    set((now) => ({
      ...now,
      placing: null,
      ghost: null,
      bar: now.bar?.does === 'placing' ? null : now.bar,
    }));
  }

  function onItemDown(event: ReactPointerEvent<SVGGElement>, id: string): void {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (ui.placing != null) {
      place(toCm(event.clientX, event.clientY));
      return;
    }
    if (
      event.pointerType === 'touch' &&
      press.current?.kind === 'box' &&
      touches.current.size > 0
    ) {
      touches.current.add(event.pointerId);
      panWith(event);
      return;
    }
    if (ui.picked != null) {
      press.current = { kind: 'seat', id, pointer: event.pointerId };
      return;
    }
    if (ui.kept != null) return;
    if (ui.readOnly) {
      press.current = { kind: 'click', id, shift: event.shiftKey, pointer: event.pointerId };
      return;
    }
    const shift = event.shiftKey || ui.adding;
    const ids = ui.chosen.includes(id) && !shift ? ui.chosen : [id];
    const origins = Object.fromEntries(
      ui.plan.items
        .filter((item) => ids.includes(item.id))
        .map((item) => [item.id, [item.x, item.y] as Point]),
    );

    press.current = {
      kind: 'drag',
      ids,
      lead: id,
      from: [event.clientX, event.clientY],
      origins,
      moved: false,
      shift,
      pointer: event.pointerId,
    };
  }

  function onHandleDown(
    event: ReactPointerEvent<SVGRectElement>,
    id: string,
    handle: Handle,
  ): void {
    const item = ui.plan.items.find((one) => one.id === id);

    if (item == null || event.button !== 0) return;
    press.current = { kind: 'resize', id, handle, item, moved: false, pointer: event.pointerId };
  }

  function onFloorMove(event: ReactPointerEvent<SVGSVGElement>): void {
    const box = canvas.current?.getBoundingClientRect();

    if (ui.placing == null || box == null) return;
    setPlacingAt({ px: [event.clientX - box.left, event.clientY - box.top] });
  }

  function onFloor(event: ReactPointerEvent<SVGSVGElement>): void {
    if (event.button !== 0) return;
    if (ui.placing != null) {
      place(toCm(event.clientX, event.clientY));
      return;
    }
    if (event.pointerType === 'touch') touches.current.add(event.pointerId);
    if (
      !ui.readOnly &&
      ui.kept == null &&
      ui.picked == null &&
      !spaceHeld.current &&
      touches.current.size < 2
    ) {
      const at = toCm(event.clientX, event.clientY);

      press.current = {
        kind: 'box',
        from: at,
        at: [event.clientX, event.clientY],
        base: event.shiftKey || ui.adding ? ui.chosen : [],
        before: {
          chosen: ui.chosen,
          chair: ui.chair,
          panel: ui.panel,
          notice: ui.notice,
          tab: ui.tab,
        },
        moved: false,
        pointer: event.pointerId,
      };
      return;
    }
    panWith(event);
  }

  function panWith(event: ReactPointerEvent<Element>): void {
    const now = press.current;
    const fingers = touches.current.size > 1;

    if (now?.kind === 'box' && fingers) set((ui_) => ({ ...ui_, ...now.before, box: null }));
    press.current = {
      kind: 'pan',
      from: [event.clientX, event.clientY],
      cx: (size.w / 2 - ox) / s,
      cy: (size.h / 2 - oy) / s,
      moved: false,
      fingers,
      pointer: event.pointerId,
    };
  }

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const now = press.current;

      if (now == null || now.pointer !== event.pointerId) return;
      if (now.kind === 'drag') {
        const dx = event.clientX - now.from[0];
        const dy = event.clientY - now.from[1];

        if (!now.moved && Math.hypot(dx, dy) < 4) return;
        now.moved = true;
        dragTo(now, dx, dy);
      } else if (now.kind === 'resize') {
        now.moved = true;
        resizeTo(now, event.clientX, event.clientY);
      } else if (now.kind === 'box') {
        if (!now.moved && Math.hypot(event.clientX - now.at[0], event.clientY - now.at[1]) < 4)
          return;
        now.moved = true;
        const to = toCmLive(event.clientX, event.clientY);

        if (to == null) return;
        const box = rectOf(now.from, to);
        const hits = touched(ui$.current.plan.items, box);

        set((ui_) => ({
          ...ui_,
          box,
          chosen: [...now.base, ...hits.filter((id) => !now.base.includes(id))],
          chair: null,
          panel: null,
          notice: null,
          kindMenu: false,
          tab: 'arrange',
        }));
      } else if (now.kind === 'pan') {
        const dx = event.clientX - now.from[0];
        const dy = event.clientY - now.from[1];

        if (!now.moved && Math.hypot(dx, dy) < 4) return;
        if (!now.moved && spaceHeld.current) {
          spacePanned.current = true;
          const focused = document.activeElement;

          if (focused instanceof HTMLElement && focused.closest('.st-canvas svg') == null)
            focused.blur();
        }
        now.moved = true;
        set((ui_) => ({
          ...ui_,
          camera: {
            s: sRef.current,
            cx: now.cx - dx / sRef.current,
            cy: now.cy - dy / sRef.current,
          },
        }));
      }
    };
    const up = (event: PointerEvent) => {
      const now = press.current;

      touches.current.delete(event.pointerId);
      if (now == null || now.pointer !== event.pointerId) return;
      press.current = null;
      const kept = held.current;

      held.current = null;
      if (now.kind === 'drag') {
        if (now.moved)
          settle(
            now.ids,
            now.lead,
            ui$.current.plan.items.map((item) => {
              const at = now.origins[item.id];

              return at == null ? item : { ...item, x: at[0], y: at[1] };
            }),
          );
        else if (kept != null && !now.shift && !ui$.current.chosen.includes(now.lead))
          focusField(kept);
        else if (now.shift)
          set((ui_) => ({
            ...ui_,
            chosen: ui_.chosen.includes(now.lead)
              ? ui_.chosen.filter((one) => one !== now.lead)
              : [...ui_.chosen, now.lead],
            chair: null,
            notice: null,
            panel: null,
          }));
        else choose([now.lead]);
      } else if (now.kind === 'resize') {
        if (now.moved)
          settle(
            [now.id],
            now.id,
            ui$.current.plan.items.map((item) => (item.id === now.id ? now.item : item)),
          );
      } else if (now.kind === 'box') {
        if (now.moved) {
          set((ui_) => ({ ...ui_, box: null }));
          say$(say(SW.chosen, { n: ui$.current.chosen.length }));
        } else if (kept != null) focusField(kept);
        else if (ui$.current.adding) set((ui_) => ({ ...ui_, kindMenu: false, menu: false }));
        else
          set((ui_) => ({
            ...ui_,
            chosen: [],
            chair: null,
            menu: false,
            kindMenu: false,
            pop: null,
            notice: null,
            note: null,
          }));
      } else if (now.kind === 'pan') {
        if (now.fingers) return;
        if (!now.moved && kept != null) focusField(kept);
        else if (!now.moved) {
          set((ui_) => ({
            ...ui_,
            chosen: [],
            chair: null,
            menu: false,
            pop: null,
            notice: null,
            note: null,
          }));
        }
      } else if (now.kind === 'click') choose([now.id]);
      else seatAt(now.id);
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

  const sRef = useRef(s);
  const oRef = useRef<Point>([ox, oy]);

  sRef.current = s;
  oRef.current = [ox, oy];

  function toCmLive(clientX: number, clientY: number): Point | null {
    const box = canvas.current?.getBoundingClientRect();

    if (box == null) return null;
    return [
      (clientX - box.left - oRef.current[0]) / sRef.current,
      (clientY - box.top - oRef.current[1]) / sRef.current,
    ];
  }

  function dragTo(now: Extract<Press, { kind: 'drag' }>, dx: number, dy: number): void {
    set((ui_) => {
      const current = ui_.plan.room;

      if (current == null) return ui_;
      const lead = ui_.plan.items.find((item) => item.id === now.lead);
      const origin = now.origins[now.lead];

      if (lead == null || origin == null) return ui_;
      let mx = snapTo(origin[0] + dx / sRef.current, ui_.units, ui_.snap) - origin[0];
      let my = snapTo(origin[1] + dy / sRef.current, ui_.units, ui_.snap) - origin[1];

      for (const id of now.ids) {
        const item = ui_.plan.items.find((one) => one.id === id);
        const at = now.origins[id];

        if (item == null || at == null) continue;
        const box = bounds(item, at);

        mx = Math.min(Math.max(mx, -box.x0), current.w - box.x1);
        my = Math.min(Math.max(my, -box.y0), current.l - box.y1);
      }
      const items = ui_.plan.items.map((item) => {
        const at = now.origins[item.id];

        return at == null
          ? item
          : { ...item, x: Math.round(at[0] + mx), y: Math.round(at[1] + my) };
      });
      const moved = items.find((item) => item.id === now.lead)!;

      return {
        ...ui_,
        chosen: now.ids,
        chair: null,
        panel: null,
        notice: null,
        plan: { ...ui_.plan, items },
        ghost: now.ids.length === 1 ? { ...lead, x: origin[0], y: origin[1], id: 'ghost' } : null,
        tip: {
          at: [moved.x, moved.y],
          words: say(SW.tip, {
            across: lengthOf(moved.x, ui_.units),
            down: lengthOf(moved.y, ui_.units),
          }),
        },
      };
    });
  }

  function resizeTo(
    now: Extract<Press, { kind: 'resize' }>,
    clientX: number,
    clientY: number,
  ): void {
    const at = toCmLive(clientX, clientY);

    if (at == null) return;
    const item = now.item;
    const [lx, ly] = turn([at[0] - item.x, at[1] - item.y], -item.rot);
    const round = item.kind === 'round' || item.kind === 'cocktail';
    const snap = (value: number) => Math.max(40, Math.min(1000, Math.round(value / 10) * 10));
    const change: Partial<Item> = round
      ? { d: Math.min(400, snap(2 * Math.max(Math.abs(lx), Math.abs(ly)))) }
      : {
          ...(now.handle.includes('e') || now.handle.includes('w')
            ? { w: snap(2 * Math.abs(lx)) }
            : {}),
          ...(now.handle.includes('n') || now.handle.includes('s')
            ? { l: snap(2 * Math.abs(ly)) }
            : {}),
        };
    const width = round ? change.d : (change.w ?? item.w);

    set((ui_) => ({
      ...ui_,
      plan: {
        ...ui_.plan,
        items: ui_.plan.items.map((one) => (one.id === item.id ? { ...one, ...change } : one)),
      },
      tip: {
        at: [item.x + (round ? (change.d ?? 0) / 2 : (width ?? 0) / 2), item.y],
        words: say(round ? SW.tipDiameter : SW.tipWidth, { n: width ?? 0 }),
      },
    }));
  }

  function settle(ids: string[], lead: string, was: readonly Item[]): void {
    const item = ui$.current.plan.items.find((one) => one.id === lead);

    commit(ids.length === 1 ? lead : null, (plan) => plan, { ghost: null, tip: null }, { was });
    if (item != null)
      say$(
        say(SW.movedTo, {
          name: item.name,
          across: lengthOf(item.x, ui$.current.units),
          down: lengthOf(item.y, ui$.current.units),
        }),
      );
  }

  function sitOn(id: string, index: number): void {
    if (ui$.current.picked != null) seatAt(id, index);
    else
      set((now) => ({
        ...now,
        chosen: [],
        chair: { id, i: index },
        notice: null,
        panel: null,
        tab: 'arrange',
      }));
  }

  function activate(id: string, shift: boolean): void {
    const now = ui$.current;

    if (now.kept != null) return;
    if (now.picked != null) seatAt(id);
    else if (shift || now.adding)
      set((ui_) => ({
        ...ui_,
        chosen: ui_.chosen.includes(id)
          ? ui_.chosen.filter((one) => one !== id)
          : [...ui_.chosen, id],
        panel: null,
        chair: null,
        notice: null,
      }));
    else choose([id]);
  }

  function onItemKey(event: ReactKeyboardEvent<SVGGElement>, id: string): void {
    const now = ui$.current;
    const item = now.plan.items.find((one) => one.id === id);

    if (item == null || now.kept != null) return;
    const chosen = now.chosen.includes(id);
    const arrows: Record<string, Point> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };

    if (event.key === ' ') {
      event.preventDefault();
      spaceHeld.current = true;
      if (!event.repeat) spaceOn.current = { id, shift: event.shiftKey };
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      activate(id, event.shiftKey);
      return;
    }
    if (event.key in arrows) {
      event.preventDefault();
      if (now.picked != null) {
        const order = readingOrder(now.plan.items);
        const at = order.findIndex((one) => one.id === id);
        const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
        const next = order[(at + step + order.length) % order.length];

        if (next != null) document.querySelector<SVGElement>(`[data-item="${next.id}"]`)?.focus();
        return;
      }
      if (!chosen || now.readOnly || now.plan.room == null) return;
      keyed.current = id;
      const [ax, ay] = arrows[event.key]!;
      const step = keyStep(now.units, event.shiftKey);
      const room_ = now.plan.room;
      const ids = now.chosen;
      let mx = ax * step;
      let my = ay * step;

      for (const one of now.plan.items.filter((each) => ids.includes(each.id))) {
        const box = bounds(one);

        mx = Math.min(Math.max(mx, -box.x0), room_.w - box.x1);
        my = Math.min(Math.max(my, -box.y0), room_.l - box.y1);
      }
      commit(ids.length === 1 ? id : null, (plan) => ({
        ...plan,
        items: plan.items.map((one) =>
          ids.includes(one.id)
            ? { ...one, x: Math.round(one.x + mx), y: Math.round(one.y + my) }
            : one,
        ),
      }));
      say$(
        `${say(SW.movedTo, { name: item.name, across: lengthOf(Math.round(item.x + mx), now.units), down: lengthOf(Math.round(item.y + my), now.units) })} ${SW.saved}.`,
      );
      return;
    }
    if ((event.key === 'r' || event.key === 'R') && !event.metaKey && !event.ctrlKey) {
      if (!chosen || now.readOnly || !turns(item)) return;
      event.preventDefault();
      const rot = (item.rot + 15) % 360;

      keyed.current = id;
      commit(id, (plan) => ({
        ...plan,
        items: plan.items.map((one) => (one.id === id ? { ...one, rot } : one)),
      }));
      say$(say(SW.turnedTo, { name: item.name, deg: rot }));
      return;
    }
    if ((event.key === 'd' || event.key === 'D') && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (chosen && !now.readOnly && item.kind !== 'single') duplicate(id);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!chosen || now.readOnly) return;
      event.preventDefault();
      set((ui_) => ({ ...ui_, asking: { kind: 'deleteItems', ids: ui_.chosen } }));
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (now.picked != null) pick(null);
      else if (now.adding) set((ui_) => ({ ...ui_, adding: false }));
      else set((ui_) => ({ ...ui_, chosen: [], chair: null, notice: null, note: null }));
    }
  }

  useEffect(() => {
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLElement && target.closest('input, textarea, select') != null;
    const control = (target: EventTarget | null) =>
      target instanceof Element &&
      target.closest('button, a[href], [role="menuitem"], [role="option"], summary') != null;
    const keys = (event: KeyboardEvent) => {
      const now = ui$.current;

      if (event.key === ' ' && !typing(event.target) && !event.defaultPrevented) {
        spaceHeld.current = true;
        if (!control(event.target)) event.preventDefault();
      }
      if (
        (event.key === 'a' || event.key === 'A') &&
        (event.metaKey || event.ctrlKey) &&
        !typing(event.target) &&
        now.view === 'plan' &&
        now.plan.room != null &&
        !now.readOnly &&
        now.kept == null &&
        now.asking == null
      ) {
        event.preventDefault();
        choose(now.plan.items.map((item) => item.id));
        set((ui_) => ({ ...ui_, tab: 'arrange', kindMenu: false }));
        return;
      }
      const redoKey = (event.key === 'y' || event.key === 'Y') && event.ctrlKey && !event.metaKey;
      const undoKey = event.key === 'z' || event.key === 'Z';

      // sc-5029: in a text field the browser's own Undo stays the field's.
      if (
        (undoKey || redoKey) &&
        (event.metaKey || event.ctrlKey) &&
        !typing(event.target) &&
        now.view === 'plan' &&
        now.plan.room != null &&
        !now.readOnly &&
        now.asking == null &&
        now.placing == null
      ) {
        event.preventDefault();
        if (undoKey && !event.shiftKey) undoNow();
        else redoNow();
        return;
      }
      if (event.key !== 'Escape') return;

      if (now.placing != null) stopPlacing();
      else if (now.menu) set((ui_) => ({ ...ui_, menu: false }));
      else if (now.rf.menu || now.rf.naming != null || now.rf.deleting) {
        if (!now.rf.deleting) focusRoomAdd();
        set((ui_) => ({ ...ui_, rf: { ...ui_.rf, menu: false, naming: null, deleting: false } }));
      } else if (now.kindMenu) set((ui_) => ({ ...ui_, kindMenu: false }));
      else if (now.pop != null) set((ui_) => ({ ...ui_, pop: null }));
      else if (now.picked != null && now.asking == null) pick(null);
      else if (event.defaultPrevented || now.asking != null) return;
      else if (now.adding) set((ui_) => ({ ...ui_, adding: false }));
      else if (now.chosen.length > 1)
        set((ui_) => ({ ...ui_, chosen: [], chair: null, notice: null, note: null }));
    };
    const lift = (event: KeyboardEvent) => {
      if (event.key !== ' ') return;
      if (spacePanned.current || (spaceHeld.current && !control(event.target)))
        event.preventDefault();
      const on = spaceOn.current;
      const focused = document.activeElement;

      spaceOn.current = null;
      if (on != null && !spacePanned.current) {
        if (on.chair == null) {
          if (focused?.getAttribute('data-item') === on.id)
            activate(on.id, on.shift || event.shiftKey);
        } else if (focused?.getAttribute('data-chair') === `${on.id}:${on.chair}`)
          sitOn(on.id, on.chair);
      }
      spaceHeld.current = false;
      spacePanned.current = false;
    };

    window.addEventListener('keydown', keys);
    window.addEventListener('keyup', lift);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('keyup', lift);
    };
  });

  function panTo(ids: readonly string[], items: readonly Item[]): void {
    const boxes = items.filter((item) => ids.includes(item.id)).map((item) => bounds(item));

    if (boxes.length === 0 || ui$.current.view !== 'plan') return;
    const box = {
      x0: ox + Math.min(...boxes.map((one) => one.x0)) * s,
      y0: oy + Math.min(...boxes.map((one) => one.y0)) * s,
      x1: ox + Math.max(...boxes.map((one) => one.x1)) * s,
      y1: oy + Math.max(...boxes.map((one) => one.y1)) * s,
    };
    const [dx, dy] = intoView(box, size.w, size.h);

    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    set((now) => ({
      ...now,
      camera: { s, cx: (size.w / 2 - ox - dx) / s, cy: (size.h / 2 - oy - dy) / s },
    }));
  }

  function sayOnBar(): void {
    window.setTimeout(
      () => document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')?.focus(),
      0,
    );
  }

  function undoNow(): void {
    const now = ui$.current;
    const top = now.hist.past.at(-1);
    const contest = now.contest;

    if (now.readOnly || now.kept != null) return;
    if (now.bar?.does === 'undo' && now.bar.room !== true) {
      slotUndo(now, set);
      return;
    }
    if (top == null) return;
    if (contest != null && contest.id in top.after) {
      // A colleague's save landed while the Undo was saving: the 412 refuses it whole and the step stays (sc-5028).
      commit(contest.id, (plan) => plan);
      return;
    }
    landed(undoOn(now));
  }

  function redoNow(): void {
    const now = ui$.current;

    if (now.readOnly || now.kept != null || now.hist.future.length === 0) return;
    landed(redoOn(now));
  }

  function landed(next: Ui): void {
    const removed = next.bar?.kind === 'undo' && next.chosen.length === 0;

    set(() => next);
    if (next.chosen.length > 0) panTo(next.chosen, next.plan.items);
    if (removed) sayOnBar();
    else
      window.setTimeout(() => {
        const at = document.activeElement;

        if (at != null && at !== document.body && at.isConnected) return;
        // The status line's Undo that was pressed has gone: focus goes to the first item it put back.
        const first = document.querySelector<SVGElement>(`[data-item="${next.chosen[0]}"]`);

        if (first == null) sayOnBar();
        else first.focus();
      }, 0);
  }

  function restoreNow(): void {
    set(restoreOn);
    sayOnBar();
  }

  function discardNow(): void {
    set(discardOn);
    window.setTimeout(() => document.querySelector<SVGElement>('[data-item]')?.focus(), 0);
  }

  function zoomTo(next: number, anchor: Point = [size.w / 2, size.h / 2]): void {
    const clamped = clampScale(next);
    const at: Point = [(anchor[0] - ox) / s, (anchor[1] - oy) / s];

    set((now) => ({
      ...now,
      camera: {
        s: clamped,
        cx: at[0] - (anchor[0] - size.w / 2) / clamped,
        cy: at[1] - (anchor[1] - size.h / 2) / clamped,
      },
    }));
  }

  function stepZoom(direction: 1 | -1): void {
    const pct = percentOf(s);
    const next =
      direction > 0
        ? ZOOMS.find((one) => one > pct + 0.5)
        : [...ZOOMS].reverse().find((one) => one < pct - 0.5);

    if (next != null) zoomTo((next / 100) * AT_100);
  }

  useEffect(() => {
    const node = canvas.current;

    if (node == null) return;
    const wheel = (event: WheelEvent) => {
      if (ui$.current.view !== 'plan' || ui$.current.plan.room == null) return;
      event.preventDefault();
      const box = node.getBoundingClientRect();

      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY / 300);

        zoomTo(sRef.current * factor, [event.clientX - box.left, event.clientY - box.top]);
      } else {
        const cx = (size.w / 2 - oRef.current[0]) / sRef.current + event.deltaX / sRef.current;
        const cy = (size.h / 2 - oRef.current[1]) / sRef.current + event.deltaY / sRef.current;

        set((now) => ({ ...now, camera: { s: sRef.current, cx, cy } }));
      }
    };

    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  });

  function keepClear(target: Element, drawn: boolean): void {
    const node = canvas.current;

    if (node == null || ui$.current.view !== 'plan' || ui$.current.plan.room == null) return;
    const box = node.getBoundingClientRect();
    const at = target.getBoundingClientRect();
    const ringed = ui$.current.plan.items.find(
      (item) => item.id === target.getAttribute('data-item'),
    );
    const reach = ringed == null ? 0 : focusReach(ringed, drawn);
    const [dx, dy] = intoView(
      {
        x0: at.left - box.left - reach,
        y0: at.top - box.top - reach,
        x1: at.right - box.left + reach,
        y1: at.bottom - box.top + reach,
      },
      size.w,
      size.h,
      floatBoxes(node),
    );

    if (dx === 0 && dy === 0) return;
    const cx = (size.w / 2 - oRef.current[0] - dx) / sRef.current;
    const cy = (size.h / 2 - oRef.current[1] - dy) / sRef.current;

    set((now) => ({ ...now, camera: { s: sRef.current, cx, cy } }));
  }
  const keepClear$ = useRef(keepClear);
  const owed = useRef<Element | null>(null);

  keepClear$.current = keepClear;

  function focusedItem(): Element | null {
    const active = document.activeElement;

    return active != null &&
      canvas.current?.contains(active) === true &&
      active.matches('[data-item]')
      ? active
      : null;
  }

  useEffect(() => {
    const node = canvas.current;

    if (node == null) return;
    const follow = (event: FocusEvent) => {
      const target = event.target;

      owed.current = null;
      if (!(target instanceof Element) || target.closest('[data-item]') == null) return;
      const placed = takePlaced(target);

      if (!target.matches(':focus-visible')) {
        if (placed) owed.current = target;
        return;
      }
      // The ring and halo are drawn once this focus renders, so the box does not hold them yet.
      keepClear(target, false);
    };
    const shown = (event: KeyboardEvent) => {
      const target = owed.current;

      if (target == null || event.key === 'Tab') return;
      window.setTimeout(() => {
        if (owed.current !== target || document.activeElement !== target) return;
        if (!target.matches(':focus-visible')) return;
        owed.current = null;
        keepClear$.current(target, false);
      }, 0);
    };
    const dropOwed = () => {
      owed.current = null;
    };

    node.addEventListener('focusin', follow);
    node.addEventListener('focusout', dropOwed);
    window.addEventListener('keydown', shown);
    window.addEventListener('pointerdown', dropOwed);
    return () => {
      node.removeEventListener('focusin', follow);
      node.removeEventListener('focusout', dropOwed);
      window.removeEventListener('keydown', shown);
      window.removeEventListener('pointerdown', dropOwed);
    };
  });

  useLayoutEffect(() => {
    const id = keyed.current;

    keyed.current = null;
    const target = focusedItem();

    if (id != null && target?.getAttribute('data-item') === id) keepClear(target, true);
  });

  const items = ui.plan.items;
  const overlaps = useMemo(() => {
    const out = new Set<string>(ui.shrink?.outside ?? []);

    items.forEach((a, i) =>
      items.slice(i + 1).forEach((b) => {
        if (overlap(a, b)) {
          out.add(a.id);
          out.add(b.id);
        }
      }),
    );
    return out;
  }, [items, ui.shrink]);
  const lit = new Set<string>();

  if (ui.hover != null && (ui.picked != null || ui.bar?.does === 'undo' || ui.pop != null))
    lit.add(ui.hover);
  if (ui.panel?.kind === 'sectionEdit') {
    const id = ui.panel.id;

    items.filter((item) => item.sec === id).forEach((item) => lit.add(item.id));
  }
  const look: Look = {
    chosen: new Set(ui.chosen.filter((id) => id !== ui.chair?.id)),
    lit,
    faint: new Set(ui.ghost != null && ui.placing == null ? [ui.ghost.id] : []),
    overlap: overlaps,
    focus: keyboard ? focusId : null,
    rings: ui.rings,
    presence: ui.presence,
    handles:
      ui.chosen.length === 1 &&
      !ui.readOnly &&
      ui.placing == null &&
      ui.chair == null &&
      ui.tab === 'arrange'
        ? (ui.chosen[0] ?? null)
        : null,
    chair: ui.chair,
    proposedWords: tableProposedWords(ui),
    picking: ui.picked != null,
    label: ui.picked != null ? ui.chairLabel : null,
    notes: ui.readOnly ? undefined : tagsWithNeeds(ui.plan, ui.notes.list, ui.needs, ui.units),
    chairsFor:
      detail === 'out' || ui.placing != null
        ? null
        : (ui.chosen[0] ?? ui.chair?.id ?? ui.pop?.table ?? (detail === 'near' ? '' : null)),
  };
  const drawn = ui.ghost != null && ui.placing == null ? [...items, ui.ghost] : items;
  const placingGhost = useMemo(
    () => ghostAt(ui, placingAt, s, { ox, oy, w: size.w, h: size.h, tools }),
    [ui, placingAt, s, ox, oy, size.w, size.h, tools],
  );
  const names =
    room == null
      ? new Map<string, Point>()
      : featureNames(
          ui.plan.features ?? [],
          placingGhost == null ? drawn : [...drawn, placingGhost],
          s,
          room,
        );
  const atSmallest = s <= SMALLEST_SCALE + 1e-9;
  const atLargest = s >= LARGEST_SCALE - 1e-9;
  const rowDown = ui.rowStep || rowMet;
  const keysShown =
    keyboard &&
    focusId != null &&
    ui.chosen.length > 0 &&
    !ui.readOnly &&
    !ui.adding &&
    ui.view === 'plan';

  useLayoutEffect(() => {
    const target = keysShown ? focusedItem() : null;

    if (target != null) keepClear$.current(target, true);
  }, [keysShown]);

  useEffect(() => {
    const node = canvas.current;

    if (!keysShown || node == null || typeof ResizeObserver === 'undefined') return;
    const tall = new WeakMap<Element, number>();
    const watch = new ResizeObserver((entries) => {
      const grew = entries.some((entry) => {
        const was = tall.get(entry.target);
        const now = entry.target.getBoundingClientRect().height;

        tall.set(entry.target, now);
        return was != null && now > was;
      });
      const target = grew ? focusedItem() : null;

      if (target != null) keepClear$.current(target, true);
    });

    node.querySelectorAll('.st-float').forEach((bar) => watch.observe(bar));
    return () => watch.disconnect();
  }, [keysShown]);
  const outlines = gridOutlines(ui);
  const showSave = room != null || ui.panel?.kind !== 'start';

  useLayoutEffect(() => {
    const views = canvas.current?.querySelector<HTMLElement>('.st-views');
    const right = canvas.current?.querySelector<HTMLElement>('.st-top-right');

    setRowMet(
      views != null &&
        right != null &&
        views.getBoundingClientRect().width + right.getBoundingClientRect().width + FLOAT_MARGINS >
          size.w,
    );
    setToolsWrapped(right != null && right.getBoundingClientRect().height > ONE_ROW);
  }, [size.w, ui.load, ui.view, ui.save, room, showSave]);

  useLayoutEffect(() => {
    const add = canvas.current?.querySelector<HTMLElement>('.rf-add')?.getBoundingClientRect();
    const zoom = canvas.current?.querySelector<HTMLElement>('.st-zoom')?.getBoundingClientRect();

    if (add == null && ui.placing != null) return;
    setRoomAddUp(
      add != null &&
        zoom != null &&
        zoom.height > ONE_ROW &&
        add.width + zoom.width + FLOAT_MARGINS > size.w,
    );
  }, [size.w, ui.load, ui.view, ui.placing, ui.readOnly, ui.kept, room]);

  const crumb = (
    <>
      <KeptHere className="st-kept" />
      <header className="st-top">
        <SeatingCrumb id={event.id} named={named} />
        <PlanSummary />
        <Presence />
        <AssistantButton />
        <DemoBell tell={tell} />
      </header>
    </>
  );

  let main: ReactNode;

  if (ui.load === 'loading')
    main = (
      <div className="st-main">
        <div className="st-canvas" ref={placeCanvas}>
          <Skeleton w={size.w} h={size.h} />
          <ViewSwitch />
        </div>
        <div className="st-panel is-skeleton" aria-hidden="true">
          {[44, 24, 18, 44, 24, 52, 52, 52, 52].map((h, index) => (
            <span key={index} className={`st-sunk is-${h} n${index}`} />
          ))}
        </div>
      </div>
    );
  else if (ui.load === 'failed')
    main = (
      <div className="st-main">
        <div className="st-canvas is-failed" ref={placeCanvas}>
          <div className="st-failed">
            <Icon name="cloudOff" size={32} weight={1.9} />
            <h2>{SW.failed}</h2>
            <p>{SW.failedLine}</p>
            <button
              type="button"
              className="button"
              onClick={() => set((now) => ({ ...now, load: 'loading' }))}
            >
              {SW.tryAgain}
            </button>
          </div>
        </div>
      </div>
    );
  else if (room == null && ui.panel?.kind !== 'start' && ui.panel?.kind !== 'fromLayout')
    main = (
      <div className="st-main is-none">
        <div className="st-no-plan lay-no-plan">
          <section className="desk-card st-plan-card">
            <span className={`st-card-mesh today-cover is-${event.mesh}`} aria-hidden="true" />
            <span className="st-card-scrim" aria-hidden="true" />
            {[1, 2, 3, 4, 5, 6].map((piece) => (
              <span key={piece} className={`desk-piece p${piece}`} aria-hidden="true" />
            ))}
            <div className="desk-card-inner">
              <Says>{SW.noPlan}</Says>
              <OnCard>{SW.noPlanLine}</OnCard>
              {!ui.readOnly && (
                <CardStep
                  label={SW.startPlan}
                  onClick={() =>
                    set((now) => ({
                      ...now,
                      panel: { kind: 'start' },
                      tab: 'arrange',
                      start: { name: 'Main hall', width: '', length: '', errors: {} },
                    }))
                  }
                />
              )}
              {!ui.readOnly && (
                <CardStep
                  label={LW.startFrom}
                  onClick={() =>
                    set((now) => ({
                      ...now,
                      panel: { kind: 'fromLayout' },
                      tab: 'arrange',
                      lay: { ...now.lay, chosen: null, chooseError: false, conflict: false },
                    }))
                  }
                />
              )}
            </div>
          </section>
        </div>
      </div>
    );
  else
    main = (
      <div className="st-main">
        <div
          className={`st-canvas is-${ui.view}${zoomUp ? ' is-zoom-up' : ''}${rowDown ? ' is-row-down' : ''}${toolsWrapped ? ' is-tools-wrapped' : ''}${roomAddUp ? ' is-room-add-up' : ''}`}
          ref={placeCanvas}
        >
          <ViewSwitch />
          {showSave && (
            <div className="st-float st-top-right">
              {!ui.readOnly && <SaveLine />}
              {!ui.readOnly && ui.view === 'plan' && room != null && <History />}
              {room != null && (
                <button
                  type="button"
                  className={ui.print.open ? 'st-print-button is-on' : 'st-print-button'}
                  aria-expanded={ui.print.open}
                  aria-haspopup="dialog"
                  onClick={() =>
                    set((now) => ({ ...now, print: { ...now.print, open: !now.print.open } }))
                  }
                >
                  <Icon name="print" size={17} weight={2.1} />
                  {SW.print}
                </button>
              )}
            </div>
          )}
          {ui.print.open && room != null && (
            <PrintPanel
              onClose={() => set((now) => ({ ...now, print: { ...now.print, open: false } }))}
            />
          )}
          {ui.view === 'plan' && room != null && ui.bar?.at === 'floor' && (
            <MessageBar measure={setBanner} onPlace={placeAtCentre} onStop={stopPlacing} />
          )}
          {ui.view === 'plan' && room != null && (
            <div className="st-float st-under-views" ref={setFloat}>
              {!ui.readOnly &&
                ui.kept == null &&
                ui.plan.items.length > 0 &&
                ui.placing == null &&
                ui.picked == null && <ChooseBar measure={setChoose} />}
              {ui.bar != null && ui.bar.at !== 'floor' && (
                <MessageBar inline onPlace={placeAtCentre} onStop={stopPlacing} />
              )}
            </div>
          )}
          {ui.view === 'plan' ? (
            room == null ? (
              ui.panel?.kind === 'fromLayout' ? (
                <LayoutPreview />
              ) : (
                <StartPreview w={size.w} h={size.h} />
              )
            ) : (
              <RoomDrawing
                width={size.w}
                height={size.h}
                s={s}
                ox={ox}
                oy={oy}
                plan={ui.plan}
                units={ui.units}
                items={drawn}
                detail={detail}
                look={look}
                readOnly={ui.readOnly || ui.kept != null}
                shrinkTo={ui.shrink?.width ?? null}
                tip={ui.tip}
                ghostAt={placingGhost}
                box={ui.box}
                outlines={outlines}
                cover={cover}
                tools={tools}
                banner={
                  ui.bar?.at === 'floor' && (ui.plan.features ?? []).length > 0 && bannerBox != null
                    ? { left: bannerBox.x0, top: bannerBox.y0, bottom: bannerBox.y1 }
                    : null
                }
                under={
                  <>
                    <FeatureLayer s={s} ox={ox} oy={oy} toCm={toCm} names={names} />
                    <ProposedLayer s={s} ox={ox} oy={oy} />
                  </>
                }
                onFloor={onFloor}
                onFloorMove={onFloorMove}
                onFloorLeave={() => setPlacingAt(null)}
                onFloorMouse={(event) => {
                  if (spaceHeld.current || ui.placing != null) event.preventDefault();
                }}
                hands={{
                  onItemDown,
                  onItemKey,
                  onItemFocus: setFocusId,
                  onItemEnter: (id) => {
                    if (ui$.current.picked != null) set((now) => ({ ...now, hover: id }));
                  },
                  onChairLabel: (spot) => set((now) => ({ ...now, chairLabel: spot })),
                  onChair: sitOn,
                  onChairSpace: (id, index, repeat) => {
                    spaceHeld.current = true;
                    if (!repeat) spaceOn.current = { id, shift: false, chair: index };
                  },
                  onHandleDown,
                }}
              />
            )
          ) : (
            <div className="st-view-wrap">
              {(ui.bar != null || ui.pop != null) && (
                <div className="st-view-top">
                  <MessageBar inline onPlace={() => undefined} onStop={stopPlacing} />
                  {ui.pop != null && <PopOver pop={ui.pop} inline />}
                </div>
              )}
              {ui.view === 'list' && <ProposedBanner />}
              {ui.view === 'tables' ? <TablesView /> : <ListView />}
            </div>
          )}
          {ui.view === 'plan' && room != null && (
            <>
              {keysShown && <KeysStrip />}
              {ui.adding && !ui.readOnly && <RulesStrip />}
              {ui.placing != null && (
                <div className="st-float st-another">
                  <label>
                    <input
                      type="checkbox"
                      checked={ui.placing.another}
                      onChange={() =>
                        set((now) =>
                          now.placing == null
                            ? now
                            : {
                                ...now,
                                placing: { ...now.placing, another: !now.placing.another },
                              },
                        )
                      }
                    />
                    {SW.placeAnother}
                  </label>
                </div>
              )}
              {!ui.readOnly && ui.kept == null && (
                <AddBar
                  floor={size.w}
                  forced={ui.zoomStep}
                  onCrowded={setCrowded}
                  menu={ui.menu}
                  placing={ui.placing?.kind ?? null}
                  onMenu={() => set((now) => ({ ...now, menu: !now.menu }))}
                  onShape={startPlacing}
                  onRow={() => startPlacing('row')}
                  onSeat={() => startPlacing('single')}
                />
              )}
              {!ui.readOnly && ui.kept == null && ui.placing == null && (
                <div className="st-float rf-add" role="group" aria-label={FW.addToRoom}>
                  <AddToRoomButton />
                </div>
              )}
              {!ui.readOnly && ui.kept == null && <AddToRoomFloats />}
              <div
                className="st-float st-zoom"
                role="group"
                aria-label={say(SW.zoomIs, { pct: percentWritten(percentOf(s)) })}
              >
                <button
                  type="button"
                  className="st-round-button"
                  aria-label={SW.zoomOut}
                  aria-disabled={atSmallest}
                  onClick={() => {
                    if (!atSmallest) stepZoom(-1);
                  }}
                >
                  <Icon name="minus" size={19} weight={2.2} />
                </button>
                <span className="st-pct" role="status">
                  {percentWritten(percentOf(s))}
                </span>
                <button
                  type="button"
                  className="st-round-button"
                  aria-label={SW.zoomIn}
                  aria-disabled={atLargest}
                  onClick={() => {
                    if (!atLargest) stepZoom(1);
                  }}
                >
                  <Icon name="plus" size={19} weight={2.2} />
                </button>
                <button
                  type="button"
                  className="st-tool"
                  onClick={() => set((now) => ({ ...now, camera: null }))}
                >
                  <Icon name="fit" size={18} weight={2.2} />
                  {SW.fit}
                </button>
              </div>
              {s >= AT_100 * 2 - 1e-9 && (
                <MiniMap
                  plan={ui.plan}
                  view={{ x: -ox / s, y: -oy / s, w: size.w / s, h: size.h / s }}
                />
              )}
              {ui.pop != null && <PopOver pop={ui.pop} s={s} ox={ox} oy={oy} />}
            </>
          )}
        </div>
        <SeatingPanel />
      </div>
    );

  useEffect(() => onApi?.(api), [api, onApi]);

  return (
    <SeatingContext value={api}>
      <div className="st">
        {crumb}
        {main}
        <p className="desk-unseen" role="status" aria-live="polite">
          {ui.spoken}
        </p>
        <Asking />
      </div>
    </SeatingContext>
  );
}

function gridOutlines(ui: Ui): Outline[] {
  if (ui.fold !== 'grid' || ui.chosen.length < 2 || ui.readOnly) return [];
  const columns = readColumns(ui.grid.columns);
  const gap = readGap(ui.grid.gap, ui.units);

  if (columns == null || gap == null) return [];
  return outlinesOf(ui.plan, gridOf(chosenItems(ui), columns, gap).moved);
}

function ViewSwitch() {
  const { ui, set } = useSeating();
  const views: readonly ['plan' | 'tables' | 'list', string, IconName][] = [
    ['plan', SW.floorPlan, 'map'],
    ['tables', SW.tables, 'cards'],
    ['list', SW.list, 'list'],
  ];

  if (ui.plan.room == null) return null;
  return (
    <div className="st-float st-views st-seg" role="group" aria-label={SW.view}>
      {views.map(([view, word, glyph]) => (
        <button
          key={view}
          type="button"
          aria-pressed={ui.view === view}
          className={ui.view === view ? 'st-seg-one is-on' : 'st-seg-one'}
          onClick={() => set((now) => ({ ...now, view, menu: false }))}
        >
          <Icon name={glyph} size={16} weight={2.1} />
          {word}
        </button>
      ))}
    </div>
  );
}

function SaveLine() {
  const { ui, set } = useSeating();

  return (
    <div
      className={`st-save is-${ui.save === 'notSaved' ? 'not-saved' : ui.save}`}
      role="status"
      aria-live="polite"
      data-other={ui.save === 'saved' ? SW.saving : ui.save === 'saving' ? SW.saved : undefined}
    >
      {ui.save === 'saved' && <Mark kind="yes" />}
      {ui.save === 'saving' && <span className="st-turning" aria-hidden="true" />}
      {ui.save === 'retrying' && <Icon name="alert" size={16} weight={2.2} />}
      {ui.save === 'notSaved' && (
        <span className="st-no" aria-hidden="true">
          <Icon name="clear" size={10} weight={3.4} />
        </span>
      )}
      {
        { saved: SW.saved, saving: SW.saving, retrying: SW.retrying, notSaved: SW.notSaved }[
          ui.save
        ]
      }
      {ui.save === 'notSaved' && (
        <button
          type="button"
          className="desk-text"
          onClick={() => set((now) => ({ ...now, save: 'saving' }))}
        >
          {SW.tryAgain}
        </button>
      )}
    </div>
  );
}

/** "{tables} tables · {seated} of {coming} seated · {free} seats free" in the header band, between the trail and who is on the plan, so it costs the room no height (sc-4016). */
function PlanSummary() {
  const { ui } = useSeating();

  if (ui.load !== 'ready' || ui.plan.room == null) return null;
  const { tables, seated, coming, free } = planSummary(ui.plan, ui.tray);

  return (
    <p className="st-summary" role="status" aria-live="polite">
      {say(SW.summaryLine, {
        tables: many('summaryTables', tables),
        seated: many('summarySeated', coming, { seated }),
        free: many('summaryFree', free),
      })}
    </p>
  );
}

function Presence() {
  const { ui, set } = useSeating();
  const people = ui.people;

  if (ui.presence === 'reconnecting')
    return (
      <p className="st-presence-line" role="status">
        <Icon name="refresh" size={15} weight={2.2} />
        {SW.reconnecting}
      </p>
    );
  if (people.length === 0) return null;
  const first = people[0]!;
  const words =
    people.length === 1
      ? say(SW.onPlan, { name: first.name })
      : many('andOthers', people.length - 1, { name: first.name });
  const shown = people.length >= 6 ? people.slice(0, 4) : people;

  return (
    <div className="st-presence">
      <ul className="st-faces" aria-label={words}>
        {shown.map((person) => (
          <li key={person.name}>
            <button
              type="button"
              className="st-face-button"
              aria-label={person.viewer ? `${person.name}, ${SW.canView}` : person.name}
              onClick={() => set((now) => ({ ...now, onPlanOpen: !now.onPlanOpen }))}
            >
              <Face person={person} />
            </button>
          </li>
        ))}
        {shown.length < people.length && (
          <li>
            <button
              type="button"
              className="st-more"
              aria-haspopup="dialog"
              aria-expanded={ui.onPlanOpen}
              aria-label={say(SW.moreOnPlan, { n: people.length - 4 })}
              onClick={() => set((now) => ({ ...now, onPlanOpen: !now.onPlanOpen }))}
            >
              +{people.length - 4}
            </button>
          </li>
        )}
      </ul>
      <span className="st-presence-line" aria-hidden="true">
        {words}
      </span>
      {ui.onPlanOpen && (
        <div className="st-on-plan" role="dialog" aria-labelledby="st-on-plan">
          <h2 id="st-on-plan">{SW.onThisPlan}</h2>
          <ul>
            {people.map((person) => (
              <li key={person.name}>
                <Face person={person} size={28} />
                <span className="st-row-name">{person.name}</span>
                {person.viewer && <span className="st-row-line">{SW.canView}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Face({ person, size = 32 }: { person: Person; size?: 28 | 32 }) {
  return (
    <span className={`st-face p${person.tone} is-${size}`} aria-hidden="true">
      {person.initials}
    </span>
  );
}

function slotUndo(ui: Ui, set: SeatingApi['set']): void {
  if (ui.undo?.stale === true) {
    set((now) => ({
      ...now,
      undo: null,
      bar: { kind: 'amber', words: SW.undoRefused },
    }));
    window.setTimeout(
      () => document.querySelector<HTMLElement>('.st-bar [data-said="bar"]')?.focus(),
      0,
    );
    return;
  }
  if (ui.undo?.list != null) {
    set((now) => (now.undo?.list == null ? now : undoneUi(now, now.undo, now.undo.list)));
    return;
  }
  if (ui.undo?.floor != null) {
    set((now) => ({
      ...undoneThings(now),
      bar: { kind: 'undo', words: SW.undone },
      hover: null,
      save: 'saving',
      spoken: '',
    }));
    return;
  }
  const back = ui.undo?.chosen ?? [];
  const kept = ui.undo != null && back.length === 0;

  set((now) =>
    now.undo == null
      ? { ...now, bar: null }
      : {
          ...now,
          plan: now.undo.plan,
          tray: now.undo.tray,
          auto: now.undo.auto ?? now.auto,
          assist: now.undo.assist === undefined ? now.assist : now.undo.assist,
          chosen: now.undo.chosen ?? now.chosen,
          undo: null,
          bar: kept ? { kind: 'undo', words: SW.undone } : null,
          hover: null,
          save: 'saving',
          spoken: '',
        },
  );
  if (back[0] != null)
    window.setTimeout(() => {
      set((now) => ({ ...now, spoken: SW.undone }));
      document.querySelector<SVGElement>(`[data-item="${back[0]}"]`)?.focus();
    }, 60);
}

function MessageBar({
  inline = false,
  measure,
  onPlace,
  onStop,
}: {
  inline?: boolean;
  measure?: (node: HTMLDivElement | null) => void;
  onPlace: () => void;
  onStop: () => void;
}) {
  const { ui, set, cancelPick, undo, restore, discard } = useSeating();
  const bar = ui.bar;
  const said = useRef<HTMLParagraphElement>(null);
  const words = undoWords(ui.undoLang);
  // The room's history puts focus where its step landed (landed), so only the slot's Undone takes it here.
  const undone =
    bar?.room !== true &&
    (bar?.words === SW.undone ||
      bar?.words === words.undone ||
      (bar?.list === true && bar.does == null));

  useEffect(() => {
    const at = document.activeElement;

    if (undone && (at == null || at === document.body)) said.current?.focus();
  }, [undone]);

  if (bar == null) return null;
  const glyph: IconName = bar.kind === 'undo' ? 'tick' : bar.kind === 'amber' ? 'alert' : 'info';

  return (
    <div
      ref={measure}
      className={`${inline ? 'st-bar is-inline' : 'st-float st-bar'} is-${bar.kind}${!inline && bar.at === 'floor' ? ' is-floor' : ''}${!inline && bar.at === 'floor' && (ui.plan.features ?? []).length > 0 ? ' is-top' : ''}`}
      role="status"
      aria-live="polite"
    >
      <Icon name={glyph} size={17} weight={2.2} />
      <div className="st-bar-body">
        <p
          ref={said}
          tabIndex={-1}
          data-said="bar"
          data-focus="bar"
          className={bar.list === true ? 'sl-said' : undefined}
        >
          {bar.words}
        </p>
        {bar.does === 'placing' && (
          <span className="st-bar-acts">
            <button type="button" className="desk-text" onClick={onPlace}>
              {SW.placeCentre}
            </button>
            <button type="button" className="desk-text" onClick={onStop}>
              {SW.stopPlacing}
            </button>
          </span>
        )}
        {bar.does === 'pick' && (
          <span className="st-bar-acts">
            <button type="button" className="desk-text" onClick={cancelPick}>
              {SW.cancel}
            </button>
          </span>
        )}
        {bar.does === 'restore' && (
          <span className="st-bar-acts">
            <button type="button" className="desk-text" onClick={discard}>
              {words.discard}
            </button>
            <button type="button" className="desk-text" data-act="restore" onClick={restore}>
              {words.restore}
            </button>
          </span>
        )}
        {bar.does === 'undo' && (
          <span className="st-bar-acts">
            <button
              type="button"
              className="desk-text"
              data-act="undo"
              onClick={() => (bar.room === true ? undo() : slotUndo(ui, set))}
            >
              {bar.room === true ? words.undo : SW.undo}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

function History() {
  const { ui, undo, redo } = useSeating();
  const words = undoWords(ui.undoLang);
  const mac = typeof navigator !== 'undefined' && onApple(browserPlatform());
  const held = ui.kept != null;
  const slot = ui.bar?.does === 'undo' && ui.bar.room !== true;
  const buttons = [
    {
      key: 'undo',
      can: !held && (slot || ui.hist.past.length > 0),
      go: undo,
      word: words.undo,
      none: words.nothingUndo,
      keys: mac ? '⌘ Z' : 'Ctrl Z',
      shortcuts: 'Meta+Z Control+Z',
    },
    {
      key: 'redo',
      can: !held && ui.hist.future.length > 0,
      go: redo,
      word: words.redo,
      none: words.nothingRedo,
      keys: mac ? '⇧ ⌘ Z' : 'Ctrl Y',
      shortcuts: 'Shift+Meta+Z Shift+Control+Z Control+Y',
    },
  ] as const;

  return (
    <div className="st-history" role="group" aria-label={words.history}>
      {buttons.map((one) => (
        <span key={one.key} className="st-history-one">
          <button
            type="button"
            className="st-round-button"
            data-focus={`${one.key}Button`}
            aria-label={one.word}
            aria-disabled={!one.can}
            aria-describedby={`st-tip-${one.key}`}
            aria-keyshortcuts={one.shortcuts}
            onClick={() => {
              if (one.can) one.go();
            }}
          >
            <Icon name={one.key} size={19} weight={2.2} />
          </button>
          <span id={`st-tip-${one.key}`} role="tooltip" className="st-tooltip st-history-tip">
            {one.can ? one.word : one.none}
            <kbd>{one.keys}</kbd>
          </span>
        </span>
      ))}
    </div>
  );
}

function KeysStrip() {
  const { ui } = useSeating();
  const mac = typeof navigator !== 'undefined' && onApple(browserPlatform());
  const keys: readonly [string, string][] = [
    ['← ↑ → ↓', SW.keyMove],
    ['Shift', SW.keyShift],
    ['R', SW.keyTurn],
    [mac ? '⌘ D' : 'Ctrl D', SW.keyDuplicate],
    ['Delete', SW.keyDelete],
    [mac ? '⌘ Z' : 'Ctrl Z', undoWords(ui.undoLang).keyUndo],
    ['Esc', SW.keyEsc],
  ];

  return (
    <div className="st-float st-keys" role="note" aria-label={SW.keys}>
      {keys.map(([key, word]) => (
        <span key={key} className="st-key">
          <kbd>{key}</kbd>
          {word}
        </span>
      ))}
    </div>
  );
}

function AddBar({
  floor,
  forced,
  onCrowded,
  menu,
  placing,
  onMenu,
  onShape,
  onRow,
  onSeat,
}: {
  floor: number;
  forced: boolean;
  onCrowded: (crowded: boolean) => void;
  menu: boolean;
  placing: Kind | null;
  onMenu: () => void;
  onShape: (kind: Kind) => void;
  onRow: () => void;
  onSeat: () => void;
}) {
  const shapes: readonly [Kind, string][] = [
    ['round', SW.menuRound],
    ['rect', SW.menuRect],
    ['head', SW.menuHead],
    ['cocktail', SW.menuCocktail],
  ];
  const first = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const unfolded = useRef(0);
  const [folded, setFolded] = useState(false);

  useLayoutEffect(() => {
    const box = bar.current;

    if (box == null) return;
    if (!folded) unfolded.current = box.getBoundingClientRect().width;
    const zoom =
      box.parentElement?.querySelector<HTMLElement>('.st-zoom')?.getBoundingClientRect().width ?? 0;

    setFolded(forced || unfolded.current + zoom + FLOAT_MARGINS > floor);
    onCrowded(folded && box.getBoundingClientRect().width + zoom + FLOAT_MARGINS > floor);
  }, [floor, folded, forced, onCrowded]);

  useEffect(() => {
    if (menu) first.current?.focus();
  }, [menu]);

  const tableOn = placing != null && placing !== 'row' && placing !== 'single';

  return (
    <>
      {menu && (
        <div className="st-float st-menu" role="menu" aria-label={folded ? SW.add : SW.addTable}>
          {shapes.map(([kind, words], index) => (
            <button
              key={kind}
              ref={index === 0 ? first : undefined}
              type="button"
              role="menuitem"
              className="st-menu-row"
              onClick={() => onShape(kind)}
            >
              <ShapeTile kind={kind} />
              {words}
            </button>
          ))}
          {folded && (
            <>
              <button
                type="button"
                role="menuitem"
                className="st-menu-row"
                onClick={() => {
                  onMenu();
                  onRow();
                }}
              >
                <ShapeTile kind="row" />
                {SW.menuRow}
              </button>
              <button
                type="button"
                role="menuitem"
                className="st-menu-row"
                onClick={() => {
                  onMenu();
                  onSeat();
                }}
              >
                <ShapeTile kind="single" />
                {SW.singleSeat}
              </button>
            </>
          )}
        </div>
      )}
      <div className="st-float st-add" role="group" aria-label={SW.addBar} ref={bar}>
        <button
          type="button"
          className={menu || (placing != null && (folded || tableOn)) ? 'st-tool is-on' : 'st-tool'}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={onMenu}
        >
          <Icon name="plus" size={18} weight={2.2} />
          {folded ? SW.add : SW.addTable}
          <Icon name="chevdown" size={15} weight={2.4} />
        </button>
        {!folded && (
          <>
            <button type="button" className="st-tool" onClick={onRow}>
              <Icon name="row" size={18} weight={2.2} />
              {SW.addRow}
            </button>
            <button type="button" className="st-tool" onClick={onSeat}>
              <Icon name="seat1" size={18} weight={2.2} />
              {SW.addSeat}
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** A dark-free place for an answer by the table: Seat just {name}, Swap with {name}, Move everyone to…. */
function PopOver({
  pop,
  s = 1,
  ox = 0,
  oy = 0,
  inline = false,
}: {
  pop: Pop;
  s?: number;
  ox?: number;
  oy?: number;
  inline?: boolean;
}) {
  const { ui, set, seatJust, swap, moveAll } = useSeating();
  const box = useRef<HTMLDivElement>(null);
  const item = ui.plan.items.find((one) => one.id === pop.table);
  const from = pop.kind === 'moveAll' ? pop.from : undefined;

  useLayoutEffect(() => {
    if (box.current == null || item == null || inline) return;
    const x = ox + item.x * s;
    const y = oy + item.y * s;
    const left =
      pop.kind === 'moveAll' ? box.current.parentElement!.clientWidth - 316 : Math.max(16, x - 150);
    const top = pop.kind === 'moveAll' ? 140 : y + 60;

    box.current.style.setProperty('left', `${Math.round(left)}px`);
    box.current.style.setProperty('top', `${Math.round(top)}px`);
  }, [item, s, ox, oy, pop.kind, inline]);

  useLayoutEffect(() => {
    const node = box.current;

    node?.querySelector<HTMLElement>('button, [data-said="pop"]')?.focus();
    if (pop.kind !== 'moveAll' || node == null) return;
    const keepFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const stops = [...node.querySelectorAll<HTMLElement>('button')];
      const first = stops[0];
      const last = stops[stops.length - 1];

      if (first == null || last == null) event.preventDefault();
      else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    node.addEventListener('keydown', keepFocus);
    return () => {
      node.removeEventListener('keydown', keepFocus);
      window.setTimeout(() => {
        const at = document.activeElement;

        if (at == null || at === document.body) moveAllOpener(from)?.focus();
      }, 0);
    };
  }, [pop.kind, pop.table, from]);

  if (item == null) return null;
  const close = () => set((now) => ({ ...now, pop: null }));
  const cancel = () => {
    close();
    if (!inline && ui.view === 'plan')
      focusChoice(pop.table, pop.kind === 'swap' ? pop.chair : undefined);
  };
  const then = (does: () => void) => {
    does();
    if (ui.view === 'list' || pop.kind === 'moveAll') focusUndo();
  };
  let body: ReactNode;

  if (pop.kind === 'short') {
    const party = ui.tray.find((one) => one.id === pop.party);

    body = (
      <>
        <p className="st-strong">
          {many('short', free(item), {
            table: item.name,
            name: party == null ? '' : firstOf(party),
            m: party == null ? 0 : peopleIn(party),
          })}
        </p>
        <div className="st-pair">
          <button type="button" className="button" onClick={cancel}>
            {SW.cancel}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => then(() => seatJust(pop.party, pop.table))}
          >
            {say(SW.seatJust, { name: party == null ? '' : firstOf(party) })}
          </button>
        </div>
      </>
    );
  } else if (pop.kind === 'swap') {
    const who = item.chairs[pop.chair]?.who ?? '';

    body = (
      <>
        <p className="st-strong">
          {say(SW.swapLine, { table: item.name, n: pop.chair + 1, name: who })}
        </p>
        <div className="st-pair">
          <button type="button" className="button" onClick={cancel}>
            {SW.cancel}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => then(() => swap(pop.table, pop.chair, pop.party))}
          >
            {say(SW.swapWith, { name: who })}
          </button>
        </div>
      </>
    );
  } else {
    const n = filled(item);
    const room = ui.plan.items.filter(
      (one) => one.id !== item.id && isTable(one) && usable(one) - filled(one) >= n,
    );

    body = (
      <>
        <h2>{SW.moveAll}</h2>
        <p
          className="st-line"
          tabIndex={room.length === 0 ? -1 : undefined}
          data-said={room.length === 0 ? 'pop' : undefined}
        >
          {many(room.length === 0 ? 'roomForNone' : 'roomForAll', n)}
        </p>
        {room.length === 0 ? null : (
          <ul className="st-rows is-dense">
            {room.map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  className="st-party"
                  onClick={() => then(() => moveAll(item.id, one.id))}
                >
                  <ShapeTile kind={one.kind} />
                  <span className="st-row-words">
                    <span className="st-row-name">{one.name}</span>
                    <span className="st-row-line">
                      {say(SW.freeLine, {
                        section:
                          sectionLine(ui.plan, one.sec).split(' · ')[0] === undefined
                            ? ''
                            : (ui.plan.sections.find((sec) => sec.id === one.sec)?.name ??
                              SW.noSection),
                        n: free(one),
                      })}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <div
      ref={box}
      className={`${inline ? 'st-pop is-inline' : 'st-float st-pop'} is-${pop.kind === 'moveAll' ? 'move-all' : pop.kind}`}
      role="dialog"
      aria-label={itemName(ui.plan, item)}
    >
      {body}
    </div>
  );
}

function Asking() {
  const { ui, set, commit } = useSeating();
  const asking = ui.asking;

  if (asking == null) return null;
  const keep = () => set((now) => ({ ...now, asking: null }));

  if (asking.kind === 'deleteLayout') return <LayoutAsk id={asking.id} />;
  if (asking.kind === 'clearProposal') return <ClearProposalAsk />;
  if (asking.kind === 'deletePlan')
    return (
      <Ask
        title={SW.deletePlanAsk}
        line={deletePlanWords(ui.plan)}
        keep={SW.keepPlan}
        go={SW.deletePlan}
        onKeep={keep}
        onGo={() =>
          commit(null, () => ({ room: null, items: [], sections: [] }), {
            asking: null,
            panel: null,
            chosen: [],
            bar: null,
            people: [],
          })
        }
      />
    );
  if (asking.kind === 'deleteSection') {
    const section = ui.plan.sections.find((one) => one.id === asking.id);

    if (section == null) return null;
    return (
      <Ask
        title={say(SW.deleteNamed, { name: section.name })}
        line={sectionDeleteWords(ui.plan.items, section.id)}
        keep={SW.keepIt}
        go={SW.deleteSection}
        onKeep={keep}
        onGo={() =>
          commit(
            null,
            (plan) => ({
              ...plan,
              sections: plan.sections.filter((one) => one.id !== section.id),
              items: plan.items.map((item) =>
                item.sec === section.id ? { ...item, sec: null } : item,
              ),
            }),
            {
              asking: null,
              panel: null,
            },
          )
        }
      />
    );
  }
  const doomed = ui.plan.items.filter((item) => asking.ids.includes(item.id));
  const freed = freedFrom(doomed);

  if (doomed.length > 1) {
    const seated = seatedOf(doomed);
    const tables = doomed.every(isTable);
    const things = thingsOf(doomed);
    const words =
      seated === 0 ? say(SW.deletedEmpty, { things }) : many('deletedMany', seated, { things });

    return (
      <Ask
        title={many(tables ? 'deleteTablesAsk' : 'deleteItemsAsk', doomed.length)}
        line={seated === 0 ? SW.nobodyInThem : many('movedToTray', seated)}
        keep={SW.keepThem}
        go={many(tables ? 'deleteTablesGo' : 'deleteItemsGo', doomed.length)}
        red={false}
        onKeep={keep}
        onGo={() => {
          set((now) =>
            logged(
              now,
              {
                ...now,
                plan: {
                  ...now.plan,
                  items: now.plan.items.filter((item) => !asking.ids.includes(item.id)),
                },
                tray: [...now.tray, ...freed],
                undo: null,
                bar: { kind: 'undo', words, does: 'undo', room: true },
                asking: null,
                chosen: [],
                chair: null,
                notice: null,
                save: 'saving',
              },
              YOU.name,
            ),
          );
          window.setTimeout(
            () => document.querySelector<HTMLButtonElement>('.st-bar [data-act="undo"]')?.focus(),
            0,
          );
        }}
      />
    );
  }
  const n = seatedOf(doomed);
  const name = doomed.map((item) => item.name);
  const title = say(SW.deleteNamed, { name: listed(name) });

  return (
    <Ask
      title={title}
      line={name.length > 1 ? SW.theirGuestsGo : n > 0 ? say(SW.seatedHere, { n }) : SW.nobodyHere}
      keep={SW.keepIt}
      go={name.length === 1 ? say(SW.deleteName, { name: name[0] ?? '' }) : SW.deleteThese}
      onKeep={() => {
        keep();
        window.setTimeout(
          () => document.querySelector<SVGElement>(`[data-item="${asking.ids[0]}"]`)?.focus(),
          0,
        );
      }}
      onGo={() => {
        commit(
          null,
          (plan) => ({
            ...plan,
            items: plan.items.filter((item) => !asking.ids.includes(item.id)),
          }),
          { asking: null, chosen: [], chair: null, notice: null, tray: [...ui.tray, ...freed] },
        );
      }}
    />
  );
}

function Skeleton({ w, h }: { w: number; h: number }) {
  const { s, ox, oy } = fitOf(w, h, { name: '', w: 2400, l: 1800 });
  const rounds = [
    [420, 620],
    [810, 620],
    [1200, 620],
    [1590, 620],
    [1980, 620],
    [420, 1020],
    [810, 1020],
    [1200, 1020],
    [1980, 1020],
  ];

  return (
    <svg
      className="st-room"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={SW.loading}
    >
      <rect className="st-skeleton-room" x={ox} y={oy} width={2400 * s} height={1800 * s} rx="4" />
      {rounds.map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          className="st-skeleton-block"
          x={ox + x! * s - 25}
          y={oy + y! * s - 25}
          width="50"
          height="50"
          rx="25"
        />
      ))}
    </svg>
  );
}

/** Start the plan: the room appears to scale once it has a width and a length (sc-3998). */
function StartPreview({ w, h }: { w: number; h: number }) {
  const { ui } = useSeating();
  const width = readRoom(ui.start.width, 'width', ui.units);
  const length = readRoom(ui.start.length, 'length', ui.units);

  if ('refused' in width || 'refused' in length)
    return (
      <div className="st-start-hint">
        <p>{SW.startHint}</p>
      </div>
    );
  const room = { name: ui.start.name, w: width.cm, l: length.cm };
  const { s, ox, oy } = fitOf(w, h, room);

  return (
    <svg
      className="st-room"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={say(SW.roomGroup, {
        name: room.name,
        width: lengthOf(room.w, ui.units),
        length: lengthOf(room.l, ui.units),
      })}
    >
      <rect className="st-floor" x={ox} y={oy} width={room.w * s} height={room.l * s} />
      <rect className="st-walls" x={ox} y={oy} width={room.w * s} height={room.l * s} />
    </svg>
  );
}
