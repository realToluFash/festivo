import type { SeatingPlan } from '@soirely/api-client';
import { createContext, type ReactNode, type Ref, useContext, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { ChairMark, SeatIcon, type SeatIconName } from '../../components/seating/SeatingMarks.tsx';
import { type RoomView, SMALL_MAP_FROM, type Size, percentOf } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import { AtFirstLine, Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { LANDMARK, hidden } from './SeatingPadDrawing.tsx';
import type { Mode, Pad, Step, View as Seen } from './seatingPad.ts';
import { chipPush, nextMost } from './seatingPadBeside.ts';
import { STATE_WORD } from './seatingPadSaid.ts';
import { PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { filtersOn } from './seatingRoomFilter.ts';
import { INK2, shared } from './SeatingRoomParts.tsx';
import { countsOf } from './seatingRoomRules.ts';
import { rowsOf } from './seatingRoomRows.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { type Sizes, story } from './seatingRoomWords.ts';

/** Over the room these words stop growing before the bar covers it. */
export const BAR_MOST = 1.2;
const BarMost = createContext(BAR_MOST);

export function BarText({
  children,
  ink = tokens.colorInk,
  size = 14,
  weight = 'semibold',
}: {
  children: string;
  ink?: string;
  size?: number;
  weight?: 'regular' | 'semibold' | 'bold';
}) {
  const most = useContext(BarMost);

  return (
    <Words
      size={size}
      line={1.25}
      weight={weight}
      ink={ink}
      figures
      numberOfLines={1}
      maxFontSizeMultiplier={most}
    >
      {children}
    </Words>
  );
}

function Float({
  children,
  style,
  small = false,
  onWide,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  onWide?: (wide: number) => void;
  testID?: string;
}) {
  return (
    <View
      style={[styles.float, small && styles.floatSmall, style]}
      onLayout={onWide && (({ nativeEvent }) => onWide(nativeEvent.layout.width))}
      testID={testID}
    >
      {children}
    </View>
  );
}

function Upright() {
  return <View style={styles.upright} />;
}

function Segments<Key extends string>({
  items,
  chosen,
  onChoose,
  testID,
}: {
  items: readonly (readonly [key: Key, words: string, icon?: SeatIconName])[];
  chosen: Key;
  onChoose: (key: Key) => void;
  testID: string;
}) {
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {items.map(([key, words, icon]) => {
        const on = key === chosen;
        const ink = on ? tokens.colorInk : INK2;

        return (
          <Pressable
            key={key}
            onPress={() => onChoose(key)}
            style={[styles.segment, on && styles.segmentOn]}
            accessibilityRole="tab"
            accessibilityLabel={words}
            accessibilityState={{ selected: on }}
            testID={`${testID}.${key}`}
          >
            {icon != null && <SeatIcon name={icon} size={VIEW_ICON} ink={ink} />}
            <BarText ink={ink}>{words}</BarText>
          </Pressable>
        );
      })}
    </View>
  );
}

function Ghost({
  words,
  said = words,
  glyph,
  icon,
  on = false,
  count = 0,
  low = false,
  onPress,
  ref,
  testID,
}: {
  words: string;
  said?: string;
  glyph?: GlyphName;
  icon?: SeatIconName;
  on?: boolean;
  count?: number;
  low?: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  const ink = on ? tokens.colorAccent : tokens.colorInk;

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      hitSlop={low ? LOW_SLOP : undefined}
      style={({ pressed }) => [
        styles.ghost,
        low && styles.ghostLow,
        count > 0 && styles.ghostCounts,
        on && styles.ghostOn,
        pressed && shared.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ expanded: on }}
      testID={testID}
    >
      {glyph != null && <Glyph name={glyph} size={18} ink={ink} weight={2.1} />}
      {icon != null && <SeatIcon name={icon} size={18} ink={ink} />}
      <BarText ink={ink}>{words}</BarText>
      {count > 0 && (
        <View style={styles.badge}>
          <Words
            size={12}
            line={1.2}
            weight="bold"
            ink={tokens.colorInkOnDark}
            figures
            maxFontSizeMultiplier={BAR_MOST}
          >
            {String(count)}
          </Words>
        </View>
      )}
    </Pressable>
  );
}

const VIEW_ICON = 17;
const VIEW_GAP = 7;
/** The chosen word of a pair is the bolder one, so the bar is a point or two wider in one than in the other. The icons stay through that. */
const BOLDER = 3;

/** One bar, in the same place in all three views. Somebody who may only look has the views, Filter and Print. The views give up their icons, never their words, where it would run into the count, and then the words stop growing sooner. */
export function ToolBar({
  pad,
  room,
  upright,
  prints,
  act,
  onPrint,
  addRef,
  filterRef,
}: {
  pad: Pad;
  /** How far it may reach before it runs into the count. */
  room: number;
  upright: boolean;
  prints: boolean;
  act: (step: Step) => void;
  onPrint: () => void;
  addRef: Ref<ViewInstance>;
  filterRef: Ref<ViewInstance>;
}) {
  const { t } = useSpeech();
  const { floor, view, mode, shows, open } = pad;
  const manages = floor.may.manageSeating;
  const views: readonly (readonly [Seen, string, SeatIconName])[] = [
    ['room', t('seating.room'), 'map'],
    ['tables', t('seating.tables'), 'cards'],
    ['list', t('seating.list'), 'list'],
  ];
  const modes: readonly (readonly [Mode, string])[] = [
    ['arrange', t('seating.arrangeTab')],
    ['seat', t('seating.seatGuest')],
  ];
  const icons = views.length * (VIEW_ICON + VIEW_GAP);
  const scale = Math.min(useTextScale(), BAR_MOST);
  const [fits, setFits] = useState<Readonly<Record<string, number>>>({});
  const way = `${upright}.${prints}`;
  const most = Math.min(fits[way] ?? BAR_MOST, scale);
  const [{ bare, at }, setSeen] = useState({ bare: 0, at: 0 });
  const drawn = bare + icons <= room + BOLDER;
  const next = at === most ? nextMost(most, bare, room + BOLDER) : most;
  if (next !== most) setFits({ ...fits, [way]: next });
  const filters = filtersOn(shows);
  const filter = t('eventMessages.who.filter');

  return (
    <BarMost.Provider value={most}>
      <Float
        style={styles.bar}
        onWide={(wide) => setSeen({ bare: drawn ? wide - icons : wide, at: most })}
        testID="demo.seatingPad.tools"
      >
        <Segments
          items={drawn ? views : views.map(([key, words]) => [key, words] as const)}
          chosen={view}
          onChoose={(to) => act({ pad: 'view', view: to })}
          testID="demo.seatingPad.view"
        />
        <Upright />
        {manages && (
          <>
            <Segments
              items={modes}
              chosen={mode}
              onChoose={(to) => act({ pad: 'mode', mode: to })}
              testID="demo.seatingPad.mode"
            />
            <Upright />
            <Pressable
              ref={addRef}
              onPress={() => act({ pad: 'toggle', what: 'add' })}
              disabled={!floor.online}
              style={({ pressed }) => [
                styles.add,
                jewelled('violet', 12),
                !floor.online && styles.off,
                pressed && shared.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('account.add')}
              accessibilityState={{ expanded: open?.kind === 'add', disabled: !floor.online }}
              testID="demo.seatingPad.add"
            >
              <Glyph name="plus" size={18} ink={tokens.colorInkOnDark} weight={2.4} />
              <BarText ink={tokens.colorInkOnDark}>{t('account.add')}</BarText>
            </Pressable>
          </>
        )}
        <Ghost
          ref={filterRef}
          words={filter}
          said={filters > 0 ? `${filter}, ${filters}` : filter}
          glyph="filter"
          on={open?.kind === 'filter' || filters > 0}
          count={filters}
          onPress={() => act({ pad: 'toggle', what: 'filter' })}
          testID="demo.seatingPad.filter"
        />
        {prints && (
          <Ghost
            words={t('seatingPrint.print')}
            icon="print"
            onPress={onPrint}
            testID="demo.seatingPad.print"
          />
        )}
      </Float>
    </BarMost.Provider>
  );
}

function lowered(words: string, language: string): string {
  const [first = '', ...rest] = [...words];

  return `${first.toLocaleLowerCase(language)}${rest.join('')}`;
}

export function CountPill({
  coming,
  open,
  onPress,
  onWide,
  style,
  ref,
}: {
  coming: number;
  open: boolean;
  onPress: () => void;
  onWide: (wide: number) => void;
  style: StyleProp<ViewStyle>;
  ref: Ref<ViewInstance>;
}) {
  const { t, language } = useSpeech();
  const ink = open ? tokens.colorInkOnDark : tokens.colorInk;
  const words = t('seating.withoutSeat');
  const count = t('seating.trayCount', { n: coming });

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onLayout={({ nativeEvent }) => onWide(nativeEvent.layout.width)}
      style={({ pressed }) => [
        styles.count,
        open ? jewelled('violet', 12) : styles.countShut,
        style,
        pressed && shared.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${words}, ${count}`}
      accessibilityState={{ expanded: open }}
      testID="demo.seatingPad.count"
    >
      <BarText ink={ink} size={15} weight="bold">
        {count}
      </BarText>
      <BarText ink={ink}>{lowered(words, language)}</BarText>
    </Pressable>
  );
}

const LOW_SLOP = { top: 2, bottom: 2 };

function RoundTool({
  icon,
  label,
  off,
  onPress,
  testID,
}: {
  icon: SeatIconName;
  label: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      hitSlop={LOW_SLOP}
      style={({ pressed }) => [styles.round, pressed && shared.pressed, off && styles.off]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <SeatIcon name={icon} size={19} ink={tokens.colorInk} />
    </Pressable>
  );
}

const [SMALLEST, LARGEST] = [25, 400];

export function ZoomBar({
  view,
  keyOpen,
  onStep,
  onFit,
  onKey,
  onWide,
  bottom,
  keyRef,
}: {
  view: RoomView;
  keyOpen: boolean;
  onStep: (up: boolean) => void;
  onFit: () => void;
  onKey: () => void;
  onWide: (wide: number) => void;
  bottom: number;
  keyRef: Ref<ViewInstance>;
}) {
  const { t } = useSpeech();
  const percent = percentOf(view.s);

  return (
    <Float small style={{ left: SIDE, bottom }} onWide={onWide} testID="demo.seatingPad.zoom">
      <RoundTool
        icon="minus"
        label={t('seating.zoomOut')}
        off={percent <= SMALLEST}
        onPress={() => onStep(false)}
        testID="demo.seatingPad.zoomOut"
      />
      <View
        style={styles.percent}
        accessible
        accessibilityLabel={t('seating.zoomIs', { share: percent / 100 })}
        testID="demo.seatingPad.percent"
      >
        <BarText>{t('seating.zoomShown', { share: percent / 100 })}</BarText>
      </View>
      <RoundTool
        icon="plus"
        label={t('seating.zoomIn')}
        off={percent >= LARGEST}
        onPress={() => onStep(true)}
        testID="demo.seatingPad.zoomIn"
      />
      <Upright />
      <RoundTool
        icon="fit"
        label={t('seating.fit')}
        off={false}
        onPress={onFit}
        testID="demo.seatingPad.fit"
      />
      <Upright />
      <Ghost
        ref={keyRef}
        words={t('service.room.key.title')}
        glyph="info"
        low
        on={keyOpen}
        onPress={onKey}
        testID="demo.seatingPad.key"
      />
    </Float>
  );
}

/** The room says its own name and size, and that is the way into its settings. */
export function RoomChip({
  plan,
  sizes,
  opens,
  beside,
  across,
  bottom,
  onPress,
  ref,
}: {
  plan: SeatingPlan;
  sizes: Sizes;
  opens: boolean;
  beside: number;
  across: number;
  bottom: number;
  onPress: () => void;
  ref: Ref<ViewInstance>;
}) {
  const { t } = useSpeech();
  const size = `${sizes.shown(plan.widthCm)} × ${sizes.shown(plan.lengthCm)}`;
  const name = plan.roomName;
  const words = (
    <>
      {opens && <Glyph name="settings" size={18} ink={INK2} weight={2.1} />}
      {name != null && <BarText>{name}</BarText>}
      <BarText ink={INK2} weight="regular">
        {size}
      </BarText>
      {opens && <Glyph name="down" size={16} ink={INK2} weight={2.2} />}
    </>
  );
  const said = [name, size].filter((part) => part != null).join(', ');
  const [wide, setWide] = useState(0);
  const left = chipPush({ across, wide, beside });
  const onLayout = ({ nativeEvent }: LayoutChangeEvent) => setWide(nativeEvent.layout.width);

  return (
    <View style={[styles.chipRow, { bottom }]} pointerEvents="box-none">
      {opens ? (
        <Pressable
          ref={ref}
          onPress={onPress}
          onLayout={onLayout}
          style={({ pressed }) => [styles.chip, { left }, pressed && shared.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${t('seating.roomSettings')}, ${said}`}
          testID="demo.seatingPad.roomSettings"
        >
          {words}
        </Pressable>
      ) : (
        <View
          onLayout={onLayout}
          style={[styles.chip, { left }]}
          accessible
          accessibilityLabel={said}
        >
          {words}
        </View>
      )}
    </View>
  );
}

const COLLEAGUE = 'Tobi Ajayi';

export function CornerStatus({
  saving,
  over,
  bottom,
}: {
  saving: boolean;
  /** The room is under it, so the words need a ground of their own. */
  over: boolean;
  bottom: number;
}) {
  const { t } = useSpeech();
  const words = t(saving ? 'seating.saving' : 'seating.saved');

  return (
    <View style={[styles.corner, { bottom }]} pointerEvents="none">
      <View
        style={styles.face}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('seating.onPlan', { name: COLLEAGUE })}
      >
        <Avatar name={COLLEAGUE} size={32} />
      </View>
      <View
        style={[styles.saved, over && styles.savedOver]}
        accessible
        accessibilityLabel={words}
        testID="demo.seatingPad.saved"
      >
        {!saving && <Glyph name="tick" size={14} ink={INK2} weight={2.6} />}
        <BarText ink={INK2} size={13}>
          {words}
        </BarText>
      </View>
    </View>
  );
}

