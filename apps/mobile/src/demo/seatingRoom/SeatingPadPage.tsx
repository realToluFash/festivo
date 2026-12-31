import type { SeatingPlan } from '@soirely/api-client';
import { floorItems } from '@soirely/domain';
import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { useShell, useShellLayout } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { snapper, tappedAt } from '../../kit/seatingArrange.ts';
import type { Point, RoomView, Size } from '../../kit/seatingRoom.ts';
import { Behind } from '../Behind.tsx';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useKeysAtFoot } from '../writeToGuests/WriteLayer.tsx';
import { SeatingPadCurrent } from './SeatingPadCurrent.tsx';
import { type Pad, type Step, busy } from './seatingPad.ts';
import { type PadPress, padBarOf } from './seatingPadBar.ts';
import { SeatingPadBar } from './SeatingPadBar.tsx';
import {
  type Bounds,
  UNDER_BAR,
  besideCard,
  besideChair,
  besideTable,
  boundsOf,
  underChair,
  underRow,
} from './seatingPadBeside.ts';
import { ChairPopover } from './SeatingPadChair.tsx';
import {
  EmptyRoom,
  NoPlanHere,
  NotLoaded,
  PlanNotice,
  RoomLoading,
  RoomToCome,
} from './SeatingPadEmpty.tsx';
import { chairAt, itemBox } from './seatingPadFrame.ts';
import { SeatingPadFrame } from './SeatingPadFrame.tsx';
import { CarriedGuest } from './SeatingPadGuestRows.tsx';
import { SeatingPadGuests } from './SeatingPadGuests.tsx';
import { ItemPopover } from './SeatingPadItem.tsx';
import { SeatingPadList, type Shares } from './SeatingPadList.tsx';
import { AddMenu, FilterMenu, KeyCard } from './SeatingPadMenus.tsx';
import { SeatingPadRoom } from './SeatingPadRoom.tsx';
import { DeleteAsk, SettingsSheet } from './SeatingPadSettings.tsx';
import type { PadStart } from './seatingPadStates.ts';
import { SeatingPadTables } from './SeatingPadTables.tsx';
import {
  CornerStatus,
  CountPill,
  MiniMap,
  RoomChip,
  ToolBar,
  ZoomBar,
  showsMap,
} from './SeatingPadTools.tsx';
import { usePadGrown } from './SeatingPadWords.tsx';
import { SwapAsk } from './SeatingRoomAsk.tsx';
import { hereIn, pickedIn } from './seatingRoomFlow.ts';
import { SeatingPadHere, draggedFrom } from './SeatingPadHere.tsx';
import { countsOf } from './seatingRoomRules.ts';
import { rowOf } from './seatingRoomRows.ts';
import {
  PANEL,
  TRAY,
  WHOLE,
  areaOf,
  hitAt,
  sightOf,
  stepped,
  viewFor,
} from './seatingRoomSight.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { StartSheet } from './SeatingRoomStart.tsx';
import { type Sizes, sizesIn } from './seatingRoomWords.ts';
import { useGuestDrag } from './useGuestDrag.ts';
import { useBoxOn, useBoxes, useFocusBack, useOpeners, useStartsOver } from './usePadPlaces.ts';
import { useSeatingPad } from './useSeatingPad.ts';

const PANEL_EDGE = 12;
const EDGE = 16;
const BETWEEN = 4;
const DOCKED = 420;
const FOOT = 20;
const MENU_TOP = 80;
const LIST_POPOVER = 296;
const OVER_ZOOM = 80;
const [UNDER_LIST, OVER_BAR] = [40, 104];
const OVER_TRAY = 12;
const TRAY_CORNER = 28;
/** Upright, the seats of this many people leave more of the room in sight than everyone without one does. */
const [SHORT_FOR, SHORT_TRAY] = [2, 300];
const SHORT_HERE = 8;
/** Upright, a line over the room ends before the count beside it. */
const BESIDE_COUNT = 208;
const LINE_ENDS = 8;
const BESIDE_ZOOM = { gap: 12, widest: 470 } as const;
/** At the whole room, the last chair of a table under the bar's middle would be behind it. */
const ASIDE = 56;

