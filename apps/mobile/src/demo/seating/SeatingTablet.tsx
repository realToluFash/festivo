import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  type LayoutRectangle,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';

import { Glyph } from '../../components/Glyph.tsx';
import { useKeyboardTop, useKeysCover } from '../../components/keyboardWatch.ts';
import { ReadOut } from '../../components/ReadOut.tsx';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { SeatingCaptionSizer } from '../../components/seating/SeatingCaptionSizer.tsx';
import { SeatingKeysPanel } from '../../components/seating/SeatingKeysPanel.tsx';
import { SeatingSidePanel } from '../../components/seating/SeatingSidePanel.tsx';
import { useSeatingKeyboard } from '../../components/seating/useSeatingKeyboard.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import {
  Ask,
  CardSays,
  GlassStep,
  OnCard,
  StepButton,
  SummaryCard,
} from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { Title } from '../../components/Title.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { useShell } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { CardBackdrop } from '../../components/EventCard.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventFrame, PaneBell, useFrameWord } from '../events/EventFrame.tsx';
import { PaneTitleRow } from '../events/PaneTitleRow.tsx';
import { useAssistant } from '../assistant/AssistantState.tsx';
import { SeatBanner, SeatBar, useSeatBarRoom } from '../assistant/SeatProposal.tsx';
import type { Shown as EventShown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { Bell } from '../settings/Frame.tsx';
import type { Action } from './SeatingActs.ts';
import { PAD_FRAME, fit, free, pct } from './SeatingGeometry.ts';
import {
  type Seating,
  type ViewName,
  addBarShown,
  askingFor,
  editable,
  itemOf,
  length,
  partyOf,
  partySize,
  partyWho,
  sectionName,
  sectionOf,
  shapeChoice,
  placedCount,
  roomLine,
  sectionDeleteLine,
  swapLine,
  whatGoes,
  SHAPE_CHOICES,
  SHAPE_KIND,
} from './SeatingModel.ts';
import { LW } from './SeatingLayouts.ts';
import { LayoutPreview, LayoutsPanel } from './SeatingLayoutsPanel.tsx';
import {
  ArrangePanel,
  arrangeShows,
  SeatPanel,
  SectionButtons,
  SectionColour,
} from './SeatingPanel.tsx';
import { Sheets } from './SeatingSheets.tsx';
import {
  ChoiceSheet,
  Face,
  MessageBar,
  Presence,
  SAVE_WORD,
  SaveLineView,
  SeatIcon,
  Segments,
  Notice,
  ShapeTile,
  SUNK,
  useSeatingFrameWords,
} from './SeatingParts.tsx';
import { ArrangeSwitch } from '../../components/seating/SeatingPanelFit.tsx';
import { RevealContext, useReveal } from '../../components/seating/SeatingReveal.tsx';
import { SeatingSideScroll } from './SeatingSideScroll.tsx';
import { type BarBox, MiniMap, RoomSurface } from './SeatingRoom.tsx';
import { COLOURS, OFFLINE_AT } from './SeatingSample.ts';
import { VIEWS_HEIGHT } from './SeatingTokens.ts';
import { FailedView, ListView, OfflinePill, PrintSheet, TablesView } from './SeatingViews.tsx';
import { W, say } from './SeatingWords.ts';
import { ShareCard, ShareOverlays } from '../shareTables/Sharing.tsx';
import { type CaptionSize, captionOnRow, padFor } from '../../kit/seatingCaption.ts';
import { NO_WIDTHS, stripShown, widthLaid } from '../../kit/seatingStrip.ts';

type Go = (action: Action) => void;

/** Whether the view switch and Print sit in the strip, and where each reports its width. */
interface Strip {
  shown: boolean;
  onViews: (width: number) => void;
  onPrint: (width: number) => void;
  onRoom: (width: number) => void;
}

function useStrip(): Strip {
  const { fontScale } = useWindowDimensions();
  const [widths, setWidths] = useState(NO_WIDTHS);
  const [laid] = useState(() => ({
    onViews: (width: number) => setWidths((now) => widthLaid(now, 'views', width)),
    onPrint: (width: number) => setWidths((now) => widthLaid(now, 'print', width)),
    onRoom: (width: number) => setWidths((now) => widthLaid(now, 'room', width)),
  }));

  return { ...laid, shown: stripShown(fontScale, widths) };
}

const VIEWS: readonly ViewName[] = ['Floor plan', 'Tables', 'List'];
const VIEW_GLYPHS = { 'Floor plan': 'map', Tables: 'cards', List: 'list' } as const;

function Tool({
  label,
  onPress,
  on = false,
  off = false,
  after,
  children,
  testID,
}: {
  label: string;
  onPress: () => void;
  on?: boolean;
  off?: boolean;
  after?: boolean;
  children?: ReactNode;
  testID: string;
}) {
  const ink = off ? tokens.colorInkTertiary : on ? tokens.colorAccent : tokens.colorInk;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, expanded: after === true ? on : undefined }}
      accessibilityLabel={label}
      testID={testID}
    >
      {children}
      <Text size={14} weight="semibold" accessible={false} style={{ color: ink }}>
        {label}
      </Text>
      {after === true && (
        <SeatIcon name="chevdown" size={15} ink={tokens.colorInkSecondary} weight={2.4} />
      )}
    </Pressable>
  );
}

function RoundTool({
  label,
  glyph,
  onPress,
  testID,
}: {
  label: string;
  glyph: 'minus' | 'plus' | 'fit';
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
      <SeatIcon name={glyph} size={19} ink={tokens.colorInk} weight={2.2} />
    </Pressable>
  );
}

function Skeleton({ m }: { m: Seating }) {
  const v = m.size == null ? null : fit(m.size.w, m.size.h, m.room, m.size.pad);
  if (v == null || m.size == null) return null;
  return (
    <Svg
      width={m.size.w}
      height={m.size.h}
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Rect
        x={v.ox}
        y={v.oy}
        width={m.room.w * v.s}
        height={m.room.l * v.s}
        rx={4}
        fill={tokens.colorCard}
        stroke={SUNK}
        strokeWidth={3}
      />
      {m.items
        .filter((it) => it.kind === 'round')
        .map((it) => (
          <Circle key={it.id} cx={v.ox + it.x * v.s} cy={v.oy + it.y * v.s} r={25} fill={SUNK} />
        ))}
    </Svg>
  );
}