const KEY_ROWS = ['taken', 'held', 'empty', 'unusable'] as const;

/** What each mark is, with how many there are: the four make up every seat in the room. */
export function KeyRows({ plan }: { plan: SeatingPlan }) {
  const { t } = useSpeech();
  const { chairs, taken, held, free, unusable } = countsOf(plan);
  const counts = { taken, held, empty: free, unusable };
  const said = (words: string, count: number) => `${words}, ${count}`;
  const grown = usePadGrown();

  return (
    <View style={styles.key}>
      <View
        style={styles.keyHead}
        accessible
        accessibilityRole="header"
        accessibilityLabel={said(story(t, 'seatsInRoom'), chairs)}
      >
        <PadWords size={14} weight="bold" style={shared.grow}>
          {story(t, 'seatsInRoom')}
        </PadWords>
        <Words size={14} weight="bold" figures>
          {t('seating.trayCount', { n: chairs })}
        </Words>
      </View>
      {KEY_ROWS.map((state) => (
        <View
          key={state}
          style={[styles.keyRow, grown && styles.keyRowGrown]}
          accessible
          accessibilityLabel={said(t(STATE_WORD[state]), counts[state])}
        >
          <AtFirstLine on={grown} words={14} line={1.2} mark={20}>
            <ChairMark state={state} side={20} />
          </AtFirstLine>
          <PadWords size={14} line={1.2} style={shared.grow}>
            {t(STATE_WORD[state])}
          </PadWords>
          <Words size={14} line={1.2} weight="semibold" figures>
            {t('seating.trayCount', { n: counts[state] })}
          </Words>
        </View>
      ))}
    </View>
  );
}