const UPRIGHT = {
  columns: 2,
  sides: 24,
  top: 148,
  shares: [23, 19, 13, 45] satisfies Shares,
} as const;
const ACROSS = {
  columns: 3,
  sides: 32,
  top: 80,
  shares: [28, 20, 14, 38] satisfies Shares,
} as const;

export function SeatingPadPage({ state }: { state: string | undefined }) {
  const speech = useSpeech();
  const { tell } = useShell();
  const { start, pad, act } = useSeatingPad(state, speech);
  const { floor, settings, ask, open } = pad;
  const { plan, sheet, swap, short, picked, chair, tray } = floor;
  const reviewing = sheet?.kind === 'current';
  const sizes = useMemo(() => sizesIn(speech, floor.system), [speech, floor.system]);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const starting = sheet?.kind === 'start' ? sheet : null;
  const asks = ask != null || swap != null;
  const covered = starting != null || settings != null || asks;
  const saving = busy(pad);

  useSystemBack(
    covered ||
      open != null ||
      pad.placing != null ||
      short != null ||
      picked != null ||
      reviewing ||
      tray,
    () => {
      if (swap != null) act({ act: 'keep' });
      else if (ask != null) act({ pad: 'ask', ask: null });
      else if (starting != null) act({ act: 'close' });
      else if (settings?.section != null) act({ pad: 'section', form: null });
      else if (settings != null) act({ pad: 'settings', draft: null });
      else if (open != null) act({ pad: 'shut' });
      else if (pad.placing != null) act({ pad: 'stopPlacing' });
      else if (short != null || picked != null || chair != null) act({ act: 'cancel' });
      else if (reviewing) act({ act: 'close' });
      else act({ act: 'tray', open: false });
    },
  );

  return (
    <View style={styles.fill}>
      <Behind covered={covered} style={styles.fill}>
        <SeatingPadFrame onElse={onElse}>
          <Canvas start={start} pad={pad} sizes={sizes} act={act} />
        </SeatingPadFrame>
      </Behind>
      {starting != null && (
        <StartSheet start={start.start} floor={floor} sheet={starting} sizes={sizes} act={act} />
      )}
      {settings != null && plan != null && (
        <SettingsSheet
          pad={pad}
          plan={plan}
          settings={settings}
          sizes={sizes}
          presetsOpen={start.start.presetsOpen}
          act={act}
        />
      )}
      {swap != null && plan != null && (
        <SwapAsk
          plan={plan}
          {...swap}
          busy={saving || !floor.online}
          saving={saving}
          onSwap={() => act({ act: 'swap' })}
          onKeep={() => act({ act: 'keep' })}
        />
      )}
      {plan != null && <DeleteAsk pad={pad} plan={plan} act={act} />}
    </View>
  );
}

interface CanvasProps {
  start: PadStart;
  pad: Pad;
  sizes: Sizes;
  act: (step: Step) => void;
}

/** All that is left under the page's top bar, measured before anything is placed on it. */
function Canvas(props: CanvasProps) {
  const { pad, act } = props;
  const { floor } = pad;
  const { reading, plan, sheet } = floor;
  const upright = useShellLayout() === 'portrait';
  const [size, setSize] = useState<Size | null>(null);
  const box = useRef<ViewInstance>(null);
  const docked = !upright && sheet?.kind === 'start' ? DOCKED : 0;

  return (
    <GestureHandlerRootView style={styles.fill}>
      <View
        ref={box}
        collapsable={false}
        style={styles.canvas}
        onLayout={({ nativeEvent: { layout } }) =>
          setSize((now) =>
            now?.w === layout.width && now.h === layout.height
              ? now
              : { w: layout.width, h: layout.height },
          )
        }
        testID="demo.seatingPad"
      >
        {size != null &&
          (reading === 'failed' ? (
            <NotLoaded act={act} />
          ) : reading === 'loading' ? (
            plan != null && (
              <RoomLoading
                plan={plan}
                view={viewFor(WHOLE, plan, areaOf(size, upright, false))}
                upright={upright}
              />
            )
          ) : plan != null ? (
            <PlanCanvas {...props} plan={plan} size={size} box={box} upright={upright} />
          ) : sheet?.kind === 'start' ? (
            <RoomToCome right={docked} />
          ) : (
            <NoPlanHere starts={floor.may.manageSeating} upright={upright} act={act} />
          ))}
      </View>
    </GestureHandlerRootView>
  );
}

