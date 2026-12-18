import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type FloorRead,
  type FloorTable,
  type GuestRequestRead,
  type RoomAlertRead,
  type RoomSection,
  type RoomSort,
  type RoomSortKey,
  type RoomWord,
  type ServiceGuestRead,
  type ServicePhase,
  type ServicePlateRead,
  alertButton,
  alertTeamPlace,
  openingServiceView,
  PHASE_LOOK,
  ariaSort,
  hasOpenRequest,
  planOrder,
  listFormat,
  pressSort,
  roomAlerts,
  roomSections,
  roomWord,
  sortedRows,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import {
  type ComponentProps,
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  findNodeHandle,
  Platform,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Defs, Text as SvgText } from 'react-native-svg';

import { keyOrderModule } from '../../modules/keyboard-focus/index.ts';
import { screenReaderFocusModule, TabCycleView } from '../../modules/screen-reader-focus/index.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  type RequestLine,
  headerWords,
  heldItem,
  onItWords,
  peopleOf,
  sectionName,
} from '../kit/floorRequestWords.ts';
import { KEY_FLAGGED, KEY_REQUEST, keyLine, keyWords } from '../kit/roomKey.ts';
import { SERVICE_TABLET_PAGE, SERVICE_TABLET_PANEL_HEADING } from '../kit/serviceTabs.ts';
import { SETTLED_MS } from '../kit/keyboard.ts';
import {
  PANEL_BACK,
  PANEL_CLOSE,
  PANEL_END,
  PLAN_END,
  TAB_BAR,
  focusChain,
  intoPlan,
  keyRound,
  lastPlanStop,
  LIST_COLUMNS,
  PAGE_TOP,
  listOrder,
  type ListColumn,
  panelStops,
  pastPlanEnd,
  planEndOpen,
  planStops,
  tabStops,
  roomViews,
  sortStop,
  topStops,
  viewStop,
} from '../kit/planFocus.ts';
import {
  type RoomBlock,
  type RoomView,
  type RoomShape,
  alertsWidth,
  columnFloor,
  columnOrder,
  offlineLines,
  viewsA11y,
} from '../kit/serviceUpright.ts';
import {
  NO_PANEL,
  STRAY_MS,
  type OpenedFocus,
  type RoomPanel,
  closedPanel,
  focusAfterTurn,
  focusDockedAlertPanel,
  focusOnOpen,
  keysLeft,
  keysOn,
  movePanelKeys,
  movePanelKeysOnOpen,
  openedPanel,
  panelHadKeysAtTurn,
} from '../kit/roomPanel.ts';
import { wordsIn } from '../layout/textSize.ts';
import { type RequestClosing, type RequestTaken, useFloor } from '../kit/useFloor.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { ClosedRequests, RequestsPart } from './FloorRequests.tsx';
import {
  FlagWords,
  HatchPattern,
  Part,
  SHAPE_OF_WORD,
  type Shape,
  ShapeMark,
  WordLine,
  itemsOf,
  seatName,
  stageSaid,
  wordSaid,
} from './FloorScreen.tsx';
import { Glyph, type GlyphName } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { Sheet, SheetScrollView } from './Sheet.tsx';
import { StatusChip } from './StatusChip.tsx';
import {
  moveTabletKeys,
  moveKeysBack,
  moveScreenReaderFocus,
  takeScreenReaderFocus,
} from './screenReaderFocus.ts';
import { screenReaderNow } from './screenReaderNow.ts';
import { Text } from './Text.tsx';
import { MeasuredWords } from './Title.tsx';
import { blockName } from '../kit/blockName.ts';
import { flagWords } from '../kit/flagWords.ts';
import { alertWords, itemName } from '../kit/goingWords.ts';
import { Refusal, RunOutPanel, useRunOutChoice } from './RunOutPanel.tsx';
import { type RunOutAlert, ServiceGoing } from './ServiceGoing.tsx';
import { ServiceQueue } from './ServiceQueue.tsx';

const VIEW_KEY = 'soirely.serviceRoom.view';

const REREAD_MS = 30_000;
const DOCKED_FOCUS_TIMEOUT_MS = 2_000;

const ALERT_GLYPH: Record<RoomAlertRead['kind'], GlyphName> = {
  request: 'request',
  behind: 'behind',
  allergy: 'undo',
  nobody: 'userX',
  heldUp: 'hourglass',
  leftBehind: 'flag',
  stationNobody: 'userX',
  paused: 'pause',
  runOut: 'slash',
};

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** The whole sentence a screen reader reads for a tile or a row, each part its own catalogue entry. */
function tableSaid(t: TFunction, table: FloorTable, request: boolean): string {
  const word = roomWord(table);
  const parts = [
    blockName(t, table),
    ...(table.earlierCourse == null ? [] : [table.earlierCourse]),
    ...(word === 'behind'
      ? [t('service.room.behind'), t('service.room.said.minutes', { count: table.wait ?? 0 })]
      : [roomWordSaid(t, word)]),
    ...(request ? [t('service.room.said.request')] : []),
    t('service.floor.covers', { count: table.covers }),
    ...(table.flagged.length > 0
      ? [t('service.floor.flaggedSaid', { count: table.flagged.length })]
      : []),
  ];

  return listFormat(dateLocale(), { type: 'unit', style: 'short' }).format(parts);
}

function roomWordSaid(t: TFunction, word: Exclude<RoomWord, 'behind'>): string {
  return word === 'waitingForChoice'
    ? t('service.room.waitingForChoice')
    : t(`service.floor.word.${word}`);
}

function waitsForChoice(guest: ServiceGuestRead): boolean {
  return (guest.order?.waitingForChoice?.length ?? 0) > 0;
}

/** A seat waiting for a choice still reads To serve (sc-59384); only its table says Waiting for a choice. */
function seatSaid(t: TFunction, guest: ServiceGuestRead): { shape: Shape; said: string } {
  return waitsForChoice(guest)
    ? { shape: 'ring', said: t('service.stage.toServe') }
    : stageSaid(t, guest);
}

const NIGHT_MS = 16 * 60 * 60 * 1000;

/** The view last chosen on this device, kept for the night (sc-4026, sc-34107); without it, How it's going with service.manage, then Plan, or List with no floor plan. */
function useChosenView(hasPlan: boolean, manage: boolean): [RoomView, (view: RoomView) => void] {
  const [stored, setStored] = useState<string | null>(null);
  const [chosen, setChosen] = useState<RoomView | null>(null);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(VIEW_KEY)
      .then((value) => {
        const [view, at] = (value ?? '').split('@');
        const fresh = at == null || Date.now() - Number(at) < NIGHT_MS;
        if (live) setStored(view == null || view === '' || !fresh ? null : view);
      })
      .catch(() => undefined);

    return () => {
      live = false;
    };
  }, []);

  function choose(view: RoomView): void {
    setChosen(view);
    AsyncStorage.setItem(VIEW_KEY, `${view}@${Date.now()}`).catch(() => undefined);
  }

  const opened = openingServiceView(stored, hasPlan, manage);
  const view = chosen ?? (opened === 'team' ? 'going' : opened);

  return [view, choose];
}

/** Service's whole room on a tablet (sc-4026): on its side the section cards over Plan or List, and beside them Alerts, or the open table's panel docked at the side; upright the same in one column, the panel in the app's sheet (sc-114849). */
export function ServiceWholeRoom({
  eventId,
  phase,
  shape,
  top,
  topRefs,
  barRefs,
  contentStyle,
  onTeam,
}: {
  eventId: string;
  phase: ServicePhase;
  shape: Exclude<RoomShape, 'phone'>;
  /** Back, the bar's buttons and When to suggest the next course above the plan, in the page's order, which Tab takes before the plan. */
  topRefs?: readonly RefObject<ViewInstance | null>[];
  /** The service tab bar's tabs shown, in order: Tab goes from the plan's last stop to the first, and from the docked panel through each to Back. */
  barRefs?: readonly RefObject<ViewInstance | null>[] | undefined;
  /** Service's header and what sc-4009 shows under it, above the room. */
  top: ReactNode;
  contentStyle: StyleProp<ViewStyle>;
  onTeam?: ((place: string) => void) | undefined;
}) {
  const { t } = useTranslation();
  const floor = useFloor(eventId);
  const retry = useRef(floor.retry);

  useEffect(() => {
    retry.current = floor.retry;
  });

  useEffect(() => {
    const timer = setInterval(() => retry.current(), REREAD_MS);

    return () => clearInterval(timer);
  }, []);

  if (floor.seen.kind === 'loading')
    return (
      <Page top={top} contentStyle={contentStyle} docked={null} body={<Loading shape={shape} />} />
    );
  if (floor.seen.kind !== 'shown')
    return (
      <Page
        top={top}
        contentStyle={contentStyle}
        docked={null}
        body={
          <View accessibilityRole="alert" style={styles.notice}>
            <Glyph name="alert" ink={tokens.colorInk} />
            <Text size={15} weight="semibold" style={styles.grow}>
              {t('service.floor.loadFailed')}
            </Text>
          </View>
        }
      />
    );

  return (
    <Room
      eventId={eventId}
      read={floor.seen.floor}
      floor={floor}
      phase={phase}
      shape={shape}
      page={{ top, contentStyle }}
      topRefs={topRefs ?? []}
      barRefs={barRefs ?? []}
      onTeam={onTeam}
    />
  );
}

