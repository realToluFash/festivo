import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeysCover } from '../../components/keyboardWatch.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { TextAction } from '../../components/Summary.tsx';
import { Row } from '../../components/SummaryRows.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { Title } from '../../components/Title.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { SETTLED_MS } from '../../kit/keyboard.ts';
import { LAYER_WIDTH, layerSheetFoot } from '../../kit/sheet.ts';
import { atAccessibilitySizes, titleSize } from '../../layout/textSize.ts';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { TITLE, type PickerKey, docksRight, scrollToChosen, sheetCap } from './sharedSheetRules.ts';

/** The rows' first line sits this far under the pinned head, clear of the phone's corners. */
export const ROWS_TOP = tokens.spaceSm;

/** The list's new height and its scroll land a frame or two after the keys' cover is measured. */
const RESIZED_MS = 50;

export interface SheetRow {
  key: string;
  title: string;
  line?: string;
  count?: string;
  on: boolean;
  /** Group's own mark, a tick, and its Create row; the other pickers are radio groups. */
  mark: 'radio' | 'tick' | 'create';
  onPress: () => void;
  testID: string;
}

/** sc-190499's shared sheet: the head (title, Cancel, and the picker's text box) pinned outside the scroll, the rows opening at the current choice, the layer clipping its own corners. Group on an iPad held sideways keeps its full-height panel docked at the right, with the same head, opening and caret. A demo copy of SheetLayer, SheetBody and GroupLayer; the fix lands in src/components. */
export function SharedSheet({
  picker,
  title,
  cancel,
  onClose,
  line = null,
  box,
  query = '',
  takesCaret = false,
  rows,
  chosen,
  toEnd = false,
  empty = null,
  testID,
}: {
  picker: PickerKey;
  title: string;
  cancel: string;
  onClose: () => void;
  /** What the picker is for, pinned under the title; at the accessibility sizes it scrolls with the rows, and gives way to what a query finds. */
  line?: ReactNode;
  /** The picker's text box, pinned at every text size. */
  box?: ReactNode;
  /** What is typed in the box: a new query shows its rows from the first. */
  query?: string;
  /** The box takes the caret as the sheet opens, so the rows wait for the keys' height. */
  takesCaret?: boolean;
  rows: readonly SheetRow[];
  chosen: number | null;
  toEnd?: boolean;
  /** The picker's own empty state, shown when it has no rows. */
  empty?: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const docked = docksRight(picker, layout);
  const insets = useSafeAreaInsets();
  const { fontScale, height } = useWindowDimensions();
  const large = atAccessibilitySizes(fontScale);
  const layer = useRef<ViewInstance>(null);
  const head = useRef<ViewInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const tops = useRef<Record<number, { top: number; height: number }>>({});
  const listTop = useRef<number | null>(null);
  const moved = useRef(false);
  const asked = useRef(query);
  const viewport = useRef(0);
  const content = useRef(0);
  const [placed, setPlaced] = useState(chosen == null && !toEnd);
  const [waiting, setWaiting] = useState(takesCaret);
  const [tall, setTall] = useState(0);
  const [full, setFull] = useState(height);
  const [under, setUnder] = useState(false);
  const { cover, measure } = useKeysCover(layer, useWindowOrigin());
  useSystemBack(true, onClose);

  useEffect(() => {
    const later = setTimeout(() => moveScreenReaderFocus(head.current), 120);
    return () => clearTimeout(later);
  }, []);

  useLayoutEffect(() => {
    if (asked.current === query) return;
    asked.current = query;
    moved.current = true;
    scroll.current?.scrollTo({ y: 0, animated: false });
    setUnder(false);
    setPlaced(true);
  }, [query]);

  const place = () => {
    if (moved.current || (placed && !takesCaret)) return;
    if (viewport.current === 0 || content.current === 0) return;
    if (toEnd) {
      scroll.current?.scrollToEnd({ animated: false });
      setPlaced(true);
      return;
    }
    if (chosen == null) return;
    const row = tops.current[chosen];
    if (row == null || listTop.current == null) return;
    const y = scrollToChosen({
      rowTop: listTop.current + row.top,
      rowHeight: row.height,
      viewport: viewport.current,
      content: content.current,
      gap: ROWS_TOP,
    });
    scroll.current?.scrollTo({ y, animated: false });
    setUnder(y > 0);
    setPlaced(true);
  };
  const show = useEffectEvent(() => {
    place();
    setWaiting(false);
  });

  // Android holds a scroll to the list's old height until the shorter list is drawn.
  useEffect(() => {
    if (!takesCaret) return;
    const later = setTimeout(() => show(), cover > 0 ? RESIZED_MS : SETTLED_MS);
    return () => clearTimeout(later);
  }, [takesCaret, cover, tall]);

  const now = useRef({ rows, chosen, place });
  useLayoutEffect(() => {
    now.current = { rows, chosen, place };
  });
  const rowPressed = useCallback((at: number) => now.current.rows[at]?.onPress(), []);
  const rowLaid = useCallback((at: number, top: number, height: number) => {
    tops.current[at] = { top, height };
    if (at === now.current.chosen) now.current.place();
  }, []);
  const tallest = full - insets.top - tokens.spaceSm;
  const foot = layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom });

  return (
    <TitleCap.Provider value={sheetCap(fontScale)}>
      <View
        ref={layer}
        onLayout={(event) => {
          setFull(event.nativeEvent.layout.height);
          measure();
        }}
        style={[
          StyleSheet.absoluteFill,
          docked ? styles.docked : !phone && [styles.centred, { paddingBottom: cover }],
        ]}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, styles.scrim]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={cancel}
        />
        <View
          style={
            docked
              ? [
                  styles.layerPanel,
                  { paddingTop: insets.top, paddingRight: insets.right, paddingBottom: cover },
                ]
              : phone
                ? [
                    styles.layerPhone,
                    { left: insets.left, right: insets.right, paddingBottom: cover },
                    large && { maxHeight: tallest },
                    large && (cover > 0 || query !== '') && { height: tallest },
                  ]
                : styles.layerWide
          }
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          testID={`${testID}.${docked ? 'dock' : 'sheet'}`}
        >
          <View
            style={[styles.head, large && styles.headLarge, under && styles.headOver]}
            testID={`${testID}.head`}
          >
            <View style={styles.headRow}>
              <View
                ref={head}
                style={styles.grow}
                accessible
                accessibilityRole="header"
                accessibilityLabel={title}
              >
                <Title size={TITLE} accessible={false}>
                  {title}
                </Title>
              </View>
              <TextAction
                label={cancel}
                onPress={onClose}
                maxFontSizeMultiplier={large ? titleSize(TITLE, fontScale) / TITLE : undefined}
                testID={`${testID}.cancel`}
              />
            </View>
            {!large && line}
            {box}
          </View>
          <ScrollView
            ref={scroll}
            style={[styles.rows, (!placed || waiting) && styles.placing]}
            contentContainerStyle={[styles.rowsIn, { paddingBottom: foot }]}
            bounces={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScrollBeginDrag={() => {
              moved.current = true;
            }}
            onLayout={(event) => {
              viewport.current = event.nativeEvent.layout.height;
              setTall(viewport.current);
              place();
            }}
            onContentSizeChange={(_width, height) => {
              content.current = height;
              place();
            }}
            onScroll={(event) => setUnder(event.nativeEvent.contentOffset.y > 0)}
            testID={`${testID}.rows`}
          >
            {large && query === '' && line}
            {rows.length === 0 ? (
              empty
            ) : (
              <View
                accessibilityRole={rows[0]?.mark === 'radio' ? 'radiogroup' : undefined}
                onLayout={(event) => {
                  listTop.current = event.nativeEvent.layout.y;
                  place();
                }}
              >
                {rows.map((row, at) => (
                  <SheetLine
                    key={row.key}
                    at={at}
                    row={row}
                    ruled={at > 0 && !row.on && rows[at - 1]?.on !== true}
                    large={large}
                    onPress={rowPressed}
                    onLaid={rowLaid}
                  />
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </TitleCap.Provider>
  );
}

interface SheetLineProps {
  at: number;
  row: SheetRow;
  ruled: boolean;
  large: boolean;
  onPress: (at: number) => void;
  onLaid: (at: number, top: number, height: number) => void;
}

/** Drawn again only when its words or its mark change: Currency has 155, and the sheet changes as the keys move. */
const SheetLine = memo(
  function SheetLine({ at, row, ruled, large, onPress, onLaid }: SheetLineProps) {
    return (
      <View onLayout={({ nativeEvent: { layout } }) => onLaid(at, layout.y, layout.height)}>
        {ruled && <View style={styles.rule} />}
        <ChoiceRow row={{ ...row, onPress: () => onPress(at) }} large={large} />
      </View>
    );
  },
  (was, is) =>
    was.at === is.at &&
    was.ruled === is.ruled &&
    was.large === is.large &&
    was.row.title === is.row.title &&
    was.row.line === is.row.line &&
    was.row.count === is.row.count &&
    was.row.on === is.row.on &&
    was.row.mark === is.row.mark &&
    was.row.testID === is.row.testID,
);

function ChoiceRow({ row, large }: { row: SheetRow; large: boolean }) {
  if (row.mark === 'radio') {
    return (
      <Row
        title={row.title}
        line={row.line}
        trail={<RadioMark on={row.on} />}
        accent={row.on}
        onPress={row.onPress}
        accessibilityRole="radio"
        accessibilityState={{ checked: row.on }}
        testID={row.testID}
      />
    );
  }

  return (
    <Row
      title={row.title}
      lead={
        row.mark === 'create' ? (
          <Glyph name="plus" size={17} ink={tokens.colorAccentText} weight={2.4} />
        ) : undefined
      }
      line={large ? row.count : undefined}
      value={large ? undefined : row.count}
      trail={
        row.on ? <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} /> : null
      }
      accent={row.on || row.mark === 'create'}
      onPress={row.onPress}
      accessibilityLabel={row.count == null ? row.title : `${row.title}, ${row.count}`}
      accessibilityState={{ selected: row.on }}
      testID={row.testID}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  centred: { alignItems: 'center', justifyContent: 'center' },
  docked: { alignItems: 'flex-end' },
  scrim: { backgroundColor: tokens.scrimSheet },
  layerPhone: {
    position: 'absolute',
    bottom: 0,
    maxHeight: '88%',
    borderTopLeftRadius: tokens.radiusSheet,
    borderTopRightRadius: tokens.radiusSheet,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  layerWide: {
    width: LAYER_WIDTH,
    maxWidth: '92%',
    maxHeight: '88%',
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  layerPanel: { width: 420, height: '100%', backgroundColor: tokens.colorCard },
  head: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    backgroundColor: tokens.colorCard,
  },
  headOver: { borderBottomColor: tokens.colorBorder },
  headLarge: { gap: tokens.spaceMd, paddingTop: tokens.spaceMd, paddingBottom: tokens.spaceMd },
  headRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  rows: { flexGrow: 0, flexShrink: 1 },
  rowsIn: { paddingTop: ROWS_TOP, paddingHorizontal: tokens.spaceXxl },
  placing: { opacity: 0 },
  rule: { height: 1, backgroundColor: tokens.colorBorder },
});