const PER_CM = 0.06;
const [MAP_WIDE, MAP_LONG] = [160, 120];
const LEAST = 3;

export function showsMap({ s }: RoomView): boolean {
  return percentOf(s) >= SMALL_MAP_FROM;
}

/** Where the part in sight is, once the room is too close to see whole. */
export function MiniMap({
  plan,
  view,
  size,
  bottom,
}: {
  plan: SeatingPlan;
  view: RoomView;
  size: Size;
  bottom: number;
}) {
  const { t } = useSpeech();
  const per = Math.min(PER_CM, MAP_WIDE / plan.widthCm, MAP_LONG / plan.lengthCm);
  const [wide, long] = [plan.widthCm * per, plan.lengthCm * per];
  const seen = {
    x0: Math.max(0, (-view.ox / view.s) * per),
    y0: Math.max(0, (-view.oy / view.s) * per),
    x1: Math.min(wide, ((size.w - view.ox) / view.s) * per),
    y1: Math.min(long, ((size.h - view.oy) / view.s) * per),
  };

  return (
    <View
      style={[styles.map, { bottom }]}
      pointerEvents="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={story(t, 'smallMap')}
      testID="demo.seatingPad.map"
    >
      <Svg width={wide} height={long} {...hidden}>
        <Rect
          x={0.75}
          y={0.75}
          width={wide - 1.5}
          height={long - 1.5}
          rx={4}
          fill={tokens.colorCard}
          stroke={BOARD.colorLine}
          strokeWidth={1.5}
        />
        {plan.features.map(({ id, kind, xCm, yCm, widthCm, lengthCm }) => {
          const [w, h] = [widthCm * per, Math.max(LEAST, lengthCm * per)];

          return (
            <Rect
              key={id}
              x={xCm * per - w / 2}
              y={yCm * per - h / 2}
              width={w}
              height={h}
              rx={1}
              fill={kind === 'exit' ? tokens.colorInk : LANDMARK}
              stroke={tokens.colorInk}
              strokeWidth={kind === 'exit' ? 0 : 1}
            />
          );
        })}
        {rowsOf(plan).map(({ item, id }) => (
          <Circle
            key={id}
            cx={item.one.xCm * per}
            cy={item.one.yCm * per}
            r={item.kind === 'table' && item.one.shape === 'round' ? 4 : 3}
            fill={tokens.seatEdge}
          />
        ))}
        {seen.x1 > seen.x0 && seen.y1 > seen.y0 && (
          <Rect
            x={seen.x0 + 1}
            y={seen.y0 + 1}
            width={Math.max(2, seen.x1 - seen.x0 - 2)}
            height={Math.max(2, seen.y1 - seen.y0 - 2)}
            rx={3}
            fill={tokens.colorAccent}
            fillOpacity={0.08}
            stroke={tokens.colorAccent}
            strokeWidth={2}
          />
        )}
      </Svg>
    </View>
  );
}