interface PlanProps extends CanvasProps {
  plan: SeatingPlan;
  size: Size;
  box: RefObject<ViewInstance | null>;
  upright: boolean;
}

function PlanCanvas({ start, pad, plan, size, box, upright, sizes, act }: PlanProps) {
  const speech = useSpeech();
  const scale = useTextScale();
  const { floor, view: seen, open, chosen, placing, sight, settings } = pad;
  const { may, online, tray, said } = floor;
  const grown = usePadGrown();
  const guests = tray && seen === 'room';
  const current = floor.sheet?.kind === 'current' ? floor.sheet : null;
  const here = useMemo(() => (seen === 'room' ? hereIn(floor) : []), [seen, floor]);
  /** Here now by itself has the guests' place, and leaves the rest of the page as it is with nothing beside the room. */
  const alone = here.length > 0 && !guests && current == null;
  const beside = guests || here.length > 0 || current != null;
  const short = alone
    ? here.length <= SHORT_HERE
    : !guests && current != null && current.people.length <= SHORT_FOR;
  const under = short && !grown ? SHORT_TRAY : TRAY;
  const panel = beside && !upright ? PANEL + PANEL_EDGE : 0;
  const area = useMemo(() => areaOf(size, upright, beside, under), [size, upright, beside, under]);
  const view = useMemo(() => viewFor(sight, plan, area), [sight, plan, area]);
  const items = useMemo(() => floorItems(plan), [plan]);
  const counts = useMemo(() => countsOf(plan), [plan]);
  const [moving, setMoving] = useState(false);
  const [countWide, setCountWide] = useState(0);
  const [zoomWide, setZoomWide] = useState(0);
  const saving = busy(pad);
  const keys = useKeysAtFoot();
  const raisedForm = grown && !upright && keys > 0;
  /** Between the bar and the keyboard is no room for a form this large, so it stands over the bar. */
  const bounds = boundsOf(
    size,
    panel,
    raisedForm ? keys - 2 * PANEL_EDGE : keys,
    raisedForm ? PANEL_EDGE : undefined,
  );
  /** The guests' own search is the only field open: every other one is in a popover or a form over them. */
  const typing = guests && open == null && settings == null ? keys : 0;
  const raised = !upright && typing > 0;
  const openers = useOpeners();
  const { add, filter, key, count, settings: roomChip } = openers;
  const { boxes, hold } = useBoxes();
  const target = useBoxOn(box, size, seen === 'room' ? null : chosen, (id) =>
    boxes.current.get(id),
  );
  const menu = open?.kind === 'add' || open?.kind === 'filter' ? open.kind : null;
  const menuAt = useBoxOn(box, size, menu, (kind) => (kind === 'add' ? add : filter).current);
  const row = chosen == null ? null : rowOf(plan, chosen);
  const overTray = upright && beside ? under + OVER_TRAY : 0;
  const zoomAt = overTray > 0 ? overTray : FOOT;
  const overZoom = overTray > 0 ? overTray : OVER_ZOOM;
  const whole = sight.kind === 'fit';

  const overPanel = ({ x, y }: Point) =>
    beside &&
    (upright ? y > size.h - under - typing : x > size.w - panel && (raised || y > UNDER_BAR));
  const { drag, carried, measure } = useGuestDrag({
    starts: start.carried,
    hitAt: (x, y) => (overPanel({ x, y }) ? null : hitAt(plan, items, view, { x, y })),
    onDrop: (id, on) => act({ pad: 'drop', on, ...draggedFrom(id) }),
  });
  const lifts = carried == null ? null : draggedFrom(carried.guestId);
  const lifted =
    lifts == null ? null : pickedIn({ ...floor, picked: lifts.guestId, fromHere: lifts.here });
  useLayoutEffect(() => measure(box), [measure, box, size]);
  useStartsOver(start, plan, view, drag.at);
  useFocusBack(pad, openers, boxes);

  const room = upright ? size.w - EDGE - BESIDE_COUNT - LINE_ENDS : area.across - 2 * PANEL_EDGE;
  const bar = useMemo(() => padBarOf(speech, pad, { room, scale }), [speech, pad, room, scale]);
  const aside = !upright && !beside && said?.kind === 'undone' ? ASIDE : 0;
  const onPress = (press: PadPress) => {
    if (press === 'review') putKeysAway();
    if (press === 'just') act({ act: 'seatJust', placeId: null });
    else if (press === 'centre') act({ pad: 'putAt', at: null });
    else if (press === 'stop') act({ pad: 'stopPlacing' });
    else act({ act: press });
  };
  const onView = useCallback(
    (next: RoomView) => act({ pad: 'sight', sight: sightOf(next, area) }),
    [act, area],
  );
  const roomChipAt = (across: number, bottom: number) => (
    <RoomChip
      ref={roomChip}
      plan={plan}
      sizes={sizes}
      opens={may.manageSeating}
      beside={EDGE + zoomWide + BESIDE_ZOOM.gap}
      across={across}
      bottom={bottom}
      onPress={() =>
        act({
          pad: 'settings',
          draft: {
            name: plan.roomName ?? '',
            width: sizes.written(plan.widthCm),
            length: sizes.written(plan.lengthCm),
          },
        })
      }
    />
  );
  const shut = () => act({ pad: 'shut' });
  const empty = items.length === 0;
  const status = !online ? 'offline' : !may.manageSeating ? 'viewOnly' : null;
  const looks = {
    ...(upright ? UPRIGHT : ACROSS),
    under: bar == null && status == null ? UNDER_LIST : OVER_BAR,
  };
  const underBar = ({ w }: Size) =>
    menuAt == null
      ? null
      : {
          left: Math.max(PANEL_EDGE, Math.min(menuAt.left, size.w - w - PANEL_EDGE)),
          top: MENU_TOP,
          most: bounds.bottom - MENU_TOP,
        };

  return (
    <View
      style={styles.fill}
      onTouchStart={() => {
        if (start.carried != null) drag.onLost();
      }}
    >
      {seen === 'room' && (
        <SeatingPadRoom
          pad={pad}
          plan={plan}
          view={view}
          size={size}
          over={carried?.over ?? null}
          hold={hold}
          act={act}
          onView={onView}
          onMoving={setMoving}
          onFloor={([x, y]) => {
            if (placing == null) act({ pad: 'tapFloor' });
            else {
              const { xCm, yCm } = tappedAt(plan, placing, [x, y], snapper(floor.system, pad.snap));
              act({ pad: 'putAt', at: [xCm, yCm] });
            }
          }}
        />
      )}
      {seen === 'tables' && !empty && (
        <SeatingPadTables pad={pad} plan={plan} {...looks} hold={hold} act={act} />
      )}
      {seen === 'list' && !empty && (
        <SeatingPadList
          pad={pad}
          plan={plan}
          {...looks}
          startsAtEnd={start.endOfList}
          hold={hold}
          act={act}
        />
      )}
      {empty && placing == null && (
        <EmptyRoom adds={may.manageSeating} right={panel} bottom={upright && beside ? under : 0} />
      )}
      {seen !== 'room' && (
        <View style={[styles.fade, underBars(looks.top - 4)]} pointerEvents="none" />
      )}
      {open != null && (seen !== 'room' || open.kind !== 'item') && open.kind !== 'chair' && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={shut}
          accessible={false}
          focusable={false}
          testID="demo.seatingPad.outside"
        />
      )}

      <ToolBar
        pad={pad}
        room={size.w - 2 * EDGE - (raised ? panel + BETWEEN : upright ? 0 : countWide + BETWEEN)}
        upright={upright}
        raised={raised}
        act={act}
        addRef={add}
        filterRef={filter}
      />
      <CountPill
        ref={count}
        coming={counts.withoutSeat}
        open={guests && current == null}
        onPress={() => act({ act: 'tray', open: !guests || current != null })}
        onWide={setCountWide}
        style={{ right: EDGE, top: upright ? 84 : FOOT }}
      />
      {seen === 'room' && (
        <>
          {!(upright && current != null) && (
            <ZoomBar
              view={view}
              keyOpen={open?.kind === 'key'}
              onStep={(up) => act({ pad: 'sight', sight: stepped(view, up, area) })}
              onFit={() => act({ pad: 'sight', sight: WHOLE })}
              onKey={() => act({ pad: 'toggle', what: 'key' })}
              onWide={setZoomWide}
              bottom={zoomAt}
              keyRef={key}
            />
          )}
          {alone && whole && bar?.at !== 'foot' && status == null && (
            <View style={[StyleSheet.absoluteFill, { right: panel }]} pointerEvents="box-none">
              {roomChipAt(size.w - panel, zoomAt)}
            </View>
          )}
          {!beside && whole && roomChipAt(size.w, FOOT)}
          {!beside && status == null && <CornerStatus saving={saving} over={!whole} bottom={24} />}
          {!beside && showsMap(view) && (
            <MiniMap plan={plan} view={view} size={size} bottom={OVER_ZOOM - 4} />
          )}
        </>
      )}
      {status != null && bar?.at !== 'foot' && !(status === 'viewOnly' && guests) && (
        <PlanNotice kind={status} bottom={seen === 'room' ? overZoom : FOOT} upright={upright} />
      )}
      {guests && (
        <SeatingPadGuests
          pad={pad}
          plan={plan}
          here={here}
          act={act}
          drag={drag}
          carriedId={carried?.guestId ?? null}
          upright={upright}
          keys={upright ? typing : Math.max(0, typing - PANEL_EDGE)}
          opensAtEnd={start.start.opensAt === 'end'}
          searches={start.start.typing === 'search'}
          covered={current != null}
          style={
            upright
              ? [styles.tray, { height: TRAY + TRAY_CORNER + typing }]
              : [styles.panel, raised && styles.raised]
          }
        />
      )}
      {alone && (
        <SeatingPadHere
          pad={pad}
          plan={plan}
          guests={here}
          act={act}
          drag={drag}
          carriedId={carried?.guestId ?? null}
          upright={upright}
          tall={under}
          style={upright ? [styles.tray, { height: under + TRAY_CORNER }] : styles.panel}
        />
      )}
      {current != null && (
        <SeatingPadCurrent
          plan={plan}
          people={current.people}
          upright={upright}
          tall={under}
          style={upright ? [styles.tray, { height: under + TRAY_CORNER }] : styles.panel}
          act={act}
        />
      )}
      {bar != null && (
        <SeatingPadBar
          key={`${floor.asked}.${bar.words}`}
          bar={bar}
          busy={saving || !online}
          saving={saving}
          style={
            bar.at === 'top'
              ? upright
                ? { left: EDGE, right: BESIDE_COUNT, top: 84, alignItems: 'flex-start' }
                : {
                    left: 2 * aside,
                    right: panel === 0 ? 0 : panel + PANEL_EDGE,
                    top: panel === 0 ? 92 : 90,
                    alignItems: 'center',
                  }
              : overTray > 0
                ? {
                    left: Math.max(
                      EDGE + zoomWide + BESIDE_ZOOM.gap,
                      size.w - EDGE - BESIDE_ZOOM.widest,
                    ),
                    right: EDGE,
                    bottom: overTray + typing,
                    alignItems: 'flex-end',
                  }
                : {
                    left: EDGE,
                    right: EDGE + panel,
                    bottom: seen === 'room' ? overZoom : FOOT,
                    alignItems: 'flex-start',
                  }
          }
          onPress={onPress}
          onGone={() => act({ act: 'heard' })}
        />
      )}

      {open?.kind === 'add' && <AddMenu pad={pad} place={underBar} act={act} />}
      {open?.kind === 'filter' && <FilterMenu pad={pad} plan={plan} place={underBar} act={act} />}
      {open?.kind === 'key' && (
        <KeyCard
          plan={plan}
          place={({ h }) => ({
            left: 16,
            top: Math.max(PANEL_EDGE, size.h - overZoom + 4 - h),
            most: size.h - overZoom,
          })}
          act={act}
        />
      )}
      {open?.kind === 'item' && row != null && settings == null && (
        <ItemPopover
          pad={pad}
          plan={plan}
          row={row}
          open={open}
          waits={moving}
          place={(popover) =>
            seen === 'room'
              ? besideTable(itemBox(row.item, view), popover, bounds, upright)
              : target == null
                ? null
                : seen === 'tables'
                  ? besideCard(target, popover, bounds)
                  : underRow(target, LIST_POPOVER, popover, bounds)
          }
          act={act}
        />
      )}
      {open?.kind === 'chair' && (
        <OpenChair
          pad={pad}
          plan={plan}
          view={view}
          waits={moving}
          bounds={bounds}
          chair={open.chair}
          act={act}
        />
      )}
      {lifted != null && <CarriedGuest party={lifted} drag={drag} across={size.w} />}
    </View>
  );
}