type OnFoot = (part: string, top: number | null) => void;

/** A control at the room's foot, measured so the drag label keeps above it (sc-150266). */
function FootPart({
  part,
  onFoot,
  style,
  children,
}: {
  part: string;
  onFoot: OnFoot;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  useEffect(() => () => onFoot(part, null), [part, onFoot]);
  return (
    <View style={style} onLayout={(e) => onFoot(part, e.nativeEvent.layout.y)}>
      {children}
    </View>
  );
}

function AddMenu({ go, capped = false }: { go: Go; capped?: boolean }) {
  const { addMenu } = useSeatingFrameWords();
  return (
    <View style={[styles.menuCard, styles.addMenu, capped && styles.addMenuCapped]}>
      {addMenu.map(([kind, words]) => (
        <Pressable
          key={kind}
          onPress={() => go({ type: 'startPlacing', kind })}
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressedFill]}
          accessibilityRole="menuitem"
          accessibilityLabel={words}
          testID={`seating.add.${kind}`}
        >
          <ShapeTile kind={kind} hex={null} side={36} />
          <Text size={15} weight="semibold" accessible={false} style={styles.grow}>
            {words}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Pop({
  m,
  go,
  out,
  onFoot,
  tablesTop,
}: {
  m: Seating;
  go: Go;
  out: boolean;
  onFoot: OnFoot;
  tablesTop: number;
}) {
  const pop = m.pop;
  const v = m.shown;
  if (pop == null || v == null || m.size == null) return null;
  if (pop.kind === 'short' && m.view === 'List') return null;
  if (pop.kind === 'addMenu')
    return out ? (
      <FootPart part="addMenu" onFoot={onFoot} style={styles.addMenuOut}>
        <AddMenu go={go} capped />
      </FootPart>
    ) : null;
  if (pop.kind === 'people')
    return (
      <View style={[styles.menuCard, styles.menu, styles.people]}>
        <Text size={16} weight="bold" accessibilityRole="header">
          {W.onThisPlan}
        </Text>
        {m.people.map((person) => (
          <View key={person.name} style={styles.personRow}>
            <Face person={person} side={28} />
            <Text size={15} weight="semibold" style={styles.grow}>
              {person.name}
            </Text>
            {person.viewer && (
              <Text size={13} weight="medium" style={styles.secondary}>
                {W.canView}
              </Text>
            )}
          </View>
        ))}
        <Pill
          label={W.close}
          kind="secondary"
          full={false}
          height={tokens.sizeHit}
          onPress={() => go({ type: 'pop', pop: null })}
          testID="seating.people.close"
        />
      </View>
    );
  if (pop.kind === 'select') return null;
  const it = itemOf(m, pop.id);
  if (it == null) return null;
  const at =
    m.view === 'Tables'
      ? { left: tokens.spaceXl, top: tablesTop, maxWidth: m.size.w - 2 * tokens.spaceXl }
      : {
          left: Math.min(m.size.w - 346, Math.max(16, v.ox + it.x * v.s - 150)),
          top: Math.min(m.size.h - 200, v.oy + it.y * v.s + 50),
        };
  const party = partyOf(m, m.picked);
  if (party == null) return null;
  const lead = partyWho(party);
  const short = pop.kind === 'short';
  const who = short ? null : (it.chairs[pop.chair]?.who ?? W.taken);
  return (
    <View style={[styles.menuCard, styles.menu, styles.popCard, at]}>
      <Text size={15} weight="semibold" style={styles.popText}>
        {short
          ? `${say.short(it.name, free(it))}. ${say.partyIs(lead, partySize(party))}`
          : say.seatIs(it.name, pop.chair + 1, who ?? '')}
      </Text>
      <View style={styles.pair}>
        <Pill
          label={W.cancel}
          kind="secondary"
          full={false}
          height={tokens.sizeHit}
          onPress={() => go({ type: 'closeChoice' })}
          testID="seating.pop.cancel"
        />
        <Pill
          label={short ? say.seatJust(lead) : say.swapWith(who ?? '')}
          kind={m.offline ? 'off' : 'primary'}
          full={false}
          height={tokens.sizeHit}
          onPress={() =>
            short ? go({ type: 'seatJust' }) : go({ type: 'swapDo', id: it.id, chair: pop.chair })
          }
          testID="seating.pop.go"
        />
      </View>
    </View>
  );
}

/** Each view as wide as its words: an equal share of a track with no width of its own is no width on Android (sc-203089). */
function ViewSwitch({ m, go }: { m: Seating; go: Go }) {
  const { views } = useSeatingFrameWords();
  return (
    <Segments
      items={VIEWS.map((key) => ({ key, label: views[key] }))}
      on={m.view}
      onPick={(view) => (m.load === 'ready' ? go({ type: 'setView', view }) : undefined)}
      height={VIEWS_HEIGHT}
      glyphs={VIEW_GLYPHS}
      fit
      testID="seating.view"
    />
  );
}

function PrintButton({ go }: { go: Go }) {
  const { print } = useSeatingFrameWords();
  return (
    <Pressable
      onPress={() => go({ type: 'sheet', sheet: { kind: 'print' } })}
      style={({ pressed }) => [styles.print, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={print}
      testID="seating.print.open"
    >
      <SeatIcon name="print" size={17} ink={tokens.colorInk} />
      <Text size={14} weight="semibold" accessible={false}>
        {print}
      </Text>
    </Pressable>
  );
}

function Bars({ m, go }: { m: Seating; go: Go }) {
  if (m.bar == null) return null;
  return (
    <MessageBar
      bar={m.bar}
      onUndo={() => go({ type: 'undo' })}
      onCancel={() => go({ type: 'cancelPick' })}
      onCentre={() => go({ type: 'placeCentre' })}
      onStop={() => go({ type: 'stopPlacing' })}
      testID="seating.bar"
    />
  );
}

function AddTools({ m, go }: { m: Seating; go: Go }) {
  const words = useSeatingFrameWords();
  const ink = editable(m) ? tokens.colorInk : tokens.colorInkTertiary;
  return (
    <>
      {m.placing != null && (
        <Pressable
          onPress={() => go({ type: 'another' })}
          style={[styles.pill, styles.another]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: m.placeAnother }}
          accessibilityLabel={W.placeAnother}
          testID="seating.another"
        >
          <View style={[styles.check, m.placeAnother && styles.checkOn]}>
            {m.placeAnother && (
              <Glyph name="tick" size={14} ink={tokens.colorInkOnDark} weight={3} />
            )}
          </View>
          <Text size={14} weight="semibold" accessible={false}>
            {W.placeAnother}
          </Text>
        </Pressable>
      )}
      <View style={[styles.pill, styles.pillWraps]}>
        <Tool
          label={words.addTable}
          on={m.pop?.kind === 'addMenu' || m.placing != null}
          off={!editable(m)}
          after
          onPress={() =>
            go({ type: 'pop', pop: m.pop?.kind === 'addMenu' ? null : { kind: 'addMenu' } })
          }
          testID="seating.addTable"
        >
          <SeatIcon name="plus" size={18} ink={ink} weight={2.2} />
        </Tool>
        <Tool
          label={words.addRow}
          off={!editable(m)}
          onPress={() => go({ type: 'addRow' })}
          testID="seating.addRow"
        >
          <SeatIcon shape="row" size={18} ink={ink} weight={2.2} />
        </Tool>
        <Tool
          label={words.addSeat}
          off={!editable(m)}
          onPress={() => go({ type: 'addSeat' })}
          testID="seating.addSeat"
        >
          <SeatIcon shape="single" size={18} ink={ink} weight={2.2} />
        </Tool>
      </View>
    </>
  );
}

function ZoomTools({ go, p, onWidth }: { go: Go; p: number; onWidth?: (w: number) => void }) {
  return (
    <View style={styles.pill} onLayout={(e) => onWidth?.(e.nativeEvent.layout.width)}>
      <RoundTool
        label={W.zoomOut}
        glyph="minus"
        onPress={() => go({ type: 'zoomStep', up: false })}
        testID="seating.zoomOut"
      />
      <Text
        size={14}
        weight="semibold"
        accessibilityLabel={say.zoom(p)}
        style={[styles.pct, styles.figures]}
      >
        {`${p}%`}
      </Text>
      <RoundTool
        label={W.zoomIn}
        glyph="plus"
        onPress={() => go({ type: 'zoomStep', up: true })}
        testID="seating.zoomIn"
      />
      <RoundTool
        label={W.fitRoom}
        glyph="fit"
        onPress={() => go({ type: 'fit' })}
        testID="seating.fit"
      />
    </View>
  );
}

/** The room's floating parts: the View switch and Print at its top, the bars under them, Add's bar and the zoom at its foot, the small map from 200%. */
function RoomOverlays({
  m,
  go,
  onViews,
  onPrint,
  onBar,
  onFoot,
  tablesTop,
}: {
  m: Seating;
  go: Go;
  onViews: (at: LayoutRectangle) => void;
  onPrint: (at: LayoutRectangle) => void;
  onBar: (bar: BarBox) => void;
  onFoot: OnFoot;
  tablesTop: number;
}) {
  const plan = m.view === 'Floor plan';
  const p = m.shown == null ? null : pct(m.shown.s);
  const [zoomWidth, setZoomWidth] = useState(0);
  return (
    <>
      <View style={styles.topLeft} onLayout={(e) => onViews(e.nativeEvent.layout)}>
        <ViewSwitch m={m} go={go} />
      </View>
      <View style={styles.topRight} onLayout={(e) => onPrint(e.nativeEvent.layout)}>
        <PrintButton go={go} />
      </View>
      {m.bar != null && (
        <View
          style={styles.bars}
          onLayout={({ nativeEvent: { layout } }) =>
            onBar({
              top: layout.y,
              right: layout.x + layout.width,
              bottom: layout.y + layout.height,
            })
          }
        >
          <Bars m={m} go={go} />
        </View>
      )}
      {plan && addBarShown(m) && (
        <FootPart
          part="add"
          onFoot={onFoot}
          style={[styles.bottomLeft, { right: tokens.spaceXl + zoomWidth + tokens.spaceSm }]}
        >
          {m.pop?.kind === 'addMenu' && <AddMenu go={go} />}
          <AddTools m={m} go={go} />
        </FootPart>
      )}
      {plan && p != null && (
        <FootPart part="zoom" onFoot={onFoot} style={styles.bottomRight}>
          {p >= 200 && m.shown != null && m.size != null && (
            <MiniMap m={m} v={m.shown} width={m.size.w} height={m.size.h} />
          )}
          <ZoomTools go={go} p={p} onWidth={setZoomWidth} />
        </FootPart>
      )}
      <Pop m={m} go={go} out={false} onFoot={onFoot} tablesTop={tablesTop} />
    </>
  );
}

/** Where the View switch and Print do not fit side by side, and from the accessibility text sizes, the room's tools leave the room: the View switch, Print, the room's name and the bars above it, Add and the zoom under it, each wrapping, so none covers a wall or another (sc-31783, sc-204115). On its side the column scrolls with the View switch and Print pinned at its top, so there is always a way back to them. */
function RoomOutside({
  m,
  go,
  inside,
  sharing,
  strip,
  scrolls,
  held,
  onFoot,
}: {
  m: Seating;
  go: Go;
  inside: ReactNode;
  sharing: ReactNode;
  strip: Strip;
  scrolls: boolean;
  held: boolean;
  onFoot: OnFoot;
}) {
  const ready = m.load === 'ready';
  const plan = ready && m.view === 'Floor plan';
  const p = m.shown == null ? null : pct(m.shown.s);
  const foot = plan && (addBarShown(m) || p != null);
  const column = useRef<ScrollViewInstance>(null);
  const reduced = useReducedMotion();
  const [sharingHeight, setSharingHeight] = useState(0);
  const passSharing = useEffectEvent(() =>
    column.current?.scrollTo({ y: sharingHeight, animated: !reduced }),
  );
  const asks = sharingHeight > 0 ? askingFor(m) : null;
  useEffect(() => {
    if (asks != null) passSharing();
  }, [asks]);
  const controls = (ready || m.load === 'loading') && (
    <View style={styles.stripPinned}>
      <View style={styles.strip} testID="seating.strip">
        <View onLayout={(e) => strip.onViews(e.nativeEvent.layout.width)}>
          <ViewSwitch m={m} go={go} />
        </View>
        {ready && (
          <View onLayout={(e) => strip.onPrint(e.nativeEvent.layout.width)}>
            <PrintButton go={go} />
          </View>
        )}
      </View>
    </View>
  );
  const room = (
    <>
      {plan && (
        <Text
          size={12.5}
          weight="semibold"
          accessibilityRole="header"
          accessibilityLabel={say.roomLabel(m.room.name, length(m, m.room.w), length(m, m.room.l))}
          style={[styles.secondary, styles.stripLine]}
        >
          {roomLine(m)}
        </Text>
      )}
      {(ready || m.load === 'start' || m.load === 'layouts') && m.bar != null && (
        <View style={styles.stripLine}>
          <Bars m={m} go={go} />
        </View>
      )}
      <View
        style={[styles.drawing, m.fields.focus != null && styles.drawingShort]}
        onLayout={(e) =>
          go({
            type: 'laid',
            w: e.nativeEvent.layout.width,
            h: e.nativeEvent.layout.height,
            pad: PAD_FRAME,
          })
        }
      >
        {inside}
        {plan && p != null && p >= 200 && m.shown != null && m.size != null && (
          <FootPart part="map" onFoot={onFoot} style={styles.bottomRight}>
            <MiniMap m={m} v={m.shown} width={m.size.w} height={m.size.h} />
          </FootPart>
        )}
        {ready && <Pop m={m} go={go} out onFoot={onFoot} tablesTop={tokens.spaceXl} />}
      </View>
      {foot && (
        <View style={styles.strip}>
          {addBarShown(m) && <AddTools m={m} go={go} />}
          {p != null && <ZoomTools go={go} p={p} />}
        </View>
      )}
    </>
  );
  if (!scrolls)
    return (
      <>
        {controls}
        {room}
      </>
    );
  return (
    <ScrollView
      ref={column}
      style={styles.grow}
      contentContainerStyle={styles.roomScroll}
      stickyHeaderIndices={controls === false ? [] : [0]}
      scrollEnabled={!held}
      keyboardShouldPersistTaps="handled"
      testID="seating.roomScroll"
    >
      {controls}
      <View onLayout={(e) => setSharingHeight(e.nativeEvent.layout.height)}>{sharing}</View>
      {room}
    </ScrollView>
  );
}

function RoomArea({
  m,
  go,
  event,
  style,
  sharing,
  strip,
  scrolls = false,
  held,
  onHold,
}: {
  m: Seating;
  go: Go;
  event: EventShown;
  style: object;
  /** Share tables with guests, where it scrolls with the column under the pinned View switch and Print. */
  sharing?: ReactNode;
  strip: Strip;
  /** Whether the room is a column that scrolls by itself, rather than part of a page that does. */
  scrolls?: boolean;
  held: boolean;
  onHold: (held: boolean) => void;
}) {
  const size = m.size;
  const out = strip.shown;
  const [viewsEnd, setViewsEnd] = useState(0);
  const [printStart, setPrintStart] = useState(0);
  const [barBox, setBarBox] = useState<BarBox | null>(null);
  const [captionSize, setCaptionSize] = useState<CaptionSize | null>(null);
  const captionRow = out ? null : captionOnRow(captionSize, viewsEnd, printStart);
  const rowHeight = captionRow?.h ?? null;
  const pad = useMemo(() => padFor(rowHeight), [rowHeight]);
  useEffect(() => {
    if (!out && size != null && size.pad !== pad) go({ type: 'laid', w: size.w, h: size.h, pad });
  }, [go, out, pad, size]);
  const [feet, setFeet] = useState<Record<string, number>>({});
  const onFoot = useCallback<OnFoot>(
    (part, top) =>
      setFeet((f) => {
        if (top == null)
          return part in f ? Object.fromEntries(Object.entries(f).filter(([k]) => k !== part)) : f;
        return f[part] === top ? f : { ...f, [part]: top };
      }),
    [],
  );
  const tops = Object.values(feet);
  const foot = tops.length === 0 ? null : Math.min(...tops);
  const viewsTop = out ? tokens.spaceXl : m.bar == null ? 76 : 140;
  let inside: ReactNode;
  if (m.load === 'loading') inside = <Skeleton m={m} />;
  else if (m.load === 'failed') inside = <FailedView onTry={() => go({ type: 'retry' })} />;
  else if (m.load === 'noPlan')
    inside = (
      <View style={styles.centred}>
        <View style={styles.noPlan}>
          <NoPlanCard m={m} go={go} event={event} />
        </View>
      </View>
    );
  else if (m.load === 'layouts')
    inside = (
      <>
        <View style={styles.centred} testID="seating.layouts.preview">
          <LayoutPreview
            m={m}
            width={Math.max(0, (size?.w ?? 480) - 2 * tokens.space3xl)}
            height={Math.max(0, (size?.h ?? 360) - 2 * tokens.space3xl - 120)}
          />
        </View>
        {!out && m.bar != null && (
          <View style={styles.startBars}>
            <Bars m={m} go={go} />
          </View>
        )}
      </>
    );
  else if (m.load === 'start')
    inside = (
      <>
        <View style={styles.centred}>
          <Text size={15} weight="medium" style={[styles.secondary, styles.hint]}>
            {W.appearsHere}
          </Text>
        </View>
        {!out && m.bar != null && (
          <View style={styles.startBars}>
            <Bars m={m} go={go} />
          </View>
        )}
      </>
    );
  else if (m.view === 'Tables') inside = <TablesView m={m} go={go} top={viewsTop} />;
  else if (m.view === 'List') inside = <ListView m={m} go={go} top={viewsTop} />;
  else
    inside =
      size == null ? null : (
        <RoomSurface
          m={m}
          dispatch={go}
          width={size.w}
          height={size.h}
          viewsEnd={viewsEnd}
          printStart={printStart}
          bar={m.bar == null ? null : barBox}
          foot={foot}
          caption={!out}
          captionSize={captionSize}
          captionRow={captionRow}
          onHold={onHold}
        />
      );
  if (out)
    return (
      <View style={[styles.room, style]} onLayout={(e) => strip.onRoom(e.nativeEvent.layout.width)}>
        <RoomOutside
          m={m}
          go={go}
          inside={inside}
          sharing={sharing}
          strip={strip}
          scrolls={scrolls}
          held={held}
          onFoot={onFoot}
        />
      </View>
    );
  return (
    <View
      style={[styles.room, style]}
      onLayout={(e) => {
        strip.onRoom(e.nativeEvent.layout.width);
        go({
          type: 'laid',
          w: e.nativeEvent.layout.width,
          h: e.nativeEvent.layout.height,
          pad,
        });
      }}
    >
      {inside}
      {m.load === 'ready' && m.view === 'Floor plan' && size != null && (
        <SeatingCaptionSizer line={roomLine(m)} width={size.w} onSize={setCaptionSize} />
      )}
      {m.load === 'ready' && (
        <RoomOverlays
          m={m}
          go={go}
          onViews={({ x, width }) => {
            setViewsEnd(Math.ceil(x + width));
            strip.onViews(width);
          }}
          onPrint={({ x, width }) => {
            setPrintStart(Math.floor(x));
            strip.onPrint(width);
          }}
          onBar={setBarBox}
          onFoot={onFoot}
          tablesTop={m.bar != null && barBox != null ? barBox.bottom + tokens.spaceMd : 76}
        />
      )}
      {m.load === 'loading' && (
        <View style={styles.topLeft}>
          <ViewSwitch m={m} go={go} />
        </View>
      )}
    </View>
  );
}

/** What the panel shows: Layouts, the loading shapes, or one of its tabs. */
function panelShows(m: Seating): 'layouts' | 'loading' | 'arrange' | 'seat' {
  if (m.load === 'layouts') return 'layouts';
  if (m.load === 'loading') return 'loading';
  return m.tab === 'Arrange' || m.load === 'start' ? 'arrange' : 'seat';
}

/** Add a section is the panel's form: on its side with the keys up, iOS docks its buttons above them and Android scrolls Name above them. */
function addingSection(m: Seating): boolean {
  return panelShows(m) === 'arrange' && arrangeShows(m) === 'sectionAdd';
}

function ViewOnlyLine({ m, style }: { m: Seating; style?: StyleProp<ViewStyle> }) {
  const { readOnly } = useSeatingFrameWords();
  if (!m.readOnly || m.load !== 'ready') return null;
  return (
    <View style={style}>
      <Text size={14} weight="medium" style={styles.secondary}>
        {readOnly}
      </Text>
    </View>
  );
}

function PanelBody({
  m,
  go,
  upright,
  docked = false,
}: {
  m: Seating;
  go: Go;
  upright: boolean;
  docked?: boolean;
}) {
  const words = useSeatingFrameWords();
  const shows = panelShows(m);
  if (shows === 'layouts')
    return (
      <View style={styles.panelGap}>
        <LayoutsPanel m={m} go={go} upright={upright} />
      </View>
    );
  if (shows === 'loading')
    return (
      <View style={styles.panelGap} accessible accessibilityLabel={W.loading}>
        {[44, 24, 18, 44, 24, 52, 52, 52, 52].map((h, i) => (
          <View
            key={i}
            style={[styles.shape, { height: h, width: i % 3 === 1 ? '45%' : '100%' }]}
          />
        ))}
      </View>
    );
  return (
    <View style={styles.panelGap}>
      {m.load !== 'start' && (
        <ArrangeSwitch
          tabs={[
            { key: 'Arrange', label: words.arrange },
            { key: 'Seat', label: words.seat },
          ]}
          on={m.tab}
          onPick={(tab) => go({ type: 'tab', tab })}
        />
      )}
      {shows === 'arrange' ? (
        <ArrangePanel key={m.chosen ?? 'none'} m={m} go={go} docked={docked} />
      ) : (
        <SeatPanel m={m} go={go} />
      )}
    </View>
  );
}

/** No plan yet: Start the plan, and Start from a layout under it in glass, whether or not any is saved (sc-158852). Offline both give their place to why: a white step cannot be off on the card, and a hidden one with no reason reads as gone (ux, 12 Dec 2026, #154509). */
function NoPlanCard({ m, go, event }: { m: Seating; go: Go; event: EventShown }) {
  return (
    <SummaryCard height={200} backdrop={<CardBackdrop event={event} />}>
      <CardSays text={W.noPlan} heading />
      <OnCard text={W.noPlanLine} />
      {m.offline ? (
        <OnCard text={W.changesNeedConnection} strong />
      ) : (
        <View style={styles.steps}>
          <StepButton
            label={W.startPlan}
            onPress={() => go({ type: 'openStart' })}
            testID="seating.startPlan"
          />
          <GlassStep
            label={LW.startFrom}
            onPress={() => go({ type: 'openLayouts' })}
            testID="seating.startFromLayout"
          />
        </View>
      )}
    </SummaryCard>
  );
}

function HeadParts({ m, go }: { m: Seating; go: Go }) {
  const shell = useShell();
  const assistant = useAssistant();
  return (
    <>
      <HeadBeside m={m} go={go} />
      {m.spoken != null && <ReadOut words={m.spoken} />}
      {shell.layout === 'landscape' &&
        (assistant == null ? <Bell tell={shell.tell} /> : <PaneBell />)}
    </>
  );
}

/** Whether the head draws who is on the plan and the save line. */
function headHasLines(m: Seating): boolean {
  return (
    !m.offline &&
    m.load !== 'noPlan' &&
    m.load !== 'loading' &&
    m.load !== 'failed' &&
    m.load !== 'start' &&
    m.load !== 'layouts'
  );
}

/** Who is on the plan and the save line, or Offline in their place, beside the title (sc-5034). */
function HeadBeside({ m, go }: { m: Seating; go: Go }) {
  const lines = headHasLines(m);
  return (
    <>
      {m.offline && <OfflinePill at={OFFLINE_AT} />}
      {lines && (
        <Presence
          people={m.people}
          reconnecting={m.presence === 'reconnecting'}
          onMore={() => go({ type: 'pop', pop: { kind: 'people' } })}
          line={say.onPlan}
        />
      )}
      {lines && <SaveLineView save={m.save} onTryAgain={() => go({ type: 'tryAgain' })} />}
    </>
  );
}

export function Overlays({ m, go }: { m: Seating; go: Go }) {
  const frame = useSeatingFrameWords();
  const opener = useRef<ViewInstance>(null);
  const ask = m.ask;
  const it = ask?.kind === 'deleteItem' || ask?.kind === 'swap' ? itemOf(m, ask.id) : null;
  const sec = ask?.kind === 'deleteSection' ? sectionOf(m, ask.key) : null;
  const words =
    ask == null
      ? null
      : ask.kind === 'deletePlan'
        ? {
            title: W.deletePlanAsk,
            line: say.deletePlanBody(whatGoes(m), placedCount(m.items)),
            keep: W.keepPlan,
            confirm: W.deletePlan,
            removes: true,
          }
        : ask.kind === 'deleteSection'
          ? {
              title: say.deleteAsk(sec?.name ?? ''),
              line: sectionDeleteLine(m, ask.key),
              keep: W.keepIt,
              confirm: W.deleteSection,
              removes: true,
            }
          : ask.kind === 'deleteItem'
            ? {
                title: say.deleteAsk(it?.name ?? ''),
                line: say.deleteBody(
                  it == null ? 0 : it.chairs.filter((c) => c.state === 'taken').length,
                ),
                keep: W.keepIt,
                confirm: say.deleteVerb(it?.name ?? ''),
                removes: true,
              }
            : {
                title: say.swapAsk(it?.chairs[ask.chair]?.who ?? ''),
                line: swapLine(m, ask.id, ask.chair),
                keep: W.cancel,
                confirm: W.swap,
                removes: false,
              };
  const chosen = itemOf(m, m.chosen);
  const select = m.pop?.kind === 'select' ? m.pop.field : null;
  const choices =
    select === 'Section'
      ? [
          ...m.sections.map((s) => ({
            value: s.name,
            label: s.name,
            hex: COLOURS.find(([c]) => c === s.colour)?.[1] ?? null,
          })),
          { value: W.noSection, label: frame.noSection, hex: null },
        ]
      : select === 'Shape'
        ? SHAPE_CHOICES.map((one) => ({ value: one, label: frame.shapeValue(SHAPE_KIND[one]) }))
        : Array.from({ length: 24 }, (_, i) => ({ value: `${i * 15}°`, label: `${i * 15}°` }));
  const value =
    chosen == null
      ? ''
      : select === 'Section'
        ? sectionName(m, chosen)
        : select === 'Shape'
          ? shapeChoice(chosen)
          : `${chosen.rot}°`;
  return (
    <>
      <Ask
        open={words != null}
        opener={opener}
        title={words?.title ?? ''}
        line={words?.line ?? ''}
        keep={{ label: words?.keep ?? W.keepIt, testID: 'seating.ask.keep' }}
        confirm={
          m.offline
            ? null
            : {
                label: words?.confirm ?? '',
                removes: words?.removes ?? false,
                testID: 'seating.ask.confirm',
              }
        }
        body={m.offline ? <Notice words={W.changesNeedConnection} tone="note" /> : undefined}
        onKeep={() => go({ type: 'ask', ask: null })}
        onConfirm={() => go({ type: 'confirm' })}
        width={400}
        testID="seating.ask"
      />
      <ChoiceSheet
        open={select != null}
        title={
          select === 'Section' ? frame.section : select === 'Shape' ? frame.shapeLabel : W.rotation
        }
        choices={choices}
        value={value}
        off={m.offline}
        onPick={(one) => select != null && go({ type: 'choose', field: select, value: one })}
        onClose={() => go({ type: 'pop', pop: null })}
      />
      <PrintSheet m={m} go={go} />
    </>
  );
}

/** Seating on the iPad (seating-a-spec §2): on its side the room beside the panel; upright the room across, the panel under it. */
export function SeatingTablet({
  m,
  go,
  event,
  now,
  more,
  onMore,
  onArea,
}: {
  m: Seating;
  go: Go;
  event: EventShown;
  now: Date;
  more: boolean;
  onMore: (open: boolean) => void;
  onArea: (area: AreaKey) => void;
}) {
  const { layout } = useShell();
  const frameWord = useFrameWord();
  const insets = useSafeAreaInsets();
  const barRoom = useSeatBarRoom();
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const strip = useStrip();
  const assistant = useAssistant();
  const [held, setHeld] = useState(false);
  const panel = m.load !== 'failed' && m.load !== 'noPlan';
  const keysTop = useKeyboardTop();
  const panelBox = useRef<ViewInstance>(null);
  const adds = layout === 'landscape' && addingSection(m);
  const docks = adds && Platform.OS === 'ios';
  // Edit is tapped far down the panel: a scroller of its own opens the form at its Name.
  const panelKey =
    panelShows(m) === 'arrange' && arrangeShows(m) === 'sectionEdit' ? 'sectionEdit' : 'panel';
  const keys = useKeysCover(panelBox, useWindowOrigin(), { on: docks });
  const docked = docks && keys.cover > 0;
  const seatingFrame = useRef<ViewInstance>(null);
  const names = adds || (layout === 'landscape' && panelKey === 'sectionEdit');
  const seatingKeyboard = useSeatingKeyboard(seatingFrame, names && Platform.OS === 'android');
  const panelBody = <PanelBody m={m} go={go} upright={layout !== 'landscape'} docked={docked} />;
  const roomBox = useRef<ViewInstance>(null);
  const { scroller: panelScroll, onScroll: panelScrolled, reveal } = useReveal(0);
  const {
    scroller: pageScroll,
    offset: pageOffset,
    onScroll: pageScrolled,
    reveal: pageReveal,
  } = useReveal(0);
  const panelTop = useRef(0);
  const [roomTop, setRoomTop] = useState(0);
  const [shareHeight, setShareHeight] = useState(0);
  const uprightMost =
    m.load === 'ready' && shareHeight > 0 ? UPRIGHT_ROOM - shareHeight - 14 : UPRIGHT_ROOM;
  const [panelNeed, setPanelNeed] = useState(0);
  const formUp =
    keysTop != null &&
    roomTop > 0 &&
    (m.load === 'start' || m.arrange === 'sectionAdd' || m.arrange === 'sectionEdit');
  const roomHeight = formUp
    ? Math.min(uprightMost, Math.max(UPRIGHT_ROOM_LEAST, keysTop - roomTop - 14 - panelNeed))
    : null;
  useEffect(() => {
    if (roomHeight != null) panelScroll.current?.scrollTo({ y: 0, animated: true });
  }, [roomHeight, panelScroll]);
  // Upright the scroller stays, for its place and its reveal, so the form's top is scrolled to.
  useEffect(() => {
    if (panelKey !== 'sectionEdit') return;
    panelScroll.current?.scrollTo({ y: 0, animated: false });
    if (pageOffset.current > panelTop.current)
      pageScroll.current?.scrollTo({ y: panelTop.current, animated: false });
  }, [panelKey, panelScroll, pageScroll, pageOffset]);
  useEffect(() => {
    if (m.offline) Keyboard.dismiss();
  }, [m.offline]);
  const sharing = m.load === 'ready' && (
    <View style={styles.stripLine}>
      <ShareCard m={m} place="phone" />
    </View>
  );
  if (layout === 'landscape')
    return (
      <EventFrame
        event={event}
        now={now}
        area="seating"
        onArea={onArea}
        more={more}
        onMore={onMore}
        fill
        overlay={
          <>
            <Overlays m={m} go={go} />
            <Sheets m={m} go={go} />
            <ShareOverlays m={m} />
          </>
        }
      >
        <View ref={seatingFrame} style={styles.side} onLayout={seatingKeyboard.measureFrame}>
          <View
            style={[styles.head, seatingKeyboard.hideHeader && styles.away]}
            onLayout={seatingKeyboard.measureHeader}
          >
            {assistant == null ? (
              <>
                <Title
                  size={large ? SIDE_TITLE_STEPS : 24}
                  accessibilityRole="header"
                  style={[styles.titleGrow, styles.title24]}
                >
                  {frameWord('seating')}
                </Title>
                <HeadParts m={m} go={go} />
              </>
            ) : (
              <>
                <PaneTitleRow
                  title={
                    <Title
                      size={large ? SIDE_TITLE_STEPS : 24}
                      accessibilityRole="header"
                      style={[styles.grow, styles.title24]}
                    >
                      {frameWord('seating')}
                    </Title>
                  }
                  beside={<HeadBeside m={m} go={go} />}
                  gap={14}
                  style={styles.grow}
                  rowStyle={styles.headRow}
                  testID="seating.titleRow"
                />
                {headHasLines(m) && <ReadOut words={SAVE_WORD[m.save]} />}
                {m.spoken != null && <ReadOut words={m.spoken} />}
              </>
            )}
          </View>
          <ViewOnlyLine m={m} style={styles.viewOnlySide} />
          {!strip.shown && (
            <View style={seatingKeyboard.cover > 0 && styles.away}>
              <ShareCard m={m} place="side" />
            </View>
          )}
          <View onLayout={seatingKeyboard.measureBanner}>
            <SeatBanner />
          </View>
          <View style={styles.body}>
            <RoomArea
              m={m}
              go={go}
              event={event}
              style={styles.grow}
              sharing={sharing}
              strip={strip}
              scrolls
              held={held}
              onHold={setHeld}
            />
            {panel && (
              <View ref={panelBox} style={styles.panel} onLayout={keys.measure}>
                {Platform.OS === 'android' ? (
                  <SeatingKeysPanel key={panelKey}>{panelBody}</SeatingKeysPanel>
                ) : docks ? (
                  <SeatingSidePanel
                    dock={{
                      colourField: <SectionColour m={m} go={go} />,
                      buttons: <SectionButtons m={m} go={go} />,
                      keyboardCover: keys.cover,
                    }}
                  >
                    {panelBody}
                  </SeatingSidePanel>
                ) : (
                  <SeatingSideScroll key={panelKey}>{panelBody}</SeatingSideScroll>
                )}
              </View>
            )}
          </View>
        </View>
      </EventFrame>
    );
  const top = (
    <>
      <View style={styles.titleRow}>
        <Title
          size={30}
          line={34 / 30}
          accessibilityRole="header"
          style={[styles.titleGrow, styles.title30]}
        >
          {frameWord('seating')}
        </Title>
        <HeadParts m={m} go={go} />
      </View>
      <ViewOnlyLine m={m} />
      <ShareCard m={m} place="upright" onHeight={setShareHeight} />
      {m.load === 'noPlan' ? (
        <NoPlanCard m={m} go={go} event={event} />
      ) : (
        <View
          ref={roomBox}
          onLayout={() => roomBox.current?.measureInWindow((_, y) => setRoomTop(y))}
        >
          <RoomArea
            m={m}
            go={go}
            event={event}
            style={
              strip.shown
                ? styles.uprightGrows
                : [
                    styles.uprightRoom,
                    { height: uprightMost },
                    m.fields.focus != null && styles.uprightShort,
                    roomHeight != null && { height: roomHeight },
                  ]
            }
            strip={strip}
            held={held}
            onHold={setHeld}
          />
        </View>
      )}
    </>
  );
  return (
    <EventFrame
      event={event}
      now={now}
      area="seating"
      onArea={onArea}
      more={more}
      onMore={onMore}
      fill
      overlay={
        <>
          <Overlays m={m} go={go} />
          <Sheets m={m} go={go} />
          <ShareOverlays m={m} />
          <SeatBar bottom={Math.max(insets.bottom, tokens.spaceLg)} side={tokens.space5xl} />
        </>
      }
    >
      {strip.shown ? (
        <RevealContext.Provider value={pageReveal}>
          <ScrollView
            ref={pageScroll}
            onScroll={pageScrolled}
            scrollEventThrottle={16}
            style={styles.upright}
            contentContainerStyle={[
              styles.uprightAll,
              styles.uprightPanel,
              { paddingBottom: UPRIGHT_PANEL_END + barRoom },
            ]}
            scrollEnabled={!held}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            testID="seating.pageScroll"
          >
            {top}
            {panel && (
              <View
                onLayout={(e) => {
                  panelTop.current = e.nativeEvent.layout.y;
                }}
              >
                {panelBody}
              </View>
            )}
          </ScrollView>
        </RevealContext.Provider>
      ) : (
        <View style={[styles.upright, styles.uprightAll]}>
          {top}
          {panel && (
            <RevealContext.Provider value={reveal}>
              <ScrollView
                ref={panelScroll}
                onScroll={panelScrolled}
                scrollEventThrottle={16}
                style={styles.grow}
                contentContainerStyle={[
                  styles.uprightPanel,
                  { paddingBottom: UPRIGHT_PANEL_END + barRoom },
                ]}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
                onContentSizeChange={(_, h) => setPanelNeed(h - UPRIGHT_PANEL_END)}
              >
                {panelBody}
              </ScrollView>
            </RevealContext.Provider>
          )}
        </View>
      )}
    </EventFrame>
  );
}

// While the keys are up on Start the plan or a section's name, the upright room gives way, to 160 at least, until the whole form and its refusal sit above them (sc-31783).
const UPRIGHT_ROOM = 560;
const UPRIGHT_ROOM_LEAST = 160;
const UPRIGHT_PANEL_END = tokens.space6xl * 3;

// From the accessibility sizes the title on its side takes iOS's Title 1 steps, as upright; 24 has none of its own.
const SIDE_TITLE_STEPS = 30;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  pressedFill: { backgroundColor: tokens.colorInset },
  side: { flex: 1 },
  head: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: tokens.space3xl,
    paddingRight: tokens.spaceXl,
    paddingVertical: tokens.spaceSm,
    flexWrap: 'wrap',
    rowGap: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  away: { display: 'none' },
  viewOnlySide: {
    paddingHorizontal: tokens.space3xl,
    paddingVertical: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  titleGrow: { flexGrow: 1 },
  title24: { letterSpacing: 24 * -0.02 },
  title30: { letterSpacing: 30 * -0.02 },
  body: { flex: 1, flexDirection: 'row' },
  room: { backgroundColor: tokens.colorInset, overflow: 'hidden' },
  panel: { width: 300, flexGrow: 0, borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
  panelGap: { gap: 14 },
  shape: { borderRadius: tokens.spaceMd, backgroundColor: SUNK },
  upright: { flex: 1 },
  uprightAll: { paddingHorizontal: tokens.space3xl, gap: 14 },
  uprightPanel: { paddingBottom: UPRIGHT_PANEL_END },
  titleRow: {
    minHeight: 52,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  uprightRoom: { borderRadius: tokens.spaceXxl },
  uprightShort: { height: 380 },
  uprightGrows: { borderRadius: tokens.spaceXxl },
  roomScroll: { flexGrow: 1 },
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
  topLeft: { position: 'absolute', left: tokens.spaceXl, top: tokens.spaceXl },
  topRight: { position: 'absolute', right: tokens.spaceXl, top: tokens.spaceXl },
  startBars: {
    position: 'absolute',
    left: tokens.spaceXl,
    right: tokens.spaceXl,
    top: tokens.spaceXl,
    maxWidth: 520,
  },
  bars: {
    position: 'absolute',
    left: tokens.spaceXl,
    right: tokens.spaceXl,
    top: 76,
    maxWidth: 520,
  },
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
    padding: tokens.spaceXl,
  },
  stripPinned: { backgroundColor: tokens.colorInset },
  stripLine: { paddingHorizontal: tokens.spaceXl, paddingBottom: tokens.spaceSm },
  drawing: { height: 560, overflow: 'hidden' },
  drawingShort: { height: 380 },
  pillWraps: { flexWrap: 'wrap', flexShrink: 1 },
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
  another: { minHeight: 52, paddingHorizontal: tokens.spaceMd, gap: tokens.spaceSm },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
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
  print: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: tokens.spaceLg,
    paddingRight: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.card.ios,
    elevation: 1,
  },
  menuCard: {
    padding: tokens.spaceXs,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: 8,
  },
  menu: { position: 'absolute' },
  addMenu: { width: 380 },
  addMenuCapped: { maxWidth: '100%' },
  addMenuOut: {
    position: 'absolute',
    left: tokens.spaceXl,
    bottom: tokens.spaceXl,
    width: 380,
    maxWidth: '90%',
  },
  menuRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceLg,
  },
  people: {
    left: tokens.spaceXl,
    top: 76,
    width: 280,
    padding: tokens.spaceXl,
    gap: tokens.spaceXs,
  },
  personRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  popCard: { width: 330, padding: tokens.spaceXl, gap: tokens.spaceMd },
  popText: { lineHeight: 15 * 1.4 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
});
