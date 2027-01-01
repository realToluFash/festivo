import {
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type AccessibilityActionEvent,
  Animated,
  type LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  type ViewStyle,
  View,
  type ViewInstance,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { readOut } from '../../components/ReadOut.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { glide } from '../../motion.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { Card, LinkButton } from '../writeToGuests/WriteParts.tsx';
import {
  type Keyed,
  LIST_WORDS,
  type ListDraft,
  type ListWords,
  type RowBox,
  SWIPE_REVEAL,
  dragTarget,
  isSwipe,
  movedTo,
  movesOf,
  removedAt,
  reorders,
  shiftOf,
  swipeOffset,
  swipeOpens,
  undone,
} from './repeatingListRules.ts';

const CARD_HEADING = 17;
const ROW_GAP = 1;
const FIELD_HIGH = 48;

export interface RepeatingListProps<T extends Keyed> {
  /** Left out where the page's own title says what the list is. Words are drawn as the list draws them. */
  heading?: ReactNode;
  /** Before the heading: a card's icon tile. */
  lead?: ReactNode;
  help?: string;
  aside?: string;
  draft: ListDraft<T>;
  onDraft: (next: ListDraft<T>) => void;
  nameOf: (item: T, at: number) => string;
  /** What the Undo strip says and a screen reader hears. */
  removedWords: (item: T) => string;
  renderItem: (item: T, at: number) => ReactNode;
  /** Where a nameless item's removal is not its name after "Remove". */
  removeLabel?: (item: T, at: number) => string;
  addLabel: string;
  onAdd: () => void;
  most: number;
  mostWords: string;
  /** Left out, the list keeps its order: no handle, no dragging and no moves. */
  onDragging?: (dragging: boolean) => void;
  words?: ListWords;
  /** Said in place of the rows while there are none. */
  none?: string;
  /** Said over the add row, where the last row has to stay. */
  lastStays?: string | undefined;
  /** It reads as it stands, and nothing in it answers. */
  off?: boolean;
  /** How far down its row each field begins. Given, the list is drawn as the parts of an event are (sc-190515): the marks beside the field, not beside its label. */
  fieldAt?: number | undefined;
  /** The row whose moves are open from the start. */
  movesFrom?: number | undefined;
  /** Rows that are words to press, so their marks stand at the middle and not beside a field. */
  centred?: boolean;
  /** The last row, whether it adds or says the list is full. */
  lastRef?: RefObject<ViewInstance | null>;
  undoRef?: RefObject<ViewInstance | null>;
  testID: string;
}

interface Drag {
  key: number;
  from: number;
  target: number;
  span: number;
}

/** sc-190504's shared repeating list: one section card, rows with a remove icon, an iOS swipe and, where order matters, a handle, the add row last and Undo under the card. */
export function RepeatingList<T extends Keyed>({
  heading,
  lead,
  help,
  aside,
  draft,
  onDraft,
  nameOf,
  removedWords,
  renderItem,
  removeLabel,
  addLabel,
  onAdd,
  most,
  mostWords,
  onDragging,
  words = LIST_WORDS,
  none,
  lastStays,
  off = false,
  fieldAt,
  movesFrom,
  centred = false,
  lastRef,
  undoRef,
  testID,
}: RepeatingListProps<T>) {
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [movesKey, setMovesKey] = useState<number | null>(movesFrom ?? null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const boxes = useRef(new Map<number, RowBox>());
  const count = draft.items.length;
  const handles = onDragging != null && reorders(count);
  const stays = lastStays != null && count === 1;
  const removedName = draft.removed?.name ?? null;
  const stacked = useStacked();
  const drawn = fieldAt != null;
  const Shell = drawn ? Card : View;
  const line = (words: string, style?: ViewStyle) => (
    <ListLine drawn={drawn} style={style}>
      {words}
    </ListLine>
  );
  const rule = <View style={[styles.hairline, drawn && styles.rule]} />;

  const remove = (at: number) => {
    const item = draft.items[at];
    if (item == null) return;
    const name = nameOf(item, at);
    setOpenKey(null);
    setMovesKey(null);
    onDraft(removedAt(draft, at, name));
    readOut(`${removedWords(item)} ${words.undoBelow}`);
  };

  const move = (from: number, to: number) => {
    const item = draft.items[from];
    if (item == null) return;
    onDraft(movedTo(draft, from, to));
    readOut(words.moved(nameOf(item, from), to + 1, count));
  };

  const rowsInOrder = (): RowBox[] =>
    draft.items.map((one) => boxes.current.get(one.key) ?? { y: 0, height: 0 });

  const span = (key: number) => (boxes.current.get(key)?.height ?? 0) + ROW_GAP;

  return (
    <View style={styles.list}>
      <Shell
        style={drawn ? [styles.partCard, heading != null && styles.headed] : styles.card}
        testID={testID}
      >
        {typeof heading !== 'string' ? (
          heading
        ) : (
          <View
            style={[
              styles.head,
              lead != null && styles.headLed,
              stacked && lead == null && styles.headStacked,
            ]}
          >
            {lead}
            <Wording
              size={CARD_HEADING}
              weight="bold"
              accessible
              heading
              style={stacked && lead == null ? styles.whole : styles.grow}
            >
              {heading}
            </Wording>
            {aside != null && (
              <Wording
                size={tokens.typeSmall.size}
                weight="medium"
                ink={tokens.colorInkSecondary}
                accessible
                figures
                style={stacked && styles.whole}
              >
                {aside}
              </Wording>
            )}
          </View>
        )}
        {help != null && line(help)}

        {none != null && count === 0 && line(none, styles.none)}
        <View>
          {draft.items.map((item, at) => (
            <Fragment key={item.key}>
              <ListRow
                at={at}
                count={count}
                name={nameOf(item, at)}
                removeSaid={removeLabel?.(item, at) ?? words.removeNamed(nameOf(item, at))}
                handles={handles}
                stays={stays}
                off={off}
                words={words}
                fieldAt={fieldAt}
                centred={centred}
                open={openKey === item.key}
                movesOpen={movesKey === item.key}
                dragged={drag?.key === item.key}
                listDragging={drag != null}
                shift={drag == null ? 0 : shiftOf(at, drag.from, drag.target, drag.span)}
                onOpen={(open) => setOpenKey(open ? item.key : null)}
                onMoves={() => setMovesKey((was) => (was === item.key ? null : item.key))}
                onRemove={() => remove(at)}
                onMove={(to) => move(at, to)}
                onLayout={(event) => {
                  const { y, height } = event.nativeEvent.layout;
                  boxes.current.set(item.key, { y, height });
                }}
                onDragStart={() => {
                  setOpenKey(null);
                  setMovesKey(null);
                  setDrag({ key: item.key, from: at, target: at, span: span(item.key) });
                  onDragging?.(true);
                }}
                onDragMove={(dy) => {
                  const target = dragTarget(at, dy, rowsInOrder());
                  setDrag((was) =>
                    was == null || was.target === target ? was : { ...was, target },
                  );
                }}
                onDragEnd={(dy) => {
                  const target = dragTarget(at, dy, rowsInOrder());
                  setDrag(null);
                  onDragging?.(false);
                  if (target !== at) move(at, target);
                }}
                testID={`${testID}.row.${at}`}
              >
                {renderItem(item, at)}
              </ListRow>
              {!stays && rule}
            </Fragment>
          ))}
          {stays && line(lastStays, drawn ? styles.stays : styles.none)}
          {(stays || (none != null && count === 0)) && rule}
          {count >= most ? (
            <View ref={lastRef} style={styles.addRow} testID={`${testID}.most`}>
              {drawn ? (
                line(mostWords)
              ) : (
                <Text size={tokens.typeSmall.size} weight="medium" style={styles.secondary}>
                  {mostWords}
                </Text>
              )}
            </View>
          ) : drawn ? (
            <WideAdd label={addLabel} off={off} onPress={onAdd} testID={`${testID}.add`} />
          ) : (
            <View ref={lastRef} collapsable={false} style={styles.addRow}>
              <TextAction
                label={addLabel}
                glyph="plus"
                off={off}
                onPress={onAdd}
                testID={`${testID}.add`}
              />
            </View>
          )}
        </View>
      </Shell>

      {draft.removed != null && removedName != null && (
        <UndoStrip
          stripRef={undoRef}
          drawn={drawn}
          line={removedWords(draft.removed.item)}
          label={words.undo}
          said={words.undoNamed(removedName)}
          off={off}
          onUndo={() => {
            onDraft(undone(draft));
            readOut(words.back(removedName));
          }}
          testID={`${testID}.undo`}
        />
      )}
    </View>
  );
}

function ListLine({
  drawn,
  style,
  children,
}: {
  drawn: boolean;
  style?: ViewStyle | undefined;
  children: string;
}) {
  return drawn ? (
    <View style={style}>
      <Wording size={13} line={1.4} ink={tokens.colorInkSecondary} accessible>
        {children}
      </Wording>
    </View>
  ) : (
    <Text size={tokens.typeSmall.size} style={[styles.secondary, style]}>
      {children}
    </Text>
  );
}

function WideAdd({
  label,
  off,
  onPress,
  testID,
}: {
  label: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(18);
  const ink = off ? tokens.colorInkTertiary : tokens.colorAccent;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.wideAdd, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <KitMark name="plus" size={mark} ink={ink} weight={2.4} />
      <View style={styles.grow}>
        <Wording size={17} line={1.3} weight="semibold" ink={ink}>
          {label}
        </Wording>
      </View>
    </Pressable>
  );
}

function UndoStrip({
  stripRef,
  drawn,
  line,
  label,
  said,
  off,
  onUndo,
  testID,
}: {
  stripRef: RefObject<ViewInstance | null> | undefined;
  drawn: boolean;
  line: string;
  label: string;
  said: string;
  off: boolean;
  onUndo: () => void;
  testID: string;
}) {
  const stacked = useStacked();
  if (!drawn)
    return (
      <View ref={stripRef} style={[styles.undo, stacked && styles.undoStacked]} testID={testID}>
        <Wording
          size={tokens.typeSmall.size}
          weight="medium"
          accessible
          style={stacked ? styles.whole : styles.grow}
        >
          {line}
        </Wording>
        <TextAction
          label={label}
          glyph="undo"
          off={off}
          accessibilityLabel={said}
          onPress={onUndo}
          testID={`${testID}.action`}
        />
      </View>
    );

  return (
    <View ref={stripRef} style={[styles.strip, stacked && styles.stripStacked]} testID={testID}>
      <View style={!stacked && styles.grow}>
        <Wording size={15} line={1.35} accessible>
          {line}
        </Wording>
      </View>
      <LinkButton
        label={label}
        spoken={said}
        off={off}
        onPress={onUndo}
        testID={`${testID}.action`}
      />
    </View>
  );
}

function ListRow({
  at,
  count,
  name,
  removeSaid,
  handles,
  stays,
  off,
  words,
  fieldAt,
  centred,
  open,
  movesOpen,
  dragged,
  listDragging,
  shift,
  onOpen,
  onMoves,
  onRemove,
  onMove,
  onLayout,
  onDragStart,
  onDragMove,
  onDragEnd,
  children,
  testID,
}: {
  at: number;
  count: number;
  name: string;
  removeSaid: string;
  handles: boolean;
  stays: boolean;
  off: boolean;
  words: ListWords;
  fieldAt: number | undefined;
  centred: boolean;
  open: boolean;
  movesOpen: boolean;
  dragged: boolean;
  listDragging: boolean;
  shift: number;
  onOpen: (open: boolean) => void;
  onMoves: () => void;
  onRemove: () => void;
  onMove: (to: number) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  onDragStart: () => void;
  onDragMove: (dy: number) => void;
  onDragEnd: (dy: number) => void;
  children: ReactNode;
  testID: string;
}) {
  const reduced = useReducedMotion();
  const now: RowNow = { open, onOpen, onDragStart, onDragMove, onDragEnd, onMoves };
  const [gestures] = useState(() => rowGestures(now));
  useLayoutEffect(() => gestures.follow(now));
  const { across, down, aside } = gestures;
  const drawn = fieldAt != null;
  const beside = drawn && { marginTop: fieldAt + (FIELD_HIGH - tokens.sizeHit) / 2 };
  const swipes = Platform.OS === 'ios' && !stays && !off;
  const moves = movesOf(at, count);
  const duration = reduced ? 0 : tokens.motionFast;

  useEffect(() => {
    glide(across, open ? -SWIPE_REVEAL : 0, duration).start();
  }, [open, across, duration]);

  useLayoutEffect(() => {
    if (dragged) return;
    if (!listDragging) {
      down.setValue(0);
      aside.setValue(0);
      return;
    }
    glide(aside, shift, duration).start();
  }, [shift, dragged, listDragging, down, aside, duration]);

  const actions = [
    ...(moves.up ? [{ name: 'moveUp', label: words.moveUpNamed(name) }] : []),
    ...(moves.down ? [{ name: 'moveDown', label: words.moveDownNamed(name) }] : []),
  ];
  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'moveUp') onMove(at - 1);
    if (event.nativeEvent.actionName === 'moveDown') onMove(at + 1);
    if (event.nativeEvent.actionName === 'activate') onMoves();
  };

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        styles.rowWrap,
        dragged && styles.lifted,
        { transform: [{ translateY: dragged ? down : aside }] },
      ]}
      testID={testID}
    >
      {swipes && (
        <View style={styles.behind}>
          <Pressable
            onPress={onRemove}
            style={({ pressed }) => [styles.swipeRemove, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={removeSaid}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
            testID={`${testID}.swipeRemove`}
          >
            <Text size={tokens.typeSmall.size} weight="semibold" style={styles.onDark}>
              {words.remove}
            </Text>
          </Pressable>
        </View>
      )}
      <Animated.View
        {...(swipes ? gestures.swipe : {})}
        style={[styles.front, { transform: [{ translateX: across }] }]}
      >
        <View style={[styles.row, centred && styles.rowCentred]}>
          {handles && (
            <View
              {...(off ? {} : gestures.handle)}
              style={[styles.icon, beside, drawn && styles.handleDrawn]}
              accessible
              accessibilityRole="button"
              accessibilityLabel={words.reorder(name, at + 1, count)}
              accessibilityHint={words.reorderHint}
              accessibilityState={{ expanded: movesOpen, disabled: off }}
              accessibilityActions={off ? [] : [{ name: 'activate' }, ...actions]}
              onAccessibilityAction={onAction}
              testID={`${testID}.handle`}
            >
              <GripMark />
            </View>
          )}
          <View style={styles.grow}>{children}</View>
          {!stays && (
            <Pressable
              onPress={onRemove}
              disabled={off}
              style={({ pressed }) => [
                styles.icon,
                beside,
                drawn && styles.removeDrawn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={removeSaid}
              accessibilityState={{ disabled: off }}
              testID={`${testID}.remove`}
            >
              <RemoveMark />
            </Pressable>
          )}
        </View>
        {handles && movesOpen && !off && (
          <View style={styles.moves} testID={`${testID}.moves`}>
            {moves.up && (
              <TextAction
                label={words.moveUp}
                {...(!drawn && { glyph: 'arrowUp' })}
                accessibilityLabel={words.moveUpNamed(name)}
                onPress={() => onMove(at - 1)}
                testID={`${testID}.moveUp`}
              />
            )}
            {moves.down && (
              <TextAction
                label={words.moveDown}
                {...(!drawn && { glyph: 'down' })}
                accessibilityLabel={words.moveDownNamed(name)}
                onPress={() => onMove(at + 1)}
                testID={`${testID}.moveDown`}
              />
            )}
          </View>
        )}
        {open && (
          <Pressable
            onPress={() => onOpen(false)}
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={words.keep(name)}
            testID={`${testID}.keep`}
          />
        )}
      </Animated.View>
    </Animated.View>
  );
}

interface RowNow {
  open: boolean;
  onOpen: (open: boolean) => void;
  onDragStart: () => void;
  onDragMove: (dy: number) => void;
  onDragEnd: (dy: number) => void;
  onMoves: () => void;
}

/** Made once per row, so a drag keeps its gesture while the list re-renders under it; `follow` hands it each render's props. */
function rowGestures(first: RowNow) {
  let now = first;
  let dragging = false;
  const across = new Animated.Value(0);
  const down = new Animated.Value(0);
  const aside = new Animated.Value(0);
  const settle = () => glide(across, now.open ? -SWIPE_REVEAL : 0, tokens.motionFast).start();
  const letGo = (dy: number, tapped: boolean) => {
    if (!dragging) {
      if (tapped) now.onMoves();
      return;
    }
    dragging = false;
    now.onDragEnd(dy);
  };

  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, move) => !dragging && isSwipe(move.dx, move.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, move) => across.setValue(swipeOffset(move.dx, now.open)),
    onPanResponderRelease: (_, move) => {
      const opens = swipeOpens(move.dx, move.vx, now.open);
      glide(across, opens ? -SWIPE_REVEAL : 0, tokens.motionFast).start();
      now.onOpen(opens);
    },
    onPanResponderTerminate: settle,
  }).panHandlers;

  const handle = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, move) => {
      if (!dragging && Math.abs(move.dy) < 4) return;
      if (!dragging) {
        dragging = true;
        now.onDragStart();
      }
      down.setValue(move.dy);
      now.onDragMove(move.dy);
    },
    onPanResponderRelease: (_, move) => letGo(move.dy, true),
    onPanResponderTerminate: (_, move) => letGo(move.dy, false),
  }).panHandlers;

  return {
    across,
    down,
    aside,
    swipe,
    handle,
    follow: (next: RowNow) => {
      now = next;
    },
  };
}

function GripMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" aria-hidden accessibilityElementsHidden>
      {[5, 12, 19].map((y) => (
        <Path
          key={y}
          d={`M4 ${y}h16`}
          stroke={tokens.colorInkSecondary}
          strokeWidth={2}
          strokeLinecap="round"
        />
      ))}
    </Svg>
  );
}

function RemoveMark() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden accessibilityElementsHidden>
      <Circle
        cx={12}
        cy={12}
        r={9.5}
        fill="none"
        stroke={tokens.colorInkSecondary}
        strokeWidth={1.8}
      />
      <Path d="M8 12h8" stroke={tokens.colorInkSecondary} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  list: { gap: tokens.spaceSm },
  card: {
    padding: tokens.spaceXl,
    paddingBottom: tokens.spaceXs,
    gap: tokens.spaceXs,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: tokens.spaceSm },
  headLed: { alignItems: 'center' },
  headStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spaceXxs },
  grow: { flex: 1, minWidth: 0 },
  whole: { alignSelf: 'stretch' },
  secondary: { color: tokens.colorInkSecondary },
  hairline: { height: ROW_GAP, backgroundColor: tokens.colorBorder },
  rowWrap: { overflow: 'hidden', backgroundColor: tokens.colorCard },
  lifted: {
    zIndex: 1,
    overflow: 'visible',
    shadowColor: tokens.colorInk,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  behind: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'flex-end' },
  swipeRemove: {
    width: SWIPE_REVEAL,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorDark,
  },
  onDark: { color: tokens.colorInkOnDark },
  front: { backgroundColor: tokens.colorCard, paddingVertical: tokens.spaceSm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXxs },
  rowCentred: { alignItems: 'center' },
  icon: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moves: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceLg,
    paddingLeft: tokens.sizeHit + tokens.spaceXxs,
  },
  none: { paddingVertical: tokens.spaceSm },
  stays: { paddingBottom: 8 },
  partCard: { paddingTop: 8, paddingHorizontal: 15, paddingBottom: 6 },
  headed: { paddingTop: 14 },
  rule: { backgroundColor: LOOK.hair },
  handleDrawn: { marginLeft: -12, marginRight: -8 },
  removeDrawn: { marginRight: -10 },
  wideAdd: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: LOOK.soft,
  },
  stripStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  addRow: { minHeight: tokens.sizeHit + tokens.spaceSm, justifyContent: 'center' },
  undo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHit + tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceSm,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  undoStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spaceXxs,
    paddingTop: tokens.spaceSm,
    paddingRight: tokens.spaceXl,
  },
  pressed: { opacity: tokens.opacityPressed },
});