function OpenChair({
  pad,
  plan,
  view,
  waits,
  bounds,
  chair,
  act,
}: {
  pad: Pad;
  plan: SeatingPlan;
  view: RoomView;
  waits: boolean;
  bounds: Bounds;
  chair: { kind: 'table' | 'row' | 'seat'; id: string; seat: number };
  act: (step: Step) => void;
}) {
  const row = rowOf(plan, chair.id);
  if (row == null) return null;
  const held = plan.guests.some(
    ({ seat, fullName }) => seat?.id === chair.id && seat.seat === chair.seat && fullName == null,
  );

  return (
    <ChairPopover
      key={`${chair.id}.${chair.seat}`}
      pad={pad}
      plan={plan}
      row={row}
      chair={chair}
      waits={waits}
      place={(popover) => {
        const at = chairAt(row.item, view, chair.seat);
        if (at == null) return null;

        return held
          ? underChair(at, popover, bounds)
          : besideChair(at, at.outward, popover, bounds);
      }}
      act={act}
    />
  );
}

/** A list goes out of sight before it is under the bar. */
function underBars(height: number) {
  return {
    height,
    backgroundImage: `linear-gradient(180deg, ${BOARD.colorPage} 0px, ${BOARD.colorPage} ${height - FADES}px, rgba(244,244,247,0) ${height}px)`,
  };
}

const FADES = 10;

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  canvas: { flex: 1, minWidth: 0, overflow: 'hidden', backgroundColor: BOARD.colorPage },
  fade: { position: 'absolute', left: 0, right: 0, top: 0 },
  panel: {
    top: UNDER_BAR,
    right: PANEL_EDGE,
    bottom: PANEL_EDGE,
    width: PANEL,
    borderRadius: 24,
  },
  /** Over the count that opened it, so that names found are seen over the keyboard. */
  raised: { top: PANEL_EDGE },
  // Its lower corners are under the page. Rounding two of the four has iOS mask the panel, and a table drawn in the same view later keeps that mask.
  tray: {
    left: 0,
    right: 0,
    bottom: -TRAY_CORNER,
    paddingBottom: TRAY_CORNER,
    borderRadius: TRAY_CORNER,
  },
});
