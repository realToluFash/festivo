import {
  type ColleagueRing,
  type MeasurementSystem,
  type OrganisationEvent,
  type Seating,
  type SeatingPlan,
  TABLE_DEFAULTS,
  type TableShape,
} from '@soirely/api-client';
import { type TrayFilter, type WaitingParty, boxOf } from '@soirely/domain';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { fieldText, metricUnit, readField, tableSizeText } from '../../kit/seatingArrange.ts';
import { type CaptionSize, captionOnRow, padFor } from '../../kit/seatingCaption.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import {
  PAD_FRAME,
  type Pad,
  type RoomView,
  SMALL_MAP_FROM,
  fitRoom,
  percentOf,
  zoomStep,
} from '../../kit/seatingRoom.ts';
import { tabletChoiceOf } from '../../kit/seatingPresence.ts';
import { type PanelTab, adding, building } from '../../kit/seatingTap.ts';
import { type ControlWidths, NO_WIDTHS, stripShown, widthLaid } from '../../kit/seatingStrip.ts';
import { type SeatingView, keepView, keptView } from '../../kit/seatingViewKept.ts';
import { BAR_MARK, BAR_WORDS_WRAP_WIDTH } from '../../kit/seatingWordRoom.ts';
import { sideWords } from '../../kit/seatingWords.ts';
import type { LayoutKind } from '../../layout/useLayout.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PaneBell, usePaneAssistant } from '../BellButton.tsx';
import { PaneTitleRow } from '../PaneTitleRow.tsx';
import { SeatBanner, SeatBar, useSeatBarRoom } from '../assistant/SeatCard.tsx';
import { Field, TextField, UnitField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { putKeysAway, useKeyboardTop, useKeysCover } from '../keyboardWatch.ts';
import { ReadOut } from '../ReadOut.tsx';
import { useWindowOrigin } from '../Screen.tsx';
import { Pill } from '../SettingsParts.tsx';
import { Sheet } from '../Sheet.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { TextAction, TurningMark } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { BodyTitle } from '../Title.tsx';
import type { Shown } from '../../kit/eventsList.ts';
import { CardBackdrop } from '../EventCard.tsx';
import { CardSays, GlassStep, OnCard, StepButton, SummaryCard } from '../Summary.tsx';
import { LayoutPreview, LayoutsPanel, useLayoutsPick } from './SeatingLayoutsPick.tsx';
import { BareShapeTile, SeatIcon } from './SeatingMarks.tsx';
import { SeatingArrangePanel } from './SeatingArrangePanel.tsx';
import { SeatingCaptionSizer } from './SeatingCaptionSizer.tsx';
import { SeatingKeysPanel } from './SeatingKeysPanel.tsx';
import { SeatingMessageBar } from './SeatingMessageBar.tsx';
import { SeatingMiniMap } from './SeatingMiniMap.tsx';
import { SeatingPeopleList, SeatingPresence } from './SeatingPresence.tsx';
import { type RoomCaption, SeatingRoomSurface } from './SeatingRoomSurface.tsx';
import { SeatingSegments } from './SeatingSegments.tsx';
import { ArrangeSwitch } from './SeatingPanelFit.tsx';
import { SeatingSidePanel } from './SeatingSidePanel.tsx';
import { SeatingTables } from './SeatingTables.tsx';
import type { SharePlace } from './ShareTables.tsx';
import { ListColumnContext, RevealContext, useReveal } from './SeatingReveal.tsx';
import { SeatingTray } from './SeatingTray.tsx';
import { PrintButton } from './SeatingPrintSheet.tsx';
import { OfflineNote } from './SeatingSheets.tsx';
import { useStopsTouch } from './stopsTouch.ts';
import { type PlanLive, usePlanPresence } from './usePlanPresence.ts';
import { type Said, TypedDraftsContext, useSeatingArrange } from './useSeatingArrange.ts';
import { useSeatingKeyboard } from './useSeatingKeyboard.ts';

const PANEL_WIDTH = 300;
const LAYOUT_CAPTION = 120;
const UPRIGHT_ROOM = 560;
const DRAWING_HEIGHT = 560;
const UPRIGHT_ROOM_LEAST = 160;
const UPRIGHT_GAP = 14;
const UPRIGHT_PANEL_END = tokens.space6xl * 3;
const VIEWS_TOP = 76;
const VIEWS_TOP_UNDER_BAR = 140;
const CHOICE_WIDTH = 330;
const CHOICE_ROOM = 200;
const CHOICE_BELOW = 50;
const CHOICE_LEAD = 150;
const ADD_SHAPES: readonly TableShape[] = ['round', 'rectangular', 'head', 'cocktail'];
const SHAPE_KEY = {
  round: 'seating.shapeRound',
  rectangular: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
} as const;

/** The short-table or swap choice a tap on Floor plan or Tables opens in the room, in place of a sheet (sc-187723). */
export interface RoomChoice {
  id: string;
  words: string;
  go: string;
  off: boolean;
  onGo: () => void;
  onCancel: () => void;
}

/** Seating on an iPad or Android tablet (sc-5033, seating-a-spec §2): on its side the room beside the panel, upright the room across with the panel under it. */
export function SeatingTablet({
  kind,
  event,
  seating,
  rows,
  lit,
  party,
  tab,
  onTab,
  editable,
  arrangeable,
  manages,
  filter,
  onFilter,
  onPick,
  onTapPlace,
  onTapChair,
  onMark,
  opened,
  setRefused,
  refused,
  adopt,
  reload,
  tell,
  onSaving,
  list,
  sheets,
  choice,
  bar,
  summary,
  share,
  titleRef,
  onView,
  live,
  offlineAt,
  onPrint,
  printOpener,
  card,
}: {
  kind: Exclude<LayoutKind, 'phone'>;
  event: OrganisationEvent;
  seating: Seating;
  rows: readonly ListRow[];
  lit: readonly string[];
  party: WaitingParty | null;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  editable: boolean;
  /** Whether a finger still builds the room: also while a plan just returned to is read again (sc-215610). */
  arrangeable: boolean;
  manages: boolean;
  filter: TrayFilter;
  onFilter: (filter: TrayFilter) => void;
  onPick: (id: string | null) => void;
  onTapPlace: (row: ListRow) => void;
  onTapChair: (row: ListRow, seat: number) => void;
  onMark: (row: ListRow, seat: number) => void;
  opened: { id: string; chair: number | null } | null;
  setRefused: (refused: string | null) => void;
  refused: string | null;
  adopt: (seating: Seating) => void;
  reload: () => void;
  tell: (said: Said | null) => void;
  onSaving: () => void;
  /** The List owns its scroll, so it can show what a tap opens under a row (sc-138425); `top` is the room the bar and the view switcher take over it. */
  list: (rings: Readonly<Record<string, readonly ColleagueRing[]>>, top: number) => ReactNode;
  sheets: (rings: Readonly<Record<string, readonly ColleagueRing[]>>) => ReactNode;
  choice: RoomChoice | null;
  bar: ReactNode;
  summary: ReactNode;
  /** Sharing the tables with guests (sc-209020), nothing without a plan. */
  share: (place: SharePlace, onHeight?: (height: number) => void) => ReactNode;
  titleRef: RefObject<TextHandle | null>;
  onView: (was: SeatingView, now: SeatingView) => void;
  /** Colleagues' changes, heard on the presence line (sc-5034). */
  live: PlanLive;
  /** "Offline · as of 18:42" in place of who is here and Saved, while the plan shown is the one last read (sc-5034). */
  offlineAt: string | null;
  onPrint: () => void;
  printOpener: RefObject<ViewInstance | null>;
  /** The event as its cards show it, under the no-plan card's words. */
  card: Shown | null;
}) {
  const { t } = useTranslation();
  const paneAssistant = usePaneAssistant();
  const insets = useSafeAreaInsets();
  const seatBar = useSeatBarRoom();
  const barRoom = seatBar.room;
  const { fontScale } = useWindowDimensions();
  const plan = seating.plan;
  const offline = offlineAt != null;
  const [view, setView] = useState<SeatingView>('plan');
  const [starting, setStarting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [previewBox, setPreviewBox] = useState({ w: 0, h: 0 });
  const [deleting, setDeleting] = useState(false);
  const opener = useRef<ViewInstance>(null);
  const arrange = useSeatingArrange({
    event,
    seating,
    rows,
    editable,
    offline,
    adopt,
    reload,
    tell,
    onSaving,
    onAdded: () => onTab('arrange'),
  });
  const keysTop = useKeyboardTop();
  const panelBox = useRef<ViewInstance>(null);
  const seatingFrame = useRef<ViewInstance>(null);
  const addingSection =
    kind === 'tabletLandscape' &&
    plan != null &&
    tab === 'arrange' &&
    manages &&
    arrange.shows.kind === 'sectionAdd';
  const canDockSection = Platform.OS === 'ios' && addingSection;
  // Edit is tapped far down the panel: a scroller of its own opens the form at its Name.
  const panelKey =
    plan != null && tab === 'arrange' && manages && arrange.shows.kind === 'sectionEdit'
      ? 'sectionEdit'
      : 'panel';
  const fitSectionAboveKeys =
    Platform.OS === 'android' &&
    (addingSection || (kind === 'tabletLandscape' && panelKey === 'sectionEdit'));
  const seatingKeyboard = useSeatingKeyboard(seatingFrame, fitSectionAboveKeys);
  const keys = useKeysCover(panelBox, useWindowOrigin(), { on: canDockSection });
  const sectionDocked = canDockSection && keys.cover > 0;
  const roomBox = useRef<ViewInstance>(null);
  const { scroller: panelScroll, onScroll: onPanelScroll, reveal: revealInPanel } = useReveal(0);
  const {
    scroller: columnScroll,
    offset: columnOffset,
    onScroll: onPageScroll,
    reveal: revealInPage,
  } = useReveal(0);
  const panelTop = useRef(0);
  const columnFirst = useRef<ViewInstance>(null);
  const stripHeight = useRef(0);
  const pinned = kind === 'tabletLandscape';
  const column = useMemo(
    () => ({ scroller: columnScroll, first: columnFirst, pinned: stripHeight }),
    [columnScroll],
  );
  const [roomTop, setRoomTop] = useState(0);
  const [shareHeight, setShareHeight] = useState(0);
  const [sharePassed, setSharePassed] = useState(0);
  const reduced = useReducedMotion();
  const [panelNeed, setPanelNeed] = useState(0);
  const [viewsEnd, setViewsEnd] = useState(0);
  const [printStart, setPrintStart] = useState(0);
  const [barBox, setBarBox] = useState<RoomCaption['bar']>(null);
  const [held, setHeld] = useState(false);
  const [widths, setWidths] = useState(NO_WIDTHS);
  const laid = (part: keyof ControlWidths, e: LayoutChangeEvent) => {
    const { width } = e.nativeEvent.layout;
    setWidths((now) => widthLaid(now, part, width));
  };
  const strip = plan != null && stripShown(fontScale, widths);
  const passShare = useEffectEvent(() =>
    columnScroll.current?.scrollTo({ y: sharePassed, animated: !reduced }),
  );
  const asks =
    strip && pinned && sharePassed > 0 ? (party?.lead.id ?? arrange.placing?.shape ?? null) : null;
  useEffect(() => {
    if (asks != null) passShare();
  }, [asks]);
  const pageScrolls = strip || atAccessibilitySizes(fontScale);
  // The room gives up the sharing strip's height, so the panel under it stays where it was; a page that scrolls has room for both.
  const uprightMost =
    plan == null || shareHeight === 0 || pageScrolls
      ? UPRIGHT_ROOM
      : Math.max(UPRIGHT_ROOM_LEAST, UPRIGHT_ROOM - shareHeight - UPRIGHT_GAP);
  const barShown = bar != null || arrange.placing != null;
  const roomTopClear = strip || plan == null ? tokens.spaceXl : VIEWS_TOP;
  const viewsTop = strip ? tokens.spaceXl : barShown ? VIEWS_TOP_UNDER_BAR : VIEWS_TOP;
  const formUp =
    keysTop != null &&
    roomTop > 0 &&
    (starting || arrange.shows.kind === 'sectionAdd' || arrange.shows.kind === 'sectionEdit');
  const roomHeight = formUp
    ? Math.min(uprightMost, Math.max(UPRIGHT_ROOM_LEAST, keysTop - roomTop - 14 - panelNeed))
    : null;
  useEffect(() => {
    if (roomHeight != null) panelScroll.current?.scrollTo({ y: 0, animated: true });
  }, [panelScroll, roomHeight]);
  // Upright the scroller stays, for its place and its reveal, so the form's top is scrolled to.
  useEffect(() => {
    if (panelKey !== 'sectionEdit' || pinned) return;
    panelScroll.current?.scrollTo({ y: 0, animated: false });
    if (columnOffset.current > panelTop.current)
      columnScroll.current?.scrollTo({ y: panelTop.current, animated: false });
  }, [panelKey, pinned, panelScroll, columnScroll, columnOffset]);
  useEffect(() => {
    if (offline) putKeysAway();
  }, [offline]);

  useEffect(() => {
    let live = true;
    keptView().then((kept) => live && setView(kept));
    return () => {
      live = false;
    };
  }, []);

  const pickView = (next: SeatingView) => {
    onView(view, next);
    setView(next);
    keepView(next);
  };

  useEffect(() => setRefused(null), [setRefused, arrange.chosen, arrange.chair]);

  const builds = building({
    editable: arrangeable,
    arrangeTab: tab === 'arrange',
    floorPlan: view === 'plan',
    picking: party != null,
  });
  const adds = adding({ manages, floorPlan: view === 'plan', picking: party != null });
  const presence = usePlanPresence(event.id, manages, live);
  const pick = useLayoutsPick({
    event,
    offline,
    onStarted: (now, name) => {
      adopt(now);
      setPicking(false);
      tell({ tone: 'tint', mark: 'tick', words: t('seating.layouts.used', { name }) });
    },
    onConflict: () => {
      setPicking(false);
      const conflict = () => tell({ tone: 'amber', words: t('seating.layouts.conflict') });
      api.seating(event.id).then(
        (now) => {
          adopt(now);
          conflict();
        },
        () => {
          reload();
          conflict();
        },
      );
    },
  });
  const [overtaken, setOvertaken] = useState(0);
  if (plan != null && picking && !pick.busy) {
    setPicking(false);
    setOvertaken((n) => n + 1);
  }
  const sayOvertaken = useEffectEvent(() =>
    tell({ tone: 'amber', words: t('seating.layouts.conflict') }),
  );
  useEffect(() => {
    if (overtaken > 0) sayOvertaken();
  }, [overtaken]);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const { tell: tellChoice } = presence;
  const ownChoice = tabletChoiceOf(rows, {
    builds,
    arranged: { id: arrange.chosen, chair: arrange.chair },
    manages,
    onTables: view === 'tables',
    opened,
  });
  const ownKey = JSON.stringify(ownChoice);
  const tellChosen = useEffectEvent(() => tellChoice(ownChoice));
  useEffect(() => tellChosen(), [tellChoice, ownKey]);

  const tapPlace = (row: ListRow) => {
    if (builds) {
      if (arrange.keepsForm()) return;
      arrange.choose(arrange.chosen === row.id ? null : row.id);
      return;
    }
    onTapPlace(row);
  };

  const tapChair = (row: ListRow, seat: number) => {
    if (builds) {
      if (arrange.keepsForm()) return;
      if (row.item.kind !== 'seat') arrange.chooseChair(row.id, seat);
      else arrange.choose(row.id);
      return;
    }
    onTapChair(row, seat);
  };

  const cardOnly = plan == null && !picking && !starting;
  const noPlan = (wide: boolean) => (
    <NoPlan
      manages={manages}
      editable={editable}
      offline={offline}
      starting={starting}
      card={card}
      wide={wide}
      onStart={() => {
        setStarting(true);
        onTab('arrange');
      }}
      onLayouts={() => {
        pick.begin();
        setPicking(true);
      }}
    />
  );

  const room =
    plan == null ? (
      picking ? (
        <View
          style={styles.centred}
          onLayout={(e) =>
            setPreviewBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
          }
        >
          <LayoutPreview
            pick={pick}
            system={seating.measurementSystem}
            width={Math.max(0, previewBox.w - 2 * tokens.space3xl)}
            height={Math.max(0, previewBox.h - 2 * tokens.space3xl - LAYOUT_CAPTION)}
          />
        </View>
      ) : (
        noPlan(false)
      )
    ) : view === 'plan' ? (
      <RoomPlan
        plan={plan}
        rows={rows}
        lit={lit}
        arrange={arrange}
        builds={builds}
        adds={adds}
        editable={editable}
        picking={party != null}
        onTapPlace={tapPlace}
        onTapChair={tapChair}
        system={seating.measurementSystem}
        viewsEnd={viewsEnd}
        printStart={printStart}
        bar={barShown ? barBox : null}
        out={strip}
        onHold={setHeld}
        rings={presence.rings}
        choice={choice}
      />
    ) : view === 'tables' ? (
      <SeatingTables
        plan={plan}
        rows={rows}
        lit={lit}
        top={viewsTop}
        rings={presence.rings}
        held={party?.lead.seat ?? null}
        picking={party != null}
        onTap={onTapPlace}
        onTapChair={onTapChair}
      />
    ) : (
      list(presence.rings, viewsTop)
    );

  const viewSwitch = (
    <SeatingSegments
      items={[
        { key: 'plan', label: t('seating.floorPlan'), icon: 'map' },
        { key: 'tables', label: t('seating.tables'), icon: 'cards' },
        { key: 'list', label: t('seating.list'), icon: 'list' },
      ]}
      on={view}
      onPick={pickView}
      fit
      testID="seating.view"
    />
  );
  const printButton = <PrintButton raised onPress={onPrint} opener={printOpener} />;
  const barNow =
    arrange.placing != null ? (
      <PlacingBar
        shape={arrange.placing.shape}
        snap={arrange.snapOn}
        onCentre={arrange.placeCentre}
        onStop={arrange.stopPlacing}
      />
    ) : (
      bar
    );
  const inRoom = (
    <>
      {room}
      {plan != null && !strip && (
        <>
          <View
            style={styles.topLeft}
            onLayout={(e) => {
              setViewsEnd(e.nativeEvent.layout.x + e.nativeEvent.layout.width);
              laid('views', e);
            }}
            testID="seating.viewsBox"
          >
            {viewSwitch}
          </View>
          <View
            style={styles.topRight}
            onLayout={(e) => {
              setPrintStart(Math.floor(e.nativeEvent.layout.x));
              laid('print', e);
            }}
            testID="seating.printBox"
          >
            {printButton}
          </View>
        </>
      )}
      {peopleOpen && plan != null && presence.people.length > 0 && !presence.lost && (
        <SeatingPeopleList people={presence.people} onClose={() => setPeopleOpen(false)} />
      )}
      {barShown && !strip && (plan != null || ((starting || picking) && offline)) && (
        <View
          style={[styles.bars, { top: roomTopClear }]}
          onLayout={(e) => {
            const { x, y, width, height } = e.nativeEvent.layout;
            setBarBox({ top: y, bottom: y + height, right: x + width });
          }}
        >
          {barNow}
        </View>
      )}
      {plan != null && view === 'tables' && choice != null && (
        <ChoiceCard
          choice={choice}
          at={{
            left: tokens.spaceXl,
            top:
              !strip && bar != null && barBox != null
                ? barBox.bottom + tokens.spaceMd
                : roomTopClear,
            width: CHOICE_WIDTH,
            maxWidth: '90%',
          }}
        />
      )}
    </>
  );
  const controls = (
    <View style={styles.stripPinned}>
      <View
        style={styles.strip}
        onLayout={(e) => {
          stripHeight.current = pinned ? e.nativeEvent.layout.height : 0;
        }}
        testID="seating.strip"
      >
        <View onLayout={(e) => laid('views', e)} testID="seating.viewsBox">
          {viewSwitch}
        </View>
        <View onLayout={(e) => laid('print', e)} testID="seating.printBox">
          {printButton}
        </View>
      </View>
    </View>
  );
  const aboveDrawing = strip && (
    <>
      {view === 'plan' && <StripCaption plan={plan} system={seating.measurementSystem} />}
      {barShown && (
        <View style={styles.stripLine} testID="seating.stripBar">
          {barNow}
        </View>
      )}
    </>
  );
  const drawing = (
    <View
      style={plan == null || view !== 'plan' ? styles.drawing : undefined}
      testID="seating.drawing"
    >
      <ListColumnContext value={column}>{inRoom}</ListColumnContext>
    </View>
  );
  const roomArea = (frame: object, height?: object) => (
    <View
      style={[styles.room, frame, !strip && height]}
      onLayout={(e) => laid('room', e)}
      testID="seating.roomArea"
    >
      {!strip ? (
        inRoom
      ) : pinned ? (
        <ScrollView
          ref={columnScroll}
          style={styles.grow}
          stickyHeaderIndices={[0]}
          scrollEnabled={!held}
          keyboardShouldPersistTaps="handled"
          testID="seating.roomScroll"
        >
          {controls}
          <View
            ref={columnFirst}
            collapsable={false}
            style={styles.stripLine}
            onLayout={(e) => setSharePassed(e.nativeEvent.layout.height)}
            testID="seating.shareBox"
          >
            {share('phone')}
          </View>
          {aboveDrawing}
          {drawing}
        </ScrollView>
      ) : (
        <>
          {controls}
          {aboveDrawing}
          {drawing}
        </>
      )}
    </View>
  );

  const panelTabs = plan != null && (
    <ArrangeSwitch
      tabs={[
        { key: 'arrange', label: t('seating.arrangeTab') },
        { key: 'seat', label: t('seating.seatBlock') },
      ]}
      on={tab}
      onPick={(next) => {
        if (arrange.choose(null)) onTab(next);
      }}
    />
  );
  const layoutSection = (headAndName: ReactNode, colourField: ReactNode, buttons: ReactNode) => (
    <SeatingSidePanel
      testID="seating.sidePanel"
      dock={{ colourField, buttons, keyboardCover: keys.cover }}
    >
      <View style={styles.panelGap}>
        {panelTabs}
        {headAndName}
        {!sectionDocked && colourField}
        {!sectionDocked && buttons}
      </View>
    </SeatingSidePanel>
  );
  const panelBody =
    plan == null ? (
      picking ? (
        <LayoutsPanel
          pick={pick}
          system={seating.measurementSystem}
          upright={kind !== 'tabletLandscape'}
          offline={offline}
          onClose={() => setPicking(false)}
        />
      ) : starting ? (
        <StartForm
          event={event}
          seating={seating}
          off={offline}
          onStarted={(now) => {
            adopt(now);
            setStarting(false);
          }}
        />
      ) : null
    ) : tab === 'arrange' ? (
      <TypedDraftsContext value={arrange.drafts}>
        <SeatingArrangePanel
          key={arrange.chosen ?? 'room'}
          event={event}
          seating={seating}
          plan={plan}
          arrange={arrange}
          manages={manages}
          editable={editable}
          refused={refused}
          colleagues={presence.rings}
          onMark={onMark}
          onDeletePlan={() => setDeleting(true)}
          layoutSection={canDockSection ? layoutSection : undefined}
          manageSectionFocus={Platform.OS === 'android' && kind === 'tabletLandscape'}
        />
      </TypedDraftsContext>
    ) : (
      <SeatingTray
        plan={plan}
        open
        fixed
        filter={filter}
        picked={party?.lead.id ?? null}
        readOnly={!editable}
        onOpen={() => undefined}
        onFilter={onFilter}
        onPick={onPick}
      />
    );
  const panel = (
    <View style={styles.panelGap}>
      {panelTabs}
      {panelBody}
    </View>
  );

  const titleLook = kind === 'tabletLandscape' ? SIDE_TITLE : UPRIGHT_TITLE;
  const titleDraws = atAccessibilitySizes(fontScale) ? titleLook.steps : titleLook.size;
  const headTitle = (
    <BodyTitle
      size={titleDraws}
      line={titleLook.line}
      accessibilityRole="header"
      ref={titleRef}
      style={[styles.grow, titleLook.style]}
    >
      {t('eventNav.seating')}
    </BodyTitle>
  );
  const savesShown = plan != null && (editable || arrange.save !== 'saved');
  const headBeside = (
    <>
      {offlineAt != null && <OfflinePill words={offlineAt} />}
      {plan != null && offlineAt == null && (
        <SeatingPresence
          people={presence.people}
          lost={presence.lost}
          onMore={() => setPeopleOpen((was) => !was)}
        />
      )}
      {savesShown && <SaveLineView arrange={arrange} />}
    </>
  );
  const head = (
    <View
      style={[
        styles.head,
        kind === 'tabletLandscape' ? styles.sideHead : styles.uprightHead,
        seatingKeyboard.hideHeader && styles.hidden,
      ]}
      onLayout={kind === 'tabletLandscape' ? seatingKeyboard.measureHeader : undefined}
    >
      {paneAssistant == null ? (
        <>
          {headTitle}
          {headBeside}
          <PaneBell />
        </>
      ) : (
        <>
          <PaneTitleRow
            title={headTitle}
            words={t('eventNav.seating')}
            size={titleDraws}
            titleStyle={titleLook.style}
            beside={headBeside}
            gap={14}
            style={styles.grow}
            rowStyle={styles.headRow}
            testID="seating.titleRow"
          />
          {savesShown && <ReadOut words={saveWords(t, arrange.save)} />}
        </>
      )}
    </View>
  );

  const deleteAsk = (
    <Sheet
      open={deleting}
      onClose={() => setDeleting(false)}
      scrimLabel={t('seating.close')}
      opener={opener}
      testID="seating.ask"
    >
      {plan != null && (
        <DeletePlan
          plan={plan}
          offline={offline}
          onKeep={() => setDeleting(false)}
          onDelete={() => {
            setDeleting(false);
            arrange.write(() => api.deleteSeatingPlan(event.id), {
              deletes: () => true,
              done: () => {
                arrange.choose(null);
                arrange.setShows({ kind: 'room' });
              },
            });
          }}
        />
      )}
    </Sheet>
  );

  if (kind === 'tabletLandscape')
    return (
      <View
        ref={seatingFrame}
        onLayout={seatingKeyboard.measureFrame}
        style={[styles.grow, seatingKeyboard.cover > 0 && { paddingBottom: seatingKeyboard.cover }]}
      >
        {head}
        {summary != null && <View style={styles.sideSummary}>{summary}</View>}
        {!strip && <View style={seatingKeyboard.cover > 0 && styles.hidden}>{share('side')}</View>}
        <View onLayout={seatingKeyboard.measureBanner}>
          <SeatBanner />
        </View>
        <View style={styles.side}>
          {roomArea(styles.grow)}
          {!cardOnly && (
            <View ref={panelBox} style={styles.panel} onLayout={keys.measure}>
              {canDockSection ? (
                panelBody
              ) : Platform.OS === 'android' ? (
                <SeatingKeysPanel key={panelKey}>{panel}</SeatingKeysPanel>
              ) : (
                <SeatingSidePanel key={panelKey} testID="seating.sidePanel">
                  {panel}
                </SeatingSidePanel>
              )}
            </View>
          )}
        </View>
        {deleteAsk}
        {sheets(presence.rings)}
      </View>
    );

  return (
    <View style={[styles.grow, styles.upright]}>
      {head}
      {summary}
      {cardOnly ? (
        <View style={styles.uprightCard}>{noPlan(true)}</View>
      ) : pageScrolls ? (
        <ScrollView
          ref={columnScroll}
          style={styles.grow}
          contentContainerStyle={[styles.upright, { paddingBottom: barRoom }]}
          scrollEnabled={!held}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          onScroll={onPageScroll}
          scrollEventThrottle={16}
          testID="seating.pageScroll"
        >
          {plan != null && (
            <View
              ref={columnFirst}
              collapsable={false}
              style={styles.uprightCard}
              testID="seating.shareBox"
            >
              {share('upright')}
            </View>
          )}
          {roomArea(styles.uprightFrame, { height: uprightMost })}
          <RevealContext.Provider value={revealInPage}>
            <View
              style={styles.uprightPanel}
              onLayout={(e) => {
                panelTop.current = e.nativeEvent.layout.y;
              }}
            >
              {panel}
            </View>
          </RevealContext.Provider>
        </ScrollView>
      ) : (
        <>
          {plan != null && (
            <View style={styles.uprightCard}>{share('upright', setShareHeight)}</View>
          )}
          <View
            ref={roomBox}
            onLayout={() => roomBox.current?.measureInWindow((_, y) => setRoomTop(y))}
          >
            {roomArea(styles.uprightFrame, [
              { height: uprightMost },
              roomHeight != null && { height: roomHeight },
            ])}
          </View>
          <ScrollView
            ref={panelScroll}
            onScroll={onPanelScroll}
            scrollEventThrottle={16}
            style={styles.grow}
            contentContainerStyle={[
              styles.uprightPanel,
              { paddingBottom: UPRIGHT_PANEL_END + barRoom },
            ]}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            onContentSizeChange={(_, h) => setPanelNeed(h - UPRIGHT_PANEL_END - barRoom)}
          >
            <RevealContext.Provider value={revealInPanel}>{panel}</RevealContext.Provider>
          </ScrollView>
        </>
      )}
      {deleteAsk}
      {sheets(presence.rings)}
      <SeatBar
        bottom={Math.max(insets.bottom, tokens.spaceLg)}
        side={tokens.space5xl}
        measured={seatBar.measured}
      />
    </View>
  );
}

function captionWords(t: TFunction, plan: SeatingPlan, system: MeasurementSystem) {
  const side = (cm: number) => sideWords(t, dateLocale(), cm, system);
  const size = { width: side(plan.widthCm), roomLength: side(plan.lengthCm) };
  const name = plan.roomName;

  return name == null
    ? { line: t('seating.roomLineUnnamed', size), said: t('seating.roomGroupUnnamed', size) }
    : {
        line: t('seating.roomLine', { ...size, name }),
        said: t('seating.roomGroup', { ...size, name }),
      };
}

/** The caption in the room's column under the strip, where it covers nothing drawn (sc-212719). */
function StripCaption({ plan, system }: { plan: SeatingPlan; system: MeasurementSystem }) {
  const { t } = useTranslation();
  const { line, said } = captionWords(t, plan, system);

  return (
    <Text
      size={12.5}
      weight="semibold"
      accessible
      accessibilityRole="header"
      accessibilityLabel={said}
      style={[styles.secondary, styles.stripLine]}
      testID="seating.roomCaption"
    >
      {line}
    </Text>
  );
}

function RoomPlan({
  plan,
  rows,
  lit,
  arrange,
  builds,
  adds,
  editable,
  picking,
  onTapPlace,
  onTapChair,
  system,
  viewsEnd,
  printStart,
  bar,
  out,
  rings,
  choice,
  onHold,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  lit: readonly string[];
  arrange: ReturnType<typeof useSeatingArrange>;
  builds: boolean;
  adds: boolean;
  editable: boolean;
  picking: boolean;
  onTapPlace: (row: ListRow) => void;
  onTapChair: (row: ListRow, seat: number) => void;
  system: MeasurementSystem;
  viewsEnd: number;
  printStart: number;
  bar: RoomCaption['bar'];
  /** Add and the zoom go under the drawing, each with the room’s width to wrap in, where the views and Print leave it (sc-205642). */
  out: boolean;
  rings: Readonly<Record<string, readonly ColleagueRing[]>>;
  choice: RoomChoice | null;
  onHold: (held: boolean) => void;
}) {
  const { t } = useTranslation();
  const stopsTouch = useStopsTouch();
  const choiceRow = choice == null ? null : (rows.find((row) => row.id === choice.id) ?? null);
  const [captionSize, setCaptionSize] = useState<CaptionSize | null>(null);
  const captionRow = out ? null : captionOnRow(captionSize, viewsEnd, printStart);
  const rowHeight = captionRow?.h ?? null;
  const pad = useMemo(() => (out ? PAD_FRAME : padFor(rowHeight)), [out, rowHeight]);
  const caption: RoomCaption = {
    ...captionWords(t, plan, system),
    viewsEnd,
    printStart,
    size: captionSize,
    row: captionRow,
    bar,
  };
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<RoomView | null>(null);
  const [zoomWidth, setZoomWidth] = useState(0);
  const [addTop, setAddTop] = useState<number | null>(null);
  const [zoomTop, setZoomTop] = useState<number | null>(null);
  const [menuTop, setMenuTop] = useState<number | null>(null);
  const [mapTop, setMapTop] = useState<number | null>(null);
  const [menu, setMenu] = useAddMenu(!adds || !editable);
  const roomKey = `${plan.id}.${plan.widthCm}.${plan.lengthCm}`;
  const fitted = useRef<{ key: string; pad: Pad; view: RoomView } | null>(null);

  const captionMeasured = out || captionSize != null;

  useEffect(() => {
    if (box == null || !captionMeasured) return;
    const last = fitted.current;
    const unmoved = last != null && last.view === view;
    if (view != null && last?.key === roomKey && (last.pad === pad || !unmoved)) return;
    const next = fitRoom(box, plan, pad);
    fitted.current = { key: roomKey, pad, view: next };
    setView(next);
  }, [box, captionMeasured, roomKey, plan, view, pad]);

  const touch = useMemo(
    () => ({
      onTapItem: onTapPlace,
      onTapChair,
      onTapFloor: (at: [number, number]) => {
        if (arrange.placing != null) arrange.placeAt(at);
        else if (builds && !arrange.keepsForm()) arrange.choose(null);
      },
      onView: setView,
      onMoved: arrange.move,
      onResized: arrange.resize,
      onTurned: arrange.turn,
      onGone: arrange.gone,
    }),
    [onTapPlace, onTapChair, arrange, builds],
  );
  const pct = view == null ? null : percentOf(view.s);
  const map = box != null && view != null && pct != null && pct >= SMALL_MAP_FROM && (
    <SeatingMiniMap plan={plan} rows={rows} view={view} box={box} />
  );
  const footTops = (
    out ? [menu ? menuTop : null, map ? mapTop : null] : [adds ? addTop : null, zoomTop]
  ).filter((top) => top != null);

  const add = adds && (
    <>
      {arrange.placing != null && (
        <Pressable
          onPress={() => arrange.setAnother(!arrange.another)}
          style={[styles.pill, styles.another]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: arrange.another }}
          accessibilityLabel={t('seating.placeAnother')}
          testID="seating.another"
        >
          <View style={[styles.check, arrange.another && styles.checkOn]}>
            {arrange.another && (
              <Glyph name="tick" size={14} ink={tokens.colorInkOnDark} weight={3} />
            )}
          </View>
          <Text size={14} weight="semibold" accessible={false}>
            {t('seating.placeAnother')}
          </Text>
        </Pressable>
      )}
      <AddTools arrange={arrange} off={!editable} menu={menu} onMenu={setMenu} />
    </>
  );
  const addMenu = adds && menu && (
    <AddMenu
      system={system}
      out={out}
      onPick={(shape) => {
        if (arrange.startPlacing(shape)) setMenu(false);
      }}
    />
  );
  const zoom = box != null && view != null && pct != null && (
    <View
      style={styles.pill}
      onLayout={(e) => setZoomWidth(e.nativeEvent.layout.width)}
      focusable={stopsTouch}
      importantForAccessibility="no"
      testID="seating.zoom"
    >
      <RoundTool
        label={t('seating.zoomOut')}
        name="minus"
        onPress={() => setView(zoomStep(view, false, box))}
        testID="seating.zoomOut"
      />
      <Text
        size={14}
        weight="semibold"
        // TalkBack stops on the whole room when it holds words that are no stop of their own.
        accessible
        accessibilityLabel={t('seating.zoomIs', { share: pct / 100 })}
        style={[styles.pct, styles.figures]}
        testID="seating.zoomShare"
      >
        {t('seating.zoomShown', { share: pct / 100 })}
      </Text>
      <RoundTool
        label={t('seating.zoomIn')}
        name="plus"
        onPress={() => setView(zoomStep(view, true, box))}
        testID="seating.zoomIn"
      />
      <RoundTool
        label={t('seating.fit')}
        name="fit"
        onPress={() => {
          const next = fitRoom(box, plan, pad);
          fitted.current = { key: roomKey, pad, view: next };
          setView(next);
        }}
        testID="seating.fit"
      />
    </View>
  );
  const drawing = (
    <View
      style={out ? styles.drawing : StyleSheet.absoluteFill}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      testID="seating.plan"
    >
      {box != null && view != null && (
        <SeatingRoomSurface
          plan={plan}
          rows={rows}
          view={view}
          width={box.w}
          height={box.h}
          lit={lit}
          chosen={builds ? arrange.chosen : null}
          overlaps={arrange.overlaps}
          arranging={builds}
          picking={picking}
          grid={arrange.grid}
          system={system}
          touch={touch}
          footTops={footTops}
          caption={out ? null : caption}
          rings={rings}
          onHold={onHold}
        />
      )}
      {!out && box != null && (
        <SeatingCaptionSizer line={caption.line} width={box.w} onSize={setCaptionSize} />
      )}
      {!out && adds && (
        <View
          style={[styles.bottomLeft, { right: tokens.spaceXl + zoomWidth + tokens.spaceSm }]}
          onLayout={(e) => setAddTop(e.nativeEvent.layout.y)}
        >
          {addMenu}
          {add}
        </View>
      )}
      {!out && zoom && (
        <View style={styles.bottomRight} onLayout={(e) => setZoomTop(e.nativeEvent.layout.y)}>
          {map}
          {zoom}
        </View>
      )}
      {out && map && (
        <View style={styles.bottomRight} onLayout={(e) => setMapTop(e.nativeEvent.layout.y)}>
          {map}
        </View>
      )}
      {out && addMenu && (
        <View
          style={[styles.bottomLeft, styles.menuOut]}
          onLayout={(e) => setMenuTop(e.nativeEvent.layout.y)}
        >
          {addMenu}
        </View>
      )}
      {box != null && view != null && choice != null && choiceRow != null && (
        <ChoiceCard choice={choice} at={choiceBeside(choiceRow, view, box)} />
      )}
    </View>
  );
  if (!out) return drawing;

  return (
    <>
      {drawing}
      {(adds || zoom) && (
        <View style={styles.strip} testID="seating.foot">
          {add}
          {zoom}
        </View>
      )}
    </>
  );
}

/** Beside the table it is about, as the demo places it: under the table's middle, or under the whole table once a zoom draws it larger, kept inside the room (sc-187723). */
function choiceBeside(row: ListRow, view: RoomView, box: { w: number; h: number }) {
  const x = view.ox + row.item.one.xCm * view.s;
  const below = Math.max(
    view.oy + row.item.one.yCm * view.s + CHOICE_BELOW,
    view.oy + boxOf(row.item).y1 * view.s + tokens.spaceSm,
  );

  return {
    left: Math.max(
      tokens.spaceLg,
      Math.min(box.w - CHOICE_WIDTH - tokens.spaceLg, x - CHOICE_LEAD),
    ),
    top: Math.max(tokens.spaceLg, Math.min(box.h - CHOICE_ROOM, below)),
    width: CHOICE_WIDTH,
  };
}

/** One line that wraps, then Cancel and the confirming action, with no title and nothing dimmed behind it (sc-187723). */
function ChoiceCard({ choice, at }: { choice: RoomChoice; at: object }) {
  const { t } = useTranslation();
  const stopsTouch = useStopsTouch();

  return (
    <View
      style={[styles.choice, at]}
      focusable={stopsTouch}
      importantForAccessibility="no"
      testID="seating.choice"
    >
      <ReadOut
        words={choice.words}
        accessible
        accessibilityLabel={choice.words}
        testID="seating.choice.words"
      >
        <Text size={15} weight="semibold" style={styles.choiceText}>
          {choice.words}
        </Text>
      </ReadOut>
      <View style={styles.choicePair}>
        <Pill
          label={t('seating.cancel')}
          kind="secondary"
          full={false}
          height={tokens.sizeHit}
          onPress={choice.onCancel}
          testID="seating.choice.cancel"
        />
        <Pill
          label={choice.go}
          kind={choice.off ? 'off' : 'primary'}
          full={false}
          height={tokens.sizeHit}
          onPress={choice.onGo}
          testID="seating.choice.go"
        />
      </View>
    </View>
  );
}

/** Whether Add table's menu is open: it closes when Add goes, or goes off, and stays closed once Add is back. */
function useAddMenu(off: boolean): [boolean, (open: boolean) => void] {
  const [menu, setMenu] = useState(false);
  const [wasOff, setWasOff] = useState(off);
  if (off !== wasOff) {
    setWasOff(off);
    if (off) setMenu(false);
  }

  return [menu, setMenu];
}

function AddMenu({
  system,
  out,
  onPick,
}: {
  system: MeasurementSystem;
  out: boolean;
  onPick: (shape: TableShape) => void;
}) {
  const { t } = useTranslation();
  const addLine = (shape: TableShape) => {
    const made = TABLE_DEFAULTS[shape];

    return t('seating.addMenuLine', {
      shape: t(SHAPE_KEY[shape]),
      size: tableSizeText(t, dateLocale(), { shape, ...made }, system),
      seats: t(shape === 'cocktail' ? 'seating.placesCount' : 'seating.seatsCount', {
        count: made.seats,
      }),
    });
  };

  return (
    <View style={[styles.menu, out && styles.menuCapped]} testID="seating.addMenu">
      {ADD_SHAPES.map((shape) => (
        <Pressable
          key={shape}
          onPress={() => onPick(shape)}
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressedFill]}
          accessibilityRole="menuitem"
          accessibilityLabel={addLine(shape)}
          testID={`seating.add.${shape}`}
        >
          <BareShapeTile shape={shape} side={36} />
          <Text size={15} weight="semibold" accessible={false} style={styles.grow}>
            {addLine(shape)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function AddTools({
  arrange,
  off,
  menu,
  onMenu,
}: {
  arrange: ReturnType<typeof useSeatingArrange>;
  off: boolean;
  menu: boolean;
  onMenu: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const ink = off ? tokens.colorInkTertiary : tokens.colorInk;

  return (
    <View style={[styles.pill, styles.pillWraps]}>
      <Tool
        label={t('seating.addTable')}
        on={menu || arrange.placing != null}
        off={off}
        expanded={menu}
        onPress={() => onMenu(!menu)}
        testID="seating.addTable"
      >
        <SeatIcon name="plus" size={18} ink={ink} weight={2.2} />
      </Tool>
      <Tool label={t('seating.addRow')} off={off} onPress={arrange.addRow} testID="seating.addRow">
        <SeatIcon shape="row" size={18} ink={ink} weight={2.2} />
      </Tool>
      <Tool
        label={t('seating.addSeat')}
        off={off}
        onPress={arrange.addSeat}
        testID="seating.addSeat"
      >
        <SeatIcon shape="seat" size={18} ink={ink} weight={2.2} />
      </Tool>
    </View>
  );
}

function Tool({
  label,
  on = false,
  off = false,
  expanded,
  onPress,
  children,
  testID,
}: {
  label: string;
  on?: boolean;
  off?: boolean;
  expanded?: boolean;
  onPress: () => void;
  children: ReactNode;
  testID: string;
}) {
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={expanded == null ? { disabled: off } : { disabled: off, expanded }}
      accessibilityLabel={label}
      testID={testID}
    >
      {children}
      <Text
        size={14}
        weight="semibold"
        accessible={false}
        style={off ? styles.offInk : on ? styles.accent : undefined}
      >
        {label}
      </Text>
      {expanded != null && (
        <SeatIcon name="chevdown" size={15} ink={tokens.colorInkSecondary} weight={2.4} />
      )}
    </Pressable>
  );
}

function RoundTool({
  label,
  name,
  onPress,
  testID,
}: {
  label: string;
  name: 'minus' | 'plus' | 'fit';
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.roundTool, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <SeatIcon name={name} size={19} ink={tokens.colorInk} weight={2.2} />
    </Pressable>
  );
}

function PlacingBar({
  shape,
  snap,
  onCentre,
  onStop,
}: {
  shape: TableShape;
  snap: boolean;
  onCentre: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const words = t(snap ? `seating.placingTap.${shape}` : `seating.placingTapFree.${shape}`);

  return (
    <SeatingMessageBar look={[styles.bar, styles.barTint]} testID="seating.placing">
      <View
        style={styles.barMark}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="seating.placing.mark"
      >
        <Glyph name="info" size={17} ink={tokens.colorAccent} weight={2.2} />
      </View>
      <ReadOut
        words={words}
        accessible
        accessibilityLabel={words}
        style={styles.barWords}
        testID="seating.placing.words"
      >
        <Text size={14.5} weight="semibold">
          {words}
        </Text>
      </ReadOut>
      <View style={styles.barActions} testID="seating.placing.actions">
        <TextAction
          label={t('seating.placeCentre')}
          onPress={onCentre}
          testID="seating.placeCentre"
        />
        <TextAction
          label={t('seating.stopPlacing')}
          onPress={onStop}
          testID="seating.stopPlacing"
        />
      </View>
    </SeatingMessageBar>
  );
}

function saveWords(t: TFunction, save: ReturnType<typeof useSeatingArrange>['save']): string {
  return save === 'saving'
    ? t('seating.saving')
    : save === 'retrying'
      ? t('seating.retrying')
      : save === 'notSaved'
        ? t('seating.notSaved')
        : t('seating.saved');
}

function SaveLineView({ arrange }: { arrange: ReturnType<typeof useSeatingArrange> }) {
  const { t } = useTranslation();
  const { save } = arrange;
  const words = saveWords(t, save);
  const ink =
    save === 'retrying'
      ? tokens.colorAttention
      : save === 'notSaved'
        ? tokens.colorBroken
        : tokens.colorInkSecondary;

  return (
    <View style={styles.saveLine} testID="seating.save">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {save === 'saved' && <ShapeMark kind="yes" side={15} ink={tokens.colorAccent} />}
        {save === 'saving' && <TurningMark side={15} />}
        {save === 'retrying' && <Glyph name="alert" size={16} ink={ink} weight={2.2} />}
        {save === 'notSaved' && (
          <View style={styles.notSavedMark}>
            <Glyph name="x" size={10} ink={tokens.colorInkOnDark} weight={3.4} />
          </View>
        )}
      </View>
      <ReadOut words={words}>
        <Text size={13.5} weight="semibold" style={{ color: ink }}>
          {words}
        </Text>
      </ReadOut>
      {save === 'notSaved' && (
        <TextAction
          label={t('seating.tryAgain')}
          onPress={arrange.tryAgain}
          testID="seating.tryAgain"
        />
      )}
    </View>
  );
}

/** No plan yet: Start the plan, and Start from a layout beside it in glass (sc-158852). Offline both give their place to why (#154700). */
function NoPlan({
  manages,
  editable,
  offline,
  starting,
  card,
  wide,
  onStart,
  onLayouts,
}: {
  manages: boolean;
  editable: boolean;
  offline: boolean;
  starting: boolean;
  card: Shown | null;
  /** Upright the card spans the page under the title, with no room around it, as the demo draws it. */
  wide: boolean;
  onStart: () => void;
  onLayouts: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={wide ? undefined : styles.centred} testID="seating.noPlan">
      {starting ? (
        <Text size={15} weight="medium" style={[styles.secondary, styles.hint]}>
          {t('seating.appearsHere')}
        </Text>
      ) : (
        <View style={wide ? undefined : styles.noPlan}>
          <SummaryCard
            height={200}
            backdrop={card == null ? undefined : <CardBackdrop event={card} />}
          >
            <CardSays text={t('seating.noPlan')} heading />
            {manages && <OnCard text={t('seating.noPlanLine')} />}
            {manages && offline && (
              <ReadOut words={t('seating.changesNeedConnection')} testID="seating.noPlan.offline">
                <OnCard text={t('seating.changesNeedConnection')} strong />
              </ReadOut>
            )}
            {editable && (
              <View style={styles.steps}>
                <StepButton
                  label={t('seating.startPlan')}
                  onPress={onStart}
                  testID="seating.startPlan"
                />
                <GlassStep
                  label={t('seating.layouts.startFrom')}
                  onPress={onLayouts}
                  testID="seating.startFromLayout"
                />
              </View>
            )}
          </SummaryCard>
        </View>
      )}
    </View>
  );
}

function StartForm({
  event,
  seating,
  off,
  onStarted,
}: {
  event: OrganisationEvent;
  seating: Seating;
  off: boolean;
  onStarted: (seating: Seating) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const system = seating.measurementSystem;
  const [name, setName] = useState('');
  const [width, setWidth] = useState('');
  const [length, setLength] = useState('');
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const mUnit = system === 'us' ? undefined : metricUnit(locale, 'meter');
  const said = (key: 'width' | 'length', typed: string): number | null => {
    const reading = readField('room', typed, system, locale);
    if (reading.kind === 'cm') return reading.cm;
    const words =
      reading.kind === 'blank'
        ? t(key === 'width' ? 'seating.enterWidth' : 'seating.enterLength')
        : reading.kind === 'outOfRange'
          ? t('seating.roomRange', {
              min: sideWords(t, locale, 200, system),
              max: sideWords(t, locale, 50_000, system),
            })
          : t(system === 'us' ? 'seating.usHint' : 'seating.lengthLikeMetric');
    setRefused((was) => ({ ...was, [key]: words }));
    return null;
  };
  const start = () => {
    setRefused({});
    const w = said('width', width);
    const l = said('length', length);
    if (w == null || l == null) return;
    setBusy(true);
    api
      .startSeatingPlan(event.id, {
        widthCm: w,
        lengthCm: l,
        ...(name.trim() === '' ? {} : { roomName: name.trim() }),
      })
      .then(onStarted, () => setRefused({ form: t('seating.notSaved') }))
      .finally(() => setBusy(false));
  };

  return (
    <View style={styles.panelGap} testID="seating.start">
      <Text size={17} weight="bold" accessibilityRole="header">
        {t('seating.startPlan')}
      </Text>
      <Field label={t('seating.roomName')} pill={t('seating.optional')}>
        <TextField
          value={name}
          onChangeText={setName}
          editable={!off}
          style={off && styles.offInk}
          accessibilityLabel={t('seating.roomName')}
          testID="seating.start.name"
        />
      </Field>
      <View style={styles.two}>
        <View style={styles.half}>
          <Field label={t('seating.width')} error={refused.width} errorAttempt={refused}>
            <UnitField
              value={width}
              unit={mUnit}
              wrong={refused.width != null}
              keyboardType="numbers-and-punctuation"
              placeholder={fieldText(t, locale, 'room', 2400, system)}
              onChangeText={setWidth}
              editable={!off}
              style={off && styles.offInk}
              accessibilityLabel={t('seating.width')}
              testID="seating.start.width"
            />
          </Field>
        </View>
        <View style={styles.half}>
          <Field label={t('seating.length')} error={refused.length} errorAttempt={refused}>
            <UnitField
              value={length}
              unit={mUnit}
              wrong={refused.length != null}
              keyboardType="numbers-and-punctuation"
              placeholder={fieldText(t, locale, 'room', 1800, system)}
              onChangeText={setLength}
              editable={!off}
              style={off && styles.offInk}
              accessibilityLabel={t('seating.length')}
              testID="seating.start.length"
            />
          </Field>
        </View>
      </View>
      {system === 'us' && (
        <Text size={13} weight="medium" style={styles.secondary}>
          {t('seating.usHint')}
        </Text>
      )}
      {refused.form != null && (
        <Text size={14} weight="semibold" style={styles.attention}>
          {refused.form}
        </Text>
      )}
      <Pill
        label={t('seating.startPlan')}
        full={false}
        height={48}
        busy={busy}
        kind={off ? 'off' : 'primary'}
        onPress={start}
        testID="seating.start.go"
      />
    </View>
  );
}

function DeletePlan({
  plan,
  offline,
  onKeep,
  onDelete,
}: {
  plan: SeatingPlan;
  offline: boolean;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const seated = plan.guests.filter((guest) => guest.seat != null).length;

  return (
    <View style={styles.ask}>
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('seating.deletePlanAsk')}
      </Text>
      <Text size={15} weight="medium">
        {seated === 0
          ? t('seating.deletePlanNobody')
          : t('seating.deletePlanSeated', { count: seated })}
      </Text>
      {offline && <OfflineNote />}
      <View style={styles.actions}>
        <TextAction label={t('seating.keepPlan')} onPress={onKeep} testID="seating.ask.keep" />
        {!offline && (
          <TextAction
            label={t('seating.deletePlan')}
            removes
            onPress={onDelete}
            testID="seating.ask.confirm"
          />
        )}
      </View>
    </View>
  );
}

/** Beside the title on a tablet while offline, where who is here and Saved sit online (sc-5034). */
function OfflinePill({ words }: { words: string }) {
  return (
    <View style={styles.offline} testID="seating.offline">
      <SeatIcon name="cloudoff" size={16} ink={tokens.colorInkSecondary} />
      <Text size={13.5} weight="semibold">
        {words}
      </Text>
    </View>
  );
}

const SIDE_TITLE = { size: 24, steps: 30, line: undefined, style: { letterSpacing: 24 * -0.02 } };
const UPRIGHT_TITLE = { size: 30, steps: 30, line: 34 / 30, style: { letterSpacing: 30 * -0.02 } };

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttention },
  accent: { color: tokens.colorAccent },
  offInk: { color: tokens.colorInkTertiary },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  pressedFill: { backgroundColor: tokens.colorInset },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  head: {
    minHeight: 64,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: tokens.space3xl,
    paddingVertical: tokens.spaceSm,
  },
  sideHead: {
    rowGap: tokens.spaceSm,
    paddingRight: tokens.spaceXl,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  sideSummary: {
    paddingVertical: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  uprightHead: { minHeight: 52, gap: tokens.spaceLg, paddingVertical: 0 },
  hidden: { display: 'none' },
  side: { flex: 1, flexDirection: 'row' },
  room: { backgroundColor: tokens.colorInset, overflow: 'hidden' },
  panel: {
    width: PANEL_WIDTH,
    flexGrow: 0,
    borderLeftWidth: 1,
    borderLeftColor: tokens.colorBorder,
  },
  panelGap: { gap: 14 },
  upright: { gap: UPRIGHT_GAP },
  stripPinned: { backgroundColor: tokens.colorInset },
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
    padding: tokens.spaceXl,
  },
  stripLine: { paddingHorizontal: tokens.spaceXl, paddingBottom: tokens.spaceSm },
  drawing: { height: DRAWING_HEIGHT, overflow: 'hidden' },
  uprightFrame: { marginHorizontal: tokens.space3xl, borderRadius: tokens.spaceXxl },
  uprightCard: { paddingHorizontal: tokens.space3xl },
  uprightPanel: { paddingHorizontal: tokens.space3xl, paddingBottom: UPRIGHT_PANEL_END },
  topLeft: { position: 'absolute', left: tokens.spaceXl, top: tokens.spaceXl },
  topRight: { position: 'absolute', right: tokens.spaceXl, top: tokens.spaceXl },
  offline: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 18,
    backgroundColor: tokens.colorNeutralFill,
  },
  bars: { position: 'absolute', left: tokens.spaceXl, right: tokens.spaceXl, maxWidth: 520 },
  bottomLeft: {
    position: 'absolute',
    left: tokens.spaceXl,
    bottom: tokens.spaceXl,
    gap: tokens.spaceSm,
    alignItems: 'flex-start',
  },
  bottomRight: {
    position: 'absolute',
    right: tokens.spaceXl,
    bottom: tokens.spaceXl,
    gap: tokens.spaceSm,
    alignItems: 'flex-end',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceHair,
    padding: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  pillWraps: { flexWrap: 'wrap', flexShrink: 1 },
  another: { minHeight: 52, paddingHorizontal: tokens.spaceMd, gap: tokens.spaceSm },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: tokens.colorAccent, borderColor: tokens.colorAccent },
  tool: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 24,
  },
  toolOn: { backgroundColor: tokens.colorAccentTint },
  roundTool: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pct: { minWidth: 52, textAlign: 'center' },
  menu: {
    width: 380,
    padding: tokens.spaceXs,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: 8,
  },
  menuCapped: { maxWidth: '100%' },
  menuOut: { width: 380, maxWidth: '90%' },
  menuRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceLg,
  },
  bar: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.spaceXl,
  },
  barTint: { backgroundColor: tokens.colorAccentTint },
  barMark: { width: BAR_MARK, alignItems: 'center' },
  barWords: { flex: 1, minWidth: BAR_WORDS_WRAP_WIDTH },
  barActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  saveLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  notSavedMark: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: tokens.colorBroken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centred: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: tokens.space3xl },
  noPlan: { width: 420, maxWidth: '100%' },
  steps: {
    marginTop: 'auto',
    paddingTop: tokens.spaceXs,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  hint: { maxWidth: 300, textAlign: 'center', lineHeight: 15 * 1.45 },
  two: { flexDirection: 'row', gap: tokens.spaceMd },
  half: { flex: 1, minWidth: 0 },
  ask: { gap: tokens.spaceLg, padding: tokens.spaceXxl },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXl },
  choice: {
    position: 'absolute',
    padding: tokens.spaceXl,
    gap: tokens.spaceMd,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: 8,
  },
  choiceText: { lineHeight: 15 * 1.4 },
  choicePair: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
});