const SIDE = 16;

const styles = StyleSheet.create({
  float: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 6,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 33,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  floatSmall: { gap: 2, padding: 4, borderRadius: 25 },
  bar: { top: 12, left: SIDE },
  upright: { width: 1, height: 24, backgroundColor: LOOK.hair },
  track: {
    flexDirection: 'row',
    gap: 2,
    padding: 4,
    borderRadius: 26,
    backgroundColor: LOOK.page,
  },
  segment: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VIEW_GAP,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  segmentOn: { backgroundColor: tokens.colorCard, boxShadow: BOARD.shadowChosen },
  ghost: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: 22,
  },
  ghostLow: { minHeight: 40 },
  ghostCounts: { gap: 5, paddingRight: 8 },
  ghostOn: { backgroundColor: tokens.colorAccentTint },
  badge: {
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: tokens.colorAccent,
  },
  add: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 22,
  },
  off: { opacity: 0.42 },
  count: {
    position: 'absolute',
    right: SIDE,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    borderRadius: 24,
  },
  countShut: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  round: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  percent: { minWidth: 44, alignItems: 'center' },
  chipRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  chip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 12,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  corner: {
    position: 'absolute',
    right: SIDE,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  face: { borderWidth: 2, borderColor: LOOK.page, borderRadius: 18 },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  savedOver: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginHorizontal: -8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  key: { paddingVertical: 10, paddingHorizontal: 14 },
  keyHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    paddingTop: 2,
    paddingBottom: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: LOOK.hair,
  },
  keyRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 10 },
  keyRowGrown: { alignItems: 'flex-start', paddingVertical: 2 },
  map: {
    position: 'absolute',
    right: SIDE,
    padding: 8,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
});