function Loading({ shape }: { shape: RoomShape }) {
  const { t } = useTranslation();
  const [view, choose] = useChosenView(true, false);

  return (
    <View style={styles.room}>
      <Views view={view} manage={false} shape={shape} onChoose={choose} />
      <View accessible accessibilityLabel={t('service.room.loading')} testID="room.loading">
        <View style={[styles.skeleton, { height: 88 }]} />
        <View style={[styles.skeleton, { height: 360 }]} />
      </View>
    </View>
  );
}

function Views({
  view,
  manage,
  shape,
  onChoose,
  stopRef,
}: {
  view: RoomView;
  manage: boolean;
  shape: RoomShape;
  onChoose: (view: RoomView) => void;
  stopRef?: (key: string) => (node: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const views = roomViews(manage);

  return (
    <View
      style={[styles.views, shape === 'column' && styles.viewsWrap]}
      accessibilityRole={viewsA11y(shape, false).row}
    >
      {views.map((one) => (
        <Pressable
          key={one}
          ref={stopRef?.(viewStop(one))}
          onPress={() => onChoose(one)}
          accessibilityRole={viewsA11y(shape, view === one).role}
          accessibilityState={viewsA11y(shape, view === one).state}
          style={[styles.view, view === one && styles.viewOn]}
          testID={`room.view.${one}`}
        >
          <Text size={15} weight={view === one ? 'bold' : 'semibold'}>
            {t(`service.room.view.${one}`)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

interface PageProps {
  top: ReactNode;
  contentStyle: StyleProp<ViewStyle>;
  body: ReactNode;
  docked: ReactNode;
  tabCycle?: boolean;
}

function Page({ top, contentStyle, body, docked, tabCycle }: PageProps) {
  return (
    <View nativeID={tabCycle ? SERVICE_TABLET_PAGE : undefined} style={[styles.grow, styles.row]}>
      <ScrollView
        // TabCycle needs native descendants even before they have scrolled into view.
        removeClippedSubviews={tabCycle ? false : undefined}
        style={styles.grow}
        contentContainerStyle={contentStyle}
        testID="service.room"
      >
        {top}
        {body}
      </ScrollView>
      {docked}
    </View>
  );
}

type Floor = ReturnType<typeof useFloor>;

function Room({
  eventId,
  read,
  floor,
  phase,
  shape,
  page,
  topRefs,
  barRefs,
  onTeam,
}: {
  eventId: string;
  read: FloorRead;
  floor: Floor;
  phase: ServicePhase;
  shape: Exclude<RoomShape, 'phone'>;
  page: Omit<PageProps, 'body' | 'docked'>;
  topRefs: readonly RefObject<ViewInstance | null>[];
  barRefs: readonly RefObject<ViewInstance | null>[];
  onTeam?: ((place: string) => void) | undefined;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const sections = roomSections(read, locale);
  const tables = sections.flatMap((section) => section.tables);
  const hasPlan = tables.length > 0;
  const [view, choose] = useChosenView(hasPlan, read.manage);
  const [giveFirst, setGiveFirst] = useState<string | null>(null);
  const [tablePanel, setPanel] = useState<RoomPanel>(NO_PANEL);
  const open = tablePanel.open;
  const [alertInHandoff, setAlertInHandoff] = useState<{
    open: RoomPanel['open'];
    keys: boolean;
  } | null>(null);
  const [laidOutDock, setLaidOutDock] = useState<RoomPanel['open']>(null);
  const [sort, setSort] = useState<RoomSort>({ key: 'table', reversed: false });
  const [lines, setLines] = useState<Record<string, RequestLine>>({});
  const [offline, setOffline] = useState(false);
  const [refusedInCard, setRefusedInCard] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [said, setSaid] = useState(0);
  const tiles = useRef(new Map<string, FocusStop | null>());
  const [panelButtons, setPanelButtons] = useState<readonly string[] | null>(null);
  const dockedFocus = useRef<{
    opener: number;
    table: string;
    finishing: boolean;
    timeout?: ReturnType<typeof setTimeout>;
  } | null>(null);
  const heading = useRef<ViewInstance | null>(null);
  const focusTo = useRef<OpenedFocus | string | null>(null);
  const focusedPanelStop = useRef<string | null>(null);
  const panelLeft = useRef<{ stop: string; at: number } | null>(null);
  const focusedStop = useRef<string | null>(null);
  const heard = useRef<Set<string> | null>(null);
  const kept = useRef(tablePanel);
  const cardBack = useRef<ViewInstance | null>(null);
  const column = shape === 'column';
  const keepAlerts = !column && open != null && alertInHandoff?.open === open;
  const started = phase !== 'notStarted';
  const alerts = read.manage && started ? roomAlerts(read) : [];
  const openTable = tables.find((one) => one.key === open?.key) ?? null;
  const online = floor.freshness.state !== 'noConnection';
  const [queueChosen, setQueueChosen] = useState<string | null>(null);
  const [runOutRefused, setRunOutRefused] = useState<{ line: string; offline: boolean } | null>(
    null,
  );
  if (online && runOutRefused?.offline === true) setRunOutRefused(null);
  const choice = useRunOutChoice({
    eventId,
    freshness: floor.freshness,
    source: read,
    onRefused: (line, offline) => {
      setRunOutRefused({ line, offline });
      announce(line);
    },
    onSaid: announce,
    onChanged: floor.retry,
  });
  const queues = read.queues ?? [];
  const queueSection =
    queues.find((one) => one.section.id === queueChosen)?.section.id ??
    queues.find((one) => one.places.length > 0)?.section.id ??
    null;

  useReadOut(say, { answer: said });

  const panelFocus = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusPanel = useEffectEvent((keys: boolean, settled = false): void => {
    if (keys) moveTabletKeys(tiles.current.get(PANEL_CLOSE) ?? null);
    const title = heading.current;
    const focusHeading = () => {
      if (Platform.OS !== 'android') {
        moveScreenReaderFocus(title);
        return;
      }
      if (screenReaderNow() === false) return;
      void takeScreenReaderFocus(title).then((focused) => {
        if (!focused && heading.current === title) moveScreenReaderFocus(title);
      });
    };
    // TalkBack follows Android's keyboard focus event and drops moves issued before its tree catches up (sc-9950).
    if (settled && (!keys || Platform.OS !== 'android')) focusHeading();
    else panelFocus.current = setTimeout(focusHeading, SETTLED_MS);
  });

  useEffect(() => () => clearTimeout(panelFocus.current), []);

  useEffect(() => {
    if (!keepAlerts || laidOutDock !== open) return;
    return focusDockedAlertPanel({
      moveKeysToClose: alertInHandoff.keys
        ? () => moveTabletKeys(tiles.current.get(PANEL_CLOSE) ?? null)
        : null,
      panelHasKeys: () => focusedPanelStop.current != null,
      focusHeading: async (active) => {
        if (screenReaderNow() === false) return;
        const title = heading.current;
        const focused = await takeScreenReaderFocus(title);
        if (active() && !focused && heading.current === title) moveScreenReaderFocus(title);
      },
      releaseAlert: () => {
        setAlertInHandoff((pending) => (pending === alertInHandoff ? null : pending));
      },
    });
  }, [alertInHandoff, keepAlerts, laidOutDock, open]);

  const cancelDockedFocus = useCallback(() => {
    const pending = dockedFocus.current;
    if (pending == null) return;
    dockedFocus.current = null;
    clearTimeout(pending.timeout);
    void screenReaderFocusModule?.cancelDockedPanelFocus?.(pending.opener).catch(() => undefined);
  }, []);
  useEffect(() => cancelDockedFocus, [cancelDockedFocus, shape, view]);

  useEffect(() => {
    const to = focusTo.current;
    if (to == null) return;
    focusTo.current = null;
    clearTimeout(panelFocus.current);
    if (to !== 'panel' && to !== 'panelKeys') {
      moveKeysBack(tiles.current.get(to) ?? null);
      return;
    }
    const keys = to === 'panelKeys';
    if (column) panelFocus.current = setTimeout(() => focusPanel(keys, true), SETTLED_MS);
    else focusPanel(keys);
  });

  useEffect(() => {
    kept.current = tablePanel;
  });

  const openKey = open?.key ?? null;
  const shapeBefore = useRef(shape);
  const turnedAt = useRef(0);
  // A turn can replace the native window, so wait to move focus until the new one is ready.
  useEffect(() => {
    const turned = shapeBefore.current !== shape;
    shapeBefore.current = shape;
    if (turned) {
      turnedAt.current = Date.now();
      clearTimeout(panelFocus.current);
      setAlertInHandoff(null);
    }
    if (openKey != null) cardBack.current = null;
    if (!turned) return;
    const to = focusAfterTurn(kept.current);
    const panelHadKeys = panelHadKeysAtTurn(
      focusedPanelStop.current,
      focusedStop.current,
      panelLeft.current,
      turnedAt.current,
    );
    const keys = movePanelKeys(screenReaderNow(), panelHadKeys);
    panelLeft.current = null;
    focusedPanelStop.current = null;
    const focus = setTimeout(() => {
      if (to === 'panel') focusPanel(keys, true);
      else if (to != null) moveKeysBack(tiles.current.get(to) ?? null);
    }, SETTLED_MS);

    return () => clearTimeout(focus);
  }, [shape, openKey]);

  const alertIds = alerts.map((one) => one.id).join(' ');
  useEffect(() => {
    const ids = alertIds === '' ? [] : alertIds.split(' ');
    const before = heard.current;
    heard.current = new Set(ids);
    if (before == null) return;
    const fresh = alerts.find((one) => !before.has(one.id));
    if (fresh != null) announce(alertWords(t, fresh, () => '').title);
    // Only a change in which alerts are listed is announced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertIds]);

  function announce(words: string): void {
    setSay(words);
    setSaid((n) => n + 1);
  }

  function openPanel(
    key: string,
    top: string | null = null,
    from: string = key,
    byAlert = false,
  ): void {
    cancelDockedFocus();
    const next = openedPanel(key, top, from);
    const reader = screenReaderNow();
    // Removing the alert before the panel takes focus sends TalkBack to the first page control.
    const holdAlert = byAlert && !column && Platform.OS === 'android' && reader !== false;
    const keys = movePanelKeysOnOpen(
      reader,
      focusedStop.current,
      from,
      holdAlert ? alertStops : [],
    );
    setAlertInHandoff(holdAlert ? { open: next.open, keys } : null);
    setPanel(next);
    setRefusedInCard(false);
    focusTo.current = holdAlert ? null : focusOnOpen(keys, column || byAlert);
  }

  async function openFromAlert(alert: RoomAlertRead & { table: string }): Promise<void> {
    if (keepAlerts) return;
    const from = `go.${alert.id}`;
    const top = alert.kind === 'request' ? alert.request : null;
    const native = screenReaderFocusModule;
    const node = tiles.current.get(from);
    const opener = node?.isConnected === true ? (findNodeHandle(node) ?? null) : null;
    if (
      !column &&
      Platform.OS === 'android' &&
      screenReaderNow() !== true &&
      native?.claimDockedPanelFocus != null
    ) {
      if (dockedFocus.current != null) {
        void native.discardUnclaimedDockedPanelFocus?.(opener).catch(() => undefined);
        return;
      }
      if (opener != null) {
        const pending = {
          opener,
          table: alert.table,
          finishing: false,
        };
        dockedFocus.current = pending;
        const armed = await native.claimDockedPanelFocus(opener).catch(() => false);
        if (dockedFocus.current !== pending) return;
        if (armed) {
          focusTo.current = null;
          clearTimeout(panelFocus.current);
          setPanelButtons(null);
          setPanel(openedPanel(alert.table, top, from));
          setRefusedInCard(false);
          return;
        }
        dockedFocus.current = null;
      }
    }
    void native?.discardUnclaimedDockedPanelFocus?.(opener).catch(() => undefined);
    openPanel(alert.table, top, from, true);
  }

  function closePanel(): void {
    cancelDockedFocus();
    clearTimeout(panelFocus.current);
    panelLeft.current = null;
    focusedPanelStop.current = null;
    const closed = closedPanel(tablePanel, column);
    setPanel(closed);
    setAlertInHandoff(null);
    setRefusedInCard(false);
    if (!column) {
      focusTo.current = closed.keys;
      return;
    }
    // The sheet hands focus back to what opened the card once it has gone.
    cardBack.current = tiles.current.get(closed.keys ?? '') ?? null;
  }

  function keysAt(stop: string): void {
    setPanel((now) => keysOn(now, stop));
  }

  function refusedOffline(): void {
    setOffline(true);
    setRefusedInCard(column && open != null);
    announce(t('service.room.offline'));
  }

  function lineFor(id: string, line: RequestLine | null): void {
    setOffline(false);
    setLines(({ [id]: _, ...rest }) => (line == null ? rest : { ...rest, [id]: line }));
  }

  function closed(request: GuestRequestRead, answer: RequestClosing, said: string): void {
    if (answer === 'offline') refusedOffline();
    else if (answer === 'closed') {
      lineFor(request.id, null);
      announce(t(said, { words: request.words }));
    } else if (answer === 'refused' || answer === 'failed') lineFor(request.id, 'closeFailed');
    else if (answer !== 'blank') lineFor(request.id, answer);
  }

  const tileRef = (key: string) => (node: FocusStop | null) => {
    tiles.current.set(key, node);
  };
  const order = planOrder(sections);
  const docked = !column && openTable != null;
  const alertStops =
    read.manage && !docked ? alerts.flatMap((alert) => alertStop(alert, onTeam != null) ?? []) : [];
  const rows = sortedRows(tables, sort, locale);
  const run =
    !hasPlan || view === 'going'
      ? null
      : view === 'plan'
        ? order
        : listOrder(rows.map((table) => table.key));
  const stops =
    run == null
      ? []
      : planStops(roomViews(read.manage), run, alertStops, docked ? PANEL_CLOSE : TAB_BAR);
  const pageTop = stops.length > 0 ? topStops(topRefs.length) : [];
  const tabs = tabStops(barRefs.length);
  const stopNode = (stop: string) => {
    if (stop === PAGE_TOP) return topRefs[0]?.current ?? null;
    const tab = tabs.indexOf(stop);
    if (tab >= 0) return barRefs[tab]?.current ?? null;
    const at = pageTop.indexOf(stop);

    return at >= 0 ? (topRefs[at]?.current ?? null) : (tiles.current.get(stop) ?? null);
  };
  const panelRun = docked ? panelStops(panelButtons ?? [], barRefs.length) : [];
  useFocusChain([stops, intoPlan(pageTop, stops), panelRun], stopNode);
  useKeyRound(keyRound(pageTop, stops, docked ? (panelButtons ?? []) : null, tabs), stopNode);
  useEffect(() => {
    const pending = dockedFocus.current;
    if (pending == null) return;
    if (!tables.some((table) => table.key === pending.table)) {
      cancelDockedFocus();
      return;
    }
    if (!docked || pending.finishing) return;
    const restoreFocus = () => {
      if (dockedFocus.current !== pending) return;
      cancelDockedFocus();
      focusPanel(true);
    };
    pending.timeout ??= setTimeout(restoreFocus, DOCKED_FOCUS_TIMEOUT_MS);
    if (panelButtons == null) return;
    const tags = panelRun.slice(1, panelRun.indexOf(PANEL_END) + 1).map((stop) => {
      const node = stopNode(stop);
      return node?.isConnected === true ? findNodeHandle(node) : null;
    });
    if (!tags.every((tag) => tag != null)) return;
    clearTimeout(pending.timeout);
    pending.finishing = true;
    const finish = screenReaderFocusModule?.finishDockedPanelFocus?.(pending.opener, tags);
    void (finish ?? Promise.resolve(false))
      .catch(() => false)
      .then((focused) => {
        if (dockedFocus.current !== pending) return;
        if (!focused) restoreFocus();
        else dockedFocus.current = null;
      });
  });
  const left = useRef<{ stop: string; at: number } | null>(null);
  const shutting = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const keysGoing = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      for (const timer of shutting.current.values()) clearTimeout(timer);
      clearTimeout(keysGoing.current ?? undefined);
    },
    [],
  );
  const drawnStops = () => stops.filter((stop) => stopNode(stop)?.isConnected === true);
  // Docking a panel takes Alerts out of the run under a table that keeps focus, so its plan end opens without a focus event (qa6, #164156).
  const runKey = stops.join(' ');
  useEffect(() => {
    if (focusedStop.current != null) gate(PLAN_END, planEndOpen(drawnStops(), focusedStop.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey]);

  // Set on the view itself rather than through a render, which two quick Tabs outrun (qa, #160561).
  function gate(stop: string, open: boolean): void {
    clearTimeout(shutting.current.get(stop));
    const node = tiles.current.get(stop);
    if (node?.isConnected === true) node.setNativeProps({ focusable: open, accessible: open });
  }

  function shutSoon(stop: string): void {
    clearTimeout(shutting.current.get(stop));
    shutting.current.set(
      stop,
      setTimeout(() => gate(stop, false), STRAY_MS),
    );
  }

  function tileFocused(key: string): void {
    clearTimeout(keysGoing.current ?? undefined);
    panelLeft.current = null;
    focusedStop.current = key;
    gate(PLAN_END, planEndOpen(drawnStops(), key));
    keysAt(key);
  }

  function tileBlurred(key: string): void {
    left.current = { stop: key, at: Date.now() };
    shutSoon(PLAN_END);
    focusedStop.current = null;
    // A turn drops the keys too, and those it puts back; a stop the room does not hear keeps them.
    const at = Date.now();
    clearTimeout(keysGoing.current ?? undefined);
    keysGoing.current = setTimeout(() => {
      if (turnedAt.current <= at - SETTLED_MS) setPanel((now) => keysLeft(now, key));
    }, STRAY_MS);
  }

  function planEndFocused(): void {
    clearTimeout(shutting.current.get(PLAN_END));
    const from =
      left.current != null && Date.now() - left.current.at < STRAY_MS ? left.current.stop : null;
    left.current = null;
    const to = pastPlanEnd(drawnStops(), from);
    if (to != null) moveKeysBack(stopNode(to));
  }
  const planEnd = Platform.OS === 'android' && stops.length > 0 && (
    <Pressable
      ref={tileRef(PLAN_END)}
      onFocus={planEndFocused}
      onBlur={() => gate(PLAN_END, false)}
      focusable={false}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={styles.planEnd}
      testID="room.plan.end"
    />
  );

  function panelBackFocused(): void {
    clearTimeout(shutting.current.get(PANEL_BACK));
    const to = lastPlanStop(drawnStops());
    if (to != null) moveKeysBack(stopNode(to));
  }
  const drawnPanel = () => panelRun.filter((stop) => stopNode(stop)?.isConnected === true);
  // A request closed under the focused button makes it last without a focus event, so the panel end opens on the run changing (lead, PR #6810).
  const panelKey = panelRun.join(' ');
  useEffect(() => {
    if (focusedPanelStop.current != null)
      gate(PANEL_END, planEndOpen(drawnPanel(), focusedPanelStop.current, PANEL_END));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey]);
  const panelHeard = (key: string) => ({
    onFocus: () => {
      focusedPanelStop.current = key;
      gate(PANEL_END, planEndOpen(drawnPanel(), key, PANEL_END));
    },
    onBlur: () => {
      focusedPanelStop.current = null;
      panelLeft.current = { stop: key, at: Date.now() };
      shutSoon(PANEL_END);
    },
  });
  const closeAtEnd = panelHeard(PANEL_CLOSE);

  function panelEndFocused(): void {
    clearTimeout(shutting.current.get(PANEL_END));
    const left = panelLeft.current;
    const from = left != null && Date.now() - left.at < STRAY_MS ? left.stop : null;
    panelLeft.current = null;
    const to = pastPlanEnd(drawnPanel(), from, PANEL_END);
    if (to != null) moveKeysBack(stopNode(to));
  }
  // The panel's ScrollView trades a Tab bound for the tab bar for Close, so its last button names this, which hands focus on (lead, PR #6810).
  const panelEnd = Platform.OS === 'android' && (
    <Pressable
      ref={tileRef(PANEL_END)}
      onFocus={panelEndFocused}
      onBlur={() => gate(PANEL_END, false)}
      focusable={false}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={styles.panelEnd}
      testID="room.panel.end"
    />
  );

  const panelBack = Platform.OS === 'android' && docked && (
    <Pressable
      ref={tileRef(PANEL_BACK)}
      onFocus={panelBackFocused}
      onBlur={() => gate(PANEL_BACK, false)}
      focusable={false}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={styles.panelBack}
      testID="room.panel.back"
    />
  );

  const offlineAt = offlineLines(
    shape,
    offline && !online,
    column && openTable != null && refusedInCard,
  );
  const views = (
    <>
      {view !== 'going' && <Refusal words={runOutRefused?.line ?? ''} offline={!online} />}
      <Views view={view} manage={read.manage} shape={shape} onChoose={choose} stopRef={tileRef} />
    </>
  );
  const layout = column ? 'portrait' : 'landscape';
  const going = (
    <>
      <ServiceGoing
        eventId={eventId}
        freshness={floor.freshness}
        wide={!column}
        giveFirst={giveFirst}
        onGiveOpened={() => setGiveFirst(null)}
        onTeam={onTeam}
        onGoToTable={(alert) => {
          choose(hasPlan ? 'plan' : 'list');
          openPanel(alert.table, alert.kind === 'request' ? alert.request : null);
        }}
        queue={
          read.manage && started
            ? {
                selected: queueSection,
                sections: queues.map((one) => one.section.id),
                onSelect: setQueueChosen,
                panel: (
                  <ServiceQueue
                    eventId={eventId}
                    manage={read.manage}
                    online={online}
                    layout={layout}
                    picked={{ section: queueSection }}
                  />
                ),
              }
            : undefined
        }
      />
      {read.manage && !started && (
        <ServiceQueue eventId={eventId} manage={read.manage} online={online} layout={layout} />
      )}
    </>
  );
  const sectionCards = <Sections sections={sections} column={column} />;
  const plan = hasPlan ? (
    <Plan
      read={read}
      sections={sections}
      order={order}
      open={open?.key ?? null}
      tileRef={tileRef}
      onOpen={(key) => openPanel(key)}
      onFocus={tileFocused}
      onBlur={tileBlurred}
    />
  ) : (
    <View style={styles.card} testID="room.noPlan">
      <Text size={20} weight="bold" accessibilityRole="header">
        {t('service.room.noPlan')}
      </Text>
      <View style={styles.start}>
        <SecondaryButton
          label={t('service.room.showList')}
          onPress={() => choose('list')}
          testID="room.showList"
        />
      </View>
    </View>
  );
  const list = hasPlan ? (
    <List
      read={read}
      tables={rows}
      sort={sort}
      open={open?.key ?? null}
      tileRef={tileRef}
      onSort={(key) => setSort(pressSort(sort, key))}
      onOpen={(key) => openPanel(key)}
      onFocus={tileFocused}
      onBlur={tileBlurred}
    />
  ) : (
    <View style={styles.card} testID="room.noPlanList">
      <Text size={20} weight="bold" accessibilityRole="header">
        {t('service.room.noPlan')}
      </Text>
      <Text size={15} style={styles.secondary}>
        {t('service.room.noPlanLine')}
      </Text>
    </View>
  );
  const alertsCard = (
    <Alerts
      alerts={alerts}
      width={alertsWidth(shape)}
      tables={tables}
      dockedPanelOpener={!column}
      tileRef={tileRef}
      onFocus={tileFocused}
      onBlur={tileBlurred}
      onGo={(alert) => void openFromAlert(alert)}
      onGive={(alert) => {
        setGiveFirst(alert.id);
        choose('going');
      }}
      onTeam={onTeam}
      onChoose={(alert, from) => {
        setRunOutRefused(null);
        void choice.open(
          alert.course.id,
          { key: alert.item.key, name: itemName(t, alert.item.name), waiting: alert.waiting },
          from,
        );
      }}
    />
  );
  const blocks: Record<RoomBlock, ReactNode> = {
    offline: offlineAt.page != null && (
      <OfflineLine said={offlineAt.page === 'said'} testID="room.offline" />
    ),
    views,
    going,
    sections: sectionCards,
    plan,
    list,
    alerts: alertsCard,
  };

  const body = column ? (
    <View style={styles.room} testID="room">
      {columnOrder(view, { offline: offlineAt.page != null, hasPlan, manage: read.manage }).map(
        (block) => (
          <Fragment key={block}>{blocks[block]}</Fragment>
        ),
      )}
      {planEnd}
    </View>
  ) : (
    <View style={styles.room} testID="room">
      {offlineAt.page != null && <OfflineLine said testID="room.offline" />}
      {views}
      {view === 'going' ? (
        going
      ) : (
        <View style={styles.columns}>
          <View style={[styles.grow, styles.stack]}>
            {hasPlan && sectionCards}
            {view === 'plan' ? plan : list}
          </View>
          {(openTable == null || keepAlerts) && read.manage && alertsCard}
        </View>
      )}
      {planEnd}
    </View>
  );

  const panel = openTable != null && (
    <Panel
      read={read}
      inCard={column}
      closeRef={tileRef(PANEL_CLOSE)}
      keysToClose={() => moveTabletKeys(tiles.current.get(PANEL_CLOSE) ?? null)}
      beforeClose={panelBack}
      closeHeard={{
        onFocus: () => {
          if (Platform.OS === 'android') {
            // Leaving the preference set lets Fabric take back a fast Tab away from Close.
            tiles.current.get(PANEL_CLOSE)?.setNativeProps({ hasTVPreferredFocus: false });
          }
          gate(PANEL_BACK, true);
          closeAtEnd.onFocus();
        },
        onBlur: () => {
          clearTimeout(panelFocus.current);
          shutSoon(PANEL_BACK);
          closeAtEnd.onBlur();
        },
      }}
      stops={{ ref: tileRef, heard: panelHeard, onRun: setPanelButtons }}
      cardLine={offlineAt.card && <OfflineLine said testID="room.card.offline" />}
      table={openTable}
      top={open?.top ?? null}
      floor={floor}
      lines={lines}
      heading={heading}
      onHeadingLayout={keepAlerts ? () => setLaidOutDock(open) : undefined}
      onClose={closePanel}
      onTake={(request) =>
        floor.takeRequest(request.id).then((answer) => {
          if (answer === 'offline') refusedOffline();
          else lineFor(request.id, answer === 'taken' ? null : answer);
          if (answer === 'taken') announce(t('service.room.said.taken', { words: request.words }));

          return answer;
        })
      }
      onDone={(request) =>
        floor.finishRequest(request.id).then((answer) => {
          closed(request, answer, 'service.room.said.done');

          return answer;
        })
      }
      onDecline={async (request, reason) => {
        const answer = await floor.declineRequest(request.id, reason);
        closed(request, answer, 'service.room.said.declined');

        return answer;
      }}
      onRefused={(request, line) => {
        if (line === 'offline') refusedOffline();
        else lineFor(request.id, line);
      }}
    />
  );
  const tabCycle = Platform.OS === 'android' && (view === 'going' || !hasPlan);
  const dockedPanel = !docked ? null : (
    <View style={[styles.docked, keepAlerts && styles.docking]} testID="room.docked">
      <ScrollView
        contentContainerStyle={styles.dockedBody}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews={tabCycle ? false : undefined}
      >
        {panel}
        {panelEnd}
      </ScrollView>
    </View>
  );

  return (
    <>
      <Page {...page} body={body} docked={dockedPanel} tabCycle={tabCycle} />
      <RunOutPanel {...choice.panel} stamp={read} />
      {column && (
        <Sheet
          open={openTable != null}
          onClose={closePanel}
          scrimLabel={t('service.room.close')}
          opener={cardBack}
          keysBack
          testID="room.sheet"
        >
          {panel}
        </Sheet>
      )}
    </>
  );
}

/** A request action refused with no connection; only the copy a screen reader is given is an alert. */
function OfflineLine({ said, testID }: { said: boolean; testID: string }) {
  const { t } = useTranslation();

  return (
    <View accessibilityRole={said ? 'alert' : undefined} style={styles.notice} testID={testID}>
      <Glyph name="wifiOff" ink={tokens.colorInk} />
      <Text size={15} weight="semibold" style={styles.grow}>
        {t('service.room.offline')}
      </Text>
    </View>
  );
}

function Sections({ sections, column }: { sections: readonly RoomSection[]; column: boolean }) {
  const { t } = useTranslation();

  return (
    <View style={styles.sections}>
      {sections.map((section) => {
        const nobody = section.people.length === 0;
        const name = sectionName(t, section);

        return (
          <View
            key={section.id}
            style={[styles.card, styles.section, column && styles.sectionColumn]}
            testID={`room.section.${section.id}`}
          >
            <View style={[styles.tile, nobody && styles.tileNobody]} {...hidden}>
              {nobody ? (
                <Glyph name="userX" ink={tokens.colorInk} size={20} />
              ) : (
                <Text size={16} weight="bold" style={styles.accent} accessible={false}>
                  {name.slice(-1)}
                </Text>
              )}
            </View>
            <View style={[styles.grow, styles.tight]}>
              <Text size={15} weight="bold">
                {nobody
                  ? t('service.room.sectionNobody', { section: name })
                  : t('service.room.sectionLine', {
                      section: name,
                      people: peopleOf(section.people, dateLocale()),
                    })}
              </Text>
              <Text size={13} style={styles.secondary}>
                {t('service.room.tables', { count: section.tables.length })}
              </Text>
              {section.behind && <BehindChip words={t('service.room.behind')} />}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function BehindChip({ words }: { words: string }) {
  return (
    <View style={styles.chip}>
      <Glyph name="behind" ink={tokens.colorInk} size={13} />
      <Text size={13} weight="semibold">
        {words}
      </Text>
    </View>
  );
}

function StateLine({ table, size = 13 }: { table: FloorTable; size?: number }) {
  const { t } = useTranslation();
  if (table.word === 'behind' && table.earlierCourse == null)
    return <BehindChip words={wordSaid(t, table)} />;
  if (roomWord(table) === 'waitingForChoice') {
    const word = t('service.room.waitingForChoice');

    return (
      <View style={styles.wrap}>
        <ChoiceMark />
        <Text size={size} weight="semibold" style={styles.grow}>
          {table.earlierCourse == null
            ? word
            : t('service.floor.earlier', { course: table.earlierCourse, word })}
        </Text>
      </View>
    );
  }

  return <WordLine shape={SHAPE_OF_WORD[table.word]} said={wordSaid(t, table)} size={size} />;
}

function ChoiceMark() {
  return (
    <View {...hidden}>
      <Glyph name="slash" ink={tokens.colorInk} size={14} />
    </View>
  );
}

function Extras({ table, request }: { table: FloorTable; request: boolean }) {
  const { t } = useTranslation();

  return (
    <>
      {request && (
        <View style={styles.wrap}>
          <Glyph name="request" ink={tokens.colorInk} size={14} />
          <Text size={13} weight="semibold">
            {t('service.room.request')}
          </Text>
        </View>
      )}
      {table.flagged.length > 0 && (
        <View style={styles.wrap}>
          <Glyph name="flag" ink={tokens.colorBrokenText} size={14} />
          <Text size={13} weight="semibold" style={styles.broken}>
            {t('service.floor.flagged', { count: table.flagged.length })}
          </Text>
        </View>
      )}
    </>
  );
}

const NO_ID = -1;

const tileId = (key: string) => `room.plan.${key}`;

type FocusStop = ViewInstance | TextInputInstance;

/** Android's Tab goes by where views sit on screen, so each stop names the next by its native tag (sc-146603). */
function useFocusChain(
  runs: readonly (readonly string[])[],
  nodeOf: (stop: string) => FocusStop | null,
): void {
  const named = useRef(new Map<FocusStop, number>());
  const unconfirmed = useRef(new Set<FocusStop>());

  // A turn of the tablet draws the tiles again under new tags, so the chain is checked after every render.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const links = named.current;
    const unconfirmedInputs = unconfirmed.current;
    const drawn = new Map<string, FocusStop>();
    const tags = new Map<string, number>();
    for (const stop of runs.flat()) {
      const node = nodeOf(stop);
      const tag = node == null || !node.isConnected ? null : findNodeHandle(node);
      if (node == null || tag == null) continue;
      drawn.set(stop, node);
      tags.set(stop, tag);
    }
    const chain = new Map(runs.flatMap((run) => [...focusChain(run, tags)]));
    const now = new Map<FocusStop, number>();
    for (const [stop, node] of drawn) now.set(node, chain.get(stop) ?? NO_ID);
    for (const node of new Set([...links.keys(), ...unconfirmedInputs])) {
      if (!node.isConnected) {
        links.delete(node);
        unconfirmedInputs.delete(node);
      } else if (!now.has(node)) now.set(node, NO_ID);
    }

    let current = true;
    const recordLink = (node: FocusStop, to: number) => {
      if (to === NO_ID) links.delete(node);
      else links.set(node, to);
    };
    for (const [node, to] of now) {
      if (!unconfirmedInputs.has(node) && (links.get(node) ?? NO_ID) === to) continue;
      if ('isFocused' in node) {
        // React Native's Android TextInput manager does not expose nextFocusForward.
        const tag = findNodeHandle(node);
        const nativeFocus = screenReaderFocusModule;
        if (tag == null || !nativeFocus?.setInputNextFocusForward) continue;
        unconfirmedInputs.add(node);
        const installLink = async (retry: boolean) => {
          if (!current || !node.isConnected) return;
          const installed = await nativeFocus
            .setInputNextFocusForward?.(tag, to)
            .catch(() => false);
          if (!current || !node.isConnected) return;
          if (installed === true) {
            recordLink(node, to);
            unconfirmedInputs.delete(node);
          } else if (retry) requestAnimationFrame(() => void installLink(false));
        };
        void installLink(true);
      } else {
        node.setNativeProps({ nextFocusForward: to });
        recordLink(node, to);
      }
    }
    return () => {
      current = false;
    };
  });
}

/** Sets the iPad's round after every render, as `useFocusChain` names Android's chain, and clears it when the room goes (sc-164484). */
function useKeyRound(round: readonly string[], nodeOf: (stop: string) => FocusStop | null): void {
  const set = useRef('');

  useEffect(() => {
    if (keyOrderModule == null) return;
    const tags = round.flatMap((stop) => {
      const node = nodeOf(stop);
      const tag = node == null || !node.isConnected ? null : findNodeHandle(node);

      return tag == null ? [] : [tag];
    });
    const key = tags.join(' ');
    if (key === set.current) return;
    set.current = key;
    void keyOrderModule.setRound(tags).catch(() => undefined);
  });

  useEffect(
    () => () => {
      void keyOrderModule?.setRound([]).catch(() => undefined);
    },
    [],
  );
}

/** One focusable button per table, in the plan's order; Tab's order on the iPad is the Room's round (sc-164484). */
function Plan({
  read,
  sections,
  order,
  open,
  tileRef,
  onOpen,
  onFocus,
  onBlur,
}: {
  read: FloorRead;
  sections: readonly RoomSection[];
  order: readonly string[];
  open: string | null;
  tileRef: (key: string) => (node: ViewInstance | null) => void;
  onOpen: (key: string) => void;
  /** Heard so that `PLAN_END` takes focus only beside the plan's last stop, and knows Tab came from it (sc-146603). */
  onFocus: (key: string) => void;
  onBlur: (key: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <View
      style={styles.card}
      experimental_accessibilityOrder={order.map(tileId)}
      testID="room.plan"
    >
      <View style={styles.zones}>
        {sections.map((section) => (
          <View key={section.id} style={styles.zone}>
            <Text size={12} weight="semibold" style={styles.label} {...hidden} accessible={false}>
              {sectionName(t, section).toLocaleUpperCase(dateLocale())}
            </Text>
            <View style={styles.tiles}>
              {section.tables.map((table) => {
                const request = hasOpenRequest(read, table.key);

                return (
                  <Pressable
                    key={table.key}
                    ref={tileRef(table.key)}
                    nativeID={tileId(table.key)}
                    onPress={() => onOpen(table.key)}
                    onFocus={() => onFocus(table.key)}
                    onBlur={() => onBlur(table.key)}
                    accessibilityRole="button"
                    accessibilityLabel={tableSaid(t, table, request)}
                    accessibilityState={{ expanded: open === table.key }}
                    style={[styles.tableTile, open === table.key && styles.tableTileOn]}
                    testID={`room.tile.${table.key}`}
                  >
                    <View style={styles.tileHead}>
                      <Text size={15} weight="bold">
                        {blockName(t, table)}
                      </Text>
                      <Text size={13} style={styles.secondary}>
                        {table.covers}
                      </Text>
                    </View>
                    <StateLine table={table} />
                    <Extras table={table} request={request} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <View style={[styles.sep, styles.key]} {...hidden}>
        <Text size={12} weight="semibold" style={styles.label} accessible={false}>
          {t('service.room.key.title').toLocaleUpperCase(dateLocale())}
        </Text>
        <View style={styles.keyList}>
          {keyWords(sections.flatMap((section) => section.tables)).map((word) => (
            <View key={word} style={styles.wrap}>
              {word === 'waitingForChoice' ? (
                <ChoiceMark />
              ) : (
                <ShapeMark shape={SHAPE_OF_WORD[word]} />
              )}
              <Text size={13} accessible={false}>
                {keyLine(t, word, read.room?.behindAfter)}
              </Text>
            </View>
          ))}
          <View style={styles.wrap}>
            <Glyph name="request" ink={tokens.colorInk} size={14} />
            <Text size={13} accessible={false}>
              {t(KEY_REQUEST)}
            </Text>
          </View>
          <View style={styles.wrap}>
            <Glyph name="flag" ink={tokens.colorBrokenText} size={14} />
            <Text size={13} style={styles.broken} accessible={false}>
              {t(KEY_FLAGGED)}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

type ListColumnKey = ListColumn['key'];

const LIST_FLEX = Object.fromEntries(
  LIST_COLUMNS.map((column) => [column.key, column.flex]),
) as Record<ListColumnKey, number>;

function keyed(widths: Readonly<Record<string, number>>, look: string): Record<string, number> {
  const prefix = `${look}|`;

  return Object.fromEntries(
    Object.entries(widths)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, width]) => [key.slice(prefix.length), width]),
  );
}

function List({
  read,
  tables,
  sort,
  open,
  tileRef,
  onSort,
  onOpen,
  onFocus,
  onBlur,
}: {
  read: FloorRead;
  tables: readonly FloorTable[];
  sort: RoomSort;
  open: string | null;
  tileRef: (key: string) => (node: ViewInstance | null) => void;
  onSort: (key: RoomSortKey) => void;
  onOpen: (key: string) => void;
  /** Heard so that `PLAN_END` takes focus only beside the list's last row, and a turn puts the keys back on the row (sc-157423, sc-157591). */
  onFocus: (key: string) => void;
  onBlur: (key: string) => void;
}) {
  const { t } = useTranslation();
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const measured = (look: string) => (word: string, width: number) =>
    setWidths((now) =>
      now[`${look}|${word}`] === width ? now : { ...now, [`${look}|${word}`]: width },
    );
  const headWord = (key: ListColumnKey) => t(`service.room.column.${key}`);
  const waitWord = (table: FloorTable) =>
    table.wait == null
      ? t('service.room.nothingWaiting')
      : t('service.room.minutes', { count: table.wait });
  const onItWord = (table: FloorTable) =>
    table.people.length === 0 ? t('service.room.nobody') : peopleOf(table.people, dateLocale());
  const body: Record<ListColumnKey, { look: 'row' | 'rowBold'; texts: string[] }> = {
    table: { look: 'rowBold', texts: tables.map((table) => blockName(t, table)) },
    section: { look: 'row', texts: tables.map((table) => sectionName(t, table.section)) },
    covers: { look: 'row', texts: tables.map((table) => String(table.covers)) },
    state: { look: 'row', texts: [] },
    wait: { look: 'row', texts: tables.map(waitWord) },
    onIt: { look: 'row', texts: tables.map(onItWord) },
  };
  const floors = Object.fromEntries(
    LIST_COLUMNS.map(({ key }) => [
      key,
      Math.max(
        columnFloor(wordsIn([headWord(key)]), keyed(widths, 'head')),
        columnFloor(wordsIn(body[key].texts), keyed(widths, body[key].look)),
      ),
    ]),
  ) as Record<ListColumnKey, number>;
  const floor = (key: ListColumnKey) => floors[key];
  const head = (key: RoomSortKey, flex: number) => {
    const said = ariaSort(sort, key);
    const word = headWord(key);

    return (
      <Pressable
        key={key}
        ref={tileRef(sortStop(key))}
        onPress={() => onSort(key)}
        onFocus={() => onFocus(sortStop(key))}
        onBlur={() => onBlur(sortStop(key))}
        accessibilityRole="button"
        accessibilityLabel={
          said === 'none' ? word : t(`service.room.said.sorted.${said}`, { column: word })
        }
        style={[styles.headCell, { flex, minWidth: floor(key) }]}
        testID={`room.sort.${key}`}
      >
        <Text size={12} weight="bold" style={styles.accent}>
          {`${word}${said === 'none' ? '' : said === 'ascending' ? ' ↑' : ' ↓'}`}
        </Text>
      </Pressable>
    );
  };
  const plain = (key: 'covers' | 'state' | 'onIt', flex: number) => (
    <Text
      key={key}
      size={12}
      weight="bold"
      style={[styles.cell, styles.secondary, { flex, minWidth: floor(key) }]}
    >
      {headWord(key)}
    </Text>
  );

  return (
    <View style={styles.card} testID="room.list">
      <MeasuredWords
        words={wordsIn(LIST_COLUMNS.map((column) => headWord(column.key)))}
        size={12}
        weight="bold"
        onWidth={measured('head')}
      />
      <MeasuredWords
        words={wordsIn(body.table.texts)}
        size={14}
        weight="bold"
        onWidth={measured('rowBold')}
      />
      <MeasuredWords
        words={wordsIn(LIST_COLUMNS.flatMap(({ key }) => (key === 'table' ? [] : body[key].texts)))}
        size={14}
        onWidth={measured('row')}
      />
      <View style={styles.listRow}>
        {LIST_COLUMNS.map((column) =>
          column.sorts ? head(column.key, column.flex) : plain(column.key, column.flex),
        )}
      </View>
      {tables.map((table) => {
        const request = hasOpenRequest(read, table.key);

        return (
          <Pressable
            key={table.key}
            ref={tileRef(table.key)}
            onPress={() => onOpen(table.key)}
            onFocus={() => onFocus(table.key)}
            onBlur={() => onBlur(table.key)}
            accessibilityRole="button"
            accessibilityLabel={tableSaid(t, table, request)}
            accessibilityState={{ expanded: open === table.key }}
            style={[styles.listRow, styles.sep, open === table.key && styles.tableTileOn]}
            testID={`room.row.${table.key}`}
          >
            <Text
              size={14}
              weight="bold"
              style={[
                styles.cell,
                styles.accent,
                { flex: LIST_FLEX.table, minWidth: floor('table') },
              ]}
            >
              {blockName(t, table)}
            </Text>
            <Text
              size={14}
              style={[styles.cell, { flex: LIST_FLEX.section, minWidth: floor('section') }]}
            >
              {sectionName(t, table.section)}
            </Text>
            <Text
              size={14}
              style={[styles.cell, { flex: LIST_FLEX.covers, minWidth: floor('covers') }]}
            >
              {table.covers}
            </Text>
            <View
              style={[
                styles.cell,
                styles.tight,
                { flex: LIST_FLEX.state, minWidth: floor('state') },
              ]}
            >
              <StateLine table={table} />
              <Extras table={table} request={request} />
            </View>
            <Text
              size={14}
              style={[styles.cell, { flex: LIST_FLEX.wait, minWidth: floor('wait') }]}
            >
              {waitWord(table)}
            </Text>
            <Text
              size={14}
              style={[styles.cell, { flex: LIST_FLEX.onIt, minWidth: floor('onIt') }]}
            >
              {onItWord(table)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The one button Alerts draws for an alert, named as its stop in the Tab chain. */
function alertStop(alert: RoomAlertRead, team: boolean): string | null {
  if (alert.kind === 'paused') return `give.${alert.id}`;
  if (alert.kind === 'runOut') return `choose.${alert.id}`;
  if (team && alertButton(alert, true) === 'team' && alertTeamPlace(alert, '') != null)
    return `team.${alert.id}`;
  if (alertButton(alert) === 'goToTable' && 'table' in alert) return `go.${alert.id}`;

  return null;
}

function Alerts({
  alerts,
  width,
  tables,
  dockedPanelOpener,
  tileRef,
  onFocus,
  onBlur,
  onGo,
  onGive,
  onTeam,
  onChoose,
}: {
  alerts: readonly RoomAlertRead[];
  width: number | undefined;
  tables: readonly FloorTable[];
  dockedPanelOpener: boolean;
  tileRef: (key: string) => (node: ViewInstance | null) => void;
  /** Heard from every button, so that `PLAN_END` takes focus only beside the last one, and knows Tab came from it (sc-146603). */
  onFocus: (key: string) => void;
  onBlur: (key: string) => void;
  onGo: (alert: RoomAlertRead & { table: string }) => void;
  onGive: (alert: RoomAlertRead) => void;
  onTeam?: ((place: string) => void) | undefined;
  onChoose: (alert: RunOutAlert, from: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const NativeGoButtonGroup =
    dockedPanelOpener && screenReaderFocusModule?.claimDockedPanelFocus != null
      ? TabCycleView
      : null;
  const GoButtonGroup = NativeGoButtonGroup ?? View;
  const heard = (key: string) => ({ onFocus: () => onFocus(key), onBlur: () => onBlur(key) });
  const nameOf = (key: string) => {
    const table = tables.find((one) => one.key === key);

    return table == null ? '' : blockName(t, table);
  };

  return (
    <View style={[styles.card, { width }]} testID="room.alerts">
      <Text size={20} weight="bold" accessibilityRole="header">
        {t('service.room.alerts.title')}
      </Text>
      {alerts.length === 0 ? (
        <Text size={15} style={styles.secondary}>
          {t('service.room.alerts.none')}
        </Text>
      ) : (
        alerts.map((alert, at) => {
          const stop = alertStop(alert, onTeam != null);

          return (
            <View
              key={alert.id}
              style={[styles.alert, at > 0 && styles.sep]}
              testID={`room.alert.${alert.id}`}
            >
              <View
                style={[styles.alertIcon, alert.kind === 'allergy' && styles.alertBroken]}
                {...hidden}
              >
                <Glyph
                  name={ALERT_GLYPH[alert.kind]}
                  ink={alert.kind === 'allergy' ? tokens.colorBrokenText : tokens.colorInk}
                />
              </View>
              <View style={[styles.grow, styles.tight]}>
                <Text size={15} weight="bold">
                  {alertWords(t, alert, nameOf).title}
                </Text>
                <Text size={14} style={styles.secondary}>
                  {alertWords(t, alert, nameOf).line}
                </Text>
                {alert.kind === 'allergy' && <FlagWords guest={alert.guest} />}
                {alert.kind === 'leftBehind' &&
                  flagWords(t, alert.guest.flags, 'meal').map((word) => (
                    <Text key={word} size={14} weight="semibold" style={styles.flagged}>
                      {word}
                    </Text>
                  ))}
                {stop === `give.${alert.id}` ? (
                  <View style={styles.start}>
                    <PrimaryButton
                      ref={tileRef(`give.${alert.id}`)}
                      {...heard(`give.${alert.id}`)}
                      label={t('service.room.alerts.giveTo')}
                      onPress={() => onGive(alert)}
                      testID={`room.give.${alert.id}`}
                    />
                  </View>
                ) : alert.kind === 'runOut' && stop === `choose.${alert.id}` ? (
                  <View style={styles.start}>
                    <ChooseButton
                      alert={alert}
                      stopRef={tileRef(`choose.${alert.id}`)}
                      heard={heard(`choose.${alert.id}`)}
                      onChoose={onChoose}
                    />
                  </View>
                ) : stop === `team.${alert.id}` && onTeam != null ? (
                  <View style={styles.start}>
                    <SecondaryButton
                      ref={tileRef(`team.${alert.id}`)}
                      {...heard(`team.${alert.id}`)}
                      label={t('service.team.title')}
                      onPress={() => onTeam(alertTeamPlace(alert, '') ?? '')}
                      testID={`room.team.${alert.id}`}
                    />
                  </View>
                ) : (
                  stop === `go.${alert.id}` &&
                  'table' in alert && (
                    <GoButtonGroup
                      style={styles.start}
                      {...(NativeGoButtonGroup == null ? {} : { dockedPanelOpener: true })}
                    >
                      <SecondaryButton
                        ref={tileRef(`go.${alert.id}`)}
                        {...heard(`go.${alert.id}`)}
                        label={t('service.room.alerts.go')}
                        onPress={() => onGo(alert)}
                        testID={`room.go.${alert.id}`}
                      />
                    </GoButtonGroup>
                  )
                )}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

/** The table's panel (sc-4026): it acts on requests and nothing else. */
function Panel({
  read,
  inCard,
  closeRef,
  keysToClose,
  beforeClose,
  stops,
  closeHeard,
  cardLine,
  table,
  top,
  floor,
  lines,
  heading,
  onHeadingLayout,
  onClose,
  onTake,
  onDone,
  onDecline,
  onRefused,
}: {
  read: FloorRead;
  /** Upright, in the app's sheet: its head stays put over the part that scrolls, with the offline line under it. */
  inCard: boolean;
  closeRef: (node: ViewInstance | null) => void;
  keysToClose: () => void;
  beforeClose: ReactNode;
  stops: ComponentProps<typeof RequestsPart>['stops'];
  closeHeard: { onFocus: () => void; onBlur: () => void };
  cardLine: ReactNode;
  table: FloorTable;
  top: string | null;
  floor: Floor;
  lines: Readonly<Record<string, RequestLine>>;
  heading: React.RefObject<ViewInstance | null>;
  onHeadingLayout?: (() => void) | undefined;
  onClose: () => void;
  onTake: (request: GuestRequestRead) => Promise<RequestTaken>;
  onDone: (request: GuestRequestRead) => Promise<RequestClosing>;
  onDecline: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  onRefused: (request: GuestRequestRead, line: RequestLine) => void;
}) {
  const { t } = useTranslation();
  const course = read.courses.find((one) => one.course.id === table.courseId);
  const courseName = (id: string) =>
    read.courses.find((one) => one.course.id === id)?.course.name ?? '';

  const owedLine = (plate: ServicePlateRead) => {
    const last = plate.sentBack.at(-1);

    return [
      ...(plate.courseId === table.courseId ? [] : [courseName(plate.courseId)]),
      t(`service.owed.${plate.owedReason ?? 'toFollow'}`),
      ...(plate.owedReason === 'sentBack' && last != null
        ? [t(`service.sentBack.${last.reason}`)]
        : []),
      itemsOf(plate, t),
    ].join(' · ');
  };

  const head = (
    <View style={styles.panelHead} onLayout={onHeadingLayout}>
      <View
        ref={heading}
        accessible
        nativeID={inCard ? undefined : SERVICE_TABLET_PANEL_HEADING}
        style={[styles.grow, styles.tight]}
      >
        <Text size={24} weight="bold" accessibilityRole="header">
          {blockName(t, table)}
        </Text>
        <StateLine table={table} size={15} />
        <Text size={14} style={styles.secondary}>
          {headerWords(t, table)}
        </Text>
      </View>
      {beforeClose}
      <SecondaryButton
        ref={closeRef}
        label={t('service.room.close')}
        onPress={onClose}
        {...closeHeard}
        testID="room.close"
      />
    </View>
  );
  const body = (
    <>
      {table.flagged.length > 0 && (
        <Part title={t('service.floor.flaggedGuests')}>
          {table.flagged.map((guest) => (
            <View key={guest.id} style={styles.tight}>
              <Text size={15} weight="bold">
                {seatName(t, guest)}
              </Text>
              <FlagWords guest={guest} />
              {guest.order != null && (
                <Text size={14} style={styles.secondary}>
                  {`${itemsOf(guest.order, t)} · ${seatSaid(t, guest).said}`}
                </Text>
              )}
              {guest.owed.map((plate) => (
                <Text key={plate.id} size={14} style={styles.secondary}>
                  {owedLine(plate)}
                </Text>
              ))}
            </View>
          ))}
        </Part>
      )}

      <RequestsPart
        read={read}
        table={table}
        freshness={floor.freshness}
        phone={false}
        lines={lines}
        room={{ top, manage: read.manage, keysToClose }}
        onTake={onTake}
        onDone={onDone}
        onDecline={onDecline}
        onRefused={onRefused}
        stops={stops}
      />

      {table.trays.length > 0 && (
        <Part title={t('service.floor.trays')}>
          {table.trays.map((tray) => (
            <View key={tray.id} style={styles.wrap}>
              <Text size={14}>
                {t('service.floor.tray', {
                  waiter: tray.waiter,
                  plates: t('service.floor.plates', { count: tray.plates }),
                  stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
                })}
              </Text>
              {tray.paused && (
                <StatusChip
                  look={PHASE_LOOK.paused}
                  word={t('service.floor.trayPaused')}
                  testID={`room.tray.${tray.id}.paused`}
                />
              )}
            </View>
          ))}
        </Part>
      )}

      <Part title={t('service.floor.seats')}>
        <SeatRing guests={table.guests} />
        {table.guests.map((guest, at) => {
          const stage = seatSaid(t, guest);
          const held = guest.order?.held === true ? guest.order : null;
          const readyIn = held?.holding
            .map((key) => course?.items.find((one) => one.key === key)?.readyIn)
            .find((n) => n != null);

          return (
            <View
              key={guest.id}
              style={[styles.seat, at > 0 && styles.sep]}
              testID={`room.seat.${String(guest.seat)}`}
            >
              <View style={styles.seatHead}>
                <Text size={15} weight="bold" style={styles.grow}>
                  {guest.name == null
                    ? t('service.floor.seat', { seat: guest.seat })
                    : t('service.room.seatNamed', { seat: guest.seat, name: guest.name })}
                </Text>
                <View style={styles.wrap}>
                  <ShapeMark shape={stage.shape} />
                  <Text size={13} weight="semibold">
                    {stage.said}
                  </Text>
                </View>
              </View>
              <FlagWords guest={guest} />
              {guest.order != null && (
                <Text size={14} style={styles.secondary}>
                  {itemsOf(guest.order, t)}
                </Text>
              )}
              {held != null && (
                <Text size={14} style={styles.secondary}>
                  {[
                    held.holding
                      .map((key) =>
                        heldItem(
                          t,
                          course?.items.find((one) => one.key === key),
                          key,
                        ),
                      )
                      .join(', '),
                    ...(readyIn == null ? [] : [t('service.readyIn', { minutes: readyIn })]),
                    ...(held.choice == null ? [] : [t(`service.choice.${held.choice}`)]),
                  ].join(' · ')}
                </Text>
              )}
              {guest.owed.map((plate) => (
                <Text key={plate.id} size={14} weight="semibold" style={styles.owed}>
                  {owedLine(plate)}
                </Text>
              ))}
            </View>
          );
        })}
      </Part>

      <ClosedRequests read={read} table={table} lines={lines} />

      <View style={[styles.sep, styles.onIt]}>
        <Text size={14}>{onItWords(t, table, dateLocale())}</Text>
      </View>
    </>
  );

  if (inCard)
    return (
      <View style={styles.cardPanel} testID={`room.panel.${table.key}`}>
        <View style={styles.cardHead}>
          {head}
          {cardLine}
        </View>
        <SheetScrollView contentContainerStyle={styles.cardBody} testID="room.card.scroll">
          {body}
        </SheetScrollView>
      </View>
    );

  return (
    <View style={styles.panel} testID={`room.panel.${table.key}`}>
      {head}
      {body}
    </View>
  );
}

const RING_FILL: Partial<Record<Shape, string>> = {
  filled: tokens.colorAccent,
  dot: tokens.colorAccentTintBorder,
  hatched: 'url(#roomHatch)',
};

function SeatRing({ guests }: { guests: FloorTable['guests'] }) {
  const { t } = useTranslation();
  const c = 110;
  const at = (i: number) => {
    const angle = (i / guests.length) * Math.PI * 2 - Math.PI / 2;

    return { x: c + Math.cos(angle) * 86, y: c + Math.sin(angle) * 86 };
  };

  return (
    <View style={styles.ring} {...hidden}>
      <Svg width={220} height={220}>
        <Defs>
          <HatchPattern id="roomHatch" ground={tokens.colorCard} />
        </Defs>
        <Circle cx={c} cy={c} r={52} fill={tokens.colorInset} stroke={tokens.colorBorder} />
        {guests.map((guest, i) => {
          const shape = seatSaid(t, guest).shape;
          const { x, y } = at(i);
          const fill = RING_FILL[shape] ?? tokens.colorCard;

          return (
            <Circle
              key={`seat${guest.id}`}
              cx={x}
              cy={y}
              r={17}
              fill={fill}
              stroke={shape === 'filled' || shape === 'dot' ? fill : tokens.colorInkTertiary}
              strokeWidth={shape === 'ring' ? 3 : 1.5}
              {...(shape === 'dashed' ? { strokeDasharray: '4 3' } : {})}
            />
          );
        })}
        {guests.map((guest, i) => {
          const { x, y } = at(i);

          return (
            <SvgText
              key={`n${guest.id}`}
              x={x}
              y={y + 5}
              fontSize={13}
              fontWeight="700"
              textAnchor="middle"
              fill={seatSaid(t, guest).shape === 'filled' ? tokens.colorCard : tokens.colorInk}
            >
              {String(guest.seat)}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  flagged: { color: tokens.colorBrokenText },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row' },
  room: { gap: tokens.spaceMd },
  stack: { gap: tokens.spaceMd },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  tight: { gap: 4 },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  start: { alignSelf: 'flex-start' },
  /** One point tall, and its margin takes back the room's gap above it, so the page ends where List's does (lead, PR #6339). */
  planEnd: { height: 1, marginTop: -(tokens.spaceMd + 1) },
  /** One point tall, its margin taking back only its own height: the docked panel's body has no gap, so `planEnd`'s would cut the panel's foot (lead, PR #6810). */
  panelEnd: { height: 1, marginTop: -1 },
  /** Between the heading and Close, its margin taking back the row's gap: Android keeps a chain where its head sorts, so at the head's start Close came before the heading and Tab from Close looped on it (qa6, #164156). */
  panelBack: { width: 1, height: 1, marginStart: -(tokens.spaceMd + 1) },
  accent: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBrokenText },
  label: { color: tokens.colorInkSecondary, letterSpacing: 0.6 },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  skeleton: { borderRadius: 24, backgroundColor: tokens.colorInset, marginBottom: tokens.spaceMd },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: tokens.spaceMd,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  views: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 4,
    padding: 4,
    borderRadius: 26,
    backgroundColor: tokens.colorTrack,
  },
  view: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewOn: { backgroundColor: tokens.colorCard },
  viewsWrap: { flexWrap: 'wrap' },
  sections: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  section: { flexDirection: 'row', flexGrow: 1, flexBasis: 170, padding: tokens.spaceMd },
  sectionColumn: { flexBasis: 300 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  tileNobody: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkTertiary,
    backgroundColor: tokens.colorCard,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: tokens.colorInset,
  },
  zones: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  zone: {
    flexGrow: 1,
    flexBasis: 260,
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorControlBorder,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  tableTile: {
    minWidth: 120,
    flexGrow: 1,
    minHeight: tokens.sizeHit,
    gap: 4,
    padding: tokens.spaceSm,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  tableTileOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  tileHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 6,
  },
  key: { paddingTop: tokens.spaceMd, gap: tokens.spaceSm },
  keyList: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', minHeight: tokens.sizeHit, gap: 6 },
  headCell: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  cell: { paddingVertical: 12 },
  alert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: 12,
  },
  alertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  alertBroken: { backgroundColor: tokens.colorBrokenTint },
  docked: {
    width: 420,
    borderLeftWidth: 1,
    borderLeftColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  docking: { position: 'absolute', end: 0, top: 0, bottom: 0 },
  dockedBody: { padding: tokens.spaceLg, paddingTop: tokens.spaceXl },
  panel: { gap: tokens.spaceLg },
  panelHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  cardPanel: { flexShrink: 1 },
  cardHead: {
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXxl,
    paddingBottom: tokens.spaceMd,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  cardBody: { gap: tokens.spaceLg, padding: tokens.spaceXxl, paddingTop: tokens.spaceMd },
  ring: { alignSelf: 'center' },
  seat: { gap: 4, paddingVertical: 10 },
  seatHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  owed: {
    paddingLeft: tokens.spaceMd,
    borderLeftWidth: 2,
    borderLeftColor: tokens.colorControlBorder,
  },
  onIt: { paddingTop: tokens.spaceMd },
});

function ChooseButton({
  alert,
  stopRef,
  heard,
  onChoose,
}: {
  alert: RunOutAlert;
  stopRef: (node: ViewInstance | null) => void;
  heard: { onFocus: () => void; onBlur: () => void };
  onChoose: (alert: RunOutAlert, from: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<ViewInstance | null>(null);

  return (
    <PrimaryButton
      ref={(node) => {
        ref.current = node;
        stopRef(node);
      }}
      label={t('service.going.runOut.choose')}
      accessibilityLabel={t('service.going.runOut.chooseLabel', {
        item: itemName(t, alert.item.name),
      })}
      onPress={() => onChoose(alert, ref.current)}
      {...heard}
      testID={`room.choose.${alert.id}`}
    />
  );
}
